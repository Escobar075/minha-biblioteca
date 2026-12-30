import {
  BOOK_FORMAT_LABELS,
  READING_STATUS,
  READING_STATUS_LABELS,
} from "../domain/constants.js";
import {
  formatCurrencyBrl,
  formatDatePtBr,
  getIdentifierLabel,
  getTodayIsoDate,
} from "../utils/validators.js";

/**
 * Submódulo do modal de detalhes do livro (capa, progresso rápido,
 * empréstimos, histórico de releituras e citações com exportação PNG).
 */
export function openBookDetailsModal(modal, {
    book,
    category,
    onEdit,
    onUpdateProgress,
    onToggleBoxVolume = null,
  onReturnLoan,
    onAddReread,
    onDeleteReread,
    onAddQuote,
    onDeleteQuote,
    onDownloadQuoteCard = null,
    onMoveToLibrary,
  }) {
modal.open(book.title);

    const wrapper = document.createElement("div");
    wrapper.className = "form-stack";

    // Cabeçalho com capa e informações principais
    const hero = document.createElement("div");
    hero.className = "details-hero";

    const coverBox = document.createElement("div");
    coverBox.className = "details-hero__cover";
    modal.renderCoverPreview(coverBox, book.coverUrl, book.title);

    const heroInfo = document.createElement("div");
    heroInfo.className = "details-hero__info";

    const subtitle = document.createElement("p");
    subtitle.className = "book-card__author";
    subtitle.textContent = `Por ${book.author}`;

    const badgesRow = document.createElement("div");
    badgesRow.className = "details-badges";

    const statusBadge = document.createElement("span");
    const isOverdue = book.isOverdueLoan();
    if (book.isWishlist) {
      statusBadge.className = "badge badge--wishlist";
      statusBadge.textContent = "Lista de Desejos";
    } else {
      statusBadge.className = `badge ${isOverdue ? "badge--overdue" : `badge--${book.status}`}`;
      statusBadge.textContent = isOverdue
        ? "Empréstimo atrasado"
        : READING_STATUS_LABELS[book.status] || book.status;
    }
    badgesRow.appendChild(statusBadge);

    if (category) {
      const catBadge = document.createElement("span");
      catBadge.className = "category-pill";
      const dot = document.createElement("span");
      dot.className = "category-item__dot";
      dot.style.backgroundColor = category.color;
      const catText = document.createElement("span");
      catText.textContent = category.name;
      catBadge.append(dot, catText);
      badgesRow.appendChild(catBadge);
    }

    heroInfo.append(subtitle, badgesRow);

    if (book.seriesName) {
      const seriesTag = document.createElement("span");
      seriesTag.className = "series-pill";
      seriesTag.textContent = book.getSeriesBadgeText();
      heroInfo.appendChild(seriesTag);
    }

    if (book.rating && !book.isWishlist) {
      const ratingEl = document.createElement("div");
      ratingEl.className = "rating-stars";
      for (let i = 1; i <= 5; i += 1) {
        const s = document.createElement("span");
        s.className = `rating-stars__star${i <= book.rating ? " is-filled" : ""}`;
        s.textContent = i <= book.rating ? "★" : "☆";
        ratingEl.appendChild(s);
      }
      const lbl = document.createElement("span");
      lbl.className = "rating-stars__label";
      lbl.textContent = `${book.rating}/5`;
      ratingEl.appendChild(lbl);
      heroInfo.appendChild(ratingEl);
    }

    if (book.tags.length > 0) {
      const tagRow = document.createElement("div");
      tagRow.className = "tag-list";
      for (const tag of book.tags) {
        const chip = document.createElement("span");
        chip.className = "tag-chip tag-chip--static";
        chip.textContent = `#${tag}`;
        tagRow.appendChild(chip);
      }
      heroInfo.appendChild(tagRow);
    }

    hero.append(coverBox, heroInfo);
    wrapper.appendChild(hero);

    // Ação rápida para Lista de Desejos
    if (book.isWishlist && typeof onMoveToLibrary === "function") {
      const wishBanner = document.createElement("div");
      wishBanner.className = "details-callout details-callout--wishlist";
      const wishMsg = document.createElement("span");
      wishMsg.textContent = "Este livro está na sua Lista de Desejos.";
      const moveBtn = document.createElement("button");
      moveBtn.type = "button";
      moveBtn.className = "btn btn--primary btn--sm";
      moveBtn.textContent = "Mover para estante";
      moveBtn.addEventListener("click", () => onMoveToLibrary(book.id));
      wishBanner.append(wishMsg, moveBtn);
      wrapper.appendChild(wishBanner);
    }

    // Bloco de Empréstimo com devolução rápida
    if (!book.isWishlist && book.status === READING_STATUS.LENT) {
      const loanBox = document.createElement("div");
      loanBox.className = `details-callout${isOverdue ? " details-callout--overdue" : ""}`;

      const loanDetails = document.createElement("div");
      const loanLine1 = document.createElement("strong");
      loanLine1.textContent = book.loan.lentTo
        ? `Emprestado para ${book.loan.lentTo}`
        : "Emprestado (destinatário não informado)";

      const loanMetaParts = [];
      if (book.loan.lentAt) loanMetaParts.push(`Desde ${formatDatePtBr(book.loan.lentAt)}`);
      if (book.loan.dueDate) {
        loanMetaParts.push(
          isOverdue
            ? `Prazo vencido em ${formatDatePtBr(book.loan.dueDate)}`
            : `Previsão: ${formatDatePtBr(book.loan.dueDate)}`
        );
      }
      const loanLine2 = document.createElement("div");
      loanLine2.className = "book-card__meta";
      loanLine2.textContent = loanMetaParts.join(" • ");
      loanDetails.append(loanLine1, loanLine2);

      loanBox.appendChild(loanDetails);

      if (typeof onReturnLoan === "function") {
        const returnBtn = document.createElement("button");
        returnBtn.type = "button";
        returnBtn.className = "btn btn--secondary btn--sm";
        returnBtn.textContent = "Registrar devolução";
        returnBtn.addEventListener("click", () => onReturnLoan(book.id));
        loanBox.appendChild(returnBtn);
      }

      wrapper.appendChild(loanBox);
    }

    // Atualização Rápida de Progresso de Leitura
    if (!book.isWishlist && book.pages && typeof onUpdateProgress === "function") {
      const progress = book.getReadingProgress();
      const progressPanel = document.createElement("div");
      progressPanel.className = "form-subsection";

      const pHead = document.createElement("div");
      pHead.className = "reading-progress__meta";
      const pLabel = document.createElement("strong");
      pLabel.textContent = `Progresso de leitura (${progress.percentage ?? 0}%)`;
      const pCount = document.createElement("span");
      pCount.textContent = `Página ${progress.currentPage ?? 0} de ${book.pages}`;
      pHead.append(pLabel, pCount);

      const track = document.createElement("div");
      track.className = "reading-progress__track";
      const fill = document.createElement("div");
      fill.className = `reading-progress__fill${
        progress.percentage === 100 ? " reading-progress__fill--done" : ""
      }`;
      fill.style.width = `${progress.percentage ?? 0}%`;
      track.appendChild(fill);

      const progressForm = document.createElement("form");
      progressForm.className = "inline-action-form";
      const pageInput = document.createElement("input");
      pageInput.type = "number";
      pageInput.min = "0";
      pageInput.max = String(book.pages);
      pageInput.className = "input";
      pageInput.placeholder = "Página atual";
      pageInput.value = String(progress.currentPage ?? 0);

      const saveProgressBtn = document.createElement("button");
      saveProgressBtn.type = "submit";
      saveProgressBtn.className = "btn btn--secondary btn--sm";
      saveProgressBtn.textContent = "Atualizar página";

      progressForm.append(pageInput, saveProgressBtn);
      progressForm.addEventListener("submit", (event) => {
        event.preventDefault();
        onUpdateProgress(book.id, pageInput.value);
      });

      progressPanel.append(pHead, track, progressForm);
      wrapper.appendChild(progressPanel);
    }

    // Grade de Metadados
    const grid = document.createElement("div");
    grid.className = "details-grid";
    const items = [
      [
        "Localização física",
        book.isWishlist
          ? "Lista de Desejos"
          : book.shelfLocation || "Não definida",
      ],
      ["Ano", book.year ? String(book.year) : "Não informado"],
      ["Páginas", book.pages ? `${book.pages} páginas` : "Não informado"],
      ["Formato", book.format ? (typeof book.getFormatDisplayLabel === "function" ? book.getFormatDisplayLabel() : BOOK_FORMAT_LABELS[book.format]) || book.format : "Não informado"],
      ["Editora", book.publisher || "Não informada"],
      [
        "Valor",
        book.price !== null && book.price !== undefined
          ? book.coverPrice !== null && book.coverPrice !== undefined && book.coverPrice > book.price
            ? `${formatCurrencyBrl(book.price)} (Capa: ${formatCurrencyBrl(book.coverPrice)})`
            : formatCurrencyBrl(book.price)
          : book.coverPrice !== null && book.coverPrice !== undefined
            ? `Capa: ${formatCurrencyBrl(book.coverPrice)}`
            : "Não informado",
      ],
      [getIdentifierLabel(book.isbn), book.isbn || "Não informado"],
      [
        "Datas de leitura",
        book.startedAt || book.finishedAt
          ? `${book.startedAt ? formatDatePtBr(book.startedAt) : "?"} → ${
              book.finishedAt ? formatDatePtBr(book.finishedAt) : "em andamento"
            }`
          : "Não registradas",
      ],
    ];

    for (const [label, value] of items) {
      const cell = document.createElement("div");
      const labelEl = document.createElement("div");
      labelEl.className = "details-item__label";
      labelEl.textContent = label;
      const valueEl = document.createElement("div");
      valueEl.className = "details-item__value";
      valueEl.textContent = value;
      cell.append(labelEl, valueEl);
      grid.appendChild(cell);
    }
    wrapper.appendChild(grid);

    // Notas Pessoais
    const notesBlock = document.createElement("div");
    const notesTitle = document.createElement("div");
    notesTitle.className = "details-item__label";
    notesTitle.textContent = "Notas pessoais";
    const notesText = document.createElement("p");
    notesText.textContent = book.notes || "Nenhuma anotação registrada para este livro.";
    notesBlock.append(notesTitle, notesText);
    wrapper.appendChild(notesBlock);


    // Histórico de Releituras (múltiplas leituras com datas e impressões separadas)
    if (!book.isWishlist) {
      const historyList = Array.isArray(book.readingHistory) ? book.readingHistory : [];
      const rereadSection = document.createElement("div");
      rereadSection.className = "form-subsection";

      const rereadTitle = document.createElement("div");
      rereadTitle.className = "form-subsection__title";
      rereadTitle.textContent = `Histórico de releituras (${historyList.length})`;
      rereadSection.appendChild(rereadTitle);

      if (historyList.length > 0) {
        const listEl = document.createElement("div");
        listEl.className = "quote-list";

        historyList.forEach((entry, idx) => {
          const item = document.createElement("div");
          item.className = "quote-item";

          const head = document.createElement("div");
          head.className = "quote-item__footer";

          const dateLabel = document.createElement("strong");
          const rangeText =
            entry.startedAt || entry.finishedAt
              ? `${entry.startedAt ? formatDatePtBr(entry.startedAt) : "?"} → ${
                  entry.finishedAt ? formatDatePtBr(entry.finishedAt) : "em andamento"
                }`
              : "Sem data";
          dateLabel.textContent = `Releitura #${idx + 1} • ${rangeText}${
            entry.rating ? ` • ${"★".repeat(entry.rating)}` : ""
          }`;
          head.appendChild(dateLabel);

          if (typeof onDeleteReread === "function") {
            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "icon-btn icon-btn--danger";
            delBtn.textContent = "Remover";
            delBtn.addEventListener("click", () => onDeleteReread(book.id, entry.id));
            head.appendChild(delBtn);
          }

          item.appendChild(head);

          if (entry.notes) {
            const notesP = document.createElement("p");
            notesP.className = "book-card__meta";
            notesP.style.margin = "0";
            notesP.textContent = entry.notes;
            item.appendChild(notesP);
          }

          listEl.appendChild(item);
        });

        rereadSection.appendChild(listEl);
      } else {
        const emptyReread = document.createElement("p");
        emptyReread.className = "book-card__meta";
        emptyReread.textContent =
          "Registre novas leituras deste livro abaixo sem sobrescrever a primeira leitura.";
        rereadSection.appendChild(emptyReread);
      }

      if (typeof onAddReread === "function") {
        const rereadForm = document.createElement("form");
        rereadForm.className = "form-stack";
        rereadForm.style.gap = "0.5rem";

        const datesRow = document.createElement("div");
        datesRow.className = "form-row--three form-row";

        const startInput = document.createElement("input");
        startInput.type = "date";
        startInput.className = "input";
        startInput.setAttribute("aria-label", "Início da releitura");

        const endInput = document.createElement("input");
        endInput.type = "date";
        endInput.className = "input";
        endInput.setAttribute("aria-label", "Término da releitura");
        endInput.value = getTodayIsoDate();

        const ratingSelect = document.createElement("select");
        ratingSelect.className = "input";
        ratingSelect.setAttribute("aria-label", "Nota da releitura");
        for (const [val, lbl] of [
          ["", "Nota (opcional)"],
          ["5", "★★★★★ (5/5)"],
          ["4", "★★★★☆ (4/5)"],
          ["3", "★★★☆☆ (3/5)"],
          ["2", "★★☆☆☆ (2/5)"],
          ["1", "★☆☆☆☆ (1/5)"],
        ]) {
          const opt = document.createElement("option");
          opt.value = val;
          opt.textContent = lbl;
          ratingSelect.appendChild(opt);
        }

        datesRow.append(startInput, endInput, ratingSelect);

        const notesInput = document.createElement("textarea");
        notesInput.className = "textarea";
        notesInput.style.minHeight = "56px";
        notesInput.placeholder = "Impressões desta releitura (opcional)...";

        const addRereadBtn = document.createElement("button");
        addRereadBtn.type = "submit";
        addRereadBtn.className = "btn btn--secondary btn--sm";
        addRereadBtn.textContent = "+ Registrar releitura";

        rereadForm.append(datesRow, notesInput, addRereadBtn);
        rereadForm.addEventListener("submit", (event) => {
          event.preventDefault();
          onAddReread(book.id, {
            startedAt: startInput.value || null,
            finishedAt: endInput.value || null,
            rating: ratingSelect.value ? Number(ratingSelect.value) : null,
            notes: notesInput.value,
          });
        });

        rereadSection.appendChild(rereadForm);
      }

      wrapper.appendChild(rereadSection);
    }

    // Citações Favoritas
    const quotesSection = document.createElement("div");
    quotesSection.className = "form-subsection";

    const quotesTitle = document.createElement("div");
    quotesTitle.className = "form-subsection__title";
    quotesTitle.textContent = `Citações favoritas (${book.quotes.length})`;
    quotesSection.appendChild(quotesTitle);

    if (book.quotes.length > 0) {
      const quoteList = document.createElement("div");
      quoteList.className = "quote-list";

      for (const quote of book.quotes) {
        const item = document.createElement("div");
        item.className = "quote-item";

        const blockquote = document.createElement("blockquote");
        blockquote.className = "quote-item__text";
        blockquote.textContent = `"${quote.text}"`;

        const quoteFooter = document.createElement("div");
        quoteFooter.className = "quote-item__footer";

        const pageSpan = document.createElement("span");
        pageSpan.className = "book-card__meta";
        pageSpan.textContent = quote.page ? `Página ${quote.page}` : "Sem página informada";
        quoteFooter.appendChild(pageSpan);

        const quoteBtns = document.createElement("div");
        quoteBtns.className = "sync-action-bar";

        if (typeof onDownloadQuoteCard === "function") {
          const cardBtn = document.createElement("button");
          cardBtn.type = "button";
          cardBtn.className = "btn btn--secondary btn--sm";
          cardBtn.textContent = "Card PNG";
          cardBtn.title = "Exportar esta citação como imagem PNG";
          cardBtn.addEventListener("click", () => onDownloadQuoteCard(book, quote));
          quoteBtns.appendChild(cardBtn);
        }

        if (typeof onDeleteQuote === "function") {
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "icon-btn icon-btn--danger";
          delBtn.textContent = "Remover";
          delBtn.addEventListener("click", () => onDeleteQuote(book.id, quote.id));
          quoteBtns.appendChild(delBtn);
        }
        quoteFooter.appendChild(quoteBtns);

        item.append(blockquote, quoteFooter);
        quoteList.appendChild(item);
      }
      quotesSection.appendChild(quoteList);
    } else {
      const emptyQuote = document.createElement("p");
      emptyQuote.className = "book-card__meta";
      emptyQuote.textContent = "Salve abaixo trechos marcantes deste livro.";
      quotesSection.appendChild(emptyQuote);
    }

    if (typeof onAddQuote === "function") {
      const quoteForm = document.createElement("form");
      quoteForm.className = "form-stack";
      quoteForm.style.gap = "0.5rem";

      const quoteTextarea = document.createElement("textarea");
      quoteTextarea.className = "textarea";
      quoteTextarea.style.minHeight = "64px";
      quoteTextarea.placeholder = "Digite um trecho ou citação favorita...";
      quoteTextarea.required = true;

      const quoteActionRow = document.createElement("div");
      quoteActionRow.className = "inline-action-form";

      const quotePageInput = document.createElement("input");
      quotePageInput.type = "number";
      quotePageInput.min = "1";
      if (book.pages) quotePageInput.max = String(book.pages);
      quotePageInput.className = "input";
      quotePageInput.placeholder = "Página (opcional)";

      const addQuoteBtn = document.createElement("button");
      addQuoteBtn.type = "submit";
      addQuoteBtn.className = "btn btn--secondary btn--sm";
      addQuoteBtn.textContent = "+ Salvar citação";

      quoteActionRow.append(quotePageInput, addQuoteBtn);
      quoteForm.append(quoteTextarea, quoteActionRow);

      quoteForm.addEventListener("submit", (event) => {
        event.preventDefault();
        onAddQuote(book.id, {
          text: quoteTextarea.value,
          page: quotePageInput.value,
        });
      });

      quotesSection.appendChild(quoteForm);
    }

    wrapper.appendChild(quotesSection);

    // Rodapé do Modal
    const actions = document.createElement("div");
    actions.className = "form-actions";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn btn--ghost";
    closeBtn.textContent = "Fechar";
    closeBtn.addEventListener("click", () => modal.close());

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn--primary";
    editBtn.textContent = "Editar livro";
    editBtn.addEventListener("click", () => onEdit(book.id));

    actions.append(closeBtn, editBtn);
    wrapper.appendChild(actions);
    modal.bodyEl.appendChild(wrapper);

  renderBoxChecklistPanel(modal.bodyEl, book, onToggleBoxVolume);
  collapseBookDetailEditors(modal.bodyEl);
}

function collapseBookDetailEditors(root) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const forms = Array.from(root.querySelectorAll("form"));
  for (const form of forms) {
    const submitBtn = form.querySelector('button[type="submit"]');
    const labelText = submitBtn?.textContent?.trim() || "Editar seção";
    const wrapper = document.createElement("details");
    wrapper.className = "details-collapsible";

    const summary = document.createElement("summary");
    summary.className = "details-collapsible__summary";
    summary.textContent = labelText;

    const body = document.createElement("div");
    body.className = "details-collapsible__body";

    form.parentNode.insertBefore(wrapper, form);
    body.appendChild(form);
    wrapper.append(summary, body);
  }
}

function renderBoxChecklistPanel(root, book, onToggleBoxVolume) {
  if (!root || !book || typeof book.getBoxProgress !== "function") return;
  const boxProgress = book.getBoxProgress();
  if (!boxProgress) return;

  const formatIsoPtBr = (iso) => {
    const parts = String(iso || "").slice(0, 10).split("-");
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : String(iso || "");
  };

  const boxPanel = document.createElement("div");
  boxPanel.className = "form-subsection box-checklist-panel";

  const bHead = document.createElement("div");
  bHead.className = "reading-progress__meta";
  const bLabel = document.createElement("strong");
  bLabel.textContent = book.isWishlist
    ? `Volumes do box (${boxProgress.totalCount})`
    : `Volumes do box (${boxProgress.readCount} de ${boxProgress.totalCount} lidos • ${boxProgress.percentage}%)`;
  const bBadge = document.createElement("span");
  bBadge.className = "book-card__meta";
  bBadge.textContent = book.getFormatDisplayLabel();
  bHead.append(bLabel, bBadge);
  boxPanel.appendChild(bHead);

  if (!book.isWishlist) {
    const bTrack = document.createElement("div");
    bTrack.className = "reading-progress__track";
    const bFill = document.createElement("div");
    bFill.className = `reading-progress__fill${
      boxProgress.percentage === 100 ? " reading-progress__fill--done" : ""
    }`;
    bFill.style.width = `${boxProgress.percentage}%`;
    bTrack.appendChild(bFill);
    boxPanel.appendChild(bTrack);
  }

  const list = document.createElement("div");
  list.className = "box-checklist";

  for (const vol of book.boxVolumes) {
    const row = document.createElement("label");
    row.className = `box-checklist__item${vol.read && !book.isWishlist ? " is-read" : ""}`;

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = !book.isWishlist && Boolean(vol.read);
    cb.disabled = book.isWishlist || typeof onToggleBoxVolume !== "function";
    cb.addEventListener("change", () => {
      if (typeof onToggleBoxVolume === "function") {
        onToggleBoxVolume(book.id, vol.id);
      }
    });

    const textWrap = document.createElement("span");
    textWrap.className = "box-checklist__text";
    const volName = document.createElement("strong");
    volName.textContent = vol.title
      ? `Vol. ${vol.number} — ${vol.title}`
      : `Volume ${vol.number}`;
    textWrap.appendChild(volName);

    if (vol.read && vol.finishedAt && !book.isWishlist) {
      const dateTag = document.createElement("span");
      dateTag.className = "book-card__meta";
      dateTag.textContent = ` • Lido em ${formatIsoPtBr(vol.finishedAt)}`;
      textWrap.appendChild(dateTag);
    }

    row.append(cb, textWrap);
    list.appendChild(row);
  }

  boxPanel.appendChild(list);

  const wrapper = root.firstElementChild || root;
  const hero = wrapper.querySelector(".book-details__hero, .details-hero");
  if (hero) {
    hero.insertAdjacentElement("afterend", boxPanel);
  } else {
    wrapper.prepend(boxPanel);
  }
}
