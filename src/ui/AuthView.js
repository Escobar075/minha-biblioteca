import { SupabaseRepository } from "../repositories/SupabaseRepository.js";
import { normalizeSlug } from "../utils/validators.js";

/**
 * Interface de Autenticação (Supabase Auth), gerenciamento de perfil,
 * migração transparente do Modo Convidado e configuração da Estante Pública.
 */
export class AuthView {
  constructor(elements, deps) {
    this.elements = elements;
    this.auth = deps.authService;
    this.cloud = deps.cloudRepository;
    this.local = deps.localRepository || null;
    this.library = deps.libraryService;
    this.share = deps.shareService;
    this.siteConfig = deps.siteConfigService || null;
    this.modal = deps.modalManager;
    this.onOpenAdminModal = deps.onOpenAdminModal || null;
    this.onAuthenticatedSync = deps.onAuthenticatedSync;
    this.onSignedOut = deps.onSignedOut;
  }

  init() {
    if (this.elements.accountCard) {
      this.elements.accountCard.addEventListener("click", () => this.openAccountModal());
    }
    if (this.elements.btnShareShelf) {
      this.elements.btnShareShelf.addEventListener("click", () => this.openShareModal());
    }

    this.auth.onAuthStateChange((state) => {
      this.#renderAccountCard(state);
      if (state.event === "session-expired") {
        this.onSignedOut();
        this.modal.showToast("Sessão encerrada por inatividade (3 dias).");
      }
    });
  }

  #renderAccountCard({ user, isAuthenticated, isAdmin }) {
    if (!this.elements.accountName || !this.elements.accountSubtitle) {
      return;
    }

    if (isAuthenticated && user) {
      this.elements.accountName.textContent = user.displayName || user.email;
      this.elements.accountSubtitle.textContent = isAdmin
        ? `${user.email} • Admin`
        : `${user.email} • Conta ativa`;
      if (this.elements.accountAvatar) {
        this.elements.accountAvatar.textContent = (user.displayName || user.email || "U")
          .slice(0, 2)
          .toUpperCase();
        this.elements.accountAvatar.classList.add("is-authenticated");
      }
    } else {
      this.elements.accountName.textContent = "Modo Convidado";
      this.elements.accountSubtitle.textContent = "Entrar ou criar conta na nuvem";
      this.elements.accountName.title = "Modo Convidado";
      this.elements.accountSubtitle.title = "Entrar ou criar conta na nuvem (dados salvos apenas neste aparelho)";
      if (this.elements.accountAvatar) {
        this.elements.accountAvatar.textContent = "CV";
        this.elements.accountAvatar.classList.remove("is-authenticated");
      }
    }
  }

  /**
   * Exibe diálogo de migração transparente após o primeiro login/cadastro
   * caso existam livros ou categorias salvos localmente no Modo Convidado.
   */
  async promptGuestMigrationIfNeeded() {
    const localBooksCount = this.library.getTotalBookCount();
    const localCategoriesCount = this.library.getCategories().length;

    if (localBooksCount === 0 && localCategoriesCount === 0) {
      this.modal.close();
      try {
        await this.onAuthenticatedSync({ mergeGuestData: true });
      } catch (error) {
        this.modal.showToast(
          error.message || "Conta conectada, mas não foi possível sincronizar agora.",
          "error"
        );
      }
      return;
    }

    const content = document.createElement("div");
    content.className = "form-stack";

    const msg = document.createElement("p");
    msg.textContent = `Encontramos ${localBooksCount} ${
      localBooksCount === 1 ? "livro" : "livros"
    } e ${localCategoriesCount} ${
      localCategoriesCount === 1 ? "categoria" : "categorias"
    } salvos neste aparelho no Modo Convidado. Como deseja prosseguir?`;

    const hint = document.createElement("p");
    hint.className = "lookup-feedback";
    hint.textContent =
      "A importação utiliza merge granular por livro: nada que já esteja na sua conta será sobrescrito indevidamente.";

    const actions = document.createElement("div");
    actions.className = "form-stack";
    actions.style.gap = "0.5rem";

    const mergeBtn = this.#createBtn(
      "Importar meu acervo local para a conta (recomendado)",
      "btn btn--primary btn--full",
      async () => {
        await this.#runAsync(mergeBtn, "Importando e mesclando...", async () => {
          try {
            await this.onAuthenticatedSync({ mergeGuestData: true });
          } finally {
            this.modal.close();
          }
        });
      }
    );

    const replaceBtn = this.#createBtn(
      "Usar apenas os dados já salvos na conta",
      "btn btn--secondary btn--full",
      async () => {
        await this.#runAsync(replaceBtn, "Carregando conta...", async () => {
          try {
            await this.onAuthenticatedSync({ mergeGuestData: false });
          } finally {
            this.modal.close();
          }
        });
      }
    );

    actions.append(mergeBtn, replaceBtn);
    content.append(msg, hint, actions);

    this.modal.openCustom({
      title: "Migrar acervo local?",
      content,
    });
  }

  openAccountModal(initialTab = "login") {
    if (this.auth.isAuthenticated()) {
      this.#openSignedInProfileModal();
      return;
    }

    const content = this.#buildAuthTabsContent(initialTab);
    this.modal.openCustom({
      title: "Conta e Autenticação",
      content,
    });
  }

  /* ------------------------------------------------------------------------
     Modal: Autenticação (Entrar / Criar conta / Magic Link / Recuperar / Setup)
     ------------------------------------------------------------------------ */

  #buildAuthTabsContent(initialTab) {
    const wrapper = document.createElement("div");
    wrapper.className = "form-stack";

    const isConfigured = this.auth.isConfigured();
    const isLockedToDefault = this.auth.hasDefaultConfig();
    let activeTab = isConfigured ? initialTab : "setup";
    if (isLockedToDefault && activeTab === "setup") {
      activeTab = "login";
    }

    const tabsBar = document.createElement("div");
    tabsBar.className = "auth-tabs";
    tabsBar.setAttribute("role", "tablist");

    const allowSignups = this.siteConfig ? this.siteConfig.getConfig().allowSignups !== false : true;
    const tabDefs = [
      ["login", "Entrar"],
      ...(allowSignups ? [["signup", "Criar conta"]] : []),
      ["magic", "Link mágico"],
      ["recover", "Recuperar senha"],
    ];

    if (!isLockedToDefault) {
      tabDefs.push(["setup", "Projeto Supabase"]);
    }

    const panel = document.createElement("div");
    panel.className = "form-stack";

    const buttons = new Map();
    const renderTab = (tabId) => {
      activeTab = tabId;
      for (const [id, btn] of buttons.entries()) {
        const active = id === tabId;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      }
      panel.replaceChildren(this.#buildAuthTabPanel(tabId, () => renderTab("login")));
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
    renderTab(activeTab);
    return wrapper;
  }

  #buildAuthTabPanel(tabId, onConfiguredDone) {
    if (tabId === "setup") {
      return this.#buildSupabaseSetupPanel(onConfiguredDone);
    }

    const container = document.createElement("div");
    container.className = "form-stack";

    if (!this.auth.isConfigured()) {
      const warn = document.createElement("div");
      warn.className = "details-callout details-callout--wishlist";
      const text = document.createElement("span");
      text.textContent =
        "Conecte a URL e a anon key do seu projeto Supabase na aba 'Projeto Supabase' para habilitar login real e RLS.";
      warn.appendChild(text);
      container.appendChild(warn);
    }

    if (tabId === "login" || tabId === "signup") {
      const googleBtn = this.#createBtn(
        "Continuar com Google",
        "btn btn--secondary btn--full auth-google-btn",
        () => {
          try {
            this.auth.signInWithGoogle();
          } catch (error) {
            this.modal.showToast(error.message, "error");
          }
        }
      );
      container.appendChild(googleBtn);

      const divider = document.createElement("div");
      divider.className = "auth-divider";
      divider.textContent = "ou use seu e-mail";
      container.appendChild(divider);
    }

    const form = document.createElement("form");
    form.className = "form-stack";

    if (tabId === "signup") {
      form.appendChild(
        this.#createField("Nome de exibição", "displayName", "text", "", "Como deseja aparecer")
      );
    }

    form.appendChild(
      this.#createField("E-mail *", "email", "email", "", "voce@exemplo.com", true)
    );

    if (tabId === "login" || tabId === "signup") {
      form.appendChild(
        this.#createField(
          "Senha *",
          "password",
          "password",
          "",
          tabId === "signup" ? "Mínimo de 6 caracteres" : "Sua senha",
          true
        )
      );
    }

    const submitLabel =
      tabId === "login"
        ? "Entrar na conta"
        : tabId === "signup"
          ? "Criar conta gratuita"
          : tabId === "magic"
            ? "Enviar link mágico por e-mail"
            : "Enviar e-mail de recuperação";

    const captchaSlot = this.#mountCaptchaWidgetIfEnabled();
    if (captchaSlot) {
      form.appendChild(captchaSlot.element);
    }

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn btn--primary btn--full";
    submitBtn.textContent = submitLabel;
    form.appendChild(submitBtn);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const fd = new FormData(form);
      const email = String(fd.get("email") || "");
      const password = String(fd.get("password") || "");
      const displayName = String(fd.get("displayName") || "");
      const captchaToken = captchaSlot ? captchaSlot.getToken() : "";

      if (captchaSlot && !captchaToken) {
        this.modal.showToast("Conclua a verificação anti-bot (CAPTCHA) antes de continuar.", "error");
        return;
      }

      await this.#runAsync(submitBtn, "Aguarde...", async () => {
        try {
          if (tabId === "login") {
            await this.auth.signInWithPassword({ email, password, captchaToken });
            this.modal.showToast("Login realizado com sucesso!");
            await this.promptGuestMigrationIfNeeded();
          } else if (tabId === "signup") {
            const res = await this.auth.signUp({ email, password, displayName, captchaToken });
            if (res.requiresEmailConfirmation) {
              this.modal.showToast(
                "Conta criada! Verifique seu e-mail para confirmar o cadastro."
              );
              this.modal.close();
            } else {
              this.modal.showToast("Conta criada com sucesso!");
              await this.promptGuestMigrationIfNeeded();
            }
          } else if (tabId === "magic") {
            await this.auth.signInWithMagicLink(email, { captchaToken });
            this.modal.showToast("Link mágico enviado! Abra seu e-mail para entrar.");
            this.modal.close();
          } else if (tabId === "recover") {
            await this.auth.resetPassword(email, { captchaToken });
            this.modal.showToast("Instruções de recuperação enviadas para seu e-mail.");
            this.modal.close();
          }
        } finally {
          if (captchaSlot) {
            captchaSlot.reset();
          }
        }
      });
    });

    const guestNote = document.createElement("p");
    guestNote.className = "lookup-feedback";
    guestNote.textContent =
      "Você pode continuar usando no Modo Convidado sem conta — seus livros ficam salvos offline neste dispositivo.";

    container.append(form, guestNote);
    return container;
  }

  #buildSupabaseSetupPanel(onSaved) {
    const cfg = this.auth.getConfig();
    const form = document.createElement("form");
    form.className = "form-stack";

    const intro = document.createElement("p");
    intro.className = "lookup-feedback";
    intro.textContent =
      "Conecte seu projeto gratuito do Supabase para habilitar contas de usuário, Row Level Security (auth.uid() = user_id), merge granular por livro, upload de capas e estante pública.";

    form.append(
      intro,
      this.#createField(
        "URL do Projeto Supabase *",
        "projectUrl",
        "url",
        cfg.projectUrl || "",
        "https://seu-projeto.supabase.co",
        true
      ),
      this.#createField(
        "Chave Pública (anon key) *",
        "anonKey",
        "password",
        cfg.anonKey || "",
        "eyJhbGciOi...",
        true
      ),
      this.#createSqlBox()
    );

    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "btn btn--primary btn--full";
    saveBtn.textContent = "Salvar projeto Supabase";
    form.appendChild(saveBtn);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const fd = new FormData(form);
      try {
        this.auth.configureProject({
          projectUrl: fd.get("projectUrl"),
          anonKey: fd.get("anonKey"),
        });
        this.modal.showToast("Projeto Supabase configurado! Agora faça login ou crie sua conta.");
        if (typeof onSaved === "function") {
          onSaved();
        }
      } catch (error) {
        this.modal.showToast(error.message, "error");
      }
    });

    return form;
  }

  /* ------------------------------------------------------------------------
     Modal: Conta Conectada + Estante Compartilhável + Atalho Admin
     ------------------------------------------------------------------------ */

  #openSignedInProfileModal() {
    const user = this.auth.getUser();
    const isAdmin = this.auth.isAdmin();
    const wrapper = document.createElement("div");
    wrapper.className = "form-stack";

    const summary = document.createElement("div");
    summary.className = "form-subsection";
    const nameEl = document.createElement("strong");
    nameEl.textContent = isAdmin ? `${user.displayName} (Admin)` : user.displayName;
    const emailEl = document.createElement("div");
    emailEl.className = "book-card__meta";
    emailEl.textContent = `${user.email} • Protegido por RLS (auth.uid() = user_id)`;
    summary.append(nameEl, emailEl);

    if (this.local?.getStorageInfo) {
      const info = this.local.getStorageInfo();
      const syncStatus = this.cloud.getStatus();
      const kb = (info.estimatedBytes / 1024).toFixed(1);
      const storageEl = document.createElement("div");
      storageEl.className = "book-card__meta";
      storageEl.textContent = `Armazenamento PWA (${info.engine}): ${kb} KB • Fila offline: ${
        syncStatus.hasPendingChanges ? "alterações pendentes" : "sincronizada"
      }`;
      summary.appendChild(storageEl);
    }

    const actionRow = document.createElement("div");
    actionRow.className = "sync-action-bar";

    const syncBtn = this.#createBtn("Sincronizar agora", "btn btn--primary btn--sm", async () => {
      await this.#runAsync(syncBtn, "Sincronizando...", async () => {
        await this.onAuthenticatedSync({ mergeGuestData: true });
      });
    });

    const shareBtn = this.#createBtn(
      "Compartilhar estante / desejos",
      "btn btn--secondary btn--sm",
      () => this.openShareModal()
    );

    actionRow.append(syncBtn, shareBtn);

    if (isAdmin && typeof this.onOpenAdminModal === "function") {
      const adminBtn = this.#createBtn(
        "Configuração Admin",
        "btn btn--secondary btn--sm",
        () => this.onOpenAdminModal()
      );
      actionRow.appendChild(adminBtn);
    }

    const signOutBtn = this.#createBtn("Sair da conta", "btn btn--danger btn--sm", async () => {
      await this.auth.signOut();
      this.onSignedOut();
      this.modal.close();
      this.modal.showToast("Sessão encerrada. Modo Convidado ativo.");
    });

    const signOutAllBtn = this.#createBtn(
      "Sair de todos os dispositivos",
      "btn btn--ghost btn--sm",
      async () => {
        await this.auth.signOutGlobal();
        this.onSignedOut();
        this.modal.close();
        this.modal.showToast("Sessão encerrada em todos os dispositivos.");
      }
    );

    actionRow.append(signOutBtn, signOutAllBtn);
    summary.appendChild(actionRow);

    wrapper.append(summary);
    if (!this.auth.hasDefaultConfig() && !isAdmin) {
      wrapper.append(this.#createSqlBox());
    }

    this.modal.openCustom({
      title: "Minha Conta",
      content: wrapper,
    });
  }

  async openShareModal() {
    const wrapper = document.createElement("div");
    wrapper.className = "form-stack";

    // Seção 1: Link Instantâneo (funciona até no Modo Convidado)
    const quickSection = document.createElement("div");
    quickSection.className = "form-subsection";

    const quickTitle = document.createElement("div");
    quickTitle.className = "form-subsection__title";
    quickTitle.textContent = "Link instantâneo (funciona com ou sem login)";

    const quickHint = document.createElement("p");
    quickHint.className = "lookup-feedback";
    quickHint.textContent =
      "Gera uma URL somente leitura para enviar rapidamente sua Lista de Desejos ou Favoritos para amigos.";

    const quickRow = document.createElement("div");
    quickRow.className = "sync-action-bar";

    const canNative = this.share.canNativeShare();
    const copyWishlistQuick = this.#createBtn(
      canNative ? "Compartilhar Lista de Desejos" : "Copiar link da Lista de Desejos",
      "btn btn--secondary btn--sm",
      () => this.#shareStandaloneLink("desejos")
    );
    const copyFavoritesQuick = this.#createBtn(
      canNative ? "Compartilhar Favoritos (5★)" : "Copiar link dos Favoritos (5★)",
      "btn btn--secondary btn--sm",
      () => this.#shareStandaloneLink("favoritos")
    );

    quickRow.append(copyWishlistQuick, copyFavoritesQuick);
    quickSection.append(quickTitle, quickHint, quickRow);
    wrapper.appendChild(quickSection);

    // Seção 2: Perfil Público Permanente via Supabase (/?perfil=slug&aba=desejos)
    const publicSection = document.createElement("div");
    publicSection.className = "form-subsection";

    const publicTitle = document.createElement("div");
    publicTitle.className = "form-subsection__title";
    publicTitle.textContent = "Perfil Público Permanente (?perfil=seu-usuario)";
    publicSection.appendChild(publicTitle);

    if (!this.auth.isAuthenticated()) {
      const loginPrompt = document.createElement("p");
      loginPrompt.className = "lookup-feedback";
      loginPrompt.textContent =
        "Entre na sua conta Supabase para ativar uma URL fixa personalizada (ex.: /?perfil=miguel&aba=desejos) atualizada automaticamente.";
      const goLoginBtn = this.#createBtn("Entrar / Criar conta", "btn btn--primary btn--sm", () =>
        this.openAccountModal("login")
      );
      publicSection.append(loginPrompt, goLoginBtn);
    } else {
      const user = this.auth.getUser();
      const supabaseRepo = this.cloud.getActiveSupabaseRepository();
      let existingProfile = null;
      try {
        existingProfile = supabaseRepo ? await supabaseRepo.fetchOwnProfile() : null;
      } catch {
        existingProfile = null;
      }

      const form = document.createElement("form");
      form.className = "form-stack";

      const defaultSlug =
        existingProfile?.slug || normalizeSlug(user.displayName || user.email.split("@")[0]);

      const slugField = this.#createField(
        "Apelido da URL (slug)",
        "slug",
        "text",
        defaultSlug,
        "ex.: miguel-escobar",
        true
      );
      const nameField = this.#createField(
        "Nome exibido na estante pública",
        "displayName",
        "text",
        existingProfile?.display_name || user.displayName,
        "Seu nome",
        true
      );

      const isPublicToggle = this.#createCheckbox(
        "isPublic",
        "Ativar perfil público somente leitura",
        Boolean(existingProfile?.is_public)
      );
      const shareWishToggle = this.#createCheckbox(
        "shareWishlist",
        "Compartilhar Lista de Desejos",
        existingProfile ? Boolean(existingProfile.share_wishlist) : true
      );
      const shareFavToggle = this.#createCheckbox(
        "shareFavorites",
        "Compartilhar Favoritos (4★ e 5★)",
        existingProfile ? Boolean(existingProfile.share_favorites) : true
      );
      const shareLibToggle = this.#createCheckbox(
        "shareLibrary",
        "Compartilhar acervo completo (sem notas privadas nem empréstimos)",
        Boolean(existingProfile?.share_library)
      );

      const linksBox = document.createElement("div");
      linksBox.className = "sync-action-bar";

      const renderCopyButtons = (slugVal, active) => {
        linksBox.replaceChildren();
        if (!active || !normalizeSlug(slugVal)) return;
        const nativeCapable = this.share.canNativeShare();
        for (const [tabKey, label] of [
          ["desejos", nativeCapable ? "Enviar Desejos" : "Copiar URL Desejos"],
          ["favoritos", nativeCapable ? "Enviar Favoritos" : "Copiar URL Favoritos"],
          ["acervo", nativeCapable ? "Enviar Acervo" : "Copiar URL Acervo"],
        ]) {
          const btn = this.#createBtn(label, "btn btn--ghost btn--sm", async () => {
            try {
              const url = this.share.buildPublicProfileUrl(slugVal, tabKey);
              const res = await this.share.shareLink({
                title: `Minha Biblioteca — ${tabKey}`,
                text: `Confira minha estante pública (${tabKey}) no Minha Biblioteca:`,
                url,
              });
              if (res.method === "native") {
                this.modal.showToast("Link compartilhado!");
              } else if (res.method === "clipboard") {
                this.modal.showToast("Link público copiado!");
              } else if (res.method === "manual") {
                window.prompt("Copie o link público:", url);
              }
            } catch {
              this.modal.showToast("Não foi possível compartilhar o link.", "error");
            }
          });
          linksBox.appendChild(btn);
        }
      };

      renderCopyButtons(defaultSlug, Boolean(existingProfile?.is_public));

      const saveBtn = document.createElement("button");
      saveBtn.type = "submit";
      saveBtn.className = "btn btn--primary btn--sm";
      saveBtn.textContent = "Salvar e atualizar estante pública";

      form.append(
        slugField,
        nameField,
        isPublicToggle.wrapper,
        shareWishToggle.wrapper,
        shareFavToggle.wrapper,
        shareLibToggle.wrapper,
        saveBtn,
        linksBox
      );

      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const fd = new FormData(form);
        const cleanSlug = normalizeSlug(fd.get("slug"));
        if (!cleanSlug) {
          this.modal.showToast("Informe um apelido válido usando letras e números.", "error");
          return;
        }

        await this.#runAsync(saveBtn, "Publicando...", async () => {
          await supabaseRepo.savePublicProfile({
            slug: cleanSlug,
            displayName: String(fd.get("displayName") || user.displayName),
            isPublic: isPublicToggle.input.checked,
            shareWishlist: shareWishToggle.input.checked,
            shareFavorites: shareFavToggle.input.checked,
            shareLibrary: shareLibToggle.input.checked,
            // v4.2: get_public_shelf monta os dados dinamicamente de library_books (sem limite de 1 MB)
          });
          renderCopyButtons(cleanSlug, isPublicToggle.input.checked);
          this.modal.showToast(
            isPublicToggle.input.checked
              ? "Estante pública publicada e atualizada!"
              : "Perfil definido como privado."
          );
        });
      });

      publicSection.appendChild(form);
    }

    wrapper.appendChild(publicSection);

    this.modal.openCustom({
      title: "Compartilhar Estante e Lista de Desejos",
      content: wrapper,
    });
  }

  async #shareStandaloneLink(tab) {
    const shareData = this.library.getShareableData();
    const filtered =
      tab === "desejos"
        ? shareData.books.filter((b) => b.isWishlist)
        : shareData.books.filter((b) => !b.isWishlist && (b.rating || 0) >= 4);

    if (filtered.length === 0) {
      this.modal.showToast(
        tab === "desejos"
          ? "Adicione livros à Lista de Desejos antes de compartilhar."
          : "Avalie livros com 4 ou 5 estrelas para gerar a lista de favoritos.",
        "error"
      );
      return;
    }

    const user = this.auth.getUser();
    const url = this.share.buildStandaloneShareUrl({
      ownerName: user?.displayName || "Minha Biblioteca",
      tab,
      books: filtered,
    });

    try {
      const res = await this.share.shareLink({
        title: tab === "desejos" ? "Minha Lista de Desejos" : "Meus Livros Favoritos",
        text:
          tab === "desejos"
            ? "Confira minha Lista de Desejos no Minha Biblioteca:"
            : "Confira meus livros favoritos no Minha Biblioteca:",
        url,
      });
      if (res.method === "native") {
        this.modal.showToast("Link compartilhado com sucesso!");
      } else if (res.method === "clipboard") {
        this.modal.showToast("Link compartilhável copiado para a área de transferência!");
      } else if (res.method === "manual") {
        window.prompt("Copie o link compartilhável:", url);
      }
    } catch {
      window.prompt("Copie o link compartilhável:", url);
    }
  }

  #createSqlBox() {
    const details = document.createElement("details");
    details.className = "sql-hint";

    const summary = document.createElement("summary");
    summary.textContent = "Ver SQL completo (Tabelas RLS + Storage de Capas + Perfil Público)";

    const pre = document.createElement("pre");
    pre.className = "sql-hint__code";
    pre.textContent = SupabaseRepository.SQL_SETUP;

    const copyBtn = this.#createBtn("Copiar SQL completo", "btn btn--secondary btn--sm", async () => {
      try {
        await navigator.clipboard.writeText(SupabaseRepository.SQL_SETUP);
        this.modal.showToast("SQL copiado para a área de transferência.");
      } catch {
        this.modal.showToast("Não foi possível copiar automaticamente.", "error");
      }
    });

    details.append(summary, pre, copyBtn);
    return details;
  }

  #createField(labelText, name, type, value, placeholder = "", required = false) {
    const field = document.createElement("div");
    field.className = "form-field";
    const label = document.createElement("label");
    label.className = "form-label";
    label.htmlFor = `auth-field-${name}`;
    label.textContent = labelText;
    const input = document.createElement("input");
    input.id = `auth-field-${name}`;
    input.name = name;
    input.type = type;
    input.className = "input";
    input.value = value;
    input.placeholder = placeholder;
    input.required = required;
    field.append(label, input);
    return field;
  }

  #createCheckbox(name, text, checked) {
    const wrapper = document.createElement("label");
    wrapper.className = "checkbox-field";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = name;
    input.checked = checked;
    const span = document.createElement("span");
    span.textContent = text;
    wrapper.append(input, span);
    return { wrapper, input };
  }

  #createBtn(label, className, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }


  #mountCaptchaWidgetIfEnabled() {
    const captcha = this.auth.getCaptchaConfig ? this.auth.getCaptchaConfig() : { enabled: false };
    if (!captcha.enabled || !captcha.siteKey) {
      return null;
    }

    let currentToken = "";
    const container = document.createElement("div");
    container.className = "form-field";

    if (captcha.provider === "hcaptcha") {
      const widgetEl = document.createElement("div");
      container.appendChild(widgetEl);
      const renderWidget = () => {
        if (window.hcaptcha && widgetEl.childElementCount === 0) {
          window.hcaptcha.render(widgetEl, {
            sitekey: captcha.siteKey,
            callback: (tok) => {
              currentToken = tok;
            },
            "expired-callback": () => {
              currentToken = "";
            },
          });
        }
      };
      if (window.hcaptcha) {
        renderWidget();
      } else {
        const script = document.createElement("script");
        script.src = "https://js.hcaptcha.com/1/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.onload = renderWidget;
        document.head.appendChild(script);
      }
      return {
        element: container,
        getToken: () => currentToken,
        reset: () => {
          currentToken = "";
          if (window.hcaptcha) window.hcaptcha.reset();
        },
      };
    }

    const widgetEl = document.createElement("div");
    container.appendChild(widgetEl);
    let widgetId = null;
    const renderTurnstile = () => {
      if (window.turnstile && widgetId === null) {
        widgetId = window.turnstile.render(widgetEl, {
          sitekey: captcha.siteKey,
          callback: (tok) => {
            currentToken = tok;
          },
          "expired-callback": () => {
            currentToken = "";
          },
        });
      }
    };
    if (window.turnstile) {
      renderTurnstile();
    } else {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.onload = renderTurnstile;
      document.head.appendChild(script);
    }

    return {
      element: container,
      getToken: () => currentToken,
      reset: () => {
        currentToken = "";
        if (window.turnstile && widgetId !== null) {
          window.turnstile.reset(widgetId);
        }
      },
    };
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
