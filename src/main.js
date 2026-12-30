import { SUPABASE_PUBLIC_CONFIG } from "./config.js";
import {
  SORT_OPTIONS,
  STATUS_FILTERS,
  VIRTUAL_CATEGORIES,
} from "./domain/constants.js";
import { CloudSyncRepository } from "./repositories/CloudSyncRepository.js";
import { IndexedDbRepository } from "./repositories/IndexedDbRepository.js";
import { AuthService } from "./services/AuthService.js";
import { BookLookupService } from "./services/BookLookupService.js";
import { CoverCacheService } from "./services/CoverCacheService.js";
import { CoverUploadService } from "./services/CoverUploadService.js";
import { PdfReportService } from "./services/PdfReportService.js";
import { LibraryService } from "./services/LibraryService.js";
import { LoanReminderService } from "./services/LoanReminderService.js";
import { ShareService } from "./services/ShareService.js";
import { SiteConfigService } from "./services/SiteConfigService.js";
import { AdminView } from "./ui/AdminView.js";
import { AuthView } from "./ui/AuthView.js";
import { BarcodeScanner } from "./ui/BarcodeScanner.js";
import { BatchScanView } from "./ui/BatchScanView.js";
import { BookView } from "./ui/BookView.js";
import { CategoryView } from "./ui/CategoryView.js";
import { CloudSyncView } from "./ui/CloudSyncView.js";
import { DrawerManager } from "./ui/DrawerManager.js";
import { ModalManager } from "./ui/ModalManager.js";
import { PublicProfileView } from "./ui/PublicProfileView.js";
import { PwaManager } from "./ui/PwaManager.js";
import { SeriesView } from "./ui/SeriesView.js";
import { SettingsView } from "./ui/SettingsView.js";
import { StatsView } from "./ui/StatsView.js";
import { ThemeManager } from "./ui/ThemeManager.js";
import { renderAnnualRecapPng } from "./utils/AnnualRecapRenderer.js";
import { renderQuoteCardPng } from "./utils/QuoteCardRenderer.js";
import { parsePublicationCode } from "./utils/validators.js";

/**
 * Composition Root da aplicação Minha Biblioteca v3.6.
 * Orquestra autenticação multiusuário (Supabase Auth + RLS), painel exclusivo de
 * administração, central de configurações e backup, sincronização granular,
 * upload de capas, séries, estante pública compartilhável, scanner ISBN e PWA.
 */
const BOOKS_BATCH_SIZE = 24;
const SEARCH_DEBOUNCE_MS = 150;
const VIEW_MODE_STORAGE_KEY = "minha_biblioteca_view_mode";
const STATS_EXPANDED_STORAGE_KEY = "minha_biblioteca_stats_expanded";

function readSavedViewMode() {
  try {
    const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return ["grid", "list", "table"].includes(saved) ? saved : "grid";
  } catch {
    return "grid";
  }
}

function readSavedStatsExpanded() {
  try {
    return window.localStorage.getItem(STATS_EXPANDED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

class LibraryApp {
  constructor(localRepository) {
    this.authService = new AuthService({
      defaultConfig: SUPABASE_PUBLIC_CONFIG,
    });
    this.siteConfigService = new SiteConfigService({
      authService: this.authService,
    });
    this.localRepository = localRepository;
    this.repository = new CloudSyncRepository(this.localRepository, {
      authService: this.authService,
    });
    this.service = new LibraryService(this.repository);
    this.repository.setPublicSnapshotBuilder(() => this.service.getShareableData());

    this.lookupService = new BookLookupService();
    this.coverCacheService = new CoverCacheService({ localRepository: this.localRepository });
    this.pdfReportService = new PdfReportService();
    this.loanReminderService = new LoanReminderService();
    this.coverUploadService = new CoverUploadService({
      cloudRepository: this.repository,
    });
    this.shareService = new ShareService({
      cloudRepository: this.repository,
    });
    this.scanner = new BarcodeScanner();
    this.modal = new ModalManager();
    this.batchScanView = new BatchScanView({
      scanner: this.scanner,
      lookupService: this.lookupService,
      libraryService: this.service,
      modalManager: this.modal,
      onBatchSaved: ({ addedCount, skippedCount }) => {
        this.#render();
        this.modal.showToast(
          `Lote concluído: ${addedCount} ${
            addedCount === 1 ? "livro adicionado" : "livros adicionados"
          }${skippedCount > 0 ? ` (${skippedCount} duplicados ignorados)` : ""}!`
        );
      },
    });

    this.uiState = {
      activeCategoryId: VIRTUAL_CATEGORIES.ALL,
      activeSmartShelfId: "",
      activeSeries: "",
      status: STATUS_FILTERS.ALL,
      shelfLocation: "",
      activeTag: "",
      search: "",
      sortBy: SORT_OPTIONS.RECENT,
      viewMode: readSavedViewMode(),
      statsExpanded: readSavedStatsExpanded(),
      visibleLimit: BOOKS_BATCH_SIZE,
      selectionMode: false,
      selectedBookIds: new Set(),
    };
    this.searchDebounceTimer = null;

    this.elements = {
      appShell: document.getElementById("app-shell"),
      publicProfileRoot: document.getElementById("public-profile-root"),
      sidebar: document.getElementById("app-sidebar"),
      drawerBackdrop: document.getElementById("drawer-backdrop"),
      btnMenuToggle: document.getElementById("btn-menu-toggle"),
      btnDrawerClose: document.getElementById("btn-drawer-close"),
      accountCard: document.getElementById("btn-account-card"),
      btnAdminPanel: document.getElementById("btn-admin-panel"),
      adminPageRoot: document.getElementById("admin-page-root"),
      catalogViewRoot: document.getElementById("catalog-view-root"),
      accountAvatar: document.getElementById("account-avatar"),
      accountName: document.getElementById("account-name"),
      accountSubtitle: document.getElementById("account-subtitle"),
      btnShareShelf: document.getElementById("btn-share-shelf"),
      activeCategoryTitle: document.getElementById("active-category-title"),
      libraryStats: document.getElementById("library-stats"),
      overdueBanner: document.getElementById("overdue-banner"),
      statsPanel: document.getElementById("stats-panel"),
      btnToggleStats: document.getElementById("btn-toggle-stats"),
      catalogToolbar: document.getElementById("catalog-toolbar"),
      seriesFilterBanner: document.getElementById("series-filter-banner"),
      tagFilterBar: document.getElementById("tag-filter-bar"),
      seriesContainer: document.getElementById("series-container"),
      booksContainer: document.getElementById("books-container"),
      searchInput: document.getElementById("search-input"),
      locationFilter: document.getElementById("location-filter"),
      statusFilter: document.getElementById("status-filter"),
      sortSelect: document.getElementById("sort-select"),
      btnBatchScan: document.getElementById("btn-batch-scan"),
      btnMultiEdit: document.getElementById("btn-multi-edit"),
      btnNewBook: document.getElementById("btn-new-book"),
      btnNewCategory: document.getElementById("btn-new-category"),
      btnViewGrid: document.getElementById("btn-view-grid"),
      btnViewList: document.getElementById("btn-view-list"),
      btnViewTable: document.getElementById("btn-view-table"),
      btnCloudSync: document.getElementById("btn-cloud-sync"),
      cloudSyncDot: document.getElementById("cloud-sync-dot"),
      cloudSyncStatus: document.getElementById("cloud-sync-status"),
      btnThemeToggle: document.getElementById("btn-theme-toggle"),
      btnUserSettings: document.getElementById("btn-user-settings"),
      btnInstallPwa: document.getElementById("btn-install-pwa"),
    };

    this.publicProfileView = new PublicProfileView(this.elements.publicProfileRoot);
    this.themeManager = new ThemeManager(this.repository, this.elements.btnThemeToggle, {
      siteConfigService: this.siteConfigService,
    });
    this.drawer = new DrawerManager({
      sidebar: this.elements.sidebar,
      backdrop: this.elements.drawerBackdrop,
      openButton: this.elements.btnMenuToggle,
      closeButton: this.elements.btnDrawerClose,
    });

    this.adminView = new AdminView(
      {
        adminButton: this.elements.btnAdminPanel,
        adminPageRoot: this.elements.adminPageRoot,
        catalogRoot: this.elements.catalogViewRoot,
      },
      {
        authService: this.authService,
        cloudRepository: this.repository,
        localRepository: this.localRepository,
        siteConfigService: this.siteConfigService,
        modalManager: this.modal,
        onRemoteSnapshotApplied: (snapshot) => {
          this.repository.runWithoutRemotePush(() => {
            this.service.restoreStateSnapshot(snapshot);
          });
          this.#render();
        },
        onSignedOut: () => {
          this.repository.clearLocalUserData();
          this.service.restoreStateSnapshot({
            books: [],
            categories: [],
            settings: this.repository.loadSettings(),
          });
          this.#render();
        },
      }
    );

    this.authView = new AuthView(
      {
        accountCard: this.elements.accountCard,
        accountAvatar: this.elements.accountAvatar,
        accountName: this.elements.accountName,
        accountSubtitle: this.elements.accountSubtitle,
        btnShareShelf: this.elements.btnShareShelf,
      },
      {
        authService: this.authService,
        cloudRepository: this.repository,
        localRepository: this.localRepository,
        libraryService: this.service,
        shareService: this.shareService,
        siteConfigService: this.siteConfigService,
        modalManager: this.modal,
        onOpenAdminModal: () => {
          this.modal.close();
          void this.adminView.openAdminPage("visual");
        },
        onAuthenticatedSync: async ({ mergeGuestData }) => {
          const result = await this.repository.syncNow({
            interactive: true,
            strategy: mergeGuestData ? "merge" : "replace-local",
          });
          if (result.snapshot) {
            this.repository.runWithoutRemotePush(() => {
              this.service.restoreStateSnapshot(result.snapshot);
            });
          }
          this.#render();
          this.modal.showToast(
            mergeGuestData
              ? "Acervo mesclado e sincronizado com sua conta!"
              : "Dados da sua conta carregados com sucesso!"
          );
        },
        onSignedOut: () => {
          this.repository.clearLocalUserData();
          this.service.restoreStateSnapshot({
            books: [],
            categories: [],
            settings: this.repository.loadSettings(),
          });
          this.#render();
        },
      }
    );

    this.cloudSyncView = new CloudSyncView(
      {
        statusButton: this.elements.btnCloudSync,
        statusDot: this.elements.cloudSyncDot,
        statusText: this.elements.cloudSyncStatus,
      },
      {
        cloudRepository: this.repository,
        localRepository: this.localRepository,
        authService: this.authService,
        modalManager: this.modal,
        onOpenAuthModal: () => this.authView.openAccountModal(),
        onRemoteSnapshotApplied: (snapshot) => {
          this.repository.runWithoutRemotePush(() => {
            this.service.restoreStateSnapshot(snapshot);
          });
          this.#render();
        },
      }
    );

    this.settingsView = new SettingsView(this.elements.btnUserSettings, {
      libraryService: this.service,
      localRepository: this.localRepository,
      themeManager: this.themeManager,
      siteConfigService: this.siteConfigService,
      modalManager: this.modal,
      onDataImported: (toastMessage) => {
        this.uiState.activeCategoryId = VIRTUAL_CATEGORIES.ALL;
        this.uiState.activeSeries = "";
        this.uiState.activeTag = "";
        this.#resetPagination();
        this.#render();
        this.modal.showToast(toastMessage);
      },
      onGoalUpdated: () => this.#renderStats(),
      onTagsUpdated: () => this.#render(),
      onLoadSamples: () => this.#loadSampleBooks(),
      onOpenShareModal: () => void this.authView.openShareModal(),
      onOpenCloudSyncModal: () => this.cloudSyncView.openModal(),
      coverCacheService: this.coverCacheService,
      loanReminderService: this.loanReminderService,
      onExportPdf: ({ onlyWishlist }) => this.#exportCatalogPdf({ onlyWishlist }),
    });

    this.pwaManager = new PwaManager(this.elements.btnInstallPwa, {
      onNotify: (msg) => this.modal.showToast(msg),
      onUpdateAvailable: (applyUpdate) => {
        this.modal.showToast("Nova versão disponível!", {
          actionLabel: "Atualizar agora",
          durationMs: 0,
          onAction: applyUpdate,
        });
      },
    });

    this.categoryView = new CategoryView(document.getElementById("category-list"), {
      onSelect: (categoryId) => this.#selectCategory(categoryId),
      onRename: (categoryId) => {
        this.drawer.closeIfMobile();
        this.#openRenameCategoryModal(categoryId);
      },
      onDelete: (categoryId) => {
        this.drawer.closeIfMobile();
        this.#confirmDeleteCategory(categoryId);
      },
      onCreateSmartShelf: () => {
        this.drawer.closeIfMobile();
        this.#openNewSmartShelfModal();
      },
      onSelectSmartShelf: (shelfId) => this.#selectSmartShelf(shelfId),
      onDeleteSmartShelf: (shelfId) => this.#deleteSmartShelf(shelfId),
    });

    this.statsView = new StatsView(document.getElementById("stats-container"), {
      onEditGoal: () => this.#openGoalModal(),
      onSelectCategory: (categoryId) => this.#selectCategory(categoryId),
      onDownloadRecap: () => void this.#downloadAnnualRecapPng(),
      onLogReadingSession: () => this.#openReadingSessionModal(),
    });

    this.seriesView = new SeriesView(this.elements.seriesContainer, {
      onOpenSeries: (seriesName) => this.#filterBySeries(seriesName),
      onInspectBook: (bookId) => this.#openBookDetails(bookId),
      onAddBookToSeries: (seriesName) => this.#openNewBookInSeries(seriesName),
      onAddMissingVolumesToWishlist: (series, volumes) =>
        this.#addMissingSeriesVolumesToWishlist(series, volumes),
    });

    this.bookView = new BookView(this.elements.booksContainer, {
      coverCacheService: this.coverCacheService,
      onInspect: (bookId) => this.#openBookDetails(bookId),
      onEdit: (bookId) => this.#openEditBookModal(bookId),
      onDelete: (bookId) => this.#confirmDeleteBook(bookId),
      onSelectTag: (tag) => this.#toggleTagFilter(tag),
      onSelectSeries: (seriesName) => this.#filterBySeries(seriesName),
      onSelectLocation: (loc) => this.#filterByLocation(loc),
      onMoveToLibrary: (bookId) => this.#moveWishlistToLibrary(bookId),
      onLoadMore: () => this.#loadMoreBooks(),
      onShowAll: () => this.#showAllBooks(),
      onCreateFirst: () => this.#openNewBookModal(),
      onLoadSamples: () => this.#loadSampleBooks(),
      onOpenAuth: () => this.authView.openAccountModal(),
      onClearFilters: () => this.#clearAllFilters(),
      onToggleSelectionMode: (active) => this.#toggleSelectionMode(active),
      onToggleBookSelection: (bookId) => this.#toggleBookSelection(bookId),
      onSelectAllVisible: (ids) => this.#selectAllVisible(ids),
      onOpenBulkEdit: () => this.#openBulkEditModal(),
      onBulkDelete: () => this.#confirmBulkDelete(),
    });
  }

  async init() {
    this.siteConfigService.applyToDocument();
    this.themeManager.init();
    this.pwaManager.init();
    void this.siteConfigService.loadFromRemote();

    // Verifica se a URL abriu uma Estante ou Lista de Desejos compartilhada (somente leitura)
    const shareParams = this.shareService.parseShareParamsFromUrl();
    if (shareParams) {
      await this.#enterPublicShareMode(shareParams);
      return;
    }

    this.drawer.init();
    this.adminView.init();
    this.authView.init();
    this.cloudSyncView.init();
    this.settingsView.init();
    this.#bindStaticEvents();
    this.#bindKeyboardShortcuts();
    this.#syncViewModeButtons();
    this.#render();
    this.loanReminderService.checkAndNotify(this.service.getAllBooks());
    this.#handleUrlShortcuts();

    // Processa callback OAuth2 (Google) ou Magic Link se presente na URL
    try {
      const callbackResult = await this.authService.handleAuthCallbackFromUrl();
      if (callbackResult.authenticated) {
        this.modal.showToast("Autenticação concluída com sucesso!");
        void this.authService.refreshAdminStatus();
        await this.authView.promptGuestMigrationIfNeeded();
        return;
      }
    } catch (error) {
      this.modal.showToast(error.message || "Falha ao concluir autenticação.", "error");
    }

    void this.authService.refreshAdminStatus();
    this.cloudSyncView.syncOnStartup();
  }

  async #enterPublicShareMode(shareParams) {
    this.elements.appShell.hidden = true;
    this.publicProfileView.showLoading();

    try {
      const sharedData = await this.shareService.loadSharedView(shareParams);
      this.publicProfileView.render(sharedData);
    } catch (error) {
      this.publicProfileView.showError(
        error.message || "Não foi possível carregar esta estante compartilhada."
      );
    }
  }

  #bindStaticEvents() {
    this.elements.btnBatchScan.addEventListener("click", () => this.batchScanView.open());
    this.elements.btnMultiEdit?.addEventListener("click", () => this.#openBulkEditModal(true));
    this.elements.btnNewBook.addEventListener("click", () => this.#openNewBookModal());
    this.elements.btnNewCategory.addEventListener("click", () => {
      this.drawer.closeIfMobile();
      this.#openNewCategoryModal();
    });
    this.elements.btnCloudSync.addEventListener("click", () => this.drawer.closeIfMobile());
    this.elements.accountCard.addEventListener("click", () => this.drawer.closeIfMobile());
    this.elements.btnAdminPanel.addEventListener("click", () => this.drawer.closeIfMobile());
    this.elements.btnShareShelf.addEventListener("click", () => this.drawer.closeIfMobile());
    this.elements.btnUserSettings.addEventListener("click", () => this.drawer.closeIfMobile());

    this.elements.btnToggleStats.addEventListener("click", () => {
      this.uiState.statsExpanded = !this.uiState.statsExpanded;
      try {
        window.localStorage.setItem(STATS_EXPANDED_STORAGE_KEY, String(this.uiState.statsExpanded));
      } catch {
        // Ignora erro de storage
      }
      this.#renderStats();
    });

    this.elements.searchInput.addEventListener("input", (event) => {
      const value = event.target.value;
      window.clearTimeout(this.searchDebounceTimer);
      this.searchDebounceTimer = window.setTimeout(() => {
        this.uiState.search = value;
        this.#resetPagination();
        this.#renderBooks();
      }, SEARCH_DEBOUNCE_MS);
    });

    this.elements.locationFilter.addEventListener("change", (event) => {
      this.uiState.shelfLocation = event.target.value;
      this.#resetPagination();
      this.#renderBooks();
    });

    this.elements.statusFilter.addEventListener("change", (event) => {
      this.uiState.status = event.target.value;
      this.#resetPagination();
      this.#renderBooks();
    });

    this.elements.sortSelect.addEventListener("change", (event) => {
      this.uiState.sortBy = event.target.value;
      this.#resetPagination();
      this.#renderBooks();
    });

    this.elements.btnViewGrid.addEventListener("click", () => this.#setViewMode("grid"));
    this.elements.btnViewList.addEventListener("click", () => this.#setViewMode("list"));
    this.elements.btnViewTable?.addEventListener("click", () => this.#setViewMode("table"));
  }

  #bindKeyboardShortcuts() {
    document.addEventListener("keydown", (event) => {
      if (
        this.modal.isOpen() ||
        this.drawer.isOpen() ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return;
      }
      const tagName = (event.target?.tagName || "").toLowerCase();
      if (["input", "textarea", "select"].includes(tagName) || event.target?.isContentEditable) {
        return;
      }

      if (event.key === "/") {
        event.preventDefault();
        if (!this.elements.catalogToolbar.hidden) {
          this.elements.searchInput.focus();
        }
      } else if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        this.#openNewBookModal();
      }
    });
  }

  #handleUrlShortcuts() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("action") === "new") {
      this.#openNewBookModal();
    } else if (params.get("action") === "admin" && this.authService.isAdmin()) {
      void this.adminView.openAdminPage("visual");
    }
  }

  /* ------------------------------------------------------------------------
     Renderização
     ------------------------------------------------------------------------ */

  #render() {
    this.#renderCategories();
    this.#renderHeader();
    this.#renderOverdueBanner();
    this.#renderStats();
    this.#renderSeriesBanner();
    this.#renderTagBar();
    this.#renderMainContent();
  }

  #renderCategories() {
    this.categoryView.render({
      categories: this.service.getCategories(),
      counts: this.service.getCategoryCounts(),
      activeCategoryId: this.uiState.activeCategoryId,
      smartShelves: this.service.getSmartShelves(),
      smartShelfCounts: this.service.getSmartShelfCounts(),
      activeSmartShelfId: this.uiState.activeSmartShelfId,
    });
  }

  #renderHeader() {
    const { activeCategoryId, activeSeries } = this.uiState;
    const isWishlist = activeCategoryId === VIRTUAL_CATEGORIES.WISHLIST;
    const isSeriesTab = activeCategoryId === VIRTUAL_CATEGORIES.SERIES;

    if (this.uiState.activeSmartShelfId) {
      const smart = this.service
        .getSmartShelves()
        .find((s) => s.id === this.uiState.activeSmartShelfId);
      this.elements.activeCategoryTitle.textContent = smart
        ? `Estante Inteligente: ${smart.name}`
        : "Estante Inteligente";
    } else if (activeSeries) {
      this.elements.activeCategoryTitle.textContent = `Série: ${activeSeries}`;
    } else if (activeCategoryId === VIRTUAL_CATEGORIES.ALL) {
      this.elements.activeCategoryTitle.textContent = "Todos os livros";
    } else if (activeCategoryId === VIRTUAL_CATEGORIES.SERIES) {
      this.elements.activeCategoryTitle.textContent = "Séries e Coleções";
    } else if (activeCategoryId === VIRTUAL_CATEGORIES.UNCATEGORIZED) {
      this.elements.activeCategoryTitle.textContent = "Sem categoria";
    } else if (isWishlist) {
      this.elements.activeCategoryTitle.textContent = "Lista de Desejos";
    } else {
      const category = this.service.getCategoryById(activeCategoryId);
      this.elements.activeCategoryTitle.textContent = category
        ? category.name
        : "Todos os livros";
    }

    const __disableStatus = isWishlist || Boolean(activeSeries);
    this.elements.statusFilter.hidden = false;
    this.elements.statusFilter.disabled = Boolean(__disableStatus);
    this.elements.statusFilter.title = __disableStatus
      ? "Filtro de status indisponível na Lista de Desejos"
      : "Filtrar por status de leitura";
    this.#renderLocationFilter(isWishlist || isSeriesTab);
    this.elements.catalogToolbar.hidden = isSeriesTab;
  }

  #renderOverdueBanner() {
    const overdueCount = this.service.getOverdueLoanCount();
    const banner = this.elements.overdueBanner;
    banner.replaceChildren();

    if (overdueCount === 0) {
      banner.hidden = true;
      return;
    }

    banner.hidden = false;
    const msg = document.createElement("span");
    msg.textContent =
      overdueCount === 1
        ? "Atenção: 1 livro emprestado está com a devolução atrasada."
        : `Atenção: ${overdueCount} livros emprestados estão com a devolução atrasada.`;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn--danger btn--sm";
    btn.textContent = "Ver atrasados";
    btn.addEventListener("click", () => {
      this.uiState.activeSeries = "";
      this.uiState.activeCategoryId = VIRTUAL_CATEGORIES.ALL;
      this.uiState.status = STATUS_FILTERS.OVERDUE;
      this.elements.statusFilter.value = STATUS_FILTERS.OVERDUE;
      this.#resetPagination();
      this.#render();
    });

    banner.append(msg, btn);
  }

  #renderStats() {
    const hasBooks = this.service.getTotalBookCount() > 0;
    this.elements.btnToggleStats.hidden = !hasBooks;

    if (!hasBooks) {
      this.elements.statsPanel.hidden = true;
      this.elements.btnToggleStats.textContent = "Ver estatísticas";
      this.elements.btnToggleStats.setAttribute("aria-expanded", "false");
      return;
    }

    const isExpanded = this.uiState.statsExpanded;
    this.elements.statsPanel.hidden = !isExpanded;
    this.elements.btnToggleStats.textContent = isExpanded
      ? "Ocultar estatísticas"
      : "Ver estatísticas";
    this.elements.btnToggleStats.setAttribute("aria-expanded", String(isExpanded));

    if (isExpanded) {
      this.statsView.render(this.service.getStatistics());
    }
  }

  #renderSeriesBanner() {
    const banner = this.elements.seriesFilterBanner;
    banner.replaceChildren();

    if (!this.uiState.activeSeries || this.uiState.activeCategoryId === VIRTUAL_CATEGORIES.SERIES) {
      banner.hidden = true;
      return;
    }

    banner.hidden = false;
    const text = document.createElement("span");
    text.textContent = `Filtrando volumes da série "${this.uiState.activeSeries}"`;

    const actions = document.createElement("div");
    actions.className = "sync-action-bar";

    const addVolBtn = document.createElement("button");
    addVolBtn.type = "button";
    addVolBtn.className = "btn btn--primary btn--sm";
    addVolBtn.textContent = "+ Novo volume";
    addVolBtn.addEventListener("click", () =>
      this.#openNewBookInSeries(this.uiState.activeSeries)
    );

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "btn btn--ghost btn--sm";
    clearBtn.textContent = "Voltar para todas as séries";
    clearBtn.addEventListener("click", () => {
      this.uiState.activeSeries = "";
      this.uiState.activeCategoryId = VIRTUAL_CATEGORIES.SERIES;
      this.#render();
    });

    actions.append(addVolBtn, clearBtn);
    banner.append(text, actions);
  }

  #renderTagBar() {
    const isSeriesTab = this.uiState.activeCategoryId === VIRTUAL_CATEGORIES.SERIES;
    const bar = this.elements.tagFilterBar;
    bar.replaceChildren();

    if (isSeriesTab) {
      bar.hidden = true;
      return;
    }

    const isWishlist = this.uiState.activeCategoryId === VIRTUAL_CATEGORIES.WISHLIST;
    const tags = this.service.getAllTags({ onlyWishlist: isWishlist });

    if (
      this.uiState.activeTag &&
      !tags.some((t) => t.name.toLowerCase() === this.uiState.activeTag.toLowerCase())
    ) {
      this.uiState.activeTag = "";
    }

    if (tags.length === 0) {
      bar.hidden = true;
      return;
    }

    bar.hidden = false;
    const label = document.createElement("span");
    label.className = "tag-bar__label";
    label.textContent = "Tags:";
    bar.appendChild(label);

    const tagColors = this.service.getTagColorMap();
    for (const item of tags) {
      const isSelected = this.uiState.activeTag.toLowerCase() === item.name.toLowerCase();
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `tag-chip${isSelected ? " is-active" : ""}`;
      const customColor = tagColors.get(item.name.toLowerCase());
      if (customColor && !isSelected) {
        btn.style.borderColor = customColor;
        const dot = document.createElement("span");
        dot.className = "category-item__dot";
        dot.style.backgroundColor = customColor;
        dot.style.marginRight = "4px";
        btn.append(dot, document.createTextNode(`#${item.name} (${item.count})`));
      } else {
        btn.textContent = `#${item.name} (${item.count})`;
      }
      btn.addEventListener("click", () => this.#toggleTagFilter(item.name));
      bar.appendChild(btn);
    }

    if (this.uiState.activeTag) {
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "btn btn--ghost btn--sm";
      clearBtn.textContent = "Limpar tag";
      clearBtn.addEventListener("click", () => {
        this.uiState.activeTag = "";
        this.#resetPagination();
        this.#renderTagBar();
        this.#renderBooks();
      });
      bar.appendChild(clearBtn);
    }
  }

  #renderMainContent() {
    const isSeriesTab = this.uiState.activeCategoryId === VIRTUAL_CATEGORIES.SERIES;
    this.elements.seriesContainer.hidden = !isSeriesTab;
    this.elements.booksContainer.hidden = isSeriesTab;

    if (isSeriesTab) {
      const seriesList = this.service.getSeriesSummary();
      const plural = seriesList.length === 1 ? "série cadastrada" : "séries cadastradas";
      this.elements.libraryStats.textContent = `${seriesList.length} ${plural}`;
      this.seriesView.render(seriesList);
      return;
    }

    this.#renderBooks();
  }

  #renderBooks() {
    if (this.uiState.activeCategoryId === VIRTUAL_CATEGORIES.SERIES) {
      return;
    }

    const isWishlistView = this.uiState.activeCategoryId === VIRTUAL_CATEGORIES.WISHLIST;
    const filteredBooks = this.uiState.activeSmartShelfId
      ? this.service.querySmartShelf(this.uiState.activeSmartShelfId, {
          search: this.uiState.search,
          sortBy: this.uiState.sortBy,
        })
      : this.service.queryBooks({
          categoryId: this.uiState.activeCategoryId,
          status: this.uiState.status,
          shelfLocation: this.uiState.shelfLocation,
          tag: this.uiState.activeTag,
          seriesName: this.uiState.activeSeries,
          search: this.uiState.search,
          sortBy: this.uiState.sortBy,
        });

    const paginatedBooks = filteredBooks.slice(0, this.uiState.visibleLimit);
    const counts = this.service.getCategoryCounts();
    const totalScope = isWishlistView
      ? counts[VIRTUAL_CATEGORIES.WISHLIST]
      : counts[VIRTUAL_CATEGORIES.ALL];
    const plural = filteredBooks.length === 1 ? "livro" : "livros";

    if (this.uiState.activeSeries) {
      this.elements.libraryStats.textContent = `${filteredBooks.length} ${plural} nesta série`;
    } else if (isWishlistView) {
      this.elements.libraryStats.textContent =
        filteredBooks.length === totalScope
          ? `${totalScope} ${plural} na lista de desejos`
          : `Exibindo ${filteredBooks.length} de ${totalScope} desejos`;
    } else {
      this.elements.libraryStats.textContent =
        filteredBooks.length === totalScope
          ? `${totalScope} ${plural} no acervo`
          : `Exibindo ${filteredBooks.length} de ${totalScope} livros`;
    }

    const categoriesById = new Map(
      this.service.getCategories().map((category) => [category.id, category])
    );

    this.bookView.render({
      books: paginatedBooks,
      totalFilteredCount: filteredBooks.length,
      batchSize: BOOKS_BATCH_SIZE,
      categoriesById,
      tagColors: this.service.getTagColorMap(),
      viewMode: this.uiState.viewMode,
      hasAnyBookInLibrary: this.service.getTotalBookCount() > 0,
      activeTag: this.uiState.activeTag,
      isWishlistView,
      selectionMode: this.uiState.selectionMode,
      selectedBookIds: this.uiState.selectedBookIds,
    });
  }

  /* ------------------------------------------------------------------------
     Ações da Interface
     ------------------------------------------------------------------------ */

  #renderLocationFilter(hideBar) {
    const select = this.elements.locationFilter;
    const locations = this.service.getShelfLocations();

    select.hidden = false;
    select.replaceChildren();

    if (hideBar || locations.length === 0) {
      select.disabled = true;
      select.title = hideBar
        ? "Filtro de localização indisponível nesta visualização"
        : "Cadastre a localização física nos livros para habilitar este filtro";
      const emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.textContent = hideBar
        ? "Localização (indisponível aqui)"
        : "Localização (sem locais cadastrados)";
      select.appendChild(emptyOpt);
      if (this.uiState.shelfLocation) {
        this.uiState.shelfLocation = "";
      }
      return;
    }

    select.disabled = false;
    select.title = "Filtrar por localização física na estante";

    const allOpt = document.createElement("option");
    allOpt.value = "";
    allOpt.textContent = "Todas as estantes físicas";
    select.appendChild(allOpt);

    for (const loc of locations) {
      const opt = document.createElement("option");
      opt.value = loc.name;
      opt.textContent = `${loc.name} (${loc.count})`;
      opt.selected = loc.name.toLowerCase() === this.uiState.shelfLocation.toLowerCase();
      select.appendChild(opt);
    }
  }

  #filterByLocation(locationName) {
    const isSame =
      this.uiState.shelfLocation.toLowerCase() === String(locationName || "").toLowerCase();
    this.uiState.shelfLocation = isSame ? "" : locationName;
    this.uiState.activeSeries = "";
    this.#resetPagination();
    this.#render();
  }

  #resetPagination() {
    this.uiState.visibleLimit = BOOKS_BATCH_SIZE;
  }

  #loadMoreBooks() {
    this.uiState.visibleLimit += BOOKS_BATCH_SIZE;
    this.#renderBooks();
  }

  #showAllBooks() {
    this.uiState.visibleLimit = Number.MAX_SAFE_INTEGER;
    this.#renderBooks();
  }

  #selectCategory(categoryId) {
    if (this.adminView.isPageOpen) {
      this.adminView.closeAdminPage();
    }
    this.uiState.activeCategoryId = categoryId;
    this.uiState.activeSmartShelfId = "";
    this.uiState.activeSeries = "";
    this.#resetPagination();
    if (categoryId === VIRTUAL_CATEGORIES.WISHLIST) {
      this.uiState.status = STATUS_FILTERS.ALL;
      this.elements.statusFilter.value = STATUS_FILTERS.ALL;
    }
    this.drawer.closeIfMobile();
    this.#render();
  }

  #filterBySeries(seriesName) {
    this.uiState.activeCategoryId = VIRTUAL_CATEGORIES.ALL;
    this.uiState.activeSeries = seriesName;
    this.uiState.sortBy = SORT_OPTIONS.SERIES_ASC;
    this.elements.sortSelect.value = SORT_OPTIONS.SERIES_ASC;
    this.#resetPagination();
    this.drawer.closeIfMobile();
    this.#render();
  }

  #openNewBookInSeries(seriesName) {
    const seriesSummary = this.service
      .getSeriesSummary()
      .find((item) => item.name.toLowerCase() === seriesName.toLowerCase());
    const maxVol = (seriesSummary?.books || []).reduce(
      (acc, b) => (b.seriesVolume !== null && b.seriesVolume > acc ? b.seriesVolume : acc),
      0
    );
    const nextVolume = maxVol > 0 ? Math.floor(maxVol) + 1 : 1;

    this.#openNewBookModal({
      defaultSeriesName: seriesName,
      defaultSeriesVolume: String(nextVolume),
    });
  }

  #toggleTagFilter(tag) {
    const isSame = this.uiState.activeTag.toLowerCase() === String(tag || "").toLowerCase();
    this.uiState.activeTag = isSame ? "" : tag;
    this.#resetPagination();
    this.#renderTagBar();
    this.#renderBooks();
  }

  #syncViewModeButtons() {
    const mode = this.uiState.viewMode;
    const isGrid = mode === "grid";
    const isList = mode === "list";
    const isTable = mode === "table";

    this.elements.btnViewGrid.classList.toggle("is-active", isGrid);
    this.elements.btnViewGrid.setAttribute("aria-pressed", String(isGrid));
    this.elements.btnViewList.classList.toggle("is-active", isList);
    this.elements.btnViewList.setAttribute("aria-pressed", String(isList));
    if (this.elements.btnViewTable) {
      this.elements.btnViewTable.classList.toggle("is-active", isTable);
      this.elements.btnViewTable.setAttribute("aria-pressed", String(isTable));
    }
  }

  #setViewMode(mode) {
    this.uiState.viewMode = ["grid", "list", "table"].includes(mode) ? mode : "grid";
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, this.uiState.viewMode);
    } catch {
      // Ignora erro de storage
    }
    this.#syncViewModeButtons();
    this.#renderBooks();
  }

  #clearAllFilters() {
    this.uiState.activeCategoryId = VIRTUAL_CATEGORIES.ALL;
    this.uiState.activeSmartShelfId = "";
    this.uiState.activeSeries = "";
    this.uiState.status = STATUS_FILTERS.ALL;
    this.uiState.shelfLocation = "";
    this.uiState.activeTag = "";
    this.uiState.search = "";
    this.elements.searchInput.value = "";
    this.elements.statusFilter.value = STATUS_FILTERS.ALL;
    this.elements.locationFilter.value = "";
    this.#resetPagination();
    this.#render();
  }

  #openNewBookModal({ defaultSeriesName = "", defaultSeriesVolume = "" } = {}) {
    const isWishlistTab = this.uiState.activeCategoryId === VIRTUAL_CATEGORIES.WISHLIST;
    this.modal.openBookForm({
      categories: this.service.getCategories(),
      defaultWishlist: isWishlistTab,
      defaultSeriesName: defaultSeriesName || this.uiState.activeSeries || "",
      defaultSeriesVolume,
      tagSuggestions: this.service.getTagSuggestions(),
      seriesSuggestions: this.service.getSeriesSuggestions(),
      existingSeriesSummary: this.service.getSeriesSummary(),
      locationSuggestions: this.service.getShelfLocations().map((l) => l.name),
      canUploadCover: this.coverUploadService.canUpload(),
      onUploadCover: (file, bookId) =>
        this.coverUploadService.uploadCoverFile(file, { bookId }),
      onLookup: async (query) => {
        const parsed = parsePublicationCode(query);
        if (parsed.type === "issn") {
          const localTemplate = this.service.findTemplateByIssn(query);
          if (localTemplate) {
            return [localTemplate];
          }
        }
        return this.lookupService.search(query);
      },
      onLookupManga: (query) => this.lookupService.searchManga(query),
      onStartScan: (container, callbacks) => this.scanner.start(container, callbacks),
      onStopScan: () => this.scanner.stop(),
      onSubmit: (formData) => {
        this.#runAction(() => {
          const created = this.service.addBook(formData);
          this.modal.close();
          this.#render();
          this.modal.showToast(
            created.isWishlist
              ? "Livro adicionado à Lista de Desejos."
              : "Livro adicionado à biblioteca."
          );
        });
      },
    });
  }

  #openEditBookModal(bookId) {
    const book = this.service.getBookById(bookId);
    if (!book) return;

    this.modal.openBookForm({
      book,
      categories: this.service.getCategories(),
      tagSuggestions: this.service.getTagSuggestions(),
      seriesSuggestions: this.service.getSeriesSuggestions(),
      existingSeriesSummary: this.service.getSeriesSummary(),
      locationSuggestions: this.service.getShelfLocations().map((l) => l.name),
      canUploadCover: this.coverUploadService.canUpload(),
      onUploadCover: (file, id) =>
        this.coverUploadService.uploadCoverFile(file, { bookId: id }),
      onLookup: async (query) => {
        const parsed = parsePublicationCode(query);
        if (parsed.type === "issn") {
          const localTemplate = this.service.findTemplateByIssn(query);
          if (localTemplate) {
            return [localTemplate];
          }
        }
        return this.lookupService.search(query);
      },
      onLookupManga: (query) => this.lookupService.searchManga(query),
      onStartScan: (container, callbacks) => this.scanner.start(container, callbacks),
      onStopScan: () => this.scanner.stop(),
      onSubmit: (formData) => {
        this.#runAction(() => {
          this.service.updateBook(bookId, formData);
          this.modal.close();
          this.#render();
          this.modal.showToast("Alterações do livro salvas.");
        });
      },
    });
  }

  #openBookDetails(bookId) {
    const book = this.service.getBookById(bookId);
    if (!book) return;

    const category = book.categoryId ? this.service.getCategoryById(book.categoryId) : null;
    this.modal.openBookDetails({
      book,
      category,
      onEdit: (id) => this.#openEditBookModal(id),
      onUpdateProgress: (id, newPage) => {
        this.#runAction(() => {
          this.service.updateReadingProgress(id, newPage);
          this.#render();
          this.#openBookDetails(id);
          this.modal.showToast("Progresso de leitura atualizado.");
        });
      },
      onToggleBoxVolume: (id, volumeId) => {
        this.#runAction(() => {
          const updated = this.service.toggleBoxVolume(id, volumeId);
          this.#render();
          this.#openBookDetails(id);
          const prog = updated.getBoxProgress();
          this.modal.showToast(
            prog
              ? `Progresso do box: ${prog.readCount} de ${prog.totalCount} volumes lidos.`
              : "Volume do box atualizado."
          );
        });
      },
      onReturnLoan: (id) => {
        this.#runAction(() => {
          this.service.returnLentBook(id);
          this.#render();
          this.#openBookDetails(id);
          this.modal.showToast("Devolução registrada com sucesso.");
        });
      },
      onAddReread: (id, rereadData) => {
        this.#runAction(() => {
          this.service.addRereadEntry(id, rereadData);
          this.#render();
          this.#openBookDetails(id);
          this.modal.showToast("Releitura registrada no histórico!");
        });
      },
      onDeleteReread: (id, entryId) => {
        this.#runAction(() => {
          this.service.deleteRereadEntry(id, entryId);
          this.#render();
          this.#openBookDetails(id);
          this.modal.showToast("Releitura removida do histórico.");
        });
      },
      onAddQuote: (id, quoteData) => {
        this.#runAction(() => {
          this.service.addQuote(id, quoteData);
          this.#render();
          this.#openBookDetails(id);
          this.modal.showToast("Citação salva.");
        });
      },
      onDownloadQuoteCard: (bookObj, quoteObj) =>
        void this.#downloadQuoteCardPng(bookObj, quoteObj),
      onDeleteQuote: (id, quoteId) => {
        this.#runAction(() => {
          this.service.deleteQuote(id, quoteId);
          this.#render();
          this.#openBookDetails(id);
          this.modal.showToast("Citação removida.");
        });
      },
      onMoveToLibrary: (id) => {
        this.#moveWishlistToLibrary(id);
        this.modal.close();
      },
    });
  }

  #moveWishlistToLibrary(bookId) {
    this.#runAction(() => {
      const moved = this.service.moveWishlistToLibrary(bookId);
      this.#render();
      this.modal.showToast(`"${moved.title}" movido para sua estante!`);
    });
  }

  #confirmDeleteBook(bookId) {
    const book = this.service.getBookById(bookId);
    if (!book) return;

    this.modal.openConfirmDialog({
      title: "Remover livro",
      message: `Deseja realmente remover "${book.title}" da sua biblioteca?`,
      confirmLabel: "Remover",
      onConfirm: () => {
        this.#runAction(() => {
          const snapshot = this.service.createStateSnapshot();
          this.service.deleteBook(bookId);
          this.#render();
          this.modal.showToast("Livro removido.", {
            actionLabel: "Desfazer",
            onAction: () => {
              this.service.restoreStateSnapshot(snapshot);
              this.#render();
              this.modal.showToast("Remoção desfeita.");
            },
          });
        });
      },
    });
  }

  #openNewCategoryModal() {
    this.modal.openCategoryForm({
      onSubmit: (formData) => {
        this.#runAction(() => {
          this.service.addCategory(formData);
          this.modal.close();
          this.#render();
          this.modal.showToast("Nova categoria criada.");
        });
      },
    });
  }

  #openRenameCategoryModal(categoryId) {
    const category = this.service.getCategoryById(categoryId);
    if (!category) return;

    this.modal.openCategoryForm({
      category,
      onSubmit: (formData) => {
        this.#runAction(() => {
          this.service.renameCategory(categoryId, formData);
          this.modal.close();
          this.#render();
          this.modal.showToast("Categoria atualizada.");
        });
      },
    });
  }

  #confirmDeleteCategory(categoryId) {
    const category = this.service.getCategoryById(categoryId);
    if (!category) return;

    this.modal.openConfirmDialog({
      title: "Excluir categoria",
      message: `Excluir "${category.name}"? Os livros dessa estante serão preservados em "Sem categoria".`,
      confirmLabel: "Excluir categoria",
      onConfirm: () => {
        this.#runAction(() => {
          const snapshot = this.service.createStateSnapshot();
          this.service.deleteCategory(categoryId);
          if (this.uiState.activeCategoryId === categoryId) {
            this.uiState.activeCategoryId = VIRTUAL_CATEGORIES.ALL;
          }
          this.#render();
          this.modal.showToast("Categoria excluída.", {
            actionLabel: "Desfazer",
            onAction: () => {
              this.service.restoreStateSnapshot(snapshot);
              this.#render();
              this.modal.showToast("Categoria restaurada.");
            },
          });
        });
      },
    });
  }

  #openGoalModal() {
    const stats = this.service.getStatistics();
    this.modal.openGoalForm({
      currentGoal: stats.annualGoal,
      year: stats.year,
      onSubmit: (goalValue) => {
        this.#runAction(() => {
          this.service.setAnnualGoal(goalValue);
          this.modal.close();
          this.#renderStats();
          this.modal.showToast("Meta anual atualizada.");
        });
      },
    });
  }

  #addMissingSeriesVolumesToWishlist(series, volumes) {
    this.#runAction(() => {
      const added = this.service.addMissingVolumesToWishlist({
        seriesName: series.name,
        volumes,
        totalVolumes: series.totalExpected,
        author: series.primaryAuthor,
        categoryId: series.defaultCategoryId,
      });
      this.#render();
      this.modal.showToast(
        added.length === 1
          ? `Volume #${volumes[0]} de "${series.name}" adicionado à Lista de Desejos!`
          : `${added.length} volumes faltantes de "${series.name}" adicionados à Lista de Desejos!`
      );
    });
  }

  async #downloadAnnualRecapPng() {
    try {
      const recap = this.service.getAnnualRecapData();
      const siteCfg = this.siteConfigService.getConfig();
      const user = this.authService.getUser();
      const computed = getComputedStyle(document.documentElement);
      const blob = await renderAnnualRecapPng({
        ...recap,
        brandTitle: siteCfg.brandTitle || "Minha Biblioteca",
        ownerName: user?.displayName || "",
        accentPrimary: computed.getPropertyValue("--color-accent-primary").trim() || "#2f5249",
        accentWarm: computed.getPropertyValue("--color-accent-warm").trim() || "#b85d3b",
      });
      const result = await this.shareService.shareImageBlob({
        blob,
        filename: `minha-biblioteca-retrospectiva-${recap.year}.png`,
        title: `Minha Retrospectiva de Leitura ${recap.year}`,
        text: `Li ${recap.readThisYear} ${recap.readThisYear === 1 ? "livro" : "livros"} em ${recap.year} no Minha Biblioteca!`,
      });
      if (result.method === "native") {
        this.modal.showToast(`Retrospectiva ${recap.year} compartilhada!`);
      } else if (result.method === "download") {
        this.modal.showToast(`Retrospectiva ${recap.year} baixada em PNG!`);
      }
    } catch (error) {
      this.modal.showToast(error.message || "Falha ao gerar imagem da retrospectiva.", "error");
    }
  }

  #exportCatalogPdf({ onlyWishlist = false } = {}) {
    const siteCfg = this.siteConfigService.getConfig();
    const categoriesById = new Map(
      this.service.getCategories().map((category) => [category.id, category])
    );
    this.pdfReportService.exportCatalogPdf({
      title: onlyWishlist
        ? `${siteCfg.brandTitle || "Minha Biblioteca"} — Lista de Desejos`
        : `${siteCfg.brandTitle || "Minha Biblioteca"} — Catálogo do Acervo`,
      books: this.service.getAllBooks(),
      categoriesById,
      onlyWishlist,
    });
  }

  #loadSampleBooks() {
    this.#runAction(() => {
      const customSamples = this.siteConfigService.getConfig().customSampleBooks;
      const added = this.service.loadSampleData(customSamples);
      this.#render();
      const counts = this.service.getCategoryCounts();
      const extras = [];
      if (counts[VIRTUAL_CATEGORIES.SERIES] > 0) extras.push("Séries");
      if (counts[VIRTUAL_CATEGORIES.WISHLIST] > 0) extras.push("Lista de Desejos");
      const suffix = extras.length > 0 ? ` (incluindo ${extras.join(" e ")})` : "";
      this.modal.showToast(
        added > 0
          ? `${added} livros de exemplo carregados${suffix}.`
          : "Os livros de exemplo já estão no seu acervo."
      );
    });
  }

  #selectSmartShelf(shelfId) {
    if (this.adminView.isPageOpen) {
      this.adminView.closeAdminPage();
    }
    this.uiState.activeSmartShelfId = shelfId;
    this.uiState.activeCategoryId = VIRTUAL_CATEGORIES.ALL;
    this.uiState.activeSeries = "";
    this.#resetPagination();
    this.drawer.closeIfMobile();
    this.#render();
  }

  #openNewSmartShelfModal() {
    this.modal.openSmartShelfForm({
      categories: this.service.getCategories(),
      tagSuggestions: this.service.getTagSuggestions(),
      onSubmit: (data) => {
        this.#runAction(() => {
          const created = this.service.addSmartShelf(data);
          this.modal.close();
          this.#selectSmartShelf(created.id);
          this.modal.showToast(`Estante Inteligente "${created.name}" criada!`);
        });
      },
    });
  }

  #deleteSmartShelf(shelfId) {
    this.#runAction(() => {
      this.service.deleteSmartShelf(shelfId);
      if (this.uiState.activeSmartShelfId === shelfId) {
        this.uiState.activeSmartShelfId = "";
      }
      this.#render();
      this.modal.showToast("Estante Inteligente removida.");
    });
  }

  #toggleSelectionMode(active) {
    this.uiState.selectionMode = Boolean(active);
    if (!this.uiState.selectionMode) {
      this.uiState.selectedBookIds.clear();
    }
    this.#renderBooks();
  }

  #toggleBookSelection(bookId) {
    if (this.uiState.selectedBookIds.has(bookId)) {
      this.uiState.selectedBookIds.delete(bookId);
    } else {
      this.uiState.selectedBookIds.add(bookId);
    }
    this.#renderBooks();
  }

  #selectAllVisible(ids) {
    for (const id of ids) {
      this.uiState.selectedBookIds.add(id);
    }
    this.#renderBooks();
  }

  #openBulkEditModal(allowEmpty = false) {
    const ids = [...this.uiState.selectedBookIds];
    if (!allowEmpty && ids.length === 0) return;

    this.modal.openMultiEditModal({
      books: this.service.getAllBooks(),
      preselectedIds: ids,
      categories: this.service.getCategories(),
      seriesList: this.service.getSeriesSummary(),
      locationSuggestions: this.service.getShelfLocations().map((l) => l.name),
      tagSuggestions: this.service.getTagSuggestions(),
      onSubmit: ({ bookIds, ...changes }) => {
        this.#runAction(() => {
          const updated = this.service.bulkUpdateBooks(bookIds, changes);
          this.uiState.selectionMode = false;
          this.uiState.selectedBookIds.clear();
          this.modal.close();
          this.#render();
          this.modal.showToast(
            `${updated} ${updated === 1 ? "livro atualizado" : "livros atualizados"} em massa!`
          );
        });
      },
    });
  }

  #confirmBulkDelete() {
    const ids = [...this.uiState.selectedBookIds];
    if (ids.length === 0) return;

    this.modal.openConfirmDialog({
      title: "Remover livros selecionados",
      message: `Deseja remover ${ids.length} ${
        ids.length === 1 ? "livro selecionado" : "livros selecionados"
      } da sua biblioteca?`,
      confirmLabel: "Remover selecionados",
      onConfirm: () => {
        this.#runAction(() => {
          const snapshot = this.service.createStateSnapshot();
          const removed = this.service.bulkDeleteBooks(ids);
          this.uiState.selectionMode = false;
          this.uiState.selectedBookIds.clear();
          this.#render();
          this.modal.showToast(`${removed} livro(s) removido(s).`, {
            actionLabel: "Desfazer",
            onAction: () => {
              this.service.restoreStateSnapshot(snapshot);
              this.#render();
              this.modal.showToast("Remoção em massa desfeita.");
            },
          });
        });
      },
    });
  }

  #openReadingSessionModal() {
    this.modal.openReadingSessionModal({
      books: this.service.getAllBooks(),
      onSubmit: ({ bookId, pagesDelta, date }) => {
        this.#runAction(() => {
          this.service.addReadingSession(bookId, { date, pagesDelta });
          this.modal.close();
          this.#render();
          this.modal.showToast(`Sessão registrada: +${pagesDelta} página(s) no Diário de Leitura!`);
        });
      },
    });
  }

  async #downloadQuoteCardPng(book, quote) {
    try {
      const siteCfg = this.siteConfigService.getConfig();
      const computed = getComputedStyle(document.documentElement);
      const blob = await renderQuoteCardPng({
        text: quote.text,
        page: quote.page,
        bookTitle: book.title,
        bookAuthor: book.author,
        brandTitle: siteCfg.brandTitle || "Minha Biblioteca",
        accentPrimary: computed.getPropertyValue("--color-accent-primary").trim() || "#2f5249",
        accentWarm: computed.getPropertyValue("--color-accent-warm").trim() || "#b85d3b",
      });
      const slug = book.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 32);
      const result = await this.shareService.shareImageBlob({
        blob,
        filename: `citacao-${slug || "livro"}.png`,
        title: `Citação de ${book.title}`,
        text: `"${quote.text}" — ${book.author}`,
      });
      if (result.method === "native") {
        this.modal.showToast("Card da citação compartilhado!");
      } else if (result.method === "download") {
        this.modal.showToast("Card da citação baixado em PNG!");
      }
    } catch (error) {
      this.modal.showToast(error.message || "Falha ao gerar card da citação.", "error");
    }
  }

  #runAction(action) {
    try {
      action();
    } catch (error) {
      this.modal.showToast(error.message || "Ocorreu um erro inesperado.", "error");
    }
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  const indexedDbRepository = new IndexedDbRepository();
  await indexedDbRepository.init();
  const app = new LibraryApp(indexedDbRepository);
  await app.init();
});
