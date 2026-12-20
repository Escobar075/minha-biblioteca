import { READING_STATUS, READING_STATUS_LABELS } from "../domain/constants.js";

/**
 * Componente dedicado à aba "Séries e Coleções", agrupando sagas/trilogias
 * com numeração de volumes (#1, #2, #3), barra de conclusão da série e
 * rastreador automático de volumes faltantes com adição em 1 clique à Lista de Desejos.
 */
export class SeriesView {
  /**
   * @param {HTMLElement} container
   * @param {{
   *   onOpenSeries: (seriesName: string) => void,
   *   onInspectBook: (bookId: string) => void,
   *   onAddBookToSeries: (seriesName: string) => void,
   *   onAddMissingVolumesToWishlist?: (series: object, volumes: number[]) => void
   * }} handlers
   */
  constructor(container, handlers) {
    this.container = container;
    this.handlers = handlers;
  }

  render(seriesList) {
    this.container.replaceChildren();

    if (!seriesList || seriesList.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";

      const title = document.createElement("h3");
      title.className = "empty-state__title";
      title.textContent = "Nenhuma série ou coleção cadastrada ainda";

      const desc = document.createElement("p");
      desc.className = "empty-state__desc";
      desc.textContent =
        "Ao adicionar ou editar um livro, preencha o campo 'Série / Coleção' e o número do volume (ex.: Duna #1 de 6) para acompanhar a conclusão da saga aqui.";

      empty.append(title, desc);
      this.container.appendChild(empty);
      return;
    }

    const grid = document.createElement("div");
    grid.className = "series-grid";

    for (const series of seriesList) {
      grid.appendChild(this.#createSeriesCard(series));
    }

    this.container.appendChild(grid);
  }

  #createSeriesCard(series) {
    const card = document.createElement("article");
    card.className = "series-card";

    const header = document.createElement("div");
    header.className = "series-card__header";

    const titleGroup = document.createElement("div");
    const title = document.createElement("h3");
    title.className = "series-card__title";
    title.textContent = series.name;

    const subtitle = document.createElement("p");
    subtitle.className = "series-card__subtitle";
    const parts = [
      `${series.ownedCount} de ${series.totalExpected} na estante`,
      `${series.readCount} ${series.readCount === 1 ? "lido" : "lidos"}`,
    ];
    if (series.wishlistCount > 0) {
      parts.push(`${series.wishlistCount} na lista de desejos`);
    }
    subtitle.textContent = parts.join(" • ");
    titleGroup.append(title, subtitle);

    const pctBadge = document.createElement("span");
    pctBadge.className = `badge ${
      series.readPercentage === 100 ? "badge--read" : "badge--reading"
    }`;
    pctBadge.textContent = `${series.readPercentage}% lida`;

    header.append(titleGroup, pctBadge);

    // Barra de conclusão de leitura da série
    const progressWrap = document.createElement("div");
    progressWrap.className = "reading-progress";

    const meta = document.createElement("div");
    meta.className = "reading-progress__meta";
    const label = document.createElement("span");
    label.textContent = "Conclusão da série";
    const ratio = document.createElement("span");
    ratio.textContent = `${series.readCount}/${series.totalExpected} volumes lidos`;
    meta.append(label, ratio);

    const track = document.createElement("div");
    track.className = "reading-progress__track";
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", String(series.readPercentage));

    const fill = document.createElement("div");
    fill.className = `reading-progress__fill${
      series.readPercentage === 100 ? " reading-progress__fill--done" : ""
    }`;
    fill.style.width = `${series.readPercentage}%`;
    track.appendChild(fill);
    progressWrap.append(meta, track);

    // Lista compacta de volumes existentes
    const volumesList = document.createElement("div");
    volumesList.className = "series-volumes";

    for (const book of series.books) {
      const volBtn = document.createElement("button");
      volBtn.type = "button";
      volBtn.className = `series-volume-item${
        book.status === READING_STATUS.READ && !book.isWishlist ? " is-read" : ""
      }${book.isWishlist ? " is-wishlist" : ""}`;
      volBtn.addEventListener("click", () => this.handlers.onInspectBook(book.id));

      const volNum = document.createElement("span");
      volNum.className = "series-volume-item__num";
      volNum.textContent = book.seriesVolume !== null ? `#${book.seriesVolume}` : "•";

      const volTitle = document.createElement("span");
      volTitle.className = "series-volume-item__title";
      volTitle.textContent = book.title;

      const volStatus = document.createElement("span");
      volStatus.className = "series-volume-item__status";
      volStatus.textContent = book.isWishlist
        ? "Desejo"
        : READING_STATUS_LABELS[book.status] || book.status;

      volBtn.append(volNum, volTitle, volStatus);
      volumesList.appendChild(volBtn);
    }

    card.append(header, progressWrap, volumesList);

    // Rastreador de volumes faltantes com adição direta em 1 clique à Lista de Desejos
    const missing = Array.isArray(series.missingVolumes) ? series.missingVolumes : [];
    if (missing.length > 0 && typeof this.handlers.onAddMissingVolumesToWishlist === "function") {
      const missingBox = document.createElement("div");
      missingBox.className = "series-missing-box";

      const missingHeader = document.createElement("div");
      missingHeader.className = "series-missing-box__header";

      const missingTitle = document.createElement("span");
      missingTitle.className = "details-item__label";
      missingTitle.textContent =
        missing.length === 1
          ? "1 volume faltante na coleção"
          : `${missing.length} volumes faltantes na coleção`;
      missingHeader.appendChild(missingTitle);

      if (missing.length > 1) {
        const addAllBtn = document.createElement("button");
        addAllBtn.type = "button";
        addAllBtn.className = "btn btn--ghost btn--sm";
        addAllBtn.textContent = "+ Todos aos Desejos";
        addAllBtn.addEventListener("click", () =>
          this.handlers.onAddMissingVolumesToWishlist(series, missing)
        );
        missingHeader.appendChild(addAllBtn);
      }

      const chipsRow = document.createElement("div");
      chipsRow.className = "series-missing-chips";

      for (const volNum of missing.slice(0, 18)) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "series-missing-chip";
        chip.textContent = `+ Vol. #${volNum}`;
        chip.title = `Adicionar volume #${volNum} de ${series.name} à Lista de Desejos`;
        chip.addEventListener("click", () =>
          this.handlers.onAddMissingVolumesToWishlist(series, [volNum])
        );
        chipsRow.appendChild(chip);
      }

      if (missing.length > 18) {
        const moreSpan = document.createElement("span");
        moreSpan.className = "book-card__meta";
        moreSpan.textContent = `+${missing.length - 18} outros`;
        chipsRow.appendChild(moreSpan);
      }

      missingBox.append(missingHeader, chipsRow);
      card.appendChild(missingBox);
    }

    const footer = document.createElement("div");
    footer.className = "series-card__footer";

    const filterBtn = document.createElement("button");
    filterBtn.type = "button";
    filterBtn.className = "btn btn--secondary btn--sm";
    filterBtn.textContent = "Ver na estante";
    filterBtn.addEventListener("click", () => this.handlers.onOpenSeries(series.name));

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "btn btn--ghost btn--sm";
    addBtn.textContent = "+ Novo volume";
    addBtn.addEventListener("click", () => this.handlers.onAddBookToSeries(series.name));

    footer.append(filterBtn, addBtn);
    card.appendChild(footer);
    return card;
  }
}
