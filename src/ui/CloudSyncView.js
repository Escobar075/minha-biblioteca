import { CLOUD_PROVIDERS } from "../repositories/CloudSyncRepository.js";

/**
 * Componente de interface para monitorar e controlar a sincronização granular na nuvem,
 * armazenamento local IndexedDB e fila offline:
 * - Quando logado via Conta Supabase Auth (RLS), sincroniza automaticamente por registro.
 * - Também permite configurar provedores alternativos (Firebase Realtime DB ou Google Drive).
 */
export class CloudSyncView {
  constructor(
    elements,
    {
      cloudRepository,
      localRepository = null,
      authService,
      modalManager,
      onOpenAuthModal,
      onRemoteSnapshotApplied,
    }
  ) {
    this.elements = elements;
    this.cloud = cloudRepository;
    this.local = localRepository;
    this.auth = authService;
    this.modal = modalManager;
    this.onOpenAuthModal = onOpenAuthModal;
    this.onRemoteSnapshotApplied = onRemoteSnapshotApplied;
  }

  init() {
    if (this.elements.statusButton) {
      this.elements.statusButton.addEventListener("click", () => this.openModal());
    }
    this.cloud.onStatusChange((status) => this.#renderSidebarStatus(status));
  }

  async syncOnStartup() {
    if (!this.cloud.isConfigured() || !navigator.onLine) {
      return;
    }

    try {
      const result = await this.cloud.syncNow({ interactive: false });
      if ((result.action === "pulled" || result.action === "merged") && result.snapshot) {
        this.onRemoteSnapshotApplied(result.snapshot);
        this.modal.showToast("Acervo sincronizado com a nuvem.");
      }
    } catch {
      // Falha silenciosa na inicialização preserva experiência offline
    }
  }

  openModal() {
    const content = this.#buildModalContent();
    this.modal.openCustom({
      title: "Sincronização na Nuvem & Armazenamento PWA",
      content,
    });
  }

  #renderSidebarStatus(status) {
    if (this.elements.statusText) {
      this.elements.statusText.textContent = status.message;
    }
    if (this.elements.statusDot) {
      this.elements.statusDot.className = `sync-dot sync-dot--${status.status}`;
    }
  }

  #buildModalContent() {
    const config = this.cloud.getConfig();
    const status = this.cloud.getStatus();
    const isUsingAuth = this.cloud.isUsingSupabaseAuth();

    const wrapper = document.createElement("div");
    wrapper.className = "form-stack";

    // Card de Status + Armazenamento IndexedDB + Ações Granulares
    const statusBox = document.createElement("div");
    statusBox.className = "form-subsection";

    const statusLine = document.createElement("div");
    statusLine.className = "sync-status-row";

    const dot = document.createElement("span");
    dot.className = `sync-dot sync-dot--${status.status}`;

    const info = document.createElement("div");
    const headline = document.createElement("strong");
    headline.textContent = status.message;
    const sub = document.createElement("div");
    sub.className = "book-card__meta";
    sub.textContent = status.lastSyncedAt
      ? `Último merge granular: ${new Date(status.lastSyncedAt).toLocaleString("pt-BR")}`
      : "Alterações offline em livros diferentes são mescladas por ID sem perda de dados.";
    info.append(headline, sub);

    if (this.local?.getStorageInfo) {
      const storageInfo = this.local.getStorageInfo();
      const kb = (storageInfo.estimatedBytes / 1024).toFixed(1);
      const storageMeta = document.createElement("div");
      storageMeta.className = "book-card__meta";
      storageMeta.textContent = `Cache local (${storageInfo.engine}): ${kb} KB (${
        storageInfo.bookCount
      } livros) • Fila de envio: ${
        status.hasPendingChanges ? "alterações pendentes" : "sincronizada"
      }`;
      info.appendChild(storageMeta);
    }

    statusLine.append(dot, info);
    statusBox.appendChild(statusLine);

    if (this.cloud.isConfigured()) {
      const actionBar = document.createElement("div");
      actionBar.className = "sync-action-bar";

      const syncBtn = this.#createBtn("Sincronizar (Merge)", "btn btn--primary btn--sm", async () => {
        await this.#runAsync(syncBtn, "Mesclando...", async () => {
          const result = await this.cloud.syncNow({ interactive: true });
          if ((result.action === "pulled" || result.action === "merged") && result.snapshot) {
            this.onRemoteSnapshotApplied(result.snapshot);
            this.modal.showToast("Acervo mesclado com sucesso!");
          } else if (result.action === "pushed") {
            this.modal.showToast("Alterações locais enviadas para a nuvem!");
          } else {
            this.modal.showToast("Acervo já atualizado.");
          }
          this.openModal();
        });
      });

      const pushBtn = this.#createBtn("Enviar local → nuvem", "btn btn--secondary btn--sm", async () => {
        await this.#runAsync(pushBtn, "Enviando...", async () => {
          await this.cloud.forcePush({ interactive: true });
          this.modal.showToast("Dados enviados para a nuvem.");
          this.openModal();
        });
      });

      const pullBtn = this.#createBtn("Substituir local pela nuvem", "btn btn--ghost btn--sm", async () => {
        await this.#runAsync(pullBtn, "Baixando...", async () => {
          const res = await this.cloud.forcePull({ interactive: true });
          if (res.snapshot) {
            this.onRemoteSnapshotApplied(res.snapshot);
            this.modal.showToast("Acervo restaurado da nuvem.");
          } else {
            this.modal.showToast("Nenhum dado remoto encontrado.");
          }
          this.openModal();
        });
      });

      actionBar.append(syncBtn, pushBtn, pullBtn);
      statusBox.appendChild(actionBar);
    }

    wrapper.appendChild(statusBox);

    // Atalho recomendado: Conta Supabase Auth (RLS)
    const authBox = document.createElement("div");
    authBox.className = "form-subsection";
    const authTitle = document.createElement("div");
    authTitle.className = "form-subsection__title";
    authTitle.textContent = "Recomendado: Conta Pessoal com RLS (Supabase Auth)";
    const authDesc = document.createElement("p");
    authDesc.className = "lookup-feedback";
    authDesc.textContent = isUsingAuth
      ? `Sincronização ativa na sua conta (${this.auth.getUser()?.email}). Seus livros são isolados por auth.uid() = user_id e suportam upload de capas e estante pública.`
      : "Entre com e-mail, Magic Link ou Google para sincronizar com segurança multiusuário, upload de capas e perfil compartilhável.";

    const openAuthBtn = this.#createBtn(
      isUsingAuth ? "Gerenciar minha conta" : "Entrar / Criar conta",
      isUsingAuth ? "btn btn--secondary btn--sm" : "btn btn--primary btn--sm",
      () => this.onOpenAuthModal()
    );
    authBox.append(authTitle, authDesc, openAuthBtn);
    wrapper.appendChild(authBox);

    // Provedores alternativos (Firebase / Google Drive) quando não logado no Supabase Auth
    if (!isUsingAuth) {
      const form = document.createElement("form");
      form.className = "form-stack";

      const providerField = document.createElement("div");
      providerField.className = "form-field";
      const providerLabel = document.createElement("label");
      providerLabel.className = "form-label";
      providerLabel.htmlFor = "cloud-provider-select";
      providerLabel.textContent = "Ou conectar provedor alternativo (sem conta Supabase)";

      const providerSelect = document.createElement("select");
      providerSelect.id = "cloud-provider-select";
      providerSelect.name = "provider";
      providerSelect.className = "input";

      for (const [val, labelText] of [
        [CLOUD_PROVIDERS.NONE, "Somente local (IndexedDB)"],
        [CLOUD_PROVIDERS.FIREBASE, "Firebase Realtime Database (REST API)"],
        [CLOUD_PROVIDERS.GOOGLE_DRIVE, "Google Drive (appDataFolder)"],
      ]) {
        const opt = document.createElement("option");
        opt.value = val;
        opt.textContent = labelText;
        opt.selected = config.provider === val;
        providerSelect.appendChild(opt);
      }
      providerField.append(providerLabel, providerSelect);

      const dynamicContainer = document.createElement("div");
      dynamicContainer.className = "form-stack";

      const renderFields = () => {
        dynamicContainer.replaceChildren();
        const selected = providerSelect.value;
        if (selected === CLOUD_PROVIDERS.FIREBASE) {
          dynamicContainer.append(
            this.#createInput(
              "URL do Realtime Database *",
              "databaseUrl",
              "url",
              config.databaseUrl || "",
              "https://seu-app-default-rtdb.firebaseio.com",
              true
            ),
            this.#createInput(
              "Caminho do nó *",
              "syncPath",
              "text",
              config.syncPath || "minha-biblioteca/pessoal",
              "minha-biblioteca/pessoal",
              true
            ),
            this.#createInput(
              "Token de autenticação (opcional)",
              "authToken",
              "password",
              config.authToken || "",
              "",
              false
            )
          );
        } else if (selected === CLOUD_PROVIDERS.GOOGLE_DRIVE) {
          dynamicContainer.append(
            this.#createInput(
              "Google OAuth Client ID *",
              "clientId",
              "text",
              config.clientId || "",
              "123456789-xxxx.apps.googleusercontent.com",
              true
            )
          );
        }
      };

      providerSelect.addEventListener("change", renderFields);
      renderFields();

      const actions = document.createElement("div");
      actions.className = "form-actions";
      const closeBtn = this.#createBtn("Fechar", "btn btn--ghost", () => this.modal.close());
      const saveBtn = document.createElement("button");
      saveBtn.type = "submit";
      saveBtn.className = "btn btn--secondary";
      saveBtn.textContent = "Salvar provedor alternativo";
      actions.append(closeBtn, saveBtn);

      form.append(providerField, dynamicContainer, actions);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const fd = new FormData(form);
        await this.#runAsync(saveBtn, "Conectando...", async () => {
          const res = await this.cloud.configure({
            provider: fd.get("provider"),
            autoSync: true,
            databaseUrl: fd.get("databaseUrl") || "",
            syncPath: fd.get("syncPath") || "",
            authToken: fd.get("authToken") || "",
            clientId: fd.get("clientId") || "",
          });
          if (!res.connected) {
            this.modal.showToast("Modo somente local ativado.");
            this.modal.close();
            return;
          }
          const syncRes = await this.cloud.syncNow({ interactive: true });
          if (syncRes.snapshot) {
            this.onRemoteSnapshotApplied(syncRes.snapshot);
          }
          this.modal.showToast(`Conectado a ${res.providerName}!`);
          this.openModal();
        });
      });

      wrapper.appendChild(form);
    }

    return wrapper;
  }

  #createInput(labelText, name, type, value, placeholder, required) {
    const field = document.createElement("div");
    field.className = "form-field";
    const label = document.createElement("label");
    label.className = "form-label";
    label.htmlFor = `cloud-field-${name}`;
    label.textContent = labelText;
    const input = document.createElement("input");
    input.id = `cloud-field-${name}`;
    input.name = name;
    input.type = type;
    input.className = "input";
    input.value = value;
    input.placeholder = placeholder;
    input.required = required;
    field.append(label, input);
    return field;
  }

  #createBtn(label, className, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }

  async #runAsync(button, loadingText, fn) {
    const originalText = button.textContent;
    button.disabled = true;
    button.textContent = loadingText;
    try {
      await fn();
    } catch (error) {
      this.modal.showToast(error.message || "Erro na sincronização.", "error");
    } finally {
      button.disabled = false;
      button.textContent = originalText;
    }
  }
}
