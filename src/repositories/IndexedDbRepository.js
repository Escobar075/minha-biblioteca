import { DEFAULT_ANNUAL_GOAL, STORAGE_KEYS } from "../domain/constants.js";
import { StorageRepository } from "./StorageRepository.js";

const DB_NAME = "minha_biblioteca_db_v1";
const DB_VERSION = 1;
const STORE_NAME = "kv_store";

/**
 * Repositório local de alta capacidade baseado em IndexedDB nativo, com cache
 * write-through em memória para preservar 100% da interface síncrona do
 * StorageRepository (DIP — LibraryService e CloudSyncRepository permanecem intactos).
 *
 * Recursos:
 * - Suporta milhares de livros e históricos extensos sem o limite de ~5 MB do localStorage.
 * - Migra automaticamente dados existentes do localStorage na primeira inicialização.
 * - Faz fallback automático para StorageRepository caso o navegador bloqueie IndexedDB.
 */
export class IndexedDbRepository {
  /**
   * @param {{
   *   idbFactory?: IDBFactory | null,
   *   fallbackStorage?: Storage,
   *   dbName?: string
   * }} [options]
   */
  constructor(options = {}) {
    this.idbFactory =
      options.idbFactory !== undefined
        ? options.idbFactory
        : typeof window !== "undefined"
          ? window.indexedDB
          : null;
    this.dbName = options.dbName || DB_NAME;
    this.fallback = new StorageRepository(options.fallbackStorage);

    this.db = null;
    this.usingIndexedDb = false;
    this.pendingWrites = Promise.resolve();

    this.cache = {
      books: [],
      categories: [],
      settings: {
        annualGoal: DEFAULT_ANNUAL_GOAL,
        theme: null,
      },
    };
  }

  /**
   * Abre o banco IndexedDB, hidrata o cache em memória e migra dados legados
   * do localStorage caso o IndexedDB ainda esteja vazio.
   */
  async init() {
    if (!this.idbFactory) {
      this.#hydrateFromFallback();
      return this;
    }

    try {
      this.db = await this.#openDatabase();
      this.usingIndexedDb = true;

      const [books, categories, settings] = await Promise.all([
        this.#idbGet(STORAGE_KEYS.BOOKS),
        this.#idbGet(STORAGE_KEYS.CATEGORIES),
        this.#idbGet(STORAGE_KEYS.SETTINGS),
      ]);

      const hasIdbData =
        (Array.isArray(books) && books.length > 0) ||
        (Array.isArray(categories) && categories.length > 0) ||
        Boolean(settings);

      if (hasIdbData) {
        this.cache.books = Array.isArray(books) ? books : [];
        this.cache.categories = Array.isArray(categories) ? categories : [];
        this.cache.settings = {
          annualGoal: DEFAULT_ANNUAL_GOAL,
          theme: null,
          ...(settings && typeof settings === "object" ? settings : {}),
        };
      } else {
        // Migração transparente única a partir do localStorage
        this.#hydrateFromFallback();
        const hasLegacyData =
          this.cache.books.length > 0 ||
          this.cache.categories.length > 0 ||
          this.cache.settings.theme !== null ||
          this.cache.settings.annualGoal !== DEFAULT_ANNUAL_GOAL;

        if (hasLegacyData) {
          await Promise.all([
            this.#idbSet(STORAGE_KEYS.BOOKS, this.cache.books),
            this.#idbSet(STORAGE_KEYS.CATEGORIES, this.cache.categories),
            this.#idbSet(STORAGE_KEYS.SETTINGS, this.cache.settings),
          ]);
        }
      }
    } catch {
      this.usingIndexedDb = false;
      this.#hydrateFromFallback();
    }

    return this;
  }

  /**
   * Aguarda a conclusão de todas as gravações assíncronas pendentes no IndexedDB.
   */
  flush() {
    return this.pendingWrites;
  }

  getStorageInfo() {
    const serializedSize = JSON.stringify({
      books: this.cache.books,
      categories: this.cache.categories,
      settings: this.cache.settings,
    }).length;

    return {
      engine: this.usingIndexedDb ? "IndexedDB" : "localStorage",
      bookCount: this.cache.books.length,
      categoryCount: this.cache.categories.length,
      estimatedBytes: serializedSize,
    };
  }

  /* ------------------------------------------------------------------------
     Contrato síncrono idêntico ao StorageRepository (DIP)
     ------------------------------------------------------------------------ */

  loadBooks() {
    return structuredClone(this.cache.books);
  }

  saveBooks(books) {
    const copy = Array.isArray(books) ? structuredClone(books) : [];
    this.cache.books = copy;
    this.#persistKey(STORAGE_KEYS.BOOKS, copy);
  }

  loadCategories() {
    return structuredClone(this.cache.categories);
  }

  saveCategories(categories) {
    const copy = Array.isArray(categories) ? structuredClone(categories) : [];
    this.cache.categories = copy;
    this.#persistKey(STORAGE_KEYS.CATEGORIES, copy);
  }

  loadSettings() {
    return {
      annualGoal: DEFAULT_ANNUAL_GOAL,
      theme: null,
      ...structuredClone(this.cache.settings),
    };
  }

  saveSettings(settings) {
    const next = {
      annualGoal: DEFAULT_ANNUAL_GOAL,
      theme: null,
      ...(settings && typeof settings === "object" ? structuredClone(settings) : {}),
    };
    this.cache.settings = next;
    this.#persistKey(STORAGE_KEYS.SETTINGS, next);
  }

  exportSnapshot() {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 2,
      settings: this.loadSettings(),
      categories: this.loadCategories(),
      books: this.loadBooks(),
    };
    return JSON.stringify(payload, null, 2);
  }

  parseSnapshot(rawJson) {
    return this.fallback.parseSnapshot(rawJson);
  }

  /* ------------------------------------------------------------------------
     Auxiliares Internos
     ------------------------------------------------------------------------ */

  #hydrateFromFallback() {
    this.cache.books = this.fallback.loadBooks();
    this.cache.categories = this.fallback.loadCategories();
    this.cache.settings = this.fallback.loadSettings();
  }

  #persistKey(key, value) {
    if (!this.usingIndexedDb || !this.db) {
      if (key === STORAGE_KEYS.BOOKS) this.fallback.saveBooks(value);
      else if (key === STORAGE_KEYS.CATEGORIES) this.fallback.saveCategories(value);
      else if (key === STORAGE_KEYS.SETTINGS) this.fallback.saveSettings(value);
      return;
    }

    this.pendingWrites = this.pendingWrites
      .then(() => this.#idbSet(key, value))
      .catch(() => {
        // Fallback de emergência em caso de falha na transação IDB
        if (key === STORAGE_KEYS.BOOKS) this.fallback.saveBooks(value);
        else if (key === STORAGE_KEYS.CATEGORIES) this.fallback.saveCategories(value);
        else if (key === STORAGE_KEYS.SETTINGS) this.fallback.saveSettings(value);
      });
  }

  #openDatabase() {
    return new Promise((resolve, reject) => {
      const request = this.idbFactory.open(this.dbName, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };

      request.onsuccess = (event) => resolve(event.target.result);
      request.onerror = () => reject(request.error || new Error("Falha ao abrir IndexedDB."));
    });
  }

  #idbGet(key) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  #idbSet(key, value) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }
}
