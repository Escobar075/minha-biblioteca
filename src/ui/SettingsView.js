import { isEncryptedBackup } from "../utils/CryptoBackup.js";

/**
 * Central unificada de Configurações & Backup do Usuário.
 * Mantém a barra lateral limpa e organiza em abas:
 * 1) Backup & Portabilidade (AES-256-GCM, JSON e CSV)
 * 2) Preferências & Acervo (Tema, Meta Anual, Compartilhamento, Nuvem e PWA)
 * 3) Ferramentas & Atalhos (Catálogo de Exemplo e Atalhos de Teclado)
 */
export class SettingsView {
  /**
   * @param {HTMLElement | null} triggerButton
   * @param {{
   *   libraryService: import("../services/LibraryService.js").LibraryService,
   *   localRepository: any,
   *   themeManager: import("./ThemeManager.js").ThemeManager,
   *   siteConfigService?: import("../services/SiteConfigService.js").SiteConfigService,
   *   modalManager: import("./ModalManager.js").ModalManager,
   *   onDataImported: (toastMessage: string) => void,
   *   onGoalUpdated: () => void,
   *   onLoadSamples: () => void,
   *   onOpenShareModal: () => void,
   *   onOpenCloudSyncModal: () => void,
   * }} deps
   */
  constructor(triggerButton, deps) {
    this.triggerButton = triggerButton;
    this.service = deps.libraryService;
    this.local = deps.localRepository;
    this.themeManager = deps.themeManager;
    this.siteConfig = deps.siteConfigService || null;
    this.modal = deps.modalManager;
    this.onDataImported = deps.onDataImported;
    this.onGoalUpdated = deps.onGoalUpdated;
    this.onTagsUpdated = deps.onTagsUpdated || null;
    this.onLoadSamples = deps.onLoadSamples;
    this.onOpenShareModal = deps.onOpenShareModal;
    this.onOpenCloudSyncModal = deps.onOpenCloudSyncModal;
    this.onExportPdf = deps.onExportPdf || null;
    this.coverCache = deps.coverCacheService || null;
    this.loanReminders = deps.loanReminderService || null;
    this.activeTab = "backup";
  }

  init() {
    if (this.triggerButton) {
      this.triggerButton.addEventListener("click", () => this.open("backup"));
    }
  }

  open(initialTab = "backup") {
    this.activeTab = initialTab;
    this.modal.openCustom({
      title: "Configurações & Backup",
      content: this.#buildContent(),
    });
  }

  #buildContent() {
    const wrapper = document.createElement("div");
    wrapper.className = "form-stack";

    const tabsBar = document.createElement("div");
    tabsBar.className = "auth-tabs";
    tabsBar.setAttribute("role", "tablist");

    const panel = document.createElement("div");
    panel.className = "form-stack";

    const tabDefs = [
      ["backup", "Backup & Dados"],
      ["tags", "Catálogo de Tags"],
      ["preferences", "Preferências"],
      ["shortcuts", "Atalhos & Ajuda"],
    ];

    const buttons = new Map();
    const renderTab = (tabId) => {
      this.activeTab = tabId;
      for (const [id, btn] of buttons.entries()) {
        const active = id === tabId;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      }
      panel.replaceChildren(this.#buildTabBody(tabId, () => renderTab(tabId)));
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
    renderTab(this.activeTab);
    return wrapper;
  }

  #buildTabBody(tabId, refreshTab) {
    if (tabId === "tags") {
      return this.#buildTagsTab(refreshTab);
    }
    if (tabId === "preferences") {
      return this.#buildPreferencesTab(refreshTab);
    }
    if (tabId === "shortcuts") {
      return this.#buildShortcutsTab();
    }
    return this.#buildBackupTab();
  }

  /* ------------------------------------------------------------------------
     Aba 1: Backup & Portabilidade (AES-256, JSON e CSV)
     ------------------------------------------------------------------------ */

  #buildBackupTab() {
    const container = document.createElement("div");
    container.className = "form-stack";

    // Card 1: Backup Criptografado AES-256-GCM
    const encSection = document.createElement("section");
    encSection.className = "settings-card settings-card--highlight";

    const encHeader = document.createElement("div");
    encHeader.className = "settings-card__header";
    const encTitle = document.createElement("strong");
    encTitle.className = "settings-card__title";
    encTitle.textContent = "Backup Criptografado (AES-256-GCM)";
    const encBadge = document.createElement("span");
    encBadge.className = "badge badge--read";
    encBadge.textContent = "Recomendado";
    encHeader.append(encTitle, encBadge);

    const encDesc = document.createElement("p");
    encDesc.className = "lookup-feedback";
    encDesc.textContent =
      "Protege todo o acervo, anotações pessoais e registros de empréstimo com senha usando criptografia nativa PBKDF2 + AES-256.";

    const encActions = document.createElement("div");
    encActions.className = "settings-card__actions";

    const encExportBtn = this.#createBtn(
      "Exportar protegido (.mbenc.json)",
      "btn btn--primary btn--sm",
      () => this.#openEncryptedExportForm()
    );

    const encImportLabel = this.#createFileButton(
      "Restaurar criptografado",
      "btn btn--secondary btn--sm",
      "application/json,.json,.mbenc.json",
      (file) => this.#handleJsonFileImport(file)
    );

    encActions.append(encExportBtn, encImportLabel);
    encSection.append(encHeader, encDesc, encActions);
    container.appendChild(encSection);

    // Card 2: Backup Padrão JSON
    const jsonSection = document.createElement("section");
    jsonSection.className = "settings-card";

    const jsonTitle = document.createElement("strong");
    jsonTitle.className = "settings-card__title";
    jsonTitle.textContent = "Backup Completo (JSON)";

    const jsonDesc = document.createElement("p");
    jsonDesc.className = "lookup-feedback";
    jsonDesc.textContent =
      "Inclui livros, categorias, séries, citações, empréstimos e configurações. Aceita arquivos JSON padrão ou criptografados.";

    const jsonActions = document.createElement("div");
    jsonActions.className = "settings-card__actions";

    const jsonExportBtn = this.#createBtn(
      "Exportar JSON",
      "btn btn--secondary btn--sm",
      () => {
        const jsonContent = this.service.exportBackupJson();
        this.#downloadFile(
          jsonContent,
          `minha-biblioteca-backup-${new Date().toISOString().slice(0, 10)}.json`,
          "application/json"
        );
        this.modal.showToast("Backup JSON exportado.");
      }
    );

    const jsonImportLabel = this.#createFileButton(
      "Importar JSON",
      "btn btn--ghost btn--sm",
      "application/json,.json",
      (file) => this.#handleJsonFileImport(file)
    );

    jsonActions.append(jsonExportBtn, jsonImportLabel);
    jsonSection.append(jsonTitle, jsonDesc, jsonActions);
    container.appendChild(jsonSection);

    // Card 3: Planilha CSV (Excel, Skoob, Goodreads)
    const csvSection = document.createElement("section");
    csvSection.className = "settings-card";

    const csvTitle = document.createElement("strong");
    csvTitle.className = "settings-card__title";
    csvTitle.textContent = "Planilha Universal (CSV)";

    const csvDesc = document.createElement("p");
    csvDesc.className = "lookup-feedback";
    csvDesc.textContent =
      "Compatível com Excel, Google Sheets, Skoob e Goodreads. Mescla novos títulos sem duplicar livros já cadastrados.";

    const csvActions = document.createElement("div");
    csvActions.className = "settings-card__actions";

    const csvExportBtn = this.#createBtn(
      "Exportar CSV",
      "btn btn--secondary btn--sm",
      () => {
        const csvContent = this.service.exportBackupCsv();
        this.#downloadFile(
          csvContent,
          `minha-biblioteca-${new Date().toISOString().slice(0, 10)}.csv`,
          "text/csv;charset=utf-8"
        );
        this.modal.showToast("Planilha CSV exportada.");
      }
    );

    const csvImportLabel = this.#createFileButton(
      "Importar CSV",
      "btn btn--ghost btn--sm",
      ".csv,text/csv",
      (file) => this.#handleCsvFileImport(file)
    );

    csvActions.append(csvExportBtn, csvImportLabel);
    csvSection.append(csvTitle, csvDesc, csvActions);
    container.appendChild(csvSection);

    // Card 4: Relatório Imprimível em PDF (Inventário / Lista de Desejos)
    if (typeof this.onExportPdf === "function") {
      const pdfSection = document.createElement("section");
      pdfSection.className = "settings-card";

      const pdfTitle = document.createElement("strong");
      pdfTitle.className = "settings-card__title";
      pdfTitle.textContent = "Relatório em PDF (Inventário & Impressão)";

      const pdfDesc = document.createElement("p");
      pdfDesc.className = "lookup-feedback";
      pdfDesc.textContent =
        "Gere um catálogo formatado em A4 pronto para salvar como PDF ou imprimir — ideal para backup físico, inventário ou lista de compras.";

      const pdfActions = document.createElement("div");
      pdfActions.className = "settings-card__actions";

      const pdfAcervoBtn = this.#createBtn("Gerar PDF do Acervo", "btn btn--secondary btn--sm", () => {
        try {
          this.onExportPdf({ onlyWishlist: false });
        } catch (error) {
          this.modal.showToast(error.message || "Falha ao gerar PDF do acervo.", "error");
        }
      });

      const pdfWishBtn = this.#createBtn(
        "Gerar PDF da Lista de Desejos",
        "btn btn--ghost btn--sm",
        () => {
          try {
            this.onExportPdf({ onlyWishlist: true });
          } catch (error) {
            this.modal.showToast(error.message || "Falha ao gerar PDF dos desejos.", "error");
          }
        }
      );

      pdfActions.append(pdfAcervoBtn, pdfWishBtn);
      pdfSection.append(pdfTitle, pdfDesc, pdfActions);
      container.appendChild(pdfSection);
    }

    return container;
  }

  /* ------------------------------------------------------------------------
     Aba 2: Preferências, Aparência, Meta Anual & Armazenamento
     ------------------------------------------------------------------------ */

  /* ------------------------------------------------------------------------
   * Aba: Catálogo Próprio de Tags (avulsas, cores, renomear e mesclar)
   * ------------------------------------------------------------------------ */

  #buildTagsTab(refreshTab) {
    const container = document.createElement("div");
    container.className = "form-stack";

    const createSection = document.createElement("section");
    createSection.className = "settings-card settings-card--highlight";

    const createTitle = document.createElement("strong");
    createTitle.className = "settings-card__title";
    createTitle.textContent = "Criar Tag no Catálogo";

    const createDesc = document.createElement("p");
    createDesc.className = "lookup-feedback";
    createDesc.textContent =
      "Tags salvas aqui ficam sempre disponíveis ao cadastrar ou editar livros (mesmo sem nenhum livro usando ainda) e sincronizam com a nuvem.";

    const createForm = document.createElement("form");
    createForm.className = "lookup-bar";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.className = "input";
    nameInput.placeholder = "Ex.: mangá, capa dura, favorito";
    nameInput.maxLength = 32;
    nameInput.required = true;

    const colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.className = "color-input";
    colorInput.value = "#2f5249";
    colorInput.title = "Cor da tag";
    colorInput.setAttribute("aria-label", "Cor da tag");

    const addBtn = document.createElement("button");
    addBtn.type = "submit";
    addBtn.className = "btn btn--primary btn--sm";
    addBtn.textContent = "+ Adicionar";

    createForm.append(nameInput, colorInput, addBtn);
    createForm.addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        this.service.upsertCatalogTag({
          name: nameInput.value,
          color: colorInput.value,
        });
        this.onTagsUpdated?.();
        this.modal.showToast(`Tag "#${nameInput.value.trim()}" salva no catálogo!`);
        refreshTab();
      } catch (err) {
        this.modal.showToast(err.message, "error");
      }
    });

    createSection.append(createTitle, createDesc, createForm);
    container.appendChild(createSection);

    const listSection = document.createElement("section");
    listSection.className = "settings-card";

    const catalog = this.service.getTagCatalog();
    const listTitle = document.createElement("strong");
    listTitle.className = "settings-card__title";
    listTitle.textContent = `Tags cadastradas (${catalog.length})`;
    listSection.appendChild(listTitle);

    if (catalog.length === 0) {
      const empty = document.createElement("p");
      empty.className = "lookup-feedback";
      empty.textContent = "Nenhuma tag cadastrada ainda. Crie sua primeira tag acima.";
      listSection.appendChild(empty);
    } else {
      const listEl = document.createElement("div");
      listEl.className = "tag-catalog-list";

      for (const item of catalog) {
        const row = document.createElement("div");
        row.className = "tag-catalog-row";

        const info = document.createElement("div");
        info.className = "tag-catalog-row__info";

        const dot = document.createElement("span");
        dot.className = "category-item__dot";
        dot.style.backgroundColor = item.color || "#9a9186";

        const nameEl = document.createElement("strong");
        nameEl.textContent = `#${item.name}`;

        const countEl = document.createElement("span");
        countEl.className = "book-card__meta";
        countEl.textContent = `(${item.count} ${item.count === 1 ? "livro" : "livros"})`;

        info.append(dot, nameEl, countEl);

        const actions = document.createElement("div");
        actions.className = "tag-catalog-row__actions";

        const rowColor = document.createElement("input");
        rowColor.type = "color";
        rowColor.className = "color-input color-input--sm";
        rowColor.value = item.color || "#2f5249";
        rowColor.title = "Alterar cor da tag";
        rowColor.addEventListener("change", () => {
          this.service.upsertCatalogTag({ name: item.name, color: rowColor.value });
          this.onTagsUpdated?.();
          dot.style.backgroundColor = rowColor.value;
          this.modal.showToast(`Cor da tag "#${item.name}" atualizada.`);
        });

        const renameBtn = this.#createBtn("Renomear / Mesclar", "btn btn--ghost btn--sm", () => {
          this.#openRenameTagForm(item, rowColor.value);
        });

        const delBtn = this.#createBtn("Remover", "icon-btn icon-btn--danger", () => {
          this.#openDeleteTagDialog(item);
        });

        actions.append(rowColor, renameBtn, delBtn);
        row.append(info, actions);
        listEl.appendChild(row);
      }

      listSection.appendChild(listEl);
    }

    container.appendChild(listSection);
    return container;
  }

  #openRenameTagForm(item, initialColor) {
    const form = document.createElement("form");
    form.className = "form-stack";

    const intro = document.createElement("p");
    intro.className = "lookup-feedback";
    intro.textContent =
      "Informe o novo nome da tag. Se já existir outra tag com esse nome, ambas serão mescladas automaticamente em todos os livros.";

    const nameField = document.createElement("div");
    nameField.className = "form-field";
    const nameLabel = document.createElement("label");
    nameLabel.className = "form-label";
    nameLabel.htmlFor = "tag-rename-input";
    nameLabel.textContent = "Novo nome da tag *";
    const nameInput = document.createElement("input");
    nameInput.id = "tag-rename-input";
    nameInput.type = "text";
    nameInput.className = "input";
    nameInput.maxLength = 32;
    nameInput.required = true;
    nameInput.value = item.name;
    nameField.append(nameLabel, nameInput);

    const colorField = document.createElement("div");
    colorField.className = "form-field";
    const colorLabel = document.createElement("label");
    colorLabel.className = "form-label";
    colorLabel.htmlFor = "tag-rename-color";
    colorLabel.textContent = "Cor da tag";
    const colorInput = document.createElement("input");
    colorInput.id = "tag-rename-color";
    colorInput.type = "color";
    colorInput.className = "color-input";
    colorInput.value = initialColor || item.color || "#2f5249";
    colorField.append(colorLabel, colorInput);

    const actions = document.createElement("div");
    actions.className = "sync-action-bar";
    const backBtn = this.#createBtn("Voltar", "btn btn--ghost", () => this.open("tags"));
    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn btn--primary";
    submitBtn.textContent = "Salvar alteração";
    actions.append(backBtn, submitBtn);

    form.append(intro, nameField, colorField, actions);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        const res = this.service.renameOrMergeTag(item.name, nameInput.value, colorInput.value);
        this.onTagsUpdated?.();
        this.modal.showToast(
          res.merged
            ? `Tags mescladas em "#${res.name}" (${res.affectedBooks} livro(s) atualizado(s))!`
            : `Tag renomeada para "#${res.name}" (${res.affectedBooks} livro(s) atualizado(s)).`
        );
        this.open("tags");
      } catch (err) {
        this.modal.showToast(err.message, "error");
      }
    });

    this.modal.openCustom({
      title: `Renomear ou mesclar "#${item.name}"`,
      content: form,
    });
  }

  #openDeleteTagDialog(item) {
    const box = document.createElement("div");
    box.className = "form-stack";

    const msg = document.createElement("p");
    msg.textContent =
      item.count > 0
        ? `A tag "#${item.name}" está aplicada em ${item.count} ${
            item.count === 1 ? "livro" : "livros"
          }. Como deseja removê-la?`
        : `Deseja remover a tag "#${item.name}" do catálogo?`;

    const actions = document.createElement("div");
    actions.className = "form-stack";
    actions.style.gap = "0.5rem";

    if (item.count > 0) {
      const delAllBtn = this.#createBtn(
        `Remover do catálogo e dos ${item.count} livro(s)`,
        "btn btn--danger btn--full",
        () => {
          this.service.deleteCatalogTag(item.name, { removeFromBooks: true });
          this.onTagsUpdated?.();
          this.modal.showToast(`Tag "#${item.name}" removida do catálogo e dos livros.`);
          this.open("tags");
        }
      );
      const delCatBtn = this.#createBtn(
        "Remover apenas do catálogo (manter nos livros)",
        "btn btn--secondary btn--full",
        () => {
          this.service.deleteCatalogTag(item.name, { removeFromBooks: false });
          this.onTagsUpdated?.();
          this.modal.showToast(`Tag "#${item.name}" removida do catálogo.`);
          this.open("tags");
        }
      );
      actions.append(delAllBtn, delCatBtn);
    } else {
      const confirmBtn = this.#createBtn("Remover tag", "btn btn--danger btn--full", () => {
        this.service.deleteCatalogTag(item.name, { removeFromBooks: false });
        this.onTagsUpdated?.();
        this.modal.showToast(`Tag "#${item.name}" removida.`);
        this.open("tags");
      });
      actions.append(confirmBtn);
    }

    const cancelBtn = this.#createBtn("Cancelar", "btn btn--ghost btn--full", () =>
      this.open("tags")
    );
    actions.append(cancelBtn);

    box.append(msg, actions);
    this.modal.openCustom({
      title: `Remover tag "#${item.name}"`,
      content: box,
    });
  }

  #buildPreferencesTab(refreshTab) {
    const container = document.createElement("div");
    container.className = "form-stack";

    // Aparência
    const themeSection = document.createElement("section");
    themeSection.className = "settings-card";

    const themeTitle = document.createElement("strong");
    themeTitle.className = "settings-card__title";
    themeTitle.textContent = "Aparência e Tema";

    const currentTheme = this.themeManager.getCurrentTheme();
    const themeDesc = document.createElement("p");
    themeDesc.className = "lookup-feedback";
    themeDesc.textContent = `Modo atual: ${
      currentTheme === "dark" ? "Tema Escuro" : "Tema Claro"
    }. Você pode alternar a qualquer momento.`;

    const themeActions = document.createElement("div");
    themeActions.className = "settings-card__actions";

    const toggleThemeBtn = this.#createBtn(
      currentTheme === "dark" ? "Mudar para Tema Claro" : "Mudar para Tema Escuro",
      "btn btn--secondary btn--sm",
      () => {
        this.themeManager.toggle();
        refreshTab();
      }
    );

    themeActions.appendChild(toggleThemeBtn);
    themeSection.append(themeTitle, themeDesc, themeActions);
    container.appendChild(themeSection);

    // Meta Anual de Leitura
    const goalSection = document.createElement("section");
    goalSection.className = "settings-card";

    const stats = this.service.getStatistics();
    const goalTitle = document.createElement("strong");
    goalTitle.className = "settings-card__title";
    goalTitle.textContent = `Meta Anual de Leitura (${stats.year})`;

    const goalForm = document.createElement("form");
    goalForm.className = "lookup-bar";

    const goalInput = document.createElement("input");
    goalInput.type = "number";
    goalInput.className = "input";
    goalInput.min = "1";
    goalInput.max = "1000";
    goalInput.required = true;
    goalInput.value = String(stats.annualGoal);
    goalInput.setAttribute("aria-label", "Meta anual de livros");

    const saveGoalBtn = document.createElement("button");
    saveGoalBtn.type = "submit";
    saveGoalBtn.className = "btn btn--primary btn--sm";
    saveGoalBtn.textContent = "Salvar meta";

    goalForm.append(goalInput, saveGoalBtn);
    goalForm.addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        this.service.setAnnualGoal(goalInput.value);
        this.onGoalUpdated();
        this.modal.showToast("Meta anual atualizada!");
        refreshTab();
      } catch (error) {
        this.modal.showToast(error.message, "error");
      }
    });

    goalSection.append(goalTitle, goalForm);
    container.appendChild(goalSection);

    // Atalhos rápidos para Compartilhar, Nuvem e Armazenamento
    const quickSection = document.createElement("section");
    quickSection.className = "settings-card";

    const quickTitle = document.createElement("strong");
    quickTitle.className = "settings-card__title";
    quickTitle.textContent = "Sincronização, Estante Pública e Armazenamento";

    const storageInfo = this.local?.getStorageInfo
      ? this.local.getStorageInfo()
      : { engine: "IndexedDB", bookCount: 0, categoryCount: 0, estimatedBytes: 0 };
    const kb = (Number(storageInfo.estimatedBytes || 0) / 1024).toFixed(1);

    const storageMeta = document.createElement("p");
    storageMeta.className = "lookup-feedback";
    storageMeta.textContent = `Banco local (${storageInfo.engine}): ${storageInfo.bookCount} livros, ${storageInfo.categoryCount} estantes (${kb} KB).`;

    const quickActions = document.createElement("div");
    quickActions.className = "settings-card__actions";

    const cloudBtn = this.#createBtn(
      "Sincronização na nuvem",
      "btn btn--secondary btn--sm",
      () => this.onOpenCloudSyncModal()
    );

    const shareBtn = this.#createBtn(
      "Compartilhar estante",
      "btn btn--secondary btn--sm",
      () => this.onOpenShareModal()
    );

    quickActions.append(cloudBtn, shareBtn);
    quickSection.append(quickTitle, storageMeta, quickActions);
    container.appendChild(quickSection);

    if (this.loanReminders) {
      const remSection = document.createElement("section");
      remSection.className = "settings-card";

      const remTitle = document.createElement("strong");
      remTitle.className = "settings-card__title";
      remTitle.textContent = "Lembretes Locais de Devolução";

      const perm = this.loanReminders.getPermission();
      const enabled = this.loanReminders.isEnabled() && perm === "granted";

      const remDesc = document.createElement("p");
      remDesc.className = "lookup-feedback";
      if (perm === "unsupported") {
        remDesc.textContent = "Este navegador não suporta notificações locais.";
      } else if (perm === "denied") {
        remDesc.textContent =
          "Notificações bloqueadas no navegador. Libere a permissão nas configurações do site.";
      } else if (enabled) {
        remDesc.textContent =
          "Ativo: você receberá um alerta local ao abrir o app quando houver empréstimos vencidos ou vencendo em até 2 dias.";
      } else {
        remDesc.textContent =
          "Receba alertas locais no navegador quando um livro emprestado estiver próximo do prazo ou vencido.";
      }

      const remActions = document.createElement("div");
      remActions.className = "settings-card__actions";

      if (perm !== "unsupported") {
        const toggleRemBtn = this.#createBtn(
          enabled ? "Desativar lembretes" : "Ativar lembretes",
          enabled ? "btn btn--ghost btn--sm" : "btn btn--primary btn--sm",
          async () => {
            if (enabled) {
              this.loanReminders.setEnabled(false);
              this.modal.showToast("Lembretes locais de devolução desativados.");
              refreshTab();
              return;
            }
            try {
              await this.loanReminders.requestPermissionAndEnable();
              this.modal.showToast("Lembretes de devolução ativados!");
              this.loanReminders.checkAndNotify(this.service.getAllBooks(), { force: true });
              refreshTab();
            } catch (error) {
              this.modal.showToast(error.message || "Não foi possível ativar notificações.", "error");
              refreshTab();
            }
          }
        );
        remActions.appendChild(toggleRemBtn);

        if (enabled) {
          const checkNowBtn = this.#createBtn("Verificar empréstimos agora", "btn btn--secondary btn--sm", () => {
            const res = this.loanReminders.checkAndNotify(this.service.getAllBooks(), { force: true });
            if (res.notified) {
              this.modal.showToast("Notificação de devolução enviada!");
            } else {
              this.modal.showToast("Nenhum empréstimo vencido ou próximo do prazo (2 dias).");
            }
          });
          remActions.appendChild(checkNowBtn);
        }
      }

      remSection.append(remTitle, remDesc, remActions);
      container.appendChild(remSection);
    }

    if (this.coverCache && this.coverCache.isSupported()) {
      const cacheSection = document.createElement("section");
      cacheSection.className = "settings-card";

      const cacheTitle = document.createElement("strong");
      cacheTitle.className = "settings-card__title";
      cacheTitle.textContent = "Cache Offline de Capas (IndexedDB)";

      const cacheStatsText = document.createElement("p");
      cacheStatsText.className = "lookup-feedback";
      cacheStatsText.textContent = "Calculando espaço utilizado pelas miniaturas offline...";

      void this.coverCache.getStats().then(({ count, bytes }) => {
        const kbUsed = (Number(bytes || 0) / 1024).toFixed(1);
        cacheStatsText.textContent =
          count === 0
            ? "Nenhuma capa em cache offline ainda (salvas automaticamente ao navegar online)."
            : `${count} ${count === 1 ? "capa salva" : "capas salvas"} offline (${kbUsed} KB).`;
      });

      const cacheActions = document.createElement("div");
      cacheActions.className = "settings-card__actions";
      const clearCacheBtn = this.#createBtn("Limpar cache de capas", "btn btn--ghost btn--sm", async () => {
        await this.coverCache.clearCache();
        cacheStatsText.textContent = "Cache offline de capas limpo.";
        this.modal.showToast("Cache de capas limpo com sucesso.");
      });
      cacheActions.appendChild(clearCacheBtn);

      cacheSection.append(cacheTitle, cacheStatsText, cacheActions);
      container.appendChild(cacheSection);
    }

    return container;
  }

  /* ------------------------------------------------------------------------
     Aba 3: Atalhos de Teclado & Catálogo de Exemplo
     ------------------------------------------------------------------------ */

  #buildShortcutsTab() {
    const container = document.createElement("div");
    container.className = "form-stack";

    const shortcutsSection = document.createElement("section");
    shortcutsSection.className = "settings-card";

    const shortcutsTitle = document.createElement("strong");
    shortcutsTitle.className = "settings-card__title";
    shortcutsTitle.textContent = "Atalhos de Teclado";

    const list = document.createElement("div");
    list.className = "shortcuts-list";

    const shortcuts = [
      ["/", "Focar na barra de busca do acervo"],
      ["N", "Abrir formulário para adicionar novo livro"],
      ["Esc", "Fechar janela modal ou menu lateral"],
    ];

    for (const [keyText, descText] of shortcuts) {
      const row = document.createElement("div");
      row.className = "shortcut-row";

      const kbd = document.createElement("kbd");
      kbd.className = "kbd-key";
      kbd.textContent = keyText;

      const span = document.createElement("span");
      span.className = "book-card__meta";
      span.textContent = descText;

      row.append(kbd, span);
      list.appendChild(row);
    }

    shortcutsSection.append(shortcutsTitle, list);
    container.appendChild(shortcutsSection);

    const showSamples = this.siteConfig
      ? this.siteConfig.getConfig().showSampleButton !== false
      : true;

    if (showSamples) {
      const sampleSection = document.createElement("section");
      sampleSection.className = "settings-card";

      const sampleTitle = document.createElement("strong");
      sampleTitle.className = "settings-card__title";
      sampleTitle.textContent = "Catálogo de Demonstração";

      const sampleDesc = document.createElement("p");
      sampleDesc.className = "lookup-feedback";
      sampleDesc.textContent =
        "Adiciona livros de exemplo com capas, citações, séries, empréstimo e lista de desejos sem apagar seus livros atuais.";

      const sampleBtn = this.#createBtn(
        "Carregar livros de exemplo",
        "btn btn--secondary btn--sm",
        () => {
          this.modal.close();
          this.onLoadSamples();
        }
      );

      sampleSection.append(sampleTitle, sampleDesc, sampleBtn);
      container.appendChild(sampleSection);
    }

    return container;
  }

  /* ------------------------------------------------------------------------
     Fluxos de Exportação e Importação (JSON, CSV e AES-256)
     ------------------------------------------------------------------------ */

  #openEncryptedExportForm() {
    const form = document.createElement("form");
    form.className = "form-stack";

    const intro = document.createElement("p");
    intro.className = "lookup-feedback";
    intro.textContent =
      "Protege todo o acervo, anotações privadas e registros de empréstimo com criptografia AES-256-GCM (PBKDF2 250.000 iterações) diretamente no navegador.";

    const passField = this.#createPasswordField(
      "Senha de proteção (mínimo 8 caracteres) *",
      "enc-export-pass",
      8
    );
    const confirmField = this.#createPasswordField(
      "Confirmar senha *",
      "enc-export-confirm",
      8
    );

    const actions = document.createElement("div");
    actions.className = "sync-action-bar";

    const backBtn = this.#createBtn("Voltar", "btn btn--ghost", () => this.open("backup"));
    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn btn--primary";
    submitBtn.textContent = "Gerar e baixar backup criptografado";
    actions.append(backBtn, submitBtn);

    form.append(intro, passField.field, confirmField.field, actions);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (passField.input.value !== confirmField.input.value) {
        this.modal.showToast("As senhas informadas não coincidem.", "error");
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = "Criptografando...";
      try {
        const encryptedJson = await this.service.exportEncryptedBackupJson(passField.input.value);
        this.#downloadFile(
          encryptedJson,
          `minha-biblioteca-seguro-${new Date().toISOString().slice(0, 10)}.mbenc.json`,
          "application/json"
        );
        this.modal.close();
        this.modal.showToast("Backup criptografado AES-256 exportado!");
      } catch (error) {
        this.modal.showToast(error.message || "Falha ao criptografar backup.", "error");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Gerar e baixar backup criptografado";
      }
    });

    this.modal.openCustom({
      title: "Exportar Backup Criptografado",
      content: form,
    });
  }

  #openEncryptedImportForm(rawEncryptedJson) {
    const form = document.createElement("form");
    form.className = "form-stack";

    const intro = document.createElement("p");
    intro.className = "lookup-feedback";
    intro.textContent =
      "Este arquivo está protegido com criptografia AES-256-GCM. Digite a senha usada na exportação para restaurar o acervo.";

    const passField = this.#createPasswordField("Senha do backup *", "enc-import-pass", 1);

    const actions = document.createElement("div");
    actions.className = "sync-action-bar";

    const backBtn = this.#createBtn("Voltar", "btn btn--ghost", () => this.open("backup"));
    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn btn--primary";
    submitBtn.textContent = "Descriptografar e importar";
    actions.append(backBtn, submitBtn);

    form.append(intro, passField.field, actions);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submitBtn.disabled = true;
      submitBtn.textContent = "Descriptografando...";
      try {
        await this.service.importEncryptedBackupJson(rawEncryptedJson, passField.input.value);
        this.modal.close();
        this.onDataImported("Backup criptografado restaurado com sucesso!");
      } catch (error) {
        this.modal.showToast(error.message || "Não foi possível descriptografar.", "error");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Descriptografar e importar";
      }
    });

    this.modal.openCustom({
      title: "Importar Backup Criptografado",
      content: form,
    });
  }

  async #handleJsonFileImport(file) {
    try {
      const content = await file.text();
      if (isEncryptedBackup(content)) {
        this.#openEncryptedImportForm(content);
        return;
      }
      this.service.importBackupJson(content);
      this.modal.close();
      this.onDataImported("Backup JSON importado com sucesso.");
    } catch (error) {
      this.modal.showToast(error.message || "Não foi possível importar o JSON.", "error");
    }
  }

  async #handleCsvFileImport(file) {
    try {
      const content = await file.text();
      const { addedCount, skippedCount } = this.service.importBackupCsv(content);
      this.modal.close();
      this.onDataImported(
        `CSV importado: ${addedCount} adicionados${
          skippedCount > 0 ? `, ${skippedCount} ignorados` : ""
        }.`
      );
    } catch (error) {
      this.modal.showToast(error.message || "Não foi possível importar o CSV.", "error");
    }
  }

  /* ------------------------------------------------------------------------
     Auxiliares de UI
     ------------------------------------------------------------------------ */

  #createPasswordField(labelText, id, minLength = 8) {
    const field = document.createElement("div");
    field.className = "form-field";
    const label = document.createElement("label");
    label.className = "form-label";
    label.htmlFor = id;
    label.textContent = labelText;
    const input = document.createElement("input");
    input.id = id;
    input.type = "password";
    input.className = "input";
    input.minLength = minLength;
    input.required = true;
    field.append(label, input);
    return { field, input };
  }

  #createFileButton(labelText, className, accept, onFileSelected) {
    const label = document.createElement("label");
    label.className = `${className} file-upload-label`;
    label.textContent = labelText;

    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.hidden = true;
    input.addEventListener("change", (event) => {
      const [file] = event.target.files || [];
      event.target.value = "";
      if (file) {
        void onFileSelected(file);
      }
    });

    label.appendChild(input);
    return label;
  }

  #createBtn(label, className, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }

  #downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }
}
