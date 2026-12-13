import { DEFAULT_CATEGORY_COLOR, READING_STATUS_LABELS } from "../domain/constants.js";

const TAB_LABELS = Object.freeze({
  desejos: "Lista de Desejos",
  favoritos: "Favoritos",
  acervo: "Acervo",
});

/**
 * Renderiza a estante ou lista de desejos compartilhada em modo somente leitura.
 */
export class PublicProfileView {
  /**
   * @param {HTMLElement} container
   */
  constructor(container) {
    this.container = container;
    this.state = {
      data: null,
      activeTab: "desejos",
      search: "",
    };
  }

  showLoading() {
    this.container.hidden = false;
    this.container.replaceChildren();
    const box = document.createElement("div");
    box.className = "public-shell";
    const card = document.createElement("div");
    card.className = "empty-state";
    const title = document.createElement("h2");
    title.className = "empty-state__title";
    title.textContent = "Carregando estante compartilhada...";
    card.appendChild(title);
    box.appendChild(card);
    this.container.appendChild(box);
  }

  showError(message) {
    this.container.hidden = false;
    this.container.replaceChildren();
    const box = document.createElement("div");
    box.className = "public-shell";

    const card = document.createElement("div");
    card.className = "empty-state";

    const title = document.createElement("h2");
    title.className = "empty-state__title";
    title.textContent = "Estante indisponível";

    const desc = document.createElement("p");
    desc.className = "empty-state__desc";
    desc.textContent = message;

    const backLink = document.createElement("a");
    backLink.className = "btn btn--primary";
    backLink.href = `${window.location.origin}${window.location.pathname}`;
    backLink.textContent = "Ir para Minha Biblioteca";

    card.append(title, desc, backLink);
    box.appendChild(card);
    this.container.appendChild(box);
  }

  render(sharedData) {
    this.state.data = sharedData;
    this.state.activeTab = sharedData.activeTab;
    this.state.search = "";
    this.container.hidden = false;
    this.#renderView();
  }

  #renderView() {
    const { data, activeTab, search } = this.state;
    this.container.replaceChildren();

    const shell = document.createElement("div");
    shell.className = "public-shell";

    // Header
    const header = document.createElement("header");
    header.className = "public-header";

    const titleGroup = document.createElement("div");
    const kicker = document.createElement("span");
    kicker.className = "badge badge--wishlist";
    kicker.textContent = "Estante Pública • Somente leitura";

    const title = document.createElement("h1");
    title.className = "page-title";
    title.textContent = data.displayName;

    const subtitle = document.createElement("p");
    subtitle.className = "page-subtitle";
    subtitle.textContent = data.slug
      ? `@${data.slug} • Compartilhado via Minha Biblioteca`
      : "Lista compartilhada via Minha Biblioteca";
    titleGroup.append(kicker, title, subtitle);

    const ownBtn = document.createElement("a");
    ownBtn.className = "btn btn--primary";
    ownBtn.href = `${window.location.origin}${window.location.pathname}`;
    ownBtn.textContent = "Abrir minha biblioteca";

    header.append(titleGroup, ownBtn);

    // Tabs + Busca
    const controls = document.createElement("div");
    controls.className = "public-controls";

    const tabs = document.createElement("div");
    tabs.className = "auth-tabs";
    for (const tabKey of data.allowedTabs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `auth-tabs__btn${tabKey === activeTab ? " is-active" : ""}`;
      btn.textContent = TAB_LABELS[tabKey] || tabKey;
      btn.addEventListener("click", () => {
        this.state.activeTab = tabKey;
        this.#renderView();
      });
      tabs.appendChild(btn);
    }

    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.className = "input";
    searchInput.style.maxWidth = "320px";
    searchInput.placeholder = "Filtrar por título, autor ou série...";
    searchInput.value = search;
    searchInput.addEventListener("input", (e) => {
      this.state.search = e.target.value;
      this.#renderCardsInto(cardsRegion);
    });

    controls.append(tabs, searchInput);

    const cardsRegion = document.createElement("section");
    this.#renderCardsInto(cardsRegion);

    shell.append(header, controls, cardsRegion);
    this.container.appendChild(shell);
  }

  #renderCardsInto(region) {
    region.replaceChildren();
    const { data, activeTab, search } = this.state;
    const query = search.trim().toLowerCase();

    const filtered = (data.books || []).filter((book) => {
      if (activeTab === "desejos" && !book.isWishlist) return false;
      if (activeTab === "favoritos" && (book.isWishlist || (book.rating || 0) < 4)) return false;
      if (activeTab === "acervo" && book.isWishlist) return false;

      if (!query) return true;
      return [book.title, book.author, book.seriesName]
        .filter(Boolean)
        .some((f) => String(f).toLowerCase().includes(query));
    });

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const h3 = document.createElement("h3");
      h3.className = "empty-state__title";
      h3.textContent = "Nenhum livro encontrado nesta aba";
      empty.appendChild(h3);
      region.appendChild(empty);
      return;
    }

    const grid = document.createElement("div");
    grid.className = "books-grid";

    for (const book of filtered) {
      const card = document.createElement("article");
      card.className = `book-card${book.isWishlist ? " book-card--wishlist" : ""}`;

      const body = document.createElement("div");
      body.className = "book-card__body";

      const buildPlaceholder = () => {
        const ph = document.createElement("div");
        ph.className = "book-cover__placeholder";
        ph.style.setProperty("--cover-accent", DEFAULT_CATEGORY_COLOR);
        const ini = document.createElement("span");
        ini.className = "book-cover__initials";
        ini.textContent = String(book.title || "MB").slice(0, 2).toUpperCase();
        ph.appendChild(ini);
        return ph;
      };

      const cover = document.createElement("div");
      cover.className = "book-cover book-cover--card";
      if (book.coverUrl) {
        const img = document.createElement("img");
        img.className = "book-cover__img";
        img.src = book.coverUrl;
        img.alt = `Capa de ${book.title}`;
        img.loading = "lazy";
        img.addEventListener("error", () => {
          cover.replaceChildren(buildPlaceholder());
        });
        cover.appendChild(img);
      } else {
        cover.appendChild(buildPlaceholder());
      }

      const info = document.createElement("div");
      info.className = "book-card__info";

      const badge = document.createElement("span");
      badge.className = `badge ${book.isWishlist ? "badge--wishlist" : `badge--${book.status}`}`;
      badge.textContent = book.isWishlist
        ? "Lista de Desejos"
        : READING_STATUS_LABELS[book.status] || book.status;

      const title = document.createElement("h3");
      title.className = "book-card__title";
      title.textContent = book.title;

      const author = document.createElement("p");
      author.className = "book-card__author";
      author.textContent = book.author;

      info.append(badge, title, author);

      if (book.seriesName) {
        const seriesBadge = document.createElement("span");
        seriesBadge.className = "series-pill";
        seriesBadge.textContent = book.seriesVolume
          ? `${book.seriesName} • #${book.seriesVolume}`
          : book.seriesName;
        info.appendChild(seriesBadge);
      }

      if (book.rating && !book.isWishlist) {
        const stars = document.createElement("div");
        stars.className = "rating-stars";
        stars.textContent = `${"★".repeat(book.rating)}${"☆".repeat(5 - book.rating)} (${book.rating}/5)`;
        info.appendChild(stars);
      }

      body.append(cover, info);
      card.appendChild(body);
      grid.appendChild(card);
    }

    region.appendChild(grid);
  }
}
