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
import { CoverUploadService } from "./services/CoverUploadService.js";
import { LibraryService } from "./services/LibraryService.js";
import { ShareService } from "./services/ShareService.js";
import { SiteConfigService } from "./services/SiteConfigService.js";
import { isEncryptedBackup } from "./utils/CryptoBackup.js";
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
import { StatsView } from "./ui/StatsView.js";
import { ThemeManager } from "./ui/ThemeManager.js";

/**
 * Composition Root da aplicação Minha Biblioteca v3.0.
 * Orquestra autenticação multiusuário (Supabase Auth + RLS), painel exclusivo de
 * administração, sincronização granular por registro, upload de capas, séries,
 * estante pública compartilhável, scanner ISBN, estatísticas, Dark Mode e PWA offline.
 */
const BOOKS_BATCH_SIZE = 24;
const SEARCH_DEBOUNCE_MS = 150;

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
      activeSeries: "",
      status: STATUS_FILTERS.ALL,
      shelfLocation: "",
      activeTag: "",
      search: "",
      sortBy: SORT_OPTIONS.RECENT,
      viewMode: "grid",
      statsExpanded: true,
      visibleLimit: BOOKS_BATCH_SIZE,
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
      btnNewBook: document.getElementById("btn-new-book"),
      btnNewCategory: document.getElementById("btn-new-category"),
      btnViewGrid: document.getElementById("btn-view-grid"),
      btnViewList: document.getElementById("btn-view-list"),
      btnCloudSync: document.getElementById("btn-cloud-sync"),
      cloudSyncDot: document.getElementById("cloud-sync-dot"),
      cloudSyncStatus: document.getElementById("cloud-sync-status"),
      btnThemeToggle: document.getElementById("btn-theme-toggle"),
      btnInstallPwa: document.getElementById("btn-install-pwa"),
      btnExportJson: document.getElementById("btn-export-json"),
      btnExportEncrypted: document.getElementById("btn-export-encrypted"),
      inputImportJson: document.getElementById("input-import-json"),
      btnExportCsv: document.getElementById("btn-export-csv"),
      inputImportCsv: document.getElementById("input-import-csv"),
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

    this.pwaManager = new PwaManager(this.elements.btnInstallPwa, {
      onNotify: (msg) => this.modal.showToast(msg),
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
    });

    this.statsView = new StatsView(document.getElementById("stats-container"), {
      onEditGoal: () => this.#openGoalModal(),
      onSelectCategory: (categoryId) => this.#selectCategory(categoryId),
    });

    this.seriesView = new SeriesView(this.elements.seriesContainer, {
      onOpenSeries: (seriesName) => this.#filterBySeries(seriesName),
      onInspectBook: (bookId) => this.#openBookDetails(bookId),
      onAddBookToSeries: (seriesName) => this.#openNewBookInSeries(seriesName),
    });

    this.bookView = new BookView(this.elements.booksContainer, {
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
    this.#bindStaticEvents();
    this.#bindKeyboardShortcuts();
    this.#render();
    this.#handleUrlShortcuts();

    // Processa callback OAuth2 (Google) ou Magic Link se presente na URL
    try {
      const callbackResult = await this.authService.handleAuthCallbackFromUrl();
      if (callbackResult.authenticated) {
        this.modal.showToast("Autenticação concluída com sucesso!");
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
    this.elements.btnNewBook.addEventListener("click", () => this.#openNewBookModal());
    this.elements.btnNewCategory.addEventListener("click", () => {
      this.drawer.closeIfMobile();
      this.#openNewCategoryModal();
    });
    this.elements.btnCloudSync.addEventListener("click", () => this.drawer.closeIfMobile());
    this.elements.accountCard.addEventListener("click", () => this.drawer.closeIfMobile());
    this.elements.btnAdminPanel.addEventListener("click", () => this.drawer.closeIfMobile());
    this.elements.btnShareShelf.addEventListener("click", () => this.drawer.closeIfMobile());

    this.elements.btnToggleStats.addEventListener("click", () => {
      this.uiState.statsExpanded = !this.uiState.statsExpanded;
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

    this.elements.btnExportJson.addEventListener("click", () => this.#exportBackupJson());
    this.elements.btnExportEncrypted.addEventListener("click", () =>
      this.#openEncryptedBackupExportModal()
    );
    this.elements.inputImportJson.addEventListener("change", (event) =>
      this.#importBackupJson(event)
    );
    this.elements.btnExportCsv.addEventListener("click", () => this.#exportBackupCsv());
    this.elements.inputImportCsv.addEventListener("change", (event) =>
      this.#importBackupCsv(event)
    );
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
    });
  }

  #renderHeader() {
    const { activeCategoryId, activeSeries } = this.uiState;
    const isWishlist = activeCategoryId === VIRTUAL_CATEGORIES.WISHLIST;
    const isSeriesTab = activeCategoryId === VIRTUAL_CATEGORIES.SERIES;

    if (activeSeries) {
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

    this.elements.statusFilter.hidden = isWishlist || Boolean(activeSeries);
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

    for (const item of tags) {
      const isSelected = this.uiState.activeTag.toLowerCase() === item.name.toLowerCase();
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `tag-chip${isSelected ? " is-active" : ""}`;
      btn.textContent = `#${item.name} (${item.count})`;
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
    const filteredBooks = this.service.queryBooks({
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
      viewMode: this.uiState.viewMode,
      hasAnyBookInLibrary: this.service.getTotalBookCount() > 0,
      activeTag: this.uiState.activeTag,
      isWishlistView,
    });
  }

  /* ------------------------------------------------------------------------
     Ações da Interface
     ------------------------------------------------------------------------ */

  #renderLocationFilter(hideBar) {
    const select = this.elements.locationFilter;
    const locations = this.service.getShelfLocations();

    if (hideBar || locations.length === 0) {
      select.hidden = true;
      if (this.uiState.shelfLocation) {
        this.uiState.shelfLocation = "";
      }
      return;
    }

    select.hidden = false;
    select.replaceChildren();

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

  #setViewMode(mode) {
    this.uiState.viewMode = mode;
    const isGrid = mode === "grid";

    this.elements.btnViewGrid.classList.toggle("is-active", isGrid);
    this.elements.btnViewGrid.setAttribute("aria-pressed", String(isGrid));
    this.elements.btnViewList.classList.toggle("is-active", !isGrid);
    this.elements.btnViewList.setAttribute("aria-pressed", String(!isGrid));

    this.#renderBooks();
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
      locationSuggestions: this.service.getShelfLocations().map((l) => l.name),
      canUploadCover: this.coverUploadService.canUpload(),
      onUploadCover: (file, bookId) =>
        this.coverUploadService.uploadCoverFile(file, { bookId }),
      onLookup: (query) => this.lookupService.search(query),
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
      locationSuggestions: this.service.getShelfLocations().map((l) => l.name),
      canUploadCover: this.coverUploadService.canUpload(),
      onUploadCover: (file, id) =>
        this.coverUploadService.uploadCoverFile(file, { bookId: id }),
      onLookup: (query) => this.lookupService.search(query),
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
      onReturnLoan: (id) => {
        this.#runAction(() => {
          this.service.returnLentBook(id);
          this.#render();
          this.#openBookDetails(id);
          this.modal.showToast("Devolução registrada com sucesso.");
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

  #loadSampleBooks() {
    this.#runAction(() => {
      const added = this.service.loadSampleData();
      this.#render();
      this.modal.showToast(
        added > 0
          ? `${added} livros de exemplo carregados (incluindo Séries e Lista de Desejos).`
          : "Os livros de exemplo já estão no seu acervo."
      );
    });
  }

  #exportBackupJson() {
    const jsonContent = this.service.exportBackupJson();
    this.#downloadFile(
      jsonContent,
      `minha-biblioteca-backup-${new Date().toISOString().slice(0, 10)}.json`,
      "application/json"
    );
    this.modal.showToast("Backup JSON exportado.");
  }

  #openEncryptedBackupExportModal() {
    const form = document.createElement("form");
    form.className = "form-stack";

    const intro = document.createElement("p");
    intro.className = "lookup-feedback";
    intro.textContent =
      "Protege todo o acervo, anotações privadas e registros de empréstimo com criptografia AES-256-GCM (PBKDF2 250.000 iterações) diretamente no navegador.";

    const passField = document.createElement("div");
    passField.className = "form-field";
    const passLabel = document.createElement("label");
    passLabel.className = "form-label";
    passLabel.htmlFor = "enc-export-pass";
    passLabel.textContent = "Senha de proteção (mínimo 8 caracteres) *";
    const passInput = document.createElement("input");
    passInput.id = "enc-export-pass";
    passInput.type = "password";
    passInput.className = "input";
    passInput.minLength = 8;
    passInput.required = true;
    passField.append(passLabel, passInput);

    const confirmField = document.createElement("div");
    confirmField.className = "form-field";
    const confirmLabel = document.createElement("label");
    confirmLabel.className = "form-label";
    confirmLabel.htmlFor = "enc-export-confirm";
    confirmLabel.textContent = "Confirmar senha *";
    const confirmInput = document.createElement("input");
    confirmInput.id = "enc-export-confirm";
    confirmInput.type = "password";
    confirmInput.className = "input";
    confirmInput.minLength = 8;
    confirmInput.required = true;
    confirmField.append(confirmLabel, confirmInput);

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn btn--primary btn--full";
    submitBtn.textContent = "Gerar e baixar backup criptografado";

    form.append(intro, passField, confirmField, submitBtn);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (passInput.value !== confirmInput.value) {
        this.modal.showToast("As senhas informadas não coincidem.", "error");
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = "Criptografando...";
      try {
        const encryptedJson = await this.service.exportEncryptedBackupJson(passInput.value);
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

  #openEncryptedBackupImportModal(rawEncryptedJson) {
    const form = document.createElement("form");
    form.className = "form-stack";

    const intro = document.createElement("p");
    intro.className = "lookup-feedback";
    intro.textContent =
      "Este arquivo está protegido com criptografia AES-256-GCM. Digite a senha usada na exportação para restaurar o acervo.";

    const passField = document.createElement("div");
    passField.className = "form-field";
    const passLabel = document.createElement("label");
    passLabel.className = "form-label";
    passLabel.htmlFor = "enc-import-pass";
    passLabel.textContent = "Senha do backup *";
    const passInput = document.createElement("input");
    passInput.id = "enc-import-pass";
    passInput.type = "password";
    passInput.className = "input";
    passInput.required = true;
    passField.append(passLabel, passInput);

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn btn--primary btn--full";
    submitBtn.textContent = "Descriptografar e importar";

    form.append(intro, passField, submitBtn);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submitBtn.disabled = true;
      submitBtn.textContent = "Descriptografando...";
      try {
        await this.service.importEncryptedBackupJson(rawEncryptedJson, passInput.value);
        this.#finalizeJsonImport("Backup criptografado restaurado com sucesso!");
        this.modal.close();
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

  #finalizeJsonImport(toastMessage) {
    this.uiState.activeCategoryId = VIRTUAL_CATEGORIES.ALL;
    this.uiState.activeSeries = "";
    this.uiState.activeTag = "";
    this.#resetPagination();
    this.#render();
    this.modal.showToast(toastMessage);
  }

  async #importBackupJson(event) {
    const [file] = event.target.files || [];
    event.target.value = "";
    if (!file) return;

    try {
      const content = await file.text();
      if (isEncryptedBackup(content)) {
        this.#openEncryptedBackupImportModal(content);
        return;
      }
      this.service.importBackupJson(content);
      this.#finalizeJsonImport("Backup JSON importado com sucesso.");
    } catch (error) {
      this.modal.showToast(error.message || "Não foi possível importar o JSON.", "error");
    }
  }

  #exportBackupCsv() {
    const csvContent = this.service.exportBackupCsv();
    this.#downloadFile(
      csvContent,
      `minha-biblioteca-${new Date().toISOString().slice(0, 10)}.csv`,
      "text/csv;charset=utf-8"
    );
    this.modal.showToast("Planilha CSV exportada.");
  }

  async #importBackupCsv(event) {
    const [file] = event.target.files || [];
    event.target.value = "";
    if (!file) return;

    try {
      const content = await file.text();
      const { addedCount, skippedCount } = this.service.importBackupCsv(content);
      this.#render();
      this.modal.showToast(
        `CSV importado: ${addedCount} adicionados${
          skippedCount > 0 ? `, ${skippedCount} ignorados` : ""
        }.`
      );
    } catch (error) {
      this.modal.showToast(error.message || "Não foi possível importar o CSV.", "error");
    }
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
