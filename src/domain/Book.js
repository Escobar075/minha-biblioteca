import {
  BOOK_FORMATS,
  BOOK_FORMAT_LABELS,
  BOX_COVER_SHORT_LABELS,
  READING_STATUS,
} from "./constants.js";
import {
  generateId,
  isDateOverdue,
  isNonEmptyText,
  normalizeBoxCoverType,
  normalizeBoxVolumes,
  normalizeCoverUrl,
  normalizeCurrentPage,
  normalizeIsoDate,
  normalizeLoan,
  normalizePages,
  normalizeQuotes,
  normalizeRating,
  normalizePrice,
  normalizeReadingHistory,
  normalizeReadingSessions,
  normalizeSeriesTotal,
  normalizeSeriesVolume,
  normalizeTags,
  normalizeYear,
  sanitizeText,
} from "../utils/validators.js";

const VALID_STATUSES = new Set(Object.values(READING_STATUS));
const VALID_FORMATS = new Set(Object.values(BOOK_FORMATS));
const MAX_SHELF_LOCATION_LENGTH = 80;

/**
 * Entidade de domínio que representa um livro do acervo pessoal ou da lista de desejos.
 * Mantém retrocompatibilidade com registros salvos em versões anteriores.
 */
export class Book {
  constructor({
    id,
    title,
    author,
    categoryId = null,
    shelfLocation = "",
    seriesName = "",
    seriesVolume = null,
    seriesTotalVolumes = null,
    status = READING_STATUS.SHELF,
    isWishlist = false,
    tags = [],
    year = null,
    pages = null,
    currentPage = null,
    rating = null,
    startedAt = null,
    finishedAt = null,
    readingHistory = [],
    readingSessions = [],
    format = "",
    boxCoverType = "",
    boxVolumes = [],
    publisher = "",
    price = null,
    coverPrice = null,
    purchasedAt = null,
    loan = null,
    quotes = [],
    isbn = "",
    coverUrl = "",
    notes = "",
    createdAt,
    updatedAt,
  }) {
    if (!isNonEmptyText(title)) {
      throw new Error("O título do livro é obrigatório.");
    }
    if (!isNonEmptyText(author)) {
      throw new Error("O nome do autor é obrigatório.");
    }

    const now = new Date().toISOString();
    const wishlistFlag = Boolean(isWishlist);
    const normalizedStatus = wishlistFlag
      ? READING_STATUS.SHELF
      : VALID_STATUSES.has(status)
        ? status
        : READING_STATUS.SHELF;
    const normalizedPages = normalizePages(pages);
    const normalizedStartedAt = normalizeIsoDate(startedAt, "data de início");
    const normalizedFinishedAt = normalizeIsoDate(finishedAt, "data de término");

    if (normalizedStartedAt && normalizedFinishedAt && normalizedFinishedAt < normalizedStartedAt) {
      throw new Error("A data de término da leitura não pode ser anterior à data de início.");
    }

    const cleanSeriesName = sanitizeText(seriesName);
    const normalizedSeriesVolume = cleanSeriesName
      ? normalizeSeriesVolume(seriesVolume)
      : null;
    const normalizedSeriesTotal = cleanSeriesName
      ? normalizeSeriesTotal(seriesTotalVolumes, normalizedSeriesVolume)
      : null;

    this.id = id || generateId("book");
    this.title = sanitizeText(title);
    this.author = sanitizeText(author);
    this.categoryId = sanitizeText(categoryId) || null;
    this.shelfLocation = wishlistFlag
      ? ""
      : sanitizeText(shelfLocation).slice(0, MAX_SHELF_LOCATION_LENGTH);
    this.seriesName = cleanSeriesName;
    this.seriesVolume = normalizedSeriesVolume;
    this.seriesTotalVolumes = normalizedSeriesTotal;
    this.status = normalizedStatus;
    this.isWishlist = wishlistFlag;
    this.tags = normalizeTags(tags);
    this.year = normalizeYear(year);
    this.pages = normalizedPages;
    this.currentPage = normalizeCurrentPage(currentPage, normalizedPages);
    this.rating = normalizeRating(rating);
    this.startedAt = normalizedStartedAt;
    this.finishedAt = normalizedFinishedAt;
    this.readingHistory = wishlistFlag ? [] : normalizeReadingHistory(readingHistory);
    this.readingSessions = wishlistFlag ? [] : normalizeReadingSessions(readingSessions);
    const cleanFormat = sanitizeText(String(format || "")).toLowerCase();
    this.format = VALID_FORMATS.has(cleanFormat) ? cleanFormat : "";
    this.boxCoverType =
      this.format === BOOK_FORMATS.BOX ? normalizeBoxCoverType(boxCoverType) : "";
    this.boxVolumes =
      this.format === BOOK_FORMATS.BOX
        ? normalizeBoxVolumes(boxVolumes, { isWishlist: wishlistFlag })
        : [];

    if (
      this.format === BOOK_FORMATS.BOX &&
      this.boxVolumes.length > 0 &&
      !wishlistFlag &&
      this.status !== READING_STATUS.LENT
    ) {
      const readVols = this.boxVolumes.filter((v) => v.read).length;
      if (readVols === this.boxVolumes.length) {
        this.status = READING_STATUS.READ;
      } else if (readVols > 0) {
        this.status = READING_STATUS.READING;
      }
    }
    this.publisher = sanitizeText(publisher).slice(0, 80);
    this.price = normalizePrice(price);
    this.coverPrice = normalizePrice(coverPrice);
    this.purchasedAt = normalizeIsoDate(purchasedAt, "data de compra");
    this.loan = normalizeLoan({ status: normalizedStatus, loan });
    this.quotes = normalizeQuotes(quotes, normalizedPages);
    this.isbn = sanitizeText(isbn);
    this.coverUrl = normalizeCoverUrl(coverUrl);
    this.notes = sanitizeText(notes);
    this.createdAt = createdAt || now;
    this.updatedAt = updatedAt || now;
  }

  withUpdates(changes) {
    return new Book({
      ...this.toJSON(),
      ...changes,
      id: this.id,
      createdAt: this.createdAt,
      updatedAt: new Date().toISOString(),
    });
  }

  isBox() {
    return this.format === BOOK_FORMATS.BOX;
  }

  getFormatDisplayLabel() {
    if (!this.format) return "";
    if (this.format === BOOK_FORMATS.BOX && this.boxCoverType) {
      const coverLabel = BOX_COVER_SHORT_LABELS[this.boxCoverType] || this.boxCoverType;
      return `Box • ${coverLabel}`;
    }
    return BOOK_FORMAT_LABELS[this.format] || this.format;
  }

  getVolumeCount() {
    return this.isBox() && this.boxVolumes.length > 0 ? this.boxVolumes.length : 1;
  }

  getBoxProgress() {
    if (!this.isBox() || this.boxVolumes.length === 0) {
      return null;
    }
    const totalCount = this.boxVolumes.length;
    const readCount = this.isWishlist
      ? 0
      : this.boxVolumes.filter((vol) => vol.read).length;
    const percentage = Math.min(100, Math.max(0, Math.round((readCount / totalCount) * 100)));
    return { readCount, totalCount, percentage };
  }

  getReadCount() {
    if (this.isWishlist) return 0;
    if (this.isBox() && this.boxVolumes.length > 0) {
      const readVols = this.boxVolumes.filter((vol) => vol.read).length;
      return readVols + this.readingHistory.length;
    }
    const base = this.status === READING_STATUS.READ ? 1 : 0;
    return base + this.readingHistory.length;
  }

  getReadingProgress() {
    if (!this.pages || this.isWishlist) {
      return {
        percentage: null,
        currentPage: this.currentPage,
        totalPages: this.pages,
      };
    }

    const effectivePage =
      this.currentPage !== null
        ? this.currentPage
        : this.status === READING_STATUS.READ
          ? this.pages
          : 0;

    const percentage = Math.min(100, Math.max(0, Math.round((effectivePage / this.pages) * 100)));

    return {
      percentage,
      currentPage: effectivePage,
      totalPages: this.pages,
    };
  }

  getSeriesBadgeText() {
    if (!this.seriesName) {
      return "";
    }
    if (this.seriesVolume !== null && this.seriesTotalVolumes !== null) {
      return `${this.seriesName} • #${this.seriesVolume}/${this.seriesTotalVolumes}`;
    }
    if (this.seriesVolume !== null) {
      return `${this.seriesName} • #${this.seriesVolume}`;
    }
    return this.seriesName;
  }

  hasTag(tag) {
    const normalized = sanitizeText(tag).toLowerCase();
    if (!normalized) {
      return true;
    }
    return this.tags.some((item) => item.toLowerCase() === normalized);
  }

  isOverdueLoan(todayIso) {
    if (this.isWishlist || this.status !== READING_STATUS.LENT) {
      return false;
    }
    return isDateOverdue(this.loan.dueDate, todayIso);
  }

  matchesQuery(normalizedQuery) {
    if (!normalizedQuery) {
      return true;
    }

    const searchableFields = [
      this.title,
      this.author,
      this.shelfLocation,
      this.seriesName,
      this.publisher,
      this.getFormatDisplayLabel(),
      this.isbn,
      this.notes,
      this.loan.lentTo,
      ...this.tags,
      ...this.quotes.map((quote) => quote.text),
      ...this.boxVolumes.map((vol) => vol.title),
      ...this.readingHistory.map((entry) => entry.notes),
    ];

    return searchableFields.some((field) =>
      String(field || "")
        .toLowerCase()
        .includes(normalizedQuery)
    );
  }

  toJSON() {
    return {
      id: this.id,
      title: this.title,
      author: this.author,
      categoryId: this.categoryId,
      shelfLocation: this.shelfLocation,
      seriesName: this.seriesName,
      seriesVolume: this.seriesVolume,
      seriesTotalVolumes: this.seriesTotalVolumes,
      status: this.status,
      isWishlist: this.isWishlist,
      tags: [...this.tags],
      year: this.year,
      pages: this.pages,
      currentPage: this.currentPage,
      rating: this.rating,
      startedAt: this.startedAt,
      finishedAt: this.finishedAt,
      readingHistory: this.readingHistory.map((entry) => ({ ...entry })),
      readingSessions: this.readingSessions.map((entry) => ({ ...entry })),
      format: this.format,
      boxCoverType: this.boxCoverType,
      boxVolumes: this.boxVolumes.map((vol) => ({ ...vol })),
      publisher: this.publisher,
      price: this.price,
      coverPrice: this.coverPrice,
      purchasedAt: this.purchasedAt,
      loan: { ...this.loan },
      quotes: this.quotes.map((quote) => ({ ...quote })),
      isbn: this.isbn,
      coverUrl: this.coverUrl,
      notes: this.notes,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}
