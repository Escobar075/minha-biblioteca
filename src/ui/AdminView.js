import { SupabaseRepository } from "../repositories/SupabaseRepository.js";

/**
 * Painel de Configuração Administrativo controlado 100% pelo banco de dados
 * (`public.library_profiles.is_admin = true` protegido por trigger no Postgres),
 * sem expor nenhum e-mail pessoal no código-fonte público.
 */
export class AdminView {
  constructor(elements, deps) {
    this.elements = elements;
    this.auth = deps.authService;
    this.cloud = deps.cloudRepository;
    this.local = deps.localRepository;
    this.modal = deps.modalManager;
    this.onRemoteSnapshotApplied = deps.onRemoteSnapshotApplied;
    this.onSignedOut = deps.onSignedOut || null;
  }

  init() {
    if (this.elements.adminButton) {
      this.elements.adminButton.addEventListener("click", () => this.openAdminModal());
    }

    this.auth.onAuthStateChange(({ isAdmin }) => {
      if (this.elements.adminButton) {
        this.elements.adminButton.hidden = !isAdmin;
      }
    });
  }

  async openAdminModal(initialTab = "supabase") {
    if (!this.auth.isAuthenticated()) {
      this.modal.showToast("Acesso restrito ao administrador do sistema.", "error");
      return;
    }

    try {
      await this.auth.verifyAdminSession();
    } catch (error) {
      this.modal.showToast(
        error.message || "Não foi possível validar sua sessão administrativa.",
        "error"
      );
      return;
    }

    const content = this.#buildAdminPanel(initialTab);
    this.modal.openCustom({
      title: "Configuração Admin • Banco de Dados (RLS)",
      content,
    });
  }

  #buildAdminPanel(initialTab) {
    const wrapper = document.createElement("div");
    wrapper.className = "form-stack";

    const badgeRow = document.createElement("div");
    badgeRow.className = "admin-banner";
    const badge = document.createElement("span");
    badge.className = "badge badge--read";
    badge.textContent = "Admin verificado (is_admin = true)";
    const badgeDesc = document.createElement("span");
    badgeDesc.className = "book-card__meta";
    badgeDesc.textContent = `Sessão: ${this.auth.getUser()?.email}`;
    badgeRow.append(badge, badgeDesc);
    wrapper.appendChild(badgeRow);

    const tabsBar = document.createElement("div");
    tabsBar.className = "auth-tabs";
    tabsBar.setAttribute("role", "tablist");

    const tabDefs = [
      ["supabase", "Supabase & Config.js"],
      ["sql", "Banco SQL & RLS"],
      ["pwa", "PWA & Segurança"],
    ];

    const panel = document.createElement("div");
    panel.className = "form-stack";

    const buttons = new Map();
    const renderTab = (tabId) => {
      for (const [id, btn] of buttons.entries()) {
        const active = id === tabId;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      }
      panel.replaceChildren(this.#buildTabContent(tabId, () => renderTab(tabId)));
    };

    for (const [id, label] of tabDefs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "auth-tabs__btn";
      btn.setAttribute("role", "tab");
      btn.textContent = label;
      btn.addEventListener("click", () => renderTab(id));
      buttons.set(id, btn);
      tabsBar.appendChild(btn);
    }

    wrapper.append(tabsBar, panel);
    renderTab(initialTab);
    return wrapper;
  }

  #buildTabContent(tabId, refreshTab) {
    if (tabId === "sql") {
      return this.#buildSqlTab();
    }
    if (tabId === "pwa") {
      return this.#buildPwaDiagnosticsTab(refreshTab);
    }
    return this.#buildSupabaseConfigTab(refreshTab);
  }

  #buildSupabaseConfigTab(refreshTab) {
    const container = document.createElement("div");
    container.className = "form-stack";

    const cfg = this.auth.getConfig();
    const form = document.createElement("form");
    form.className = "form-stack";

    const intro = document.createElement("p");
    intro.className = "lookup-feedback";
    intro.textContent =
      "Configure a URL base e a chave pública (anon key) do Supabase. Nenhum e-mail pessoal fica exposto em src/config.js: o acesso admin é controlado pela coluna is_admin no banco de dados.";

    const anonKeyField = this.#createSecretField(
      "Chave Pública (anon key) *",
      "anonKey",
      cfg.anonKey || "",
      "eyJhbGciOi...",
      true
    );

    form.append(
      intro,
      this.#createField(
        "URL Base do Projeto Supabase *",
        "projectUrl",
        "url",
        cfg.projectUrl || "",
        "https://seu-projeto.supabase.co",
        true
      ),
      anonKeyField
    );

    const btnRow = document.createElement("div");
    btnRow.className = "sync-action-bar";

    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "btn btn--primary btn--sm";
    saveBtn.textContent = "Salvar nesta sessão";
    btnRow.appendChild(saveBtn);

    if (this.auth.hasDefaultConfig()) {
      const resetBtn = this.#createBtn(
        "Restaurar padrão do src/config.js",
        "btn btn--ghost btn--sm",
        () => {
          this.auth.resetConfigToDefault();
          this.modal.showToast("Configuração restaurada para src/config.js.");
          refreshTab();
        }
      );
      btnRow.appendChild(resetBtn);
    }

    form.appendChild(btnRow);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const fd = new FormData(form);
      try {
        this.auth.configureProject({
          projectUrl: fd.get("projectUrl"),
          anonKey: fd.get("anonKey"),
        });
        this.modal.showToast("Configuração Supabase atualizada!");
        refreshTab();
      } catch (error) {
        this.modal.showToast(error.message, "error");
      }
    });

    container.appendChild(form);

    // Gerador pronto de src/config.js (sem e-mail pessoal!)
    const snippetBox = document.createElement("div");
    snippetBox.className = "form-subsection";
    const snippetTitle = document.createElement("div");
    snippetTitle.className = "form-subsection__title";
    snippetTitle.textContent = "Código pronto para src/config.js (Sem e-mail exposto)";

    let showPlainSnippet = false;
    const pre = document.createElement("pre");
    pre.className = "sql-hint__code";
    pre.textContent = this.#buildConfigSnippet(cfg, { maskKey: true });

    const snippetActions = document.createElement("div");
    snippetActions.className = "sync-action-bar";

    const copyConfigBtn = this.#createBtn(
      "Copiar src/config.js completo",
      "btn btn--secondary btn--sm",
      async () => {
        const realSnippet = this.#buildConfigSnippet(cfg, { maskKey: false });
        await this.#copyText(realSnippet, "Código de src/config.js copiado!");
      }
    );

    const toggleSnippetBtn = this.#createBtn(
      "Mostrar chave no código",
      "btn btn--ghost btn--sm",
      () => {
        showPlainSnippet = !showPlainSnippet;
        pre.textContent = this.#buildConfigSnippet(cfg, { maskKey: !showPlainSnippet });
        toggleSnippetBtn.textContent = showPlainSnippet
          ? "Ocultar chave no código"
          : "Mostrar chave no código";
      }
    );

    snippetActions.append(copyConfigBtn, toggleSnippetBtn);
    snippetBox.append(snippetTitle, pre, snippetActions);
    container.appendChild(snippetBox);

    // URLs exatas para Supabase Auth e Google OAuth
    const urlsBox = document.createElement("div");
    urlsBox.className = "form-subsection";
    const urlsTitle = document.createElement("div");
    urlsTitle.className = "form-subsection__title";
    urlsTitle.textContent = "URLs de Redirecionamento (Supabase & Google Cloud)";

    const currentSiteUrl = `${window.location.origin}${window.location.pathname}`;
    const callbackUrl = cfg.projectUrl
      ? `${cfg.projectUrl}/auth/v1/callback`
      : "https://SEU-PROJETO.supabase.co/auth/v1/callback";

    const urlList = document.createElement("div");
    urlList.className = "form-stack";
    urlList.style.gap = "0.5rem";

    urlList.append(
      this.#createCopyLine("Site URL / Redirect URL (Supabase):", currentSiteUrl),
      this.#createCopyLine("Callback URI (Google Cloud OAuth):", callbackUrl)
    );

    urlsBox.append(urlsTitle, urlList);
    container.appendChild(urlsBox);

    return container;
  }

  #buildSqlTab() {
    const container = document.createElement("div");
    container.className = "form-stack";

    const desc = document.createElement("p");
    desc.className = "lookup-feedback";
    desc.textContent =
      "Script SQL v3.2: cria a coluna is_admin protegida por trigger (ninguém consegue alterá-la via API), a função RPC check_is_admin(), limites de tamanho RLS e trava de 2 MB no bucket book-covers.";

    const copyBtn = this.#createBtn(
      "Copiar SQL completo",
      "btn btn--primary btn--sm",
      async () => {
        await this.#copyText(
          SupabaseRepository.SQL_SETUP,
          "Script SQL v3.2 copiado para a área de transferência!"
        );
      }
    );

    const pre = document.createElement("pre");
    pre.className = "sql-hint__code";
    pre.style.maxHeight = "300px";
    pre.textContent = SupabaseRepository.SQL_SETUP;

    container.append(desc, copyBtn, pre);
    return container;
  }

  #buildPwaDiagnosticsTab(refreshTab) {
    const container = document.createElement("div");
    container.className = "form-stack";

    const storageInfo = this.local?.getStorageInfo
      ? this.local.getStorageInfo()
      : { engine: "localStorage", bookCount: 0, categoryCount: 0, estimatedBytes: 0 };
    const syncStatus = this.cloud.getStatus();
    const tombstones = this.cloud.getTombstones();
    const captchaInfo = this.auth.getCaptchaConfig();

    const metricsGrid = document.createElement("div");
    metricsGrid.className = "details-grid";

    metricsGrid.append(
      this.#createMetricItem("Motor local", storageInfo.engine),
      this.#createMetricItem(
        "Uso estimado do acervo",
        this.#formatBytes(storageInfo.estimatedBytes)
      ),
      this.#createMetricItem(
        "Registros locais",
        `${storageInfo.bookCount} livros • ${storageInfo.categoryCount} estantes`
      ),
      this.#createMetricItem(
        "Fila offline / Tombstones",
        `${syncStatus.hasPendingChanges ? "Pendente de envio" : "Em dia"} (${
          tombstones.books.length + tombstones.categories.length
        } exclusões)`
      ),
      this.#createMetricItem(
        "Proteção anti-bot (CAPTCHA)",
        captchaInfo.enabled
          ? `Ativo (${captchaInfo.provider})`
          : "Configure em Authentication → Attack Protection no Supabase"
      ),
      this.#createMetricItem(
        "Proteção de sessão",
        `Auto-logout 30 min • ${
          this.auth.isSessionStorageMode() ? "Volátil (sessionStorage)" : "Persistente (localStorage)"
        }`
      )
    );

    container.appendChild(metricsGrid);

    const sessionBox = document.createElement("div");
    sessionBox.className = "form-subsection";
    const sessionTitle = document.createElement("div");
    sessionTitle.className = "form-subsection__title";
    sessionTitle.textContent = "Segurança da Sessão Neste Navegador";

    const sessionLabel = document.createElement("label");
    sessionLabel.className = "checkbox-field";
    const sessionCheck = document.createElement("input");
    sessionCheck.type = "checkbox";
    sessionCheck.checked = this.auth.isSessionStorageMode();
    sessionCheck.addEventListener("change", () => {
      this.auth.setSessionStorageMode(sessionCheck.checked);
      this.modal.showToast(
        sessionCheck.checked
          ? "Modo volátil ativado: a sessão será encerrada ao fechar a aba."
          : "Modo persistente ativado."
      );
      refreshTab();
    });
    const sessionSpan = document.createElement("span");
    sessionSpan.textContent =
      "Encerrar sessão automaticamente ao fechar a aba/navegador (usar sessionStorage)";
    sessionLabel.append(sessionCheck, sessionSpan);

    const globalSignOutBtn = this.#createBtn(
      "Sair de todos os dispositivos (Logout Global)",
      "btn btn--danger btn--sm",
      async () => {
        await this.#runAsync(globalSignOutBtn, "Revogando sessões...", async () => {
          await this.auth.signOutGlobal();
          if (typeof this.onSignedOut === "function") {
            this.onSignedOut();
          }
          this.modal.close();
          this.modal.showToast("Todas as sessões foram revogadas com sucesso.");
        });
      }
    );

    sessionBox.append(sessionTitle, sessionLabel, globalSignOutBtn);
    container.appendChild(sessionBox);

    const actionsBox = document.createElement("div");
    actionsBox.className = "form-subsection";
    const actionsTitle = document.createElement("div");
    actionsTitle.className = "form-subsection__title";
    actionsTitle.textContent = "Manutenção & Sincronização";

    const actionRow = document.createElement("div");
    actionRow.className = "sync-action-bar";

    const syncNowBtn = this.#createBtn(
      "Executar Merge Granular",
      "btn btn--primary btn--sm",
      async () => {
        await this.#runAsync(syncNowBtn, "Sincronizando...", async () => {
          const result = await this.cloud.syncNow({ interactive: true });
          if ((result.action === "pulled" || result.action === "merged") && result.snapshot) {
            this.onRemoteSnapshotApplied(result.snapshot);
          }
          this.modal.showToast("Sincronização concluída!");
          refreshTab();
        });
      }
    );

    const swUpdateBtn = this.#createBtn(
      "Verificar atualização PWA",
      "btn btn--secondary btn--sm",
      async () => {
        if (!("serviceWorker" in navigator)) {
          this.modal.showToast("Service Worker não suportado neste navegador.", "error");
          return;
        }
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (!reg) {
            this.modal.showToast("Nenhum Service Worker ativo nesta origem.");
            return;
          }
          await reg.update();
          this.modal.showToast("Verificação de cache PWA concluída!");
        } catch (error) {
          this.modal.showToast(error.message || "Falha ao atualizar Service Worker.", "error");
        }
      }
    );

    actionRow.append(syncNowBtn, swUpdateBtn);
    actionsBox.append(actionsTitle, actionRow);
    container.appendChild(actionsBox);

    return container;
  }

  #buildConfigSnippet(cfg, { maskKey = true } = {}) {
    const safeUrl = JSON.stringify(cfg.projectUrl || "");
    const rawKey = cfg.anonKey || "";
    const displayedKey =
      maskKey && rawKey.length > 10
        ? `${rawKey.slice(0, 6)}...${rawKey.slice(-4)}`
        : rawKey;
    const safeKey = JSON.stringify(displayedKey);
    const captchaCfg = this.auth.getCaptchaConfig();
    const safeSiteKey = JSON.stringify(captchaCfg.siteKey || "");
    const safeProvider = JSON.stringify(captchaCfg.provider || "turnstile");

    return `export const SUPABASE_PUBLIC_CONFIG = Object.freeze({
  projectUrl: ${safeUrl},
  anonKey: ${safeKey},
  captchaSiteKey: ${safeSiteKey},
  captchaProvider: ${safeProvider},
});`;
  }

  #createSecretField(labelText, name, value, placeholder = "", required = false) {
    const field = document.createElement("div");
    field.className = "form-field";
    const label = document.createElement("label");
    label.className = "form-label";
    label.htmlFor = `admin-field-${name}`;
    label.textContent = labelText;

    const row = document.createElement("div");
    row.className = "lookup-bar";

    const input = document.createElement("input");
    input.id = `admin-field-${name}`;
    input.name = name;
    input.type = "password";
    input.className = "input";
    input.value = value;
    input.placeholder = placeholder;
    input.required = required;

    const toggleBtn = this.#createBtn("Mostrar", "btn btn--ghost btn--sm", () => {
      const hidden = input.type === "password";
      input.type = hidden ? "text" : "password";
      toggleBtn.textContent = hidden ? "Ocultar" : "Mostrar";
    });

    row.append(input, toggleBtn);
    field.append(label, row);
    return field;
  }

  #createCopyLine(labelText, urlValue) {
    const row = document.createElement("div");
    row.className = "lookup-bar";
    row.style.alignItems = "center";

    const textWrap = document.createElement("div");
    textWrap.style.flex = "1";
    textWrap.style.minWidth = "0";

    const lbl = document.createElement("div");
    lbl.className = "details-item__label";
    lbl.textContent = labelText;

    const val = document.createElement("div");
    val.className = "book-card__meta";
    val.style.wordBreak = "break-all";
    val.textContent = urlValue;

    textWrap.append(lbl, val);

    const copyBtn = this.#createBtn("Copiar", "btn btn--ghost btn--sm", async () => {
      await this.#copyText(urlValue, "URL copiada!");
    });

    row.append(textWrap, copyBtn);
    return row;
  }

  #createMetricItem(labelText, valueText) {
    const item = document.createElement("div");
    const label = document.createElement("div");
    label.className = "details-item__label";
    label.textContent = labelText;
    const value = document.createElement("div");
    value.className = "details-item__value";
    value.textContent = valueText;
    item.append(label, value);
    return item;
  }

  #createField(labelText, name, type, value, placeholder = "", required = false) {
    const field = document.createElement("div");
    field.className = "form-field";
    const label = document.createElement("label");
    label.className = "form-label";
    label.htmlFor = `admin-field-${name}`;
    label.textContent = labelText;
    const input = document.createElement("input");
    input.id = `admin-field-${name}`;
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

  async #copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      this.modal.showToast(successMsg);
    } catch {
      this.modal.showToast("Não foi possível copiar automaticamente.", "error");
    }
  }

  #formatBytes(bytes) {
    const num = Number(bytes || 0);
    if (num < 1024) return `${num} B`;
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
    return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  }

  async #runAsync(button, loadingText, fn) {
    const original = button.textContent;
    button.disabled = true;
    button.textContent = loadingText;
    try {
      await fn();
    } catch (error) {
      this.modal.showToast(error.message || "Não foi possível completar a operação.", "error");
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  }
}
