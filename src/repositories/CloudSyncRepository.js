import { STORAGE_KEYS } from "../domain/constants.js";
import { mergeLibraries } from "../utils/SyncMerger.js";
import { FirebaseRepository } from "./FirebaseRepository.js";
import { GoogleDriveRepository } from "./GoogleDriveRepository.js";
import { SupabaseRepository } from "./SupabaseRepository.js";

const CLOUD_CONFIG_KEY = "minha_biblioteca_cloud_config_v1";
const CLOUD_META_KEY = "minha_biblioteca_cloud_meta_v1";
const AUTO_PUSH_DEBOUNCE_MS = 1200;

export const CLOUD_PROVIDERS = Object.freeze({
  NONE: "none",
  SUPABASE_AUTH: "supabase-auth",
  FIREBASE: "firebase",
  GOOGLE_DRIVE: "google-drive",
});

/**
 * Decorator/Proxy offline-first com sincronização GRANULAR por registro (book.id / category.id)
 * usando `updatedAt` e tombstones (`deletedAt`), integrado ao `AuthService` (Supabase RLS)
 * e mantendo compatibilidade com Firebase e Google Drive.
 *
 * Mantém 100% do contrato síncrono do StorageRepository (DIP — LibraryService intocado).
 */
export class CloudSyncRepository {
  /**
   * @param {import("./StorageRepository.js").StorageRepository} localRepository
   * @param {{
   *   storageEngine?: Storage,
   *   authService?: import("../services/AuthService.js").AuthService,
   *   providerFactory?: (config: object, authService: object | null) => object | null,
   *   publicSnapshotBuilder?: () => object | null
   * }} [options]
   */
  constructor(localRepository, options = {}) {
    this.local = localRepository;
    this.storage = options.storageEngine || window.localStorage;
    this.authService = options.authService || null;
    this.providerFactory = options.providerFactory || CloudSyncRepository.#defaultProviderFactory;
    this.publicSnapshotBuilder = options.publicSnapshotBuilder || null;

    this.config = this.#loadConfig();
    this.meta = this.#loadMeta();
    this.tombstones = this.#loadTombstones();
    this.remote = this.#resolveRemoteAdapter();

    this.state = {
      status: this.isConfigured() ? "idle" : "local",
      message: this.isConfigured()
        ? `Conectado (${this.getProviderLabel()})`
        : "Modo Convidado (somente local)",
      lastSyncedAt: this.meta.lastSyncedAt || null,
      hasPendingChanges: Boolean(this.meta.pendingPush),
    };

    this.listeners = new Set();
    this.pushTimer = null;
    this.isApplyingRemote = false;

    this.#bindNetworkEvents();
    this.#bindAuthEvents();
  }

  setPublicSnapshotBuilder(builderFn) {
    this.publicSnapshotBuilder = builderFn;
  }

  /* ------------------------------------------------------------------------
     Contrato idêntico ao StorageRepository (DIP — transparência total)
     ------------------------------------------------------------------------ */

  loadBooks() {
    return this.local.loadBooks();
  }

  saveBooks(books) {
    if (!this.isApplyingRemote) {
      const previous = this.local.loadBooks();
      this.#trackRecordDeletions("books", previous, books);
    }
    this.local.saveBooks(books);
    this.#markLocalMutation();
  }

  loadCategories() {
    return this.local.loadCategories();
  }

  saveCategories(categories) {
    if (!this.isApplyingRemote) {
      const previous = this.local.loadCategories();
      this.#trackRecordDeletions("categories", previous, categories);
    }
    this.local.saveCategories(categories);
    this.#markLocalMutation();
  }

  loadSettings() {
    return this.local.loadSettings();
  }

  saveSettings(settings) {
    const stamped = {
      ...settings,
      updatedAt: settings?.updatedAt || new Date().toISOString(),
    };
    this.local.saveSettings(stamped);
    this.#markLocalMutation();
  }

  exportSnapshot() {
    return this.local.exportSnapshot();
  }

  parseSnapshot(rawJson) {
    return this.local.parseSnapshot(rawJson);
  }

  /* ------------------------------------------------------------------------
     API de Sincronização Granular e Controle de Provedores
     ------------------------------------------------------------------------ */

  isConfigured() {
    return Boolean(this.remote);
  }

  isUsingSupabaseAuth() {
    return Boolean(this.authService?.isAuthenticated() && this.authService?.isConfigured());
  }

  getActiveSupabaseRepository() {
    if (this.remote instanceof SupabaseRepository) {
      return this.remote;
    }
    if (this.authService?.isConfigured()) {
      const cfg = this.authService.getConfig();
      return new SupabaseRepository({
        projectUrl: cfg.projectUrl,
        anonKey: cfg.anonKey,
        authService: this.authService,
      });
    }
    return null;
  }

  getConfig() {
    return { ...this.config };
  }

  getProviderLabel() {
    return this.remote ? this.remote.getProviderName() : "Local";
  }

  getStatus() {
    return {
      ...this.state,
      provider: this.isUsingSupabaseAuth() ? CLOUD_PROVIDERS.SUPABASE_AUTH : this.config.provider,
    };
  }

  getTombstones() {
    return {
      books: [...this.tombstones.books],
      categories: [...this.tombstones.categories],
    };
  }

  onStatusChange(listener) {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => this.listeners.delete(listener);
  }

  runWithoutRemotePush(fn) {
    this.isApplyingRemote = true;
    try {
      fn();
    } finally {
      this.isApplyingRemote = false;
    }
  }

  /**
   * Limpa o acervo, tombstones e metadados de sincronização salvos localmente
   * ao encerrar sessão, evitando vazamento de dados entre contas no mesmo aparelho.
   */
  clearLocalUserData() {
    this.#clearPushTimer();
    this.tombstones = { books: [], categories: [] };
    this.#saveTombstones(this.tombstones);
    this.meta = { localUpdatedAt: null, lastSyncedAt: null, pendingPush: false };
    this.#saveMeta(this.meta);

    this.runWithoutRemotePush(() => {
      this.local.saveBooks([]);
      this.local.saveCategories([]);
    });

    this.remote = this.#resolveRemoteAdapter();
    this.#setStatus(
      this.isConfigured() ? "idle" : "local",
      this.isConfigured()
        ? `Conectado (${this.getProviderLabel()})`
        : "Modo Convidado (somente local)"
    );
  }

  async configure(nextConfig) {
    const provider = nextConfig?.provider || CLOUD_PROVIDERS.NONE;
    if (provider === CLOUD_PROVIDERS.NONE) {
      this.disconnect();
      return { connected: false };
    }

    const candidate = this.providerFactory(nextConfig, this.authService);
    if (!candidate) {
      throw new Error("Provedor de nuvem inválido.");
    }

    this.#setStatus("syncing", `Testando conexão com ${candidate.getProviderName()}...`);
    try {
      await candidate.testConnection();
    } catch (error) {
      this.#setStatus("error", error.message || "Falha ao conectar na nuvem.");
      throw error;
    }

    this.config = { ...nextConfig, autoSync: nextConfig.autoSync !== false };
    this.remote = this.#resolveRemoteAdapter();
    this.#saveConfig(this.config);
    this.#setStatus("synced", `Conectado (${this.getProviderLabel()})`);
    return { connected: true, providerName: this.getProviderLabel() };
  }

  disconnect() {
    this.#clearPushTimer();
    this.config = { provider: CLOUD_PROVIDERS.NONE, autoSync: true };
    this.#saveConfig(this.config);
    this.remote = this.#resolveRemoteAdapter();
    this.#saveMeta({ ...this.meta, pendingPush: false });
    this.#setStatus(
      this.isConfigured() ? "idle" : "local",
      this.isConfigured()
        ? `Conectado (${this.getProviderLabel()})`
        : "Modo Convidado (somente local)"
    );
  }

  /**
   * Sincronização bidirecional GRANULAR por livro e categoria via `SyncMerger`.
   * Preserva edições paralelas feitas offline em dispositivos diferentes e propaga exclusões.
   *
   * @param {{ interactive?: boolean, strategy?: "merge" | "replace-local" }} [options]
   */
  async syncNow({ interactive = true, strategy = "merge" } = {}) {
    this.remote = this.#resolveRemoteAdapter();
    if (!this.isConfigured()) {
      throw new Error("Faça login ou configure um provedor de nuvem para sincronizar.");
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      this.#setStatus("offline", "Sem internet — alterações salvas localmente");
      return { action: "offline" };
    }

    this.#setStatus("syncing", `Sincronizando com ${this.getProviderLabel()}...`);

    try {
      const remoteSnapshot = await this.remote.pullSnapshot({ interactive });
      const localState = this.#buildLocalState();

      if (strategy === "replace-local") {
        if (!remoteSnapshot) {
          this.tombstones = { books: [], categories: [] };
          this.#saveTombstones(this.tombstones);
          this.#recordSyncSuccess(new Date().toISOString());
          return {
            action: "pulled",
            snapshot: {
              books: [],
              categories: [],
              settings: this.local.loadSettings(),
            },
          };
        }
        this.tombstones = {
          books: remoteSnapshot.bookTombstones || [],
          categories: remoteSnapshot.categoryTombstones || [],
        };
        this.#saveTombstones(this.tombstones);
        this.#recordSyncSuccess(remoteSnapshot.updatedAt);
        return {
          action: "pulled",
          snapshot: {
            books: remoteSnapshot.books || [],
            categories: remoteSnapshot.categories || [],
            settings: remoteSnapshot.settings || this.local.loadSettings(),
          },
        };
      }

      if (!remoteSnapshot) {
        const hasLocal =
          localState.books.length > 0 ||
          localState.categories.length > 0 ||
          localState.bookTombstones.length > 0;
        if (hasLocal) {
          await this.remote.pushSnapshot(this.#attachPublicSnapshot(localState), { interactive });
          this.#recordSyncSuccess(localState.updatedAt);
          return { action: "pushed" };
        }
        this.#recordSyncSuccess(new Date().toISOString());
        return { action: "up-to-date" };
      }

      const merged = mergeLibraries(localState, remoteSnapshot);
      const now = new Date().toISOString();

      this.tombstones = {
        books: merged.bookTombstones,
        categories: merged.categoryTombstones,
      };
      this.#saveTombstones(this.tombstones);

      const mergedPayload = this.#attachPublicSnapshot({
        version: 3,
        updatedAt: now,
        books: merged.books,
        bookTombstones: merged.bookTombstones,
        categories: merged.categories,
        categoryTombstones: merged.categoryTombstones,
        settings: merged.settings,
      });

      await this.remote.pushSnapshot(mergedPayload, { interactive });
      this.#recordSyncSuccess(now);

      const remoteChangedSomething =
        merged.stats.books.addedFromRemote > 0 ||
        merged.stats.books.updatedFromRemote > 0 ||
        merged.stats.books.deletedFromRemote > 0 ||
        merged.stats.categories.addedFromRemote > 0 ||
        merged.stats.categories.updatedFromRemote > 0 ||
        merged.stats.categories.deletedFromRemote > 0;

      return {
        action: remoteChangedSomething ? "merged" : "pushed",
        snapshot: {
          books: merged.books,
          categories: merged.categories,
          settings: merged.settings,
        },
        stats: merged.stats,
      };
    } catch (error) {
      this.#setStatus("error", error.message || "Falha na sincronização.");
      throw error;
    }
  }

  async forcePush({ interactive = true } = {}) {
    this.remote = this.#resolveRemoteAdapter();
    if (!this.isConfigured()) {
      throw new Error("Conecte sua conta ou provedor antes de enviar.");
    }
    this.#setStatus("syncing", `Enviando acervo para ${this.getProviderLabel()}...`);
    try {
      const payload = this.#attachPublicSnapshot(this.#buildLocalState(new Date().toISOString()));
      await this.remote.pushSnapshot(payload, { interactive });
      this.#recordSyncSuccess(payload.updatedAt);
      return { action: "pushed" };
    } catch (error) {
      this.#setStatus("error", error.message || "Erro ao enviar dados para a nuvem.");
      throw error;
    }
  }

  async forcePull({ interactive = true } = {}) {
    return this.syncNow({ interactive, strategy: "replace-local" });
  }

  /* ------------------------------------------------------------------------
     Auxiliares Privados
     ------------------------------------------------------------------------ */

  static #defaultProviderFactory(config, authService) {
    if (authService?.isAuthenticated() && authService?.isConfigured()) {
      const authCfg = authService.getConfig();
      return new SupabaseRepository({
        projectUrl: authCfg.projectUrl,
        anonKey: authCfg.anonKey,
        authService,
      });
    }

    switch (config?.provider) {
      case CLOUD_PROVIDERS.FIREBASE:
        return new FirebaseRepository(config);
      case CLOUD_PROVIDERS.GOOGLE_DRIVE:
        return new GoogleDriveRepository(config);
      default:
        return null;
    }
  }

  #resolveRemoteAdapter() {
    return this.providerFactory(this.config, this.authService);
  }

  #attachPublicSnapshot(state) {
    if (typeof this.publicSnapshotBuilder === "function") {
      return {
        ...state,
        publicSnapshot: this.publicSnapshotBuilder(),
      };
    }
    return state;
  }

  #trackRecordDeletions(bucket, previousList, nextList) {
    const nextIds = new Set((nextList || []).map((item) => item?.id).filter(Boolean));
    const now = new Date().toISOString();
    const map = new Map((this.tombstones[bucket] || []).map((t) => [t.id, t]));

    // Remove tombstones de itens que foram restaurados (Undo) ou recriados
    for (const id of nextIds) {
      map.delete(id);
    }

    // Registra tombstone para itens removidos
    for (const prev of previousList || []) {
      if (prev?.id && !nextIds.has(prev.id)) {
        map.set(prev.id, {
          id: prev.id,
          updatedAt: now,
          deletedAt: now,
        });
      }
    }

    this.tombstones[bucket] = [...map.values()];
    this.#saveTombstones(this.tombstones);
  }

  #buildLocalState(overrideUpdatedAt = null) {
    const updatedAt = overrideUpdatedAt || this.meta.localUpdatedAt || new Date().toISOString();
    return {
      version: 3,
      updatedAt,
      settings: this.local.loadSettings(),
      categories: this.local.loadCategories(),
      categoryTombstones: [...this.tombstones.categories],
      books: this.local.loadBooks(),
      bookTombstones: [...this.tombstones.books],
    };
  }

  #markLocalMutation() {
    if (this.isApplyingRemote) {
      return;
    }

    const now = new Date().toISOString();
    this.meta = {
      ...this.meta,
      localUpdatedAt: now,
      pendingPush: this.isConfigured(),
    };
    this.#saveMeta(this.meta);

    if (!this.isConfigured() || this.config.autoSync === false) {
      return;
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      this.#setStatus("offline", "Alteração salva offline (aguardando conexão)");
      return;
    }

    this.#scheduleAutoPush();
  }

  #scheduleAutoPush() {
    this.#clearPushTimer();
    this.pushTimer = setTimeout(async () => {
      this.pushTimer = null;
      if (!this.isConfigured() || (typeof navigator !== "undefined" && navigator.onLine === false)) {
        return;
      }
      try {
        this.#setStatus("syncing", `Salvando em ${this.getProviderLabel()}...`);
        const payload = this.#attachPublicSnapshot(this.#buildLocalState());
        await this.remote.pushSnapshot(payload, { interactive: false });
        this.#recordSyncSuccess(payload.updatedAt);
      } catch {
        this.#setStatus("pending", "Pendente de sincronização");
      }
    }, AUTO_PUSH_DEBOUNCE_MS);
  }

  #recordSyncSuccess(timestamp) {
    const syncedAt = timestamp || new Date().toISOString();
    this.meta = {
      localUpdatedAt: syncedAt,
      lastSyncedAt: syncedAt,
      pendingPush: false,
    };
    this.#saveMeta(this.meta);
    this.#setStatus("synced", `Sincronizado (${this.getProviderLabel()})`);
  }

  #bindAuthEvents() {
    if (!this.authService) {
      return;
    }
    this.authService.onAuthStateChange(({ event }) => {
      if (event === "initial") return;
      this.remote = this.#resolveRemoteAdapter();
      if (this.isConfigured()) {
        this.#setStatus("idle", `Conectado (${this.getProviderLabel()})`);
      } else {
        this.#setStatus("local", "Modo Convidado (somente local)");
      }
    });
  }

  #bindNetworkEvents() {
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
      return;
    }
    window.addEventListener("online", () => {
      if (this.isConfigured() && this.meta.pendingPush && this.config.autoSync !== false) {
        this.#scheduleAutoPush();
      }
    });
    window.addEventListener("offline", () => {
      if (this.isConfigured()) {
        this.#setStatus("offline", "Modo offline ativo (dados seguros localmente)");
      }
    });
  }

  #setStatus(status, message) {
    this.state = {
      status,
      message,
      lastSyncedAt: this.meta.lastSyncedAt || null,
      hasPendingChanges: Boolean(this.meta.pendingPush),
    };
    const snapshot = this.getStatus();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  #clearPushTimer() {
    if (this.pushTimer !== null) {
      clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
  }

  #loadConfig() {
    try {
      const raw = this.storage.getItem(CLOUD_CONFIG_KEY);
      if (!raw) return { provider: CLOUD_PROVIDERS.NONE, autoSync: true };
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object"
        ? { provider: CLOUD_PROVIDERS.NONE, autoSync: true, ...parsed }
        : { provider: CLOUD_PROVIDERS.NONE, autoSync: true };
    } catch {
      return { provider: CLOUD_PROVIDERS.NONE, autoSync: true };
    }
  }

  #saveConfig(config) {
    this.storage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(config));
  }

  #loadMeta() {
    try {
      const raw = this.storage.getItem(CLOUD_META_KEY);
      if (!raw) return { localUpdatedAt: null, lastSyncedAt: null, pendingPush: false };
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object"
        ? parsed
        : { localUpdatedAt: null, lastSyncedAt: null, pendingPush: false };
    } catch {
      return { localUpdatedAt: null, lastSyncedAt: null, pendingPush: false };
    }
  }

  #saveMeta(meta) {
    this.storage.setItem(CLOUD_META_KEY, JSON.stringify(meta));
  }

  #loadTombstones() {
    try {
      const raw = this.storage.getItem(STORAGE_KEYS.TOMBSTONES);
      if (!raw) return { books: [], categories: [] };
      const parsed = JSON.parse(raw);
      return {
        books: Array.isArray(parsed?.books) ? parsed.books : [],
        categories: Array.isArray(parsed?.categories) ? parsed.categories : [],
      };
    } catch {
      return { books: [], categories: [] };
    }
  }

  #saveTombstones(tombstones) {
    this.storage.setItem(STORAGE_KEYS.TOMBSTONES, JSON.stringify(tombstones));
  }
}
