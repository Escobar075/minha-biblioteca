import {
  BOOK_FORMAT_LABELS,
  DEFAULT_CATEGORY_COLOR,
  READING_STATUS,
  READING_STATUS_LABELS,
} from "../domain/constants.js";
import { formatCurrencyBrl, formatDatePtBr, getIdentifierLabel } from "../utils/validators.js";

/**
 * Componente de visualização do catálogo de livros (grade, lista, capas com
 * cache offline em IndexedDB, tags clicáveis, lista de desejos, progresso,
 * avaliação, releituras, alertas de empréstimo e carregamento em lotes).
 */
export class BookView {
  constructor(container, handlers) {
    this.container = container;
    this.handlers = handlers;
    this.coverCache = handlers.coverCacheService || null;
  }

  render({
    books,
    totalFilteredCount = books.length,
    batchSize = 24,
    categoriesById,
    tagColors = new Map(),
    viewMode,
    hasAnyBookInLibrary,
    activeTag = "",
    isWishlistView = false,
    selectionMode = false,
    selectedBookIds = new Set(),
  }) {
    this.container.replaceChildren();

    if (books.length === 0) {
      this.container.appendChild(
        this.#createEmptyState(hasAnyBookInLibrary, isWishlistView)
      );
      return;
    }

    const fragment = document.createDocumentFragment();

    // Barra de Edição em Massa (Bulk Actions)
    if (typeof this.handlers.onToggleSelectionMode === "function") {
      const bulkBar = document.createElement("div");
      bulkBar.className = `bulk-actions-bar${selectionMode ? " is-active" : ""}`;

      if (!selectionMode) {
        const startBulkBtn = this.#createActionButton(
          "Selecionar vários",
          "btn btn--ghost btn--sm",
          () => this.handlers.onToggleSelectionMode(true)
        );
        bulkBar.appendChild(startBulkBtn);
      } else {
        const countSpan = document.createElement("strong");
        countSpan.className = "bulk-actions-bar__count";
        countSpan.textContent = `${selectedBookIds.size} ${
          selectedBookIds.size === 1 ? "selecionado" : "selecionados"
        }`;

        const actions = document.createElement("div");
        actions.className = "sync-action-bar";

        const allVisibleIds = books.map((b) => b.id);
        const selectAllBtn = this.#createActionButton(
          "Selecionar visíveis",
          "btn btn--ghost btn--sm",
          () => this.handlers.onSelectAllVisible(allVisibleIds)
        );
        const editBulkBtn = this.#createActionButton(
          "Editar em massa",
          "btn btn--primary btn--sm",
          () => this.handlers.onOpenBulkEdit()
        );
        editBulkBtn.disabled = selectedBookIds.size === 0;

        const delBulkBtn = this.#createActionButton(
          "Remover selecionados",
          "btn btn--danger btn--sm",
          () => this.handlers.onBulkDelete()
        );
        delBulkBtn.disabled = selectedBookIds.size === 0;

        const cancelBulkBtn = this.#createActionButton(
          "Concluir",
          "btn btn--secondary btn--sm",
          () => this.handlers.onToggleSelectionMode(false)
        );

        actions.append(selectAllBtn, editBulkBtn, delBulkBtn, cancelBulkBtn);
        bulkBar.append(countSpan, actions);
      }
      fragment.appendChild(bulkBar);
    }

    if (viewMode === "table") {
      fragment.appendChild(
        this.#createBooksTable({
          books,
          categoriesById,
          selectionMode,
          selectedBookIds,
        })
      );
    } else {
      const wrapper = document.createElement("div");
      wrapper.className = viewMode === "list" ? "books-list" : "books-grid";

      for (const book of books) {
        const category = book.categoryId ? categoriesById.get(book.categoryId) : null;
        wrapper.appendChild(
          this.#createBookCard(
            book,
            category,
            viewMode,
            activeTag,
            selectionMode,
            selectedBookIds.has(book.id),
            tagColors
          )
        );
      }

      fragment.appendChild(wrapper);
    }

    if (totalFilteredCount > books.length) {
      fragment.appendChild(
        this.#createPaginationBar({
          shownCount: books.length,
          totalCount: totalFilteredCount,
          batchSize,
        })
      );
    }

    this.container.appendChild(fragment);
  }

  #createBooksTable({ books, categoriesById, selectionMode = false, selectedBookIds = new Set() }) {
    const wrap = document.createElement("div");
    wrap.className = "books-table-wrap";

    const table = document.createElement("table");
    table.className = "books-table";
    table.setAttribute("aria-label", "Tabela compacta do acervo");

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const columns = [
      ...(selectionMode ? ["Sel."] : []),
      "Título",
      "Série / Vol.",
      "Autor",
      "ISBN / ISSN",
      "Status",
      "Local",
      "Valor",
      "Ações",
    ];
    for (const colTitle of columns) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = colTitle;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);

    const tbody = document.createElement("tbody");
    for (const book of books) {
      const category = book.categoryId ? categoriesById.get(book.categoryId) : null;
      const isOverdue = book.isOverdueLoan();
      const isSelected = selectedBookIds.has(book.id);

      const tr = document.createElement("tr");
      tr.className = [
        isSelected ? "books-table__row--selected" : "",
        isOverdue ? "books-table__row--overdue" : "",
      ]
        .filter(Boolean)
        .join(" ");

      if (selectionMode) {
        const tdSel = document.createElement("td");
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = isSelected;
        cb.setAttribute("aria-label", `Selecionar ${book.title}`);
        cb.addEventListener("change", () => {
          if (typeof this.handlers.onToggleBookSelection === "function") {
            this.handlers.onToggleBookSelection(book.id);
          }
        });
        tdSel.appendChild(cb);
        tr.appendChild(tdSel);
      }

      const tdTitle = document.createElement("td");
      tdTitle.className = "books-table__title-cell";
      const titleBtn = document.createElement("button");
      titleBtn.type = "button";
      titleBtn.className = "books-table__title-btn";
      titleBtn.textContent = book.title;
      titleBtn.addEventListener("click", () => this.handlers.onInspect(book.id));
      tdTitle.appendChild(titleBtn);
      const subParts = [];
      if (category) subParts.push(category.name);
      const boxProgTable = typeof book.getBoxProgress === "function" ? book.getBoxProgress() : null;
      if (typeof book.isBox === "function" && book.isBox()) {
        const fmtLbl = book.getFormatDisplayLabel();
        subParts.push(
          boxProgTable
            ? `${fmtLbl} (${boxProgTable.readCount}/${boxProgTable.totalCount} vols.)`
            : fmtLbl
        );
      }
      if (subParts.length > 0) {
        const catMeta = document.createElement("div");
        catMeta.className = "books-table__sub";
        catMeta.textContent = subParts.join(" • ");
        tdTitle.appendChild(catMeta);
      }

      const tdSeries = document.createElement("td");
      if (book.seriesName) {
        const seriesChip = document.createElement("button");
        seriesChip.type = "button";
        seriesChip.className = "series-pill";
        seriesChip.textContent = book.getSeriesBadgeText();
        seriesChip.title = `Ver todos os volumes de ${book.seriesName}`;
        seriesChip.addEventListener("click", () => {
          if (typeof this.handlers.onSelectSeries === "function") {
            this.handlers.onSelectSeries(book.seriesName);
          }
        });
        tdSeries.appendChild(seriesChip);
      } else {
        tdSeries.textContent = "—";
      }

      const tdAuthor = document.createElement("td");
      tdAuthor.textContent = book.author || "—";

      const tdCode = document.createElement("td");
      tdCode.className = "books-table__mono";
      tdCode.textContent = book.isbn ? `${getIdentifierLabel(book.isbn)} ${book.isbn}` : "—";

      const tdStatus = document.createElement("td");
      const statusBadge = document.createElement("span");
      if (book.isWishlist) {
        statusBadge.className = "badge badge--wishlist";
        statusBadge.textContent = "Lista de Desejos";
      } else {
        statusBadge.className = `badge ${isOverdue ? "badge--overdue" : `badge--${book.status}`}`;
        statusBadge.textContent = isOverdue
          ? "Atrasado"
          : READING_STATUS_LABELS[book.status] || book.status;
      }
      tdStatus.appendChild(statusBadge);

      const tdLocal = document.createElement("td");
      if (book.shelfLocation && !book.isWishlist) {
        const locBtn = document.createElement("button");
        locBtn.type = "button";
        locBtn.className = "location-pill";
        locBtn.textContent = book.shelfLocation;
        locBtn.title = `Filtrar pela localização "${book.shelfLocation}"`;
        locBtn.addEventListener("click", () => {
          if (typeof this.handlers.onSelectLocation === "function") {
            this.handlers.onSelectLocation(book.shelfLocation);
          }
        });
        tdLocal.appendChild(locBtn);
      } else {
        tdLocal.textContent = "—";
      }

      const tdPrice = document.createElement("td");
      tdPrice.className = "books-table__price";
      tdPrice.textContent =
        book.price !== null && book.price !== undefined ? formatCurrencyBrl(book.price) : "—";

      const tdActions = document.createElement("td");
      const actionsWrap = document.createElement("div");
      actionsWrap.className = "books-table__actions";
      if (book.isWishlist && typeof this.handlers.onMoveToLibrary === "function") {
        actionsWrap.appendChild(
          this.#createActionButton("Estante", "btn btn--primary btn--sm", () =>
            this.handlers.onMoveToLibrary(book.id)
          )
        );
      }
      actionsWrap.append(
        this.#createActionButton("Detalhes", "btn btn--ghost btn--sm", () =>
          this.handlers.onInspect(book.id)
        ),
        this.#createActionButton("Editar", "btn btn--secondary btn--sm", () =>
          this.handlers.onEdit(book.id)
        ),
        this.#createActionButton("Remover", "btn btn--ghost btn--sm", () =>
          this.handlers.onDelete(book.id)
        )
      );
      tdActions.appendChild(actionsWrap);

      tr.append(tdTitle, tdSeries, tdAuthor, tdCode, tdStatus, tdLocal, tdPrice, tdActions);
      tbody.appendChild(tr);
    }

    table.append(thead, tbody);
    wrap.appendChild(table);
    return wrap;
  }

  #createPaginationBar({ shownCount, totalCount, batchSize }) {
    const remaining = totalCount - shownCount;
    const nextStep = Math.min(batchSize, remaining);

    const bar = document.createElement("div");
    bar.className = "pagination-bar";
    bar.setAttribute("role", "navigation");
    bar.setAttribute("aria-label", "Paginação do acervo");

    const info = document.createElement("p");
    info.className = "pagination-bar__info";
    info.textContent = `Exibindo ${shownCount} de ${totalCount} livros`;

    const actions = document.createElement("div");
    actions.className = "pagination-bar__actions";

    if (typeof this.handlers.onLoadMore === "function") {
      const loadMoreBtn = this.#createActionButton(
        `Carregar mais (+${nextStep})`,
        "btn btn--primary",
        () => this.handlers.onLoadMore()
      );
      actions.appendChild(loadMoreBtn);
    }

    if (remaining > nextStep && typeof this.handlers.onShowAll === "function") {
      const showAllBtn = this.#createActionButton(
        `Mostrar todos (${totalCount})`,
        "btn btn--secondary",
        () => this.handlers.onShowAll()
      );
      actions.appendChild(showAllBtn);
    }

    bar.append(info, actions);
    return bar;
  }

  #createBookCard(book, category, viewMode, activeTag, selectionMode = false, isSelected = false, tagColors = new Map()) {
    const isList = viewMode === "list";
    const isOverdue = book.isOverdueLoan();
    const article = document.createElement("article");
    article.className = [
      "book-card",
      isList ? "book-card--list" : "",
      isOverdue ? "book-card--overdue" : "",
      book.isWishlist ? "book-card--wishlist" : "",
      isSelected ? "book-card--selected" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const body = document.createElement("div");
    body.className = "book-card__body";

    if (selectionMode) {
      const checkLabel = document.createElement("label");
      checkLabel.className = "bulk-checkbox-wrap";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = isSelected;
      checkbox.setAttribute("aria-label", `Selecionar ${book.title}`);
      checkbox.addEventListener("change", () => {
        if (typeof this.handlers.onToggleBookSelection === "function") {
          this.handlers.onToggleBookSelection(book.id);
        }
      });
      checkLabel.appendChild(checkbox);
      body.appendChild(checkLabel);
    }

    const cover = this.#createCoverElement(book, category, isList ? "list" : "card");
    cover.addEventListener("click", () => this.handlers.onInspect(book.id));

    const infoBlock = document.createElement("div");
    infoBlock.className = "book-card__info";

    const header = document.createElement("div");
    header.className = "book-card__header";

    const statusBadge = document.createElement("span");
    if (book.isWishlist) {
      statusBadge.className = "badge badge--wishlist";
      statusBadge.textContent = "Lista de Desejos";
    } else {
      statusBadge.className = `badge ${isOverdue ? "badge--overdue" : `badge--${book.status}`}`;
      statusBadge.textContent = isOverdue
        ? "Empréstimo atrasado"
        : READING_STATUS_LABELS[book.status] || book.status;
    }

    const categoryPill = this.#createCategoryPill(category);
    header.append(statusBadge, categoryPill);

    const title = document.createElement("h3");
    title.className = "book-card__title";
    title.textContent = book.title;
    title.addEventListener("click", () => this.handlers.onInspect(book.id));

    const author = document.createElement("p");
    author.className = "book-card__author";
    author.textContent = book.author;

    infoBlock.append(header, title, author);

    if (book.seriesName || book.shelfLocation) {
      const locSeriesRow = document.createElement("div");
      locSeriesRow.className = "book-card__tags-inline";

      if (book.seriesName) {
        const seriesChip = document.createElement("button");
        seriesChip.type = "button";
        seriesChip.className = "series-pill";
        seriesChip.textContent = book.getSeriesBadgeText();
        seriesChip.title = `Ver todos os volumes de ${book.seriesName}`;
        seriesChip.addEventListener("click", () => {
          if (typeof this.handlers.onSelectSeries === "function") {
            this.handlers.onSelectSeries(book.seriesName);
          }
        });
        locSeriesRow.appendChild(seriesChip);
      }

      if (book.shelfLocation && !book.isWishlist) {
        const locChip = document.createElement("button");
        locChip.type = "button";
        locChip.className = "location-pill";
        locChip.textContent = `Estante: ${book.shelfLocation}`;
        locChip.title = `Filtrar pela localização "${book.shelfLocation}"`;
        locChip.addEventListener("click", () => {
          if (typeof this.handlers.onSelectLocation === "function") {
            this.handlers.onSelectLocation(book.shelfLocation);
          }
        });
        locSeriesRow.appendChild(locChip);
      }

      infoBlock.appendChild(locSeriesRow);
    }

    if (book.rating && !book.isWishlist) {
      infoBlock.appendChild(this.#createStarRating(book.rating));
    }

    const progressEl = this.#createProgressElement(book);
    if (progressEl) {
      infoBlock.appendChild(progressEl);
    }

    if (!book.isWishlist && book.status === READING_STATUS.LENT) {
      infoBlock.appendChild(this.#createLoanPill(book, isOverdue));
    }

    if (book.tags.length > 0) {
      infoBlock.appendChild(this.#createTagList(book.tags, activeTag, tagColors));
    }

    const meta = document.createElement("div");
    meta.className = "book-card__meta";
    const metaParts = [];
    if (book.year) metaParts.push(String(book.year));
    if (book.pages) metaParts.push(`${book.pages} págs.`);
    if (book.format) metaParts.push((typeof book.getFormatDisplayLabel === "function" ? book.getFormatDisplayLabel() : BOOK_FORMAT_LABELS[book.format]) || book.format);
    if (book.price !== null && book.price !== undefined) metaParts.push(formatCurrencyBrl(book.price));
    if (Array.isArray(book.readingHistory) && book.readingHistory.length > 0) {
      metaParts.push(
        book.readingHistory.length === 1
          ? "1 releitura"
          : `${book.readingHistory.length} releituras`
      );
    }
    if (book.quotes.length > 0) {
      metaParts.push(
        book.quotes.length === 1 ? "1 citação" : `${book.quotes.length} citações`
      );
    }
    if (book.isbn) metaParts.push(`${getIdentifierLabel(book.isbn)} ${book.isbn}`);
    meta.textContent = metaParts.join(" • ");

    if (metaParts.length > 0) {
      infoBlock.appendChild(meta);
    }

    body.append(cover, infoBlock);

    const footer = document.createElement("div");
    footer.className = "book-card__footer";

    if (book.isWishlist && typeof this.handlers.onMoveToLibrary === "function") {
      const acquireBtn = this.#createActionButton(
        "Mover p/ estante",
        "btn btn--primary btn--sm",
        () => this.handlers.onMoveToLibrary(book.id)
      );
      footer.appendChild(acquireBtn);
    }

    const detailsBtn = this.#createActionButton("Detalhes", "btn btn--ghost btn--sm", () =>
      this.handlers.onInspect(book.id)
    );
    const editBtn = this.#createActionButton("Editar", "btn btn--secondary btn--sm", () =>
      this.handlers.onEdit(book.id)
    );
    const deleteBtn = this.#createActionButton("Remover", "btn btn--ghost btn--sm", () =>
      this.handlers.onDelete(book.id)
    );

    footer.append(detailsBtn, editBtn, deleteBtn);
    article.append(body, footer);

    return article;
  }

  #createTagList(tags, activeTag, tagColors = new Map()) {
    const list = document.createElement("div");
    list.className = "tag-list";

    const normalizedActive = String(activeTag || "").toLowerCase();

    for (const tag of tags) {
      const chip = document.createElement("button");
      chip.type = "button";
      const isSelected = normalizedActive === tag.toLowerCase();
      chip.className = `tag-chip${isSelected ? " is-active" : ""}`;
      const customColor = tagColors?.get?.(tag.toLowerCase());
      if (customColor && !isSelected) {
        chip.style.borderColor = customColor;
        const dot = document.createElement("span");
        dot.className = "category-item__dot";
        dot.style.backgroundColor = customColor;
        dot.style.marginRight = "4px";
        dot.setAttribute("aria-hidden", "true");
        chip.append(dot, document.createTextNode(`#${tag}`));
      } else {
        chip.textContent = `#${tag}`;
      }
      chip.title = isSelected ? "Limpar filtro de tag" : `Filtrar pela tag #${tag}`;
      chip.addEventListener("click", () => {
        if (typeof this.handlers.onSelectTag === "function") {
          this.handlers.onSelectTag(tag);
        }
      });
      list.appendChild(chip);
    }

    return list;
  }

  #createStarRating(rating) {
    const container = document.createElement("div");
    container.className = "rating-stars";
    container.setAttribute("aria-label", `Avaliação ${rating} de 5 estrelas`);

    for (let i = 1; i <= 5; i += 1) {
      const star = document.createElement("span");
      star.className = `rating-stars__star${i <= rating ? " is-filled" : ""}`;
      star.textContent = i <= rating ? "★" : "☆";
      star.setAttribute("aria-hidden", "true");
      container.appendChild(star);
    }

    const label = document.createElement("span");
    label.className = "rating-stars__label";
    label.textContent = `${rating}/5`;
    container.appendChild(label);

    return container;
  }

  #createProgressElement(book) {
    if (book.isWishlist) {
      return null;
    }

    const boxProg = typeof book.getBoxProgress === "function" ? book.getBoxProgress() : null;
    if (boxProg) {
      const wrapper = document.createElement("div");
      wrapper.className = "reading-progress";

      const meta = document.createElement("div");
      meta.className = "reading-progress__meta";

      const volsText = document.createElement("span");
      volsText.textContent = `${boxProg.readCount} de ${boxProg.totalCount} volumes`;

      const pctText = document.createElement("span");
      pctText.textContent = `${boxProg.percentage}%`;

      meta.append(volsText, pctText);

      const track = document.createElement("div");
      track.className = "reading-progress__track";
      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-label", `Progresso dos volumes de ${book.title}`);
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", "100");
      track.setAttribute("aria-valuenow", String(boxProg.percentage));

      const fill = document.createElement("div");
      fill.className = `reading-progress__fill${
        boxProg.percentage === 100 ? " reading-progress__fill--done" : ""
      }`;
      fill.style.width = `${boxProg.percentage}%`;

      track.appendChild(fill);
      wrapper.append(meta, track);
      return wrapper;
    }

    const progress = book.getReadingProgress();
    const shouldShow =
      progress.percentage !== null &&
      (book.status === READING_STATUS.READING ||
        (book.currentPage !== null && book.currentPage > 0));

    if (!shouldShow) {
      return null;
    }

    const wrapper = document.createElement("div");
    wrapper.className = "reading-progress";

    const meta = document.createElement("div");
    meta.className = "reading-progress__meta";

    const pagesText = document.createElement("span");
    pagesText.textContent = `Pág. ${progress.currentPage} de ${progress.totalPages}`;

    const pctText = document.createElement("span");
    pctText.textContent = `${progress.percentage}%`;

    meta.append(pagesText, pctText);

    const track = document.createElement("div");
    track.className = "reading-progress__track";
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-label", `Progresso de leitura de ${book.title}`);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", String(progress.percentage));

    const fill = document.createElement("div");
    fill.className = `reading-progress__fill${
      progress.percentage === 100 ? " reading-progress__fill--done" : ""
    }`;
    fill.style.width = `${progress.percentage}%`;

    track.appendChild(fill);
    wrapper.append(meta, track);
    return wrapper;
  }

  #createLoanPill(book, isOverdue) {
    const pill = document.createElement("div");
    pill.className = `loan-pill${isOverdue ? " loan-pill--overdue" : ""}`;

    const parts = [];
    parts.push(
      book.loan.lentTo ? `Para: ${book.loan.lentTo}` : "Destinatário não informado"
    );
    if (book.loan.dueDate) {
      parts.push(
        isOverdue
          ? `Venceu em ${formatDatePtBr(book.loan.dueDate)}`
          : `Devolução: ${formatDatePtBr(book.loan.dueDate)}`
      );
    }
    pill.textContent = parts.join(" • ");
    return pill;
  }

  #createCoverElement(book, category, variant) {
    const wrapper = document.createElement("div");
    wrapper.className = `book-cover book-cover--${variant}`;

    const accentColor = category ? category.color : DEFAULT_CATEGORY_COLOR;

    if (!book.coverUrl) {
      wrapper.appendChild(this.#createCoverPlaceholder(book.title, accentColor));
      return wrapper;
    }

    const img = document.createElement("img");
    img.className = "book-cover__img";
    img.src = book.coverUrl;
    img.alt = `Capa do livro ${book.title}`;
    img.loading = "lazy";
    img.decoding = "async";

    let triedOfflineFallback = false;
    img.addEventListener("error", async () => {
      if (!triedOfflineFallback && this.coverCache) {
        triedOfflineFallback = true;
        const cached = await this.coverCache.getCachedObjectUrl(book.coverUrl);
        if (cached) {
          img.src = cached;
          return;
        }
      }
      wrapper.replaceChildren(this.#createCoverPlaceholder(book.title, accentColor));
    });

    if (this.coverCache) {
      void this.coverCache.getCachedObjectUrl(book.coverUrl).then((cachedUrl) => {
        if (cachedUrl) {
          img.src = cachedUrl;
        } else {
          void this.coverCache.cacheCoverInBackground(book.coverUrl);
        }
      });
    }

    wrapper.appendChild(img);
    return wrapper;
  }

  #createCoverPlaceholder(title, accentColor) {
    const box = document.createElement("div");
    box.className = "book-cover__placeholder";
    box.style.setProperty("--cover-accent", accentColor);

    const initials = document.createElement("span");
    initials.className = "book-cover__initials";
    initials.textContent = this.#extractInitials(title);

    const caption = document.createElement("span");
    caption.className = "book-cover__caption";
    caption.textContent = title;

    box.append(initials, caption);
    return box;
  }

  #extractInitials(title) {
    const words = String(title || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (words.length === 0) return "MB";
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }

  #createCategoryPill(category) {
    const pill = document.createElement("span");
    pill.className = "category-pill";

    const dot = document.createElement("span");
    dot.className = "category-item__dot";
    dot.style.backgroundColor = category ? category.color : "#9a9186";
    dot.setAttribute("aria-hidden", "true");

    const name = document.createElement("span");
    name.textContent = category ? category.name : "Sem categoria";

    pill.append(dot, name);
    return pill;
  }

  #createActionButton(label, className, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  }

  #createEmptyState(hasAnyBookInLibrary, isWishlistView) {
    const container = document.createElement("div");
    container.className = "empty-state";

    const title = document.createElement("h3");
    title.className = "empty-state__title";

    const description = document.createElement("p");
    description.className = "empty-state__desc";

    const actions = document.createElement("div");
    actions.className = "empty-state__actions";

    if (isWishlistView) {
      title.textContent = "Sua lista de desejos está vazia";
      description.textContent =
        "Salve aqui os livros que você quer ler ou comprar futuramente e mova-os para a estante quando adquirir.";
      actions.appendChild(
        this.#createActionButton("+ Adicionar à lista de desejos", "btn btn--primary", () =>
          this.handlers.onCreateFirst()
        )
      );
    } else if (hasAnyBookInLibrary) {
      title.textContent = "Nenhum livro encontrado neste filtro";
      description.textContent =
        "Nenhum título corresponde à busca ou aos filtros selecionados no momento.";
      if (typeof this.handlers.onClearFilters === "function") {
        actions.appendChild(
          this.#createActionButton("Limpar busca e filtros", "btn btn--primary", () =>
            this.handlers.onClearFilters()
          )
        );
      }
      actions.appendChild(
        this.#createActionButton("+ Adicionar livro", "btn btn--secondary", () =>
          this.handlers.onCreateFirst()
        )
      );
    } else {
      title.textContent = "Sua biblioteca pessoal está pronta";
      description.textContent =
        "Este é um app pessoal offline-first: seus livros ficam salvos apenas neste aparelho até você entrar na sua conta para sincronizar na nuvem.";
      actions.appendChild(
        this.#createActionButton("+ Adicionar livro", "btn btn--primary", () =>
          this.handlers.onCreateFirst()
        )
      );
      if (typeof this.handlers.onOpenAuth === "function") {
        actions.appendChild(
          this.#createActionButton("Entrar / Criar conta", "btn btn--secondary", () =>
            this.handlers.onOpenAuth()
          )
        );
      }
      actions.appendChild(
        this.#createActionButton("Carregar livros de exemplo", "btn btn--ghost", () =>
          this.handlers.onLoadSamples()
        )
      );
    }

    container.append(title, description, actions);
    return container;
  }
}
