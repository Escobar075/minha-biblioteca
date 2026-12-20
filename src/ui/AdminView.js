import { LOOKUP_CONFIG } from "../domain/constants.js";
import { SupabaseRepository } from "../repositories/SupabaseRepository.js";
import { formatDatePtBr } from "../utils/validators.js";

/**
 * Página Completa de Configuração Administrativa (acessível apenas quando
 * `public.library_profiles.is_admin = true` no Supabase).
 *
 * Recursos:
 * - Visual e Datas Comemorativas + Presets Visuais salvos e exportáveis
 * - Agendamento automático por período (início/término e repetição anual)
 * - Regras globais para visitantes
 * - Credenciais Supabase, CAPTCHA anti-bot e gerador de src/config.js
 * - Script SQL RLS
 * - Health Check de integrações (Auth, PostgREST, Storage, Google Books, Open Library) + PWA/Sessão
 * - Histórico de alterações (Audit Log) com reversão em 1 clique
 */
export class AdminView {
  constructor(elements, deps) {
    this.elements = elements;
    this.auth = deps.authService;
    this.cloud = deps.cloudRepository;
    this.local = deps.localRepository;
    this.siteConfig = deps.siteConfigService;
    this.modal = deps.modalManager;
    this.onRemoteSnapshotApplied = deps.onRemoteSnapshotApplied;
    this.onSignedOut = deps.onSignedOut || null;

    this.isPageOpen = false;
    this.activeTab = "visual";
    this.draftConfig = null;
    this.healthCheckResults = null;
    this.healthCheckRunning = false;
    this.healthCheckCheckedAt = null;
    this.previewingEventTitle = null;
    this.platformStats = null;
    this.platformStatsError = "";
    this.platformStatsLoading = false;
    this.publicShelves = null;
    this.adminUsers = null;
    this.moderationLoading = false;
    this.moderationError = "";
  }

  init() {
    if (this.elements.adminButton) {
      this.elements.adminButton.addEventListener("click", () => {
        void this.openAdminPage("visual");
      });
    }

    this.auth.onAuthStateChange(({ isAdmin }) => {
      if (this.elements.adminButton) {
        this.elements.adminButton.hidden = !isAdmin;
      }
      if (!isAdmin && this.isPageOpen) {
        this.closeAdminPage();
      }
    });
  }

  async openAdminPage(initialTab = "visual") {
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

    this.activeTab = initialTab;
    this.draftConfig = this.siteConfig.getPublishedConfig();
    this.isPageOpen = true;

    if (this.elements.catalogRoot) {
      this.elements.catalogRoot.hidden = true;
    }
    if (this.elements.adminPageRoot) {
      this.elements.adminPageRoot.hidden = false;
      this.#renderPage();
      void this.#loadPlatformStats();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  closeAdminPage() {
    if (this.siteConfig.isPreviewing()) {
      this.siteConfig.clearPreview();
    }
    this.previewingEventTitle = null;
    this.isPageOpen = false;
    if (this.elements.adminPageRoot) {
      this.elements.adminPageRoot.hidden = true;
      this.elements.adminPageRoot.replaceChildren();
    }
    if (this.elements.catalogRoot) {
      this.elements.catalogRoot.hidden = false;
    }
  }

  #renderPage() {
    const root = this.elements.adminPageRoot;
    if (!root) {
      return;
    }
    root.replaceChildren();

    const page = document.createElement("div");
    page.className = "admin-page";

    // Cabeçalho da Página de Configuração
    const header = document.createElement("header");
    header.className = "topbar admin-page__header";

    const leading = document.createElement("div");
    leading.className = "topbar__leading";

    const backBtn = this.#createBtn(
      "← Voltar para a Biblioteca",
      "btn btn--secondary",
      () => this.closeAdminPage()
    );

    const titleGroup = document.createElement("div");
    titleGroup.className = "topbar__title-group";
    const title = document.createElement("h2");
    title.className = "page-title";
    title.textContent = "Configurações do Site";
    const subtitle = document.createElement("p");
    subtitle.className = "page-subtitle";
    subtitle.textContent =
      "Personalize o visual comemorativo para todos os visitantes, regras globais, diagnósticos e auditoria.";
    titleGroup.append(title, subtitle);

    leading.append(backBtn, titleGroup);

    const statusBadge = document.createElement("span");
    statusBadge.className = "badge badge--read";
    statusBadge.textContent = `Admin ativo • ${this.auth.getUser()?.email || ""}`;

    header.append(leading, statusBadge);
    page.appendChild(header);
    page.appendChild(this.#buildPlatformMetricsBar());

    // Barra de pré-visualização ativa (se houver alterações não publicadas)
    if (this.siteConfig.isPreviewing()) {
      const previewBar = document.createElement("div");
      previewBar.className = "admin-preview-bar";

      const previewText = document.createElement("span");
      previewText.textContent = this.previewingEventTitle
        ? `Pré-visualizando evento agendado "${this.previewingEventTitle}" (apenas na sua tela; seu Tema Base permanece intacto).`
        : "Modo de pré-visualização ativo: apenas você vê este visual agora. Clique em 'Publicar para todos' para aplicar no site.";

      const previewActions = document.createElement("div");
      previewActions.className = "sync-action-bar";

      const discardBtn = this.#createBtn("Descartar prévia", "btn btn--ghost btn--sm", () => {
        this.previewingEventTitle = null;
        this.draftConfig = this.siteConfig.clearPreview();
        this.#renderPage();
        this.modal.showToast("Pré-visualização descartada.");
      });

      const publishNowBtn = this.#createBtn(
        "Publicar para todos agora",
        "btn btn--primary btn--sm",
        async () => {
          await this.#runAsync(publishNowBtn, "Publicando...", async () => {
            this.previewingEventTitle = null;
            await this.siteConfig.publishGlobalConfig(this.draftConfig);
            this.draftConfig = this.siteConfig.getPublishedConfig();
            this.#renderPage();
            this.modal.showToast("Visual e configurações publicados para todos os visitantes!");
          });
        }
      );

      previewActions.append(discardBtn, publishNowBtn);
      previewBar.append(previewText, previewActions);
      page.appendChild(previewBar);
    }

    // Navegação por Abas da Página de Configuração
    const tabsBar = document.createElement("div");
    tabsBar.className = "auth-tabs admin-page__tabs";
    tabsBar.setAttribute("role", "tablist");

    const auditCount = this.siteConfig.getPublishedConfig().auditLog?.length || 0;
    const tabDefs = [
      ["visual", "🎨 Visual & Presets"],
      ["visitors", "🌐 Visitantes & Curadoria"],
      ["moderation", "🛡️ Moderação & Admins"],
      ["supabase", "🔑 Supabase & Config.js"],
      ["sql", "🗄️ Banco SQL & RLS"],
      ["pwa", "🛡️ Health Check & PWA"],
      ["audit", `📜 Histórico (${auditCount})`],
    ];

    for (const [id, label] of tabDefs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `auth-tabs__btn${this.activeTab === id ? " is-active" : ""}`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(this.activeTab === id));
      btn.textContent = label;
      btn.addEventListener("click", () => {
        this.activeTab = id;
        this.#renderPage();
      });
      tabsBar.appendChild(btn);
    }

    page.appendChild(tabsBar);

    const body = document.createElement("div");
    body.className = "admin-page__body";
    body.appendChild(this.#buildTabContent(this.activeTab));
    page.appendChild(body);

    root.appendChild(page);
  }

  #buildTabContent(tabId) {
    switch (tabId) {
      case "visitors":
        return this.#buildVisitorsTab();
      case "moderation":
        return this.#buildModerationTab();
      case "supabase":
        return this.#buildSupabaseConfigTab();
      case "sql":
        return this.#buildSqlTab();
      case "pwa":
        return this.#buildPwaDiagnosticsTab();
      case "audit":
        return this.#buildAuditLogTab();
      case "visual":
      default:
        return this.#buildVisualThemesTab();
    }
  }

  /* ------------------------------------------------------------------------
     Aba 1: Visual, Presets Visuais, Agendamento e Faixa Comemorativa
     ------------------------------------------------------------------------ */

  #buildVisualThemesTab() {
    const container = document.createElement("div");
    container.className = "form-stack";

    const draft = this.draftConfig;
    const themes = this.siteConfig.getThemeCatalog();

    // Seção 1: Galeria de Temas Sazonais
    const themesSection = document.createElement("section");
    themesSection.className = "form-subsection";

    const secTitle = document.createElement("div");
    secTitle.className = "form-subsection__title";
    secTitle.textContent = "1. Tema Sazonal / Data Comemorativa (aplicado para todos os usuários)";

    const secHint = document.createElement("p");
    secHint.className = "lookup-feedback";
    secHint.textContent =
      "Clique em qualquer tema abaixo para pré-visualizar imediatamente no site inteiro. Todos os temas funcionam tanto no modo claro quanto no modo escuro.";

    const grid = document.createElement("div");
    grid.className = "theme-cards-grid";

    for (const theme of themes) {
      const isSelected = draft.seasonalTheme === theme.id;
      const card = document.createElement("button");
      card.type = "button";
      card.className = `theme-preset-card${isSelected ? " is-selected" : ""}`;
      card.setAttribute("aria-pressed", String(isSelected));

      const top = document.createElement("div");
      top.className = "theme-preset-card__top";

      const icon = document.createElement("span");
      icon.className = "theme-preset-card__icon";
      icon.textContent = theme.icon;

      const swatches = document.createElement("span");
      swatches.className = "theme-preset-card__swatches";
      for (const hex of theme.swatches) {
        const dot = document.createElement("span");
        dot.className = "theme-preset-card__dot";
        dot.style.backgroundColor = hex;
        swatches.appendChild(dot);
      }

      top.append(icon, swatches);

      const name = document.createElement("strong");
      name.className = "theme-preset-card__name";
      name.textContent = theme.name;

      const desc = document.createElement("span");
      desc.className = "theme-preset-card__desc";
      desc.textContent = theme.description;

      card.append(top, name, desc);

      card.addEventListener("click", () => {
        this.previewingEventTitle = null;
        const nextBannerText =
          !draft.bannerText && theme.suggestedBannerText
            ? theme.suggestedBannerText
            : draft.bannerText;
        const nextBannerEnabled =
          !draft.bannerText && theme.suggestedBannerText ? true : draft.bannerEnabled;

        this.draftConfig = this.siteConfig.previewConfig({
          seasonalTheme: theme.id,
          bannerIcon: theme.suggestedBannerIcon || draft.bannerIcon,
          bannerText: nextBannerText,
          bannerEnabled: nextBannerEnabled,
        });
        this.#renderPage();
      });

      grid.appendChild(card);
    }

    themesSection.append(secTitle, secHint, grid);

    // Painel extra de cores quando "Personalizado" está selecionado
    if (draft.seasonalTheme === "custom") {
      const customBox = document.createElement("div");
      customBox.className = "form-subsection";
      customBox.style.marginTop = "0.75rem";

      const customTitle = document.createElement("div");
      customTitle.className = "form-subsection__title";
      customTitle.textContent = "Cores do Tema Personalizado";

      const colorGrid = document.createElement("div");
      colorGrid.className = "form-row";

      const colorDefs = [
        ["accentPrimary", "Cor principal (botões e destaques)"],
        ["accentWarm", "Cor secundária (detalhes e desejos)"],
        ["bgPage", "Fundo principal da página (modo claro)"],
        ["bgSidebar", "Fundo da barra lateral (modo claro)"],
      ];

      for (const [key, labelText] of colorDefs) {
        const field = document.createElement("div");
        field.className = "form-field";
        const lbl = document.createElement("label");
        lbl.className = "form-label";
        lbl.textContent = labelText;

        const row = document.createElement("div");
        row.className = "lookup-bar";
        row.style.alignItems = "center";

        const colorInput = document.createElement("input");
        colorInput.type = "color";
        colorInput.className = "color-input";
        colorInput.value = draft.customColors[key];

        const hexLabel = document.createElement("span");
        hexLabel.className = "book-card__meta";
        hexLabel.textContent = colorInput.value.toUpperCase();

        colorInput.addEventListener("input", () => {
          hexLabel.textContent = colorInput.value.toUpperCase();
          this.draftConfig = this.siteConfig.previewConfig({
            customColors: {
              ...this.draftConfig.customColors,
              [key]: colorInput.value,
            },
          });
        });

        row.append(colorInput, hexLabel);
        field.append(lbl, row);
        colorGrid.appendChild(field);
      }

      customBox.append(customTitle, colorGrid);
      themesSection.appendChild(customBox);
    }

    container.appendChild(themesSection);

    // Seção 2: Presets Visuais Salvos (Tema + Cores Personalizadas + Banner)
    container.appendChild(this.#buildVisualPresetsSection());

    // Seção 3: Fila de Agendamentos Sazonais (Calendário Anual com Prioridade)
    container.appendChild(this.#buildScheduledQueueSection());

    // Seção 4: Faixa Comemorativa & Identidade da Marca
    const bannerSection = document.createElement("section");
    bannerSection.className = "form-subsection";

    const bannerTitle = document.createElement("div");
    bannerTitle.className = "form-subsection__title";
    bannerTitle.textContent = "4. Faixa Comemorativa Global & Identidade do Site";

    const bannerToggle = this.#createCheckbox(
      "bannerEnabled",
      "Exibir faixa comemorativa no topo do site para todos os visitantes",
      Boolean(draft.bannerEnabled)
    );

    const decorToggle = this.#createCheckbox(
      "decorationsEnabled",
      "Ativar detalhes visuais temáticos sutis no cabeçalho",
      Boolean(draft.decorationsEnabled)
    );

    const bannerRow = document.createElement("div");
    bannerRow.className = "form-row";

    const iconField = this.#createField(
      "Ícone / Emoji da faixa",
      "bannerIcon",
      "text",
      draft.bannerIcon || "🎄",
      "🎄"
    );
    const linkField = this.#createField(
      "Link opcional na faixa (HTTPS)",
      "bannerLink",
      "url",
      draft.bannerLink || "",
      "https://..."
    );
    bannerRow.append(iconField, linkField);

    const textField = this.#createField(
      "Mensagem da faixa comemorativa",
      "bannerText",
      "text",
      draft.bannerText || "",
      "Ex.: 🎄 Feliz Natal! Boas leituras neste fim de ano!"
    );

    const brandRow = document.createElement("div");
    brandRow.className = "form-row--three form-row";

    const brandTitleField = this.#createField(
      "Título da Marca",
      "brandTitle",
      "text",
      draft.brandTitle || "Minha Biblioteca",
      "Minha Biblioteca"
    );
    const brandSubField = this.#createField(
      "Subtítulo da Marca",
      "brandSubtitle",
      "text",
      draft.brandSubtitle || "Acervo Pessoal",
      "Acervo Pessoal"
    );
    const brandMarkField = this.#createField(
      "Sigla do Logo (até 3 letras)",
      "brandMark",
      "text",
      draft.brandMark || "MB",
      "MB"
    );
    brandRow.append(brandTitleField, brandSubField, brandMarkField);

    const syncDraftFromInputs = () => {
      this.draftConfig = this.siteConfig.previewConfig({
        bannerEnabled: bannerToggle.input.checked,
        decorationsEnabled: decorToggle.input.checked,
        bannerIcon: iconField.querySelector("input").value,
        bannerText: textField.querySelector("input").value,
        bannerLink: linkField.querySelector("input").value,
        brandTitle: brandTitleField.querySelector("input").value,
        brandSubtitle: brandSubField.querySelector("input").value,
        brandMark: brandMarkField.querySelector("input").value,
      });
    };

    bannerToggle.input.addEventListener("change", () => {
      syncDraftFromInputs();
      this.#renderPage();
    });
    decorToggle.input.addEventListener("change", syncDraftFromInputs);
    for (const f of [iconField, textField, linkField, brandTitleField, brandSubField, brandMarkField]) {
      f.querySelector("input").addEventListener("input", syncDraftFromInputs);
    }

    bannerSection.append(
      bannerTitle,
      bannerToggle.wrapper,
      decorToggle.wrapper,
      bannerRow,
      textField,
      brandRow
    );
    container.appendChild(bannerSection);

    // Barra final de publicação
    const footerActions = document.createElement("div");
    footerActions.className = "sync-action-bar";

    const publishBtn = this.#createBtn(
      "Publicar visual para todos os visitantes",
      "btn btn--primary",
      async () => {
        syncDraftFromInputs();
        await this.#runAsync(publishBtn, "Publicando para todos...", async () => {
          await this.siteConfig.publishGlobalConfig(this.draftConfig);
          this.draftConfig = this.siteConfig.getPublishedConfig();
          this.#renderPage();
          this.modal.showToast("Visual publicado! Todos os visitantes já verão o novo tema.");
        });
      }
    );

    const resetDefaultBtn = this.#createBtn(
      "Restaurar visual padrão editorial",
      "btn btn--secondary",
      () => {
        this.draftConfig = this.siteConfig.previewConfig({
          seasonalTheme: "default",
          bannerEnabled: false,
          bannerText: "",
          brandTitle: "Minha Biblioteca",
          brandSubtitle: "Acervo Pessoal",
          brandMark: "MB",
        });
        this.#renderPage();
        this.modal.showToast("Visual padrão aplicado na prévia. Clique em Publicar para salvar.");
      }
    );

    footerActions.append(publishBtn, resetDefaultBtn);
    container.appendChild(footerActions);

    return container;
  }

  #buildVisualPresetsSection() {
    const section = document.createElement("section");
    section.className = "form-subsection";

    const title = document.createElement("div");
    title.className = "form-subsection__title";
    title.textContent = "2. Presets Visuais Salvos (Tema + Cores + Banner)";

    const hint = document.createElement("p");
    hint.className = "lookup-feedback";
    hint.textContent =
      "Salve combinações visuais (incluindo cores personalizadas e faixa comemorativa) para reutilizar com 1 clique ou exportar em arquivo .json.";

    const saveRow = document.createElement("div");
    saveRow.className = "lookup-bar";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.className = "input";
    nameInput.placeholder = "Nome do preset (ex.: Natal Dourado, Noite Literária...)";
    nameInput.maxLength = 50;

    const savePresetBtn = this.#createBtn(
      "Salvar preset visual",
      "btn btn--primary btn--sm",
      async () => {
        const presetName = nameInput.value.trim();
        if (!presetName) {
          this.modal.showToast("Digite um nome para o preset visual.", "error");
          nameInput.focus();
          return;
        }
        await this.#runAsync(savePresetBtn, "Salvando...", async () => {
          await this.siteConfig.saveNamedVisualPreset(presetName, this.draftConfig);
          this.draftConfig = this.siteConfig.getPublishedConfig();
          this.#renderPage();
          this.modal.showToast(`Preset "${presetName}" salvo na sua biblioteca visual!`);
        });
      }
    );

    const exportPresetBtn = this.#createBtn(
      "Exportar JSON",
      "btn btn--secondary btn--sm",
      () => {
        const label = nameInput.value.trim() || `preset-${this.draftConfig.seasonalTheme}`;
        const json = this.siteConfig.exportVisualPresetJson(label, this.draftConfig);
        const slug = label
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, "-")
          .replace(/^-+|-+$/g, "") || "preset";
        this.#downloadJson(json, `minha-biblioteca-${slug}.preset.json`);
        this.modal.showToast("Preset visual exportado em JSON!");
      }
    );

    const importLabel = document.createElement("label");
    importLabel.className = "btn btn--ghost btn--sm file-upload-label";
    importLabel.textContent = "Importar JSON";
    const importInput = document.createElement("input");
    importInput.type = "file";
    importInput.accept = "application/json";
    importInput.hidden = true;
    importInput.addEventListener("change", async (event) => {
      const [file] = event.target.files || [];
      event.target.value = "";
      if (!file) return;
      try {
        const raw = await file.text();
        const { name, visual } = this.siteConfig.parseVisualPresetJson(raw);
        this.draftConfig = this.siteConfig.previewConfig(visual);
        this.#renderPage();
        this.modal.showToast(
          `Preset "${name}" carregado na prévia! Clique em Publicar ou Salvar preset.`
        );
      } catch (error) {
        this.modal.showToast(error.message || "Falha ao importar preset visual.", "error");
      }
    });
    importLabel.appendChild(importInput);

    saveRow.append(nameInput, savePresetBtn, exportPresetBtn, importLabel);
    section.append(title, hint, saveRow);

    const savedPresets = this.siteConfig.getPublishedConfig().savedVisualPresets || [];
    if (savedPresets.length > 0) {
      const list = document.createElement("div");
      list.className = "batch-queue";

      for (const preset of savedPresets) {
        const item = document.createElement("div");
        item.className = "batch-item";

        const swatches = document.createElement("span");
        swatches.className = "theme-preset-card__swatches";
        const c = preset.visual.customColors;
        for (const hex of [c.accentPrimary, c.accentWarm, c.bgPage]) {
          const dot = document.createElement("span");
          dot.className = "theme-preset-card__dot";
          dot.style.backgroundColor = hex;
          swatches.appendChild(dot);
        }

        const info = document.createElement("div");
        info.className = "batch-item__info";
        const strong = document.createElement("strong");
        strong.textContent = preset.name;
        const meta = document.createElement("span");
        meta.className = "book-card__meta";
        const bannerInfo = preset.visual.bannerEnabled && preset.visual.bannerText
          ? ` • Faixa: "${preset.visual.bannerText.slice(0, 42)}${
              preset.visual.bannerText.length > 42 ? "..." : ""
            }"`
          : "";
        meta.textContent = `Tema: ${preset.visual.seasonalTheme}${bannerInfo}`;
        info.append(strong, meta);

        const applyBtn = this.#createBtn("Aplicar", "btn btn--secondary btn--sm", () => {
          this.draftConfig = this.siteConfig.previewConfig(preset.visual);
          this.#renderPage();
          this.modal.showToast(
            `Preset "${preset.name}" aplicado na prévia. Clique em Publicar para ativar.`
          );
        });

        const delBtn = this.#createBtn("Excluir", "btn btn--ghost btn--sm", async () => {
          await this.#runAsync(delBtn, "...", async () => {
            await this.siteConfig.deleteNamedVisualPreset(preset.id);
            this.draftConfig = this.siteConfig.getPublishedConfig();
            this.#renderPage();
            this.modal.showToast("Preset removido.");
          });
        });

        item.append(swatches, info, applyBtn, delBtn);
        list.appendChild(item);
      }

      section.appendChild(list);
    }

    return section;
  }


  #buildScheduledQueueSection() {
    const section = document.createElement("section");
    section.className = "form-subsection";

    const headerRow = document.createElement("div");
    headerRow.className = "sidebar__section-header";
    headerRow.style.flexWrap = "wrap";
    headerRow.style.gap = "0.5rem";

    const title = document.createElement("div");
    title.className = "form-subsection__title";
    title.textContent = "3. Fila de Agendamentos Sazonais (Calendário Anual com Prioridade)";

    const loadAnnualBtn = this.#createBtn(
      "Carregar calendário anual padrão",
      "btn btn--secondary btn--sm",
      () => {
        const currentQueue = Array.isArray(this.draftConfig.scheduledEvents)
          ? this.draftConfig.scheduledEvents
          : [];
        const added = this.siteConfig.buildAnnualCalendarEvents(
          new Date().getFullYear(),
          currentQueue
        );
        if (added.length === 0) {
          this.modal.showToast("Todas as datas do calendário anual padrão já estão na fila.");
          return;
        }
        const merged = [...currentQueue, ...added].sort(
          (a, b) => Number(b.priority || 0) - Number(a.priority || 0)
        );
        this.draftConfig = this.siteConfig.previewConfig(
          { scheduledEvents: merged },
          { forcePreviewTheme: false }
        );
        this.#renderPage();
        this.modal.showToast(
          `${added.length} datas comemorativas adicionadas à fila! Clique em Publicar para ativar.`
        );
      }
    );

    headerRow.append(title, loadAnnualBtn);

    const hint = document.createElement("p");
    hint.className = "lookup-feedback";
    hint.textContent =
      "Cadastre vários eventos comemorativos para o ano inteiro. Se dois períodos coincidirem, vence automaticamente o evento com maior prioridade (1 a 100). Fora dos períodos agendados, prevalece o Tema Base (Seção 1).";

    // Status atual da fila
    const evalStatus = this.siteConfig.getScheduleStatus(this.draftConfig);
    const statusBanner = document.createElement("div");
    statusBanner.className = "admin-banner";
    const statusBadge = document.createElement("span");
    const statusDesc = document.createElement("span");
    statusDesc.className = "book-card__meta";

    if (evalStatus.isActiveNow && evalStatus.activeEvent) {
      statusBadge.className = "badge badge--read";
      statusBadge.textContent = `No ar agora • Prioridade ${evalStatus.activeEvent.priority}`;
      statusDesc.textContent = `Evento ativo: "${evalStatus.activeEvent.title}" (${formatDatePtBr(
        evalStatus.activeEvent.startDate
      )} a ${formatDatePtBr(evalStatus.activeEvent.endDate)})${
        evalStatus.competingCount > 1
          ? ` — venceu ${evalStatus.competingCount - 1} outro(s) evento(s) simultâneo(s)`
          : ""
      }.`;
    } else {
      statusBadge.className = "badge badge--shelf";
      statusBadge.textContent = "Aguardando próximo evento";
      statusDesc.textContent =
        "Nenhum agendamento ativo hoje; o site exibe o Tema Base selecionado na Seção 1.";
    }
    statusBanner.append(statusBadge, statusDesc);

    // Mini-formulário para adicionar novo agendamento na fila
    const addBox = document.createElement("div");
    addBox.className = "form-stack";
    addBox.style.padding = "0.75rem";
    addBox.style.border = "1px dashed var(--color-border-strong)";
    addBox.style.borderRadius = "var(--radius-md)";

    const row1 = document.createElement("div");
    row1.className = "form-row--three form-row";

    const themeField = document.createElement("div");
    themeField.className = "form-field";
    const themeLabel = document.createElement("label");
    themeLabel.className = "form-label";
    themeLabel.textContent = "Tema do evento *";
    const themeSelect = document.createElement("select");
    themeSelect.className = "input";
    for (const t of this.siteConfig.getThemeCatalog()) {
      if (t.id === "default") continue;
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = `${t.icon} ${t.name}`;
      themeSelect.appendChild(opt);
    }
    themeField.append(themeLabel, themeSelect);

    const titleField = this.#createField(
      "Nome do evento *",
      "newSchedTitle",
      "text",
      "Natal",
      "Ex.: Dia Mundial do Livro"
    );
    const titleInput = titleField.querySelector("input");

    const prioField = this.#createField(
      "Prioridade (1 a 100) *",
      "newSchedPriority",
      "number",
      "70",
      "70"
    );
    const prioInput = prioField.querySelector("input");
    prioInput.min = "1";
    prioInput.max = "100";

    row1.append(themeField, titleField, prioField);

    const row2 = document.createElement("div");
    row2.className = "form-row--three form-row";

    const startField = this.#createField(
      "Data de início *",
      "newSchedStart",
      "date",
      ""
    );
    const endField = this.#createField(
      "Data de término *",
      "newSchedEnd",
      "date",
      ""
    );

    const bannerMsgField = this.#createField(
      "Mensagem da faixa (opcional)",
      "newSchedBanner",
      "text",
      "Feliz Natal! Que suas festas sejam repletas de ótimas histórias.",
      "Mensagem exibida no topo"
    );
    const bannerMsgInput = bannerMsgField.querySelector("input");

    themeSelect.addEventListener("change", () => {
      const chosen = this.siteConfig
        .getThemeCatalog()
        .find((t) => t.id === themeSelect.value);
      if (chosen) {
        titleInput.value = chosen.name;
        bannerMsgInput.value = chosen.suggestedBannerText || "";
      }
    });

    row2.append(startField, endField, bannerMsgField);

    const row3 = document.createElement("div");
    row3.className = "sync-action-bar";
    row3.style.justifyContent = "space-between";

    const repeatCheck = this.#createCheckbox(
      "newSchedRepeat",
      "Repetir automaticamente todos os anos (mês e dia)",
      true
    );

    const addEventBtn = this.#createBtn(
      "+ Adicionar à fila de agendamentos",
      "btn btn--primary btn--sm",
      () => {
        try {
          const item = this.siteConfig.buildScheduledEventItem({
            title: titleInput.value,
            seasonalTheme: themeSelect.value,
            startDate: startField.querySelector("input").value,
            endDate: endField.querySelector("input").value,
            repeatYearly: repeatCheck.input.checked,
            priority: prioInput.value,
            bannerText: bannerMsgInput.value,
            customColors: this.draftConfig.customColors,
          });
          const nextEvents = [...(this.draftConfig.scheduledEvents || []), item].sort(
            (a, b) => Number(b.priority || 0) - Number(a.priority || 0)
          );
          this.draftConfig = this.siteConfig.previewConfig(
            { scheduledEvents: nextEvents },
            { forcePreviewTheme: false }
          );
          this.#renderPage();
          this.modal.showToast(`"${item.title}" adicionado à fila (Prioridade ${item.priority})!`);
        } catch (error) {
          this.modal.showToast(error.message || "Não foi possível adicionar o evento.", "error");
        }
      }
    );

    row3.append(repeatCheck.wrapper, addEventBtn);
    addBox.append(row1, row2, row3);

    section.append(headerRow, hint, statusBanner, addBox);

    // Lista dos eventos agendados ordenados por prioridade
    const events = Array.isArray(this.draftConfig.scheduledEvents)
      ? this.draftConfig.scheduledEvents
      : [];

    if (events.length > 0) {
      const list = document.createElement("div");
      list.className = "batch-queue";
      list.style.maxHeight = "none";

      const themesMap = new Map(this.siteConfig.getThemeCatalog().map((t) => [t.id, t]));

      events.forEach((ev, idx) => {
        const evStatus = this.siteConfig.evaluateEventStatus(ev);
        const themeMeta = themesMap.get(ev.seasonalTheme);

        const item = document.createElement("div");
        item.className = `batch-item${ev.enabled ? "" : " is-duplicate"}`;

        const badge = document.createElement("span");
        if (!ev.enabled) {
          badge.className = "badge badge--shelf";
          badge.textContent = `Pausado • P${ev.priority}`;
        } else if (evStatus.status === "active") {
          badge.className = "badge badge--read";
          badge.textContent = `Ativo • P${ev.priority}`;
        } else if (evStatus.status === "upcoming") {
          badge.className = "badge badge--reading";
          badge.textContent = `Agendado • P${ev.priority}`;
        } else {
          badge.className = "badge badge--wishlist";
          badge.textContent = `Encerrado • P${ev.priority}`;
        }

        const info = document.createElement("div");
        info.className = "batch-item__info";
        const strong = document.createElement("strong");
        strong.textContent = `${themeMeta?.icon || "📅"} ${ev.title}`;
        const meta = document.createElement("span");
        meta.className = "book-card__meta";
        const periodStr = ev.repeatYearly
          ? `${ev.startDate.slice(8, 10)}/${ev.startDate.slice(5, 7)} a ${ev.endDate.slice(
              8,
              10
            )}/${ev.endDate.slice(5, 7)} (todo ano)`
          : `${formatDatePtBr(ev.startDate)} a ${formatDatePtBr(ev.endDate)}`;
        meta.textContent = `${periodStr} • Tema: ${themeMeta?.name || ev.seasonalTheme}`;
        info.append(strong, meta);

        const actions = document.createElement("div");
        actions.className = "sync-action-bar";

        const previewEvBtn = this.#createBtn("Prévia", "btn btn--ghost btn--sm", () => {
          this.previewingEventTitle = ev.title;
          this.siteConfig.previewConfig(
            {
              ...this.draftConfig,
              seasonalTheme: ev.seasonalTheme,
              customColors: ev.customColors,
              bannerEnabled: ev.bannerEnabled,
              bannerIcon: ev.bannerIcon,
              bannerText: ev.bannerText,
              bannerLink: ev.bannerLink,
            },
            { forcePreviewTheme: true }
          );
          this.#renderPage();
        });

        const upPrioBtn = this.#createBtn("▲", "btn btn--ghost btn--sm", () => {
          const nextPrio = Math.min(100, Number(ev.priority || 50) + 10);
          const updated = events
            .map((e, i) => (i === idx ? { ...e, priority: nextPrio } : e))
            .sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));
          this.draftConfig = this.siteConfig.previewConfig(
            { scheduledEvents: updated },
            { forcePreviewTheme: false }
          );
          this.#renderPage();
        });
        upPrioBtn.title = "Aumentar prioridade (+10)";

        const downPrioBtn = this.#createBtn("▼", "btn btn--ghost btn--sm", () => {
          const nextPrio = Math.max(1, Number(ev.priority || 50) - 10);
          const updated = events
            .map((e, i) => (i === idx ? { ...e, priority: nextPrio } : e))
            .sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));
          this.draftConfig = this.siteConfig.previewConfig(
            { scheduledEvents: updated },
            { forcePreviewTheme: false }
          );
          this.#renderPage();
        });
        downPrioBtn.title = "Diminuir prioridade (-10)";

        const toggleEvBtn = this.#createBtn(
          ev.enabled ? "Pausar" : "Ativar",
          "btn btn--secondary btn--sm",
          () => {
            const updated = events.map((e, i) =>
              i === idx ? { ...e, enabled: !e.enabled } : e
            );
            this.draftConfig = this.siteConfig.previewConfig(
              { scheduledEvents: updated },
              { forcePreviewTheme: false }
            );
            this.#renderPage();
          }
        );

        const removeEvBtn = this.#createBtn("Remover", "btn btn--ghost btn--sm", () => {
          const updated = events.filter((_, i) => i !== idx);
          this.draftConfig = this.siteConfig.previewConfig(
            { scheduledEvents: updated },
            { forcePreviewTheme: false }
          );
          this.#renderPage();
        });

        actions.append(previewEvBtn, upPrioBtn, downPrioBtn, toggleEvBtn, removeEvBtn);
        item.append(badge, info, actions);
        list.appendChild(item);
      });

      section.appendChild(list);
    }

    return section;
  }

  /* ------------------------------------------------------------------------
     Aba 2: Comportamento para Visitantes & Regras Globais
     ------------------------------------------------------------------------ */

  #buildVisitorsTab() {
    const container = document.createElement("div");
    container.className = "form-stack";

    const draft = this.draftConfig;

    const section = document.createElement("section");
    section.className = "form-subsection";

    const title = document.createElement("div");
    title.className = "form-subsection__title";
    title.textContent = "Preferências Padrão & Controle de Visitantes";

    const desc = document.createElement("p");
    desc.className = "lookup-feedback";
    desc.textContent =
      "Defina como o aplicativo se comporta para novos visitantes e usuários no Modo Convidado.";

    const schemeField = document.createElement("div");
    schemeField.className = "form-field";
    const schemeLabel = document.createElement("label");
    schemeLabel.className = "form-label";
    schemeLabel.htmlFor = "admin-default-scheme";
    schemeLabel.textContent = "Modo de cor padrão para novos visitantes";
    const schemeSelect = document.createElement("select");
    schemeSelect.id = "admin-default-scheme";
    schemeSelect.className = "input";
    for (const [val, text] of [
      ["auto", "Automático (segue o dispositivo do visitante)"],
      ["light", "Sempre Tema Claro por padrão"],
      ["dark", "Sempre Tema Escuro por padrão"],
    ]) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = text;
      opt.selected = draft.defaultColorScheme === val;
      schemeSelect.appendChild(opt);
    }
    schemeField.append(schemeLabel, schemeSelect);

    const goalField = this.#createField(
      "Meta anual de leitura sugerida (livros/ano)",
      "defaultAnnualGoal",
      "number",
      String(draft.defaultAnnualGoal || 12),
      "12"
    );
    const goalInput = goalField.querySelector("input");
    goalInput.min = "1";
    goalInput.max = "1000";

    const allowSignupsToggle = this.#createCheckbox(
      "allowSignups",
      "Permitir criação de novas contas no site (desmarque para fechar cadastros temporariamente)",
      Boolean(draft.allowSignups)
    );

    const sampleBtnToggle = this.#createCheckbox(
      "showSampleButton",
      "Exibir botão 'Carregar livros de exemplo' quando a estante estiver vazia",
      Boolean(draft.showSampleButton)
    );

    const maintenanceField = this.#createField(
      "Aviso institucional / manutenção global (opcional)",
      "maintenanceNotice",
      "text",
      draft.maintenanceNotice || "",
      "Ex.: Sistema em atualização hoje às 22h."
    );

    const syncVisitorDraft = () => {
      this.draftConfig = this.siteConfig.previewConfig({
        defaultColorScheme: schemeSelect.value,
        defaultAnnualGoal: Number(goalInput.value || 12),
        allowSignups: allowSignupsToggle.input.checked,
        showSampleButton: sampleBtnToggle.input.checked,
        maintenanceNotice: maintenanceField.querySelector("input").value,
      });
    };

    schemeSelect.addEventListener("change", syncVisitorDraft);
    goalInput.addEventListener("input", syncVisitorDraft);
    allowSignupsToggle.input.addEventListener("change", syncVisitorDraft);
    sampleBtnToggle.input.addEventListener("change", syncVisitorDraft);
    maintenanceField.querySelector("input").addEventListener("input", syncVisitorDraft);

    const saveBtn = this.#createBtn(
      "Salvar e publicar regras globais",
      "btn btn--primary btn--sm",
      async () => {
        syncVisitorDraft();
        await this.#runAsync(saveBtn, "Publicando...", async () => {
          await this.siteConfig.publishGlobalConfig(this.draftConfig);
          this.draftConfig = this.siteConfig.getPublishedConfig();
          this.#renderPage();
          this.modal.showToast("Regras globais publicadas para todos os visitantes!");
        });
      }
    );

    section.append(
      title,
      desc,
      schemeField,
      goalField,
      allowSignupsToggle.wrapper,
      sampleBtnToggle.wrapper,
      maintenanceField,
      saveBtn
    );
    container.appendChild(section);
    container.appendChild(this.#buildSampleCurationSection());

    return container;
  }

  /* ------------------------------------------------------------------------
     Métricas Globais da Plataforma (via RPC segura `get_admin_platform_stats`)
     ------------------------------------------------------------------------ */

  #buildPlatformMetricsBar() {
    const bar = document.createElement("section");
    bar.className = "form-subsection admin-metrics-bar";

    const top = document.createElement("div");
    top.className = "sidebar__section-header";

    const title = document.createElement("div");
    title.className = "form-subsection__title";
    title.textContent = "Métricas Globais da Plataforma (dados agregados anônimos)";

    const refreshBtn = this.#createBtn(
      this.platformStatsLoading ? "Atualizando..." : "Atualizar métricas",
      "btn btn--ghost btn--sm",
      () => {
        void this.#loadPlatformStats();
      }
    );
    refreshBtn.disabled = this.platformStatsLoading;

    top.append(title, refreshBtn);
    bar.appendChild(top);

    if (this.platformStatsError) {
      const err = document.createElement("p");
      err.className = "lookup-feedback";
      err.textContent = `Para ativar métricas globais, execute o SQL v4.0 na aba 'Banco SQL & RLS'. (${this.platformStatsError})`;
      bar.appendChild(err);
      return bar;
    }

    const s = this.platformStats || {
      total_users: "—",
      active_7d: "—",
      active_30d: "—",
      total_books: "—",
      public_shelves: "—",
    };

    const grid = document.createElement("div");
    grid.className = "stats-grid";
    grid.style.marginBottom = "0";
    grid.append(
      this.#createMetricItem("Total de contas", String(s.total_users)),
      this.#createMetricItem("Ativos (7d / 30d)", `${s.active_7d} / ${s.active_30d}`),
      this.#createMetricItem("Livros na plataforma", String(s.total_books)),
      this.#createMetricItem("Estantes públicas", String(s.public_shelves))
    );

    bar.appendChild(grid);
    return bar;
  }

  async #loadPlatformStats() {
    const supa = this.cloud.getActiveSupabaseRepository();
    if (!supa) return;
    this.platformStatsLoading = true;
    this.platformStatsError = "";
    try {
      this.platformStats = await supa.fetchAdminPlatformStats();
    } catch (error) {
      this.platformStatsError = error.message || "RPC indisponível";
    } finally {
      this.platformStatsLoading = false;
      if (this.isPageOpen) {
        this.#renderPage();
      }
    }
  }

  /* ------------------------------------------------------------------------
     Curadoria Dinâmica de Livros de Exemplo (Visitantes & Curadoria)
     ------------------------------------------------------------------------ */

  #buildSampleCurationSection() {
    const section = document.createElement("section");
    section.className = "form-subsection";

    const title = document.createElement("div");
    title.className = "form-subsection__title";
    title.textContent = "Curadoria Dinâmica de Livros de Exemplo";

    const hint = document.createElement("p");
    hint.className = "lookup-feedback";
    hint.textContent =
      "Defina os livros carregados quando novos visitantes clicarem em 'Carregar livros de exemplo' (ex.: alinhe os títulos ao tema sazonal ativo). Se a lista ficar vazia, o sistema usa os 5 livros padrão.";

    const currentList = Array.isArray(this.draftConfig.customSampleBooks)
      ? this.draftConfig.customSampleBooks
      : [];

    const addBox = document.createElement("div");
    addBox.className = "form-stack";
    addBox.style.padding = "0.75rem";
    addBox.style.border = "1px dashed var(--color-border-strong)";
    addBox.style.borderRadius = "var(--radius-md)";

    const row1 = document.createElement("div");
    row1.className = "form-row--three form-row";
    const titleField = this.#createField("Título *", "sampleTitle", "text", "", "Ex.: Um Conto de Natal");
    const authorField = this.#createField("Autor *", "sampleAuthor", "text", "", "Ex.: Charles Dickens");
    const catField = this.#createField("Categoria", "sampleCategory", "text", "Clássicos", "Clássicos");
    row1.append(titleField, authorField, catField);

    const row2 = document.createElement("div");
    row2.className = "form-row--three form-row";
    const yearField = this.#createField("Ano", "sampleYear", "number", "", "1843");
    const pagesField = this.#createField("Páginas", "samplePages", "number", "", "128");
    const isbnField = this.#createField("ISBN (opcional)", "sampleIsbn", "text", "", "978...");
    row2.append(yearField, pagesField, isbnField);

    const addBtn = this.#createBtn("+ Adicionar livro à curadoria", "btn btn--secondary btn--sm", () => {
      const t = titleField.querySelector("input").value.trim();
      const a = authorField.querySelector("input").value.trim();
      if (!t || !a) {
        this.modal.showToast("Informe título e autor do livro de exemplo.", "error");
        return;
      }
      const next = [
        ...currentList,
        {
          title: t,
          author: a,
          categoryName: catField.querySelector("input").value.trim() || "Destaques",
          year: yearField.querySelector("input").value ? Number(yearField.querySelector("input").value) : null,
          pages: pagesField.querySelector("input").value ? Number(pagesField.querySelector("input").value) : null,
          isbn: isbnField.querySelector("input").value.trim(),
        },
      ];
      this.draftConfig = this.siteConfig.previewConfig(
        { customSampleBooks: next },
        { forcePreviewTheme: false }
      );
      this.#renderPage();
      this.modal.showToast(`"${t}" adicionado à curadoria! Clique em Publicar para ativar.`);
    });

    addBox.append(row1, row2, addBtn);
    section.append(title, hint, addBox);

    if (currentList.length > 0) {
      const list = document.createElement("div");
      list.className = "batch-queue";
      currentList.forEach((book, idx) => {
        const item = document.createElement("div");
        item.className = "batch-item";
        const info = document.createElement("div");
        info.className = "batch-item__info";
        const strong = document.createElement("strong");
        strong.textContent = book.title;
        const meta = document.createElement("span");
        meta.className = "book-card__meta";
        meta.textContent = [book.author, book.categoryName, book.year, book.pages ? `${book.pages} págs.` : ""]
          .filter(Boolean)
          .join(" • ");
        info.append(strong, meta);

        const rmBtn = this.#createBtn("Remover", "btn btn--ghost btn--sm", () => {
          const next = currentList.filter((_, i) => i !== idx);
          this.draftConfig = this.siteConfig.previewConfig(
            { customSampleBooks: next },
            { forcePreviewTheme: false }
          );
          this.#renderPage();
        });
        item.append(info, rmBtn);
        list.appendChild(item);
      });
      section.appendChild(list);
    }

    const actions = document.createElement("div");
    actions.className = "sync-action-bar";

    const publishSamplesBtn = this.#createBtn(
      "Publicar curadoria para todos",
      "btn btn--primary btn--sm",
      async () => {
        await this.#runAsync(publishSamplesBtn, "Publicando...", async () => {
          await this.siteConfig.publishGlobalConfig(this.draftConfig);
          this.draftConfig = this.siteConfig.getPublishedConfig();
          this.#renderPage();
          this.modal.showToast("Curadoria de livros de exemplo publicada!");
        });
      }
    );

    const clearSamplesBtn = this.#createBtn(
      "Restaurar livros de exemplo padrão",
      "btn btn--ghost btn--sm",
      () => {
        this.draftConfig = this.siteConfig.previewConfig(
          { customSampleBooks: [] },
          { forcePreviewTheme: false }
        );
        this.#renderPage();
        this.modal.showToast("Curadoria limpa na prévia. Clique em Publicar para confirmar.");
      }
    );

    actions.append(publishSamplesBtn, clearSamplesBtn);
    section.appendChild(actions);
    return section;
  }

  /* ------------------------------------------------------------------------
     Aba: Moderação de Estantes Públicas e Gestão de Administradores
     ------------------------------------------------------------------------ */

  #buildModerationTab() {
    const container = document.createElement("div");
    container.className = "form-stack";

    const topBar = document.createElement("div");
    topBar.className = "sync-action-bar";

    const loadBtn = this.#createBtn(
      this.moderationLoading ? "Carregando..." : "Carregar estantes públicas e contas",
      "btn btn--primary btn--sm",
      () => {
        void this.#loadModerationData();
      }
    );
    loadBtn.disabled = this.moderationLoading;
    topBar.appendChild(loadBtn);
    container.appendChild(topBar);

    if (this.moderationError) {
      const err = document.createElement("p");
      err.className = "lookup-feedback";
      err.textContent = `Erro ao consultar RPCs de moderação (execute o SQL v4.0 na aba 'Banco SQL & RLS'): ${this.moderationError}`;
      container.appendChild(err);
    }

    // 1. Moderação de Estantes Públicas
    const shelvesSec = document.createElement("section");
    shelvesSec.className = "form-subsection";
    const shelvesTitle = document.createElement("div");
    shelvesTitle.className = "form-subsection__title";
    shelvesTitle.textContent = `Estantes Públicas Ativas (${Array.isArray(this.publicShelves) ? this.publicShelves.length : 0})`;
    shelvesSec.appendChild(shelvesTitle);

    if (!Array.isArray(this.publicShelves)) {
      const p = document.createElement("p");
      p.className = "book-card__meta";
      p.textContent = "Clique em 'Carregar estantes públicas e contas' acima para listar.";
      shelvesSec.appendChild(p);
    } else if (this.publicShelves.length === 0) {
      const p = document.createElement("p");
      p.className = "book-card__meta";
      p.textContent = "Nenhuma estante pública ativa no momento.";
      shelvesSec.appendChild(p);
    } else {
      const list = document.createElement("div");
      list.className = "batch-queue";
      list.style.maxHeight = "none";

      for (const shelf of this.publicShelves) {
        const row = document.createElement("div");
        row.className = "batch-item";

        const info = document.createElement("div");
        info.className = "batch-item__info";
        const strong = document.createElement("strong");
        strong.textContent = `${shelf.display_name || "Sem nome"} (@${shelf.slug || "sem-slug"})`;
        const meta = document.createElement("span");
        meta.className = "book-card__meta";
        meta.textContent = `${shelf.book_count || 0} livros • Atualizado em ${new Date(
          shelf.updated_at
        ).toLocaleDateString("pt-BR")}`;
        info.append(strong, meta);

        const actions = document.createElement("div");
        actions.className = "sync-action-bar";

        if (shelf.slug) {
          const openLink = document.createElement("a");
          openLink.className = "btn btn--secondary btn--sm";
          openLink.href = `${window.location.origin}${window.location.pathname}?perfil=${encodeURIComponent(
            shelf.slug
          )}`;
          openLink.target = "_blank";
          openLink.rel = "noopener noreferrer";
          openLink.textContent = "Abrir link";
          actions.appendChild(openLink);
        }

        const unpubBtn = this.#createBtn("Despublicar", "btn btn--danger btn--sm", async () => {
          await this.#runAsync(unpubBtn, "Removendo...", async () => {
            const supa = this.cloud.getActiveSupabaseRepository();
            await supa.adminUnpublishShelf(shelf.user_id);
            this.modal.showToast(`Estante @${shelf.slug || ""} despublicada.`);
            await this.#loadModerationData();
            await this.#loadPlatformStats();
          });
        });

        actions.appendChild(unpubBtn);
        row.append(info, actions);
        list.appendChild(row);
      }
      shelvesSec.appendChild(list);
    }
    container.appendChild(shelvesSec);

    // 2. Gestão de Administradores
    const usersSec = document.createElement("section");
    usersSec.className = "form-subsection";
    const usersTitle = document.createElement("div");
    usersTitle.className = "form-subsection__title";
    usersTitle.textContent = `Gestão de Administradores (${Array.isArray(this.adminUsers) ? this.adminUsers.length : 0} contas)`;
    usersSec.appendChild(usersTitle);

    if (!Array.isArray(this.adminUsers)) {
      const p = document.createElement("p");
      p.className = "book-card__meta";
      p.textContent = "Clique em 'Carregar estantes públicas e contas' para gerenciar permissões.";
      usersSec.appendChild(p);
    } else if (this.adminUsers.length === 0) {
      const p = document.createElement("p");
      p.className = "book-card__meta";
      p.textContent = "Nenhuma conta encontrada.";
      usersSec.appendChild(p);
    } else {
      const currentUserId = this.auth.getUser()?.id;
      const list = document.createElement("div");
      list.className = "batch-queue";
      list.style.maxHeight = "none";

      for (const u of this.adminUsers) {
        const row = document.createElement("div");
        row.className = "batch-item";

        const badge = document.createElement("span");
        badge.className = `badge ${u.is_admin ? "badge--read" : "badge--shelf"}`;
        badge.textContent = u.is_admin ? "Admin" : "Usuário";

        const info = document.createElement("div");
        info.className = "batch-item__info";
        const strong = document.createElement("strong");
        strong.textContent = u.display_name || u.email;
        const meta = document.createElement("span");
        meta.className = "book-card__meta";
        const lastLogin = u.last_sign_in_at
          ? `Último acesso: ${new Date(u.last_sign_in_at).toLocaleDateString("pt-BR")}`
          : "Sem login recente";
        meta.textContent = `${u.email} • ${lastLogin}`;
        info.append(strong, meta);

        const isSelf = u.user_id === currentUserId;
        const toggleBtn = this.#createBtn(
          u.is_admin ? "Remover Admin" : "Promover a Admin",
          u.is_admin ? "btn btn--ghost btn--sm" : "btn btn--secondary btn--sm",
          async () => {
            await this.#runAsync(toggleBtn, "Salvando...", async () => {
              const supa = this.cloud.getActiveSupabaseRepository();
              await supa.adminSetUserAdmin(u.user_id, !u.is_admin);
              this.modal.showToast(
                !u.is_admin
                  ? `${u.email} promovido a administrador!`
                  : `Permissão de administrador removida de ${u.email}.`
              );
              await this.#loadModerationData();
            });
          }
        );
        if (isSelf && u.is_admin) {
          toggleBtn.disabled = true;
          toggleBtn.title = "Você não pode remover seu próprio acesso de administrador.";
        }

        row.append(badge, info, toggleBtn);
        list.appendChild(row);
      }
      usersSec.appendChild(list);
    }
    container.appendChild(usersSec);

    return container;
  }

  async #loadModerationData() {
    const supa = this.cloud.getActiveSupabaseRepository();
    if (!supa) return;
    this.moderationLoading = true;
    this.moderationError = "";
    this.#renderPage();
    try {
      const [shelves, users] = await Promise.all([
        supa.fetchAdminPublicShelves(),
        supa.fetchAdminUsers(),
      ]);
      this.publicShelves = shelves;
      this.adminUsers = users;
    } catch (error) {
      this.moderationError = error.message || "Falha ao carregar dados de moderação.";
    } finally {
      this.moderationLoading = false;
      if (this.isPageOpen) {
        this.#renderPage();
      }
    }
  }

  /* ------------------------------------------------------------------------
     Aba 3: Configuração Supabase, URLs de Redirecionamento e Gerador config.js
     ------------------------------------------------------------------------ */

  #buildSupabaseConfigTab() {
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
          this.#renderPage();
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
        this.#renderPage();
      } catch (error) {
        this.modal.showToast(error.message, "error");
      }
    });

    container.appendChild(form);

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

  /* ------------------------------------------------------------------------
     Aba 4: Script SQL Completo
     ------------------------------------------------------------------------ */

  #buildSqlTab() {
    const container = document.createElement("div");
    container.className = "form-stack";

    const desc = document.createElement("p");
    desc.className = "lookup-feedback";
    desc.textContent =
      "Script SQL v4.0: inclui a tabela pública site_settings (temas comemorativos, presets, agendamento, histórico de alterações e regras globais), coluna is_admin protegida por trigger e funções RPC seguras.";

    const copyBtn = this.#createBtn(
      "Copiar SQL completo",
      "btn btn--primary btn--sm",
      async () => {
        await this.#copyText(
          SupabaseRepository.SQL_SETUP,
          "Script SQL copiado para a área de transferência!"
        );
      }
    );

    const pre = document.createElement("pre");
    pre.className = "sql-hint__code";
    pre.style.maxHeight = "380px";
    pre.textContent = SupabaseRepository.SQL_SETUP;

    container.append(desc, copyBtn, pre);
    return container;
  }

  /* ------------------------------------------------------------------------
     Aba 5: Health Check de Integrações, PWA e Segurança de Sessão
     ------------------------------------------------------------------------ */

  #buildPwaDiagnosticsTab() {
    const container = document.createElement("div");
    container.className = "form-stack";

    // Bloco 1: Health Check de Integrações (Supabase Auth, PostgREST, Storage, Google Books, Open Library)
    const healthBox = document.createElement("section");
    healthBox.className = "form-subsection";

    const healthHeader = document.createElement("div");
    healthHeader.className = "sidebar__section-header";
    healthHeader.style.flexWrap = "wrap";
    healthHeader.style.gap = "0.5rem";

    const healthTitle = document.createElement("div");
    healthTitle.className = "form-subsection__title";
    healthTitle.textContent = "Health Check de Integrações & APIs de ISBN";

    const testServicesBtn = this.#createBtn(
      this.healthCheckRunning ? "Testando serviços..." : "Testar serviços",
      "btn btn--primary btn--sm",
      () => {
        void this.#runHealthCheck();
      }
    );
    testServicesBtn.disabled = this.healthCheckRunning;

    healthHeader.append(healthTitle, testServicesBtn);

    const healthHint = document.createElement("p");
    healthHint.className = "lookup-feedback";
    healthHint.textContent = this.healthCheckCheckedAt
      ? `Última verificação às ${this.healthCheckCheckedAt}. Mede disponibilidade e latência em milissegundos.`
      : "Verifica em tempo real a disponibilidade e o tempo de resposta (ms) do Supabase Auth, PostgREST, Storage (book-covers), BrasilAPI (CBL), Google Books API e Open Library API.";

    healthBox.append(healthHeader, healthHint);

    if (Array.isArray(this.healthCheckResults) && this.healthCheckResults.length > 0) {
      const isbnProviders = this.healthCheckResults.filter((item) => item.isIsbnProvider);
      const isbnFailures = isbnProviders.filter((item) => !item.ok);
      if (isbnFailures.length > 0) {
        const alertBanner = document.createElement("div");
        alertBanner.className = "overdue-banner";
        alertBanner.style.marginBottom = "0";
        const alertSpan = document.createElement("span");
        const failedNames = isbnFailures.map((item) => item.name).join(", ");
        alertSpan.textContent =
          isbnFailures.length === isbnProviders.length
            ? "Alerta: todas as APIs de busca ISBN (BrasilAPI, Google Books e Open Library) estão indisponíveis no momento."
            : `Aviso: ${failedNames} está indisponível. O sistema usará automaticamente as demais APIs de ISBN como fallback.`;
        alertBanner.appendChild(alertSpan);
        healthBox.appendChild(alertBanner);
      }

      const resultsList = document.createElement("div");
      resultsList.className = "batch-queue";
      resultsList.style.maxHeight = "none";

      for (const item of this.healthCheckResults) {
        const row = document.createElement("div");
        row.className = "batch-item";

        const badge = document.createElement("span");
        if (!item.ok) {
          badge.className = "badge badge--overdue";
          badge.textContent = "Indisponível";
        } else if (item.latencyMs > 2000) {
          badge.className = "badge badge--reading";
          badge.textContent = `Lento (${item.latencyMs} ms)`;
        } else {
          badge.className = "badge badge--read";
          badge.textContent = `Online (${item.latencyMs} ms)`;
        }

        const info = document.createElement("div");
        info.className = "batch-item__info";
        const nameEl = document.createElement("strong");
        nameEl.textContent = item.name;
        const detailEl = document.createElement("span");
        detailEl.className = "book-card__meta";
        detailEl.textContent = item.detail;
        info.append(nameEl, detailEl);

        row.append(badge, info);
        resultsList.appendChild(row);
      }

      healthBox.appendChild(resultsList);
    }

    container.appendChild(healthBox);

    // Bloco 2: Métricas Locais e PWA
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
        `Auto-logout 3 dias • ${
          this.auth.isSessionStorageMode() ? "Volátil (sessionStorage)" : "Persistente (localStorage)"
        }`
      )
    );

    container.appendChild(metricsGrid);

    // Bloco 3: Segurança da Sessão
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
      this.#renderPage();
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
          this.closeAdminPage();
          this.modal.showToast("Todas as sessões foram revogadas com sucesso.");
        });
      }
    );

    sessionBox.append(sessionTitle, sessionLabel, globalSignOutBtn);
    container.appendChild(sessionBox);

    // Bloco 4: Manutenção & Sync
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
          this.#renderPage();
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

  async #runHealthCheck() {
    this.healthCheckRunning = true;
    this.#renderPage();

    const cfg = this.auth.getConfig();
    const token = await this.auth.getValidAccessToken().catch(() => null);
    const hasSupabase = Boolean(cfg.projectUrl && cfg.anonKey);

    const baseHeaders = hasSupabase
      ? {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${token || cfg.anonKey}`,
          "Content-Type": "application/json",
        }
      : {};

    const checks = [
      {
        name: "Supabase Auth (GoTrue)",
        isIsbnProvider: false,
        run: async () => {
          if (!hasSupabase) throw new Error("Projeto Supabase não configurado.");
          const res = await this.#timedFetch(`${cfg.projectUrl}/auth/v1/user`, {
            method: "GET",
            headers: baseHeaders,
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return "Sessão JWT e endpoint de autenticação operacionais";
        },
      },
      {
        name: "Supabase PostgREST (Banco RLS)",
        isIsbnProvider: false,
        run: async () => {
          if (!hasSupabase) throw new Error("Projeto Supabase não configurado.");
          const res = await this.#timedFetch(
            `${cfg.projectUrl}/rest/v1/site_settings?select=id&limit=1`,
            {
              method: "GET",
              headers: baseHeaders,
            }
          );
          if (!res.ok) throw new Error(`HTTP ${res.status} (verifique o SQL v3.5)`);
          return "Consultas REST e políticas RLS respondendo normalmente";
        },
      },
      {
        name: "Supabase Storage (book-covers)",
        isIsbnProvider: false,
        run: async () => {
          if (!hasSupabase) throw new Error("Projeto Supabase não configurado.");
          const res = await this.#timedFetch(
            `${cfg.projectUrl}/storage/v1/object/list/book-covers`,
            {
              method: "POST",
              headers: baseHeaders,
              body: JSON.stringify({ prefix: "", limit: 1 }),
            }
          );
          if (!res.ok) throw new Error(`HTTP ${res.status} (verifique o bucket book-covers)`);
          return "Bucket book-covers acessível para upload e leitura de capas";
        },
      },
      {
        name: "BrasilAPI (CBL / Mercado Editorial)",
        isIsbnProvider: true,
        run: async () => {
          const res = await this.#timedFetch(
            `${LOOKUP_CONFIG.BRASIL_API_ISBN}/9788576082675`,
            { method: "GET" }
          );
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return "Base brasileira (CBL / Mercado Editorial) ativa para livros e mangás nacionais";
        },
      },
      {
        name: "Google Books API (Busca ISBN)",
        isIsbnProvider: true,
        run: async () => {
          const res = await this.#timedFetch(
            `${LOOKUP_CONFIG.GOOGLE_BOOKS_API}?q=isbn:9788576082675&maxResults=1`,
            { method: "GET" }
          );
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return "Busca primária de metadados e capas por ISBN ativa";
        },
      },
      {
        name: "Open Library API (Fallback ISBN)",
        isIsbnProvider: true,
        run: async () => {
          const res = await this.#timedFetch(
            `${LOOKUP_CONFIG.OPEN_LIBRARY_SEARCH_API}?isbn=9788576082675&limit=1`,
            { method: "GET" }
          );
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return "API secundária (fallback) de ISBN e capas ativa";
        },
      },
    ];

    const results = await Promise.all(
      checks.map(async (check) => {
        const started = performance.now();
        try {
          const detail = await check.run();
          const latencyMs = Math.max(1, Math.round(performance.now() - started));
          return {
            name: check.name,
            isIsbnProvider: check.isIsbnProvider,
            ok: true,
            latencyMs,
            detail,
          };
        } catch (error) {
          const latencyMs = Math.max(1, Math.round(performance.now() - started));
          return {
            name: check.name,
            isIsbnProvider: check.isIsbnProvider,
            ok: false,
            latencyMs,
            detail: `Falha na verificação: ${error.message || "sem resposta"}`,
          };
        }
      })
    );

    this.healthCheckResults = results;
    this.healthCheckCheckedAt = new Date().toLocaleTimeString("pt-BR");
    this.healthCheckRunning = false;
    if (this.isPageOpen) {
      this.#renderPage();
    }
  }

  async #timedFetch(url, options = {}) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (error) {
      if (error?.name === "AbortError") {
        throw new Error("Tempo limite excedido (8s)");
      }
      throw error;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  /* ------------------------------------------------------------------------
     Aba 6: Histórico de Alterações (Audit Log) com Reversão em 1 Clique
     ------------------------------------------------------------------------ */

  #buildAuditLogTab() {
    const container = document.createElement("div");
    container.className = "form-stack";

    const section = document.createElement("section");
    section.className = "form-subsection";

    const title = document.createElement("div");
    title.className = "form-subsection__title";
    title.textContent = "Histórico de Alterações Publicadas (Audit Log)";

    const desc = document.createElement("p");
    desc.className = "lookup-feedback";
    desc.textContent =
      "Toda publicação feita no painel administrativo registra automaticamente data, hora, autor e resumo da mudança. Clique em 'Reverter para esta versão' para restaurar qualquer estado anterior.";

    section.append(title, desc);

    const entries = this.siteConfig.getPublishedConfig().auditLog || [];
    if (entries.length === 0) {
      const empty = document.createElement("p");
      empty.className = "book-card__meta";
      empty.textContent =
        "Nenhuma alteração registrada ainda. As próximas publicações aparecerão aqui automaticamente.";
      section.appendChild(empty);
      container.appendChild(section);
      return container;
    }

    const list = document.createElement("div");
    list.className = "batch-queue";
    list.style.maxHeight = "none";

    entries.forEach((entry, index) => {
      const item = document.createElement("div");
      item.className = "batch-item";

      const info = document.createElement("div");
      info.className = "batch-item__info";

      const summaryEl = document.createElement("strong");
      summaryEl.style.whiteSpace = "normal";
      summaryEl.textContent = entry.summary;

      const metaEl = document.createElement("span");
      metaEl.className = "book-card__meta";
      const formattedDate = new Date(entry.at).toLocaleString("pt-BR");
      metaEl.textContent = `${formattedDate} • por ${entry.author}`;

      info.append(summaryEl, metaEl);

      if (index === 0) {
        const currentBadge = document.createElement("span");
        currentBadge.className = "badge badge--read";
        currentBadge.textContent = "Versão atual";
        item.append(info, currentBadge);
      } else {
        const revertBtn = this.#createBtn(
          "Reverter para esta versão",
          "btn btn--secondary btn--sm",
          async () => {
            await this.#runAsync(revertBtn, "Revertendo...", async () => {
              await this.siteConfig.revertToAuditEntry(entry.id);
              this.draftConfig = this.siteConfig.getPublishedConfig();
              this.#renderPage();
              this.modal.showToast("Configuração revertida e publicada com sucesso!");
            });
          }
        );
        item.append(info, revertBtn);
      }

      list.appendChild(item);
    });

    section.appendChild(list);
    container.appendChild(section);
    return container;
  }

  /* ------------------------------------------------------------------------
     Auxiliares de UI
     ------------------------------------------------------------------------ */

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

  #downloadJson(content, filename) {
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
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
