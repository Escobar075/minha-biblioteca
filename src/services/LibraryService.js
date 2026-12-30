import { Book } from "../domain/Book.js";
import { Category } from "../domain/Category.js";
import {
  DEFAULT_ANNUAL_GOAL,
  READING_STATUS,
  SAMPLE_BOOKS,
  SAMPLE_CATEGORIES,
  SORT_OPTIONS,
  STATUS_FILTERS,
  VIRTUAL_CATEGORIES,
} from "../domain/constants.js";
import {
  decryptBackupPayload,
  encryptBackupPayload,
} from "../utils/CryptoBackup.js";
import {
  parseCsvToBookRecords,
  serializeBooksToCsv,
} from "../utils/CsvSerializer.js";
import {
  getTodayIsoDate,
  isLikelyIssn,
  isNonEmptyText,
  normalizeAnnualGoal,
  normalizeSmartShelves,
  normalizeTags,
  parsePublicationCode,
  sanitizeText,
  stripIsbn,
} from "../utils/validators.js";

/**
 * Camada de serviço que concentra todas as regras de negócio da biblioteca:
 * CRUD de livros e categorias, cadastro em lote, localização física na estante,
 * detecção de duplicatas, empréstimos, progresso, histórico de releituras,
 * avaliações, citações, tags múltiplas, lista de desejos, séries/coleções com
 * rastreador de volumes faltantes, retrospectiva anual e backup AES-256.
 */
export class LibraryService {
  constructor(repository) {
    this.repository = repository;
    this.categories = this.repository.loadCategories().map((raw) => new Category(raw));
    this.books = this.repository.loadBooks().map((raw) => new Book(raw));
    this.settings = this.repository.loadSettings();
  }

  getCategories() {
    return [...this.categories].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }

  getCategoryById(categoryId) {
    return this.categories.find((cat) => cat.id === categoryId) || null;
  }

  addCategory({ name, color }) {
    this.#assertUniqueCategoryName(name);
    const category = new Category({ name, color });
    this.categories.push(category);
    this.#persistCategories();
    return category;
  }

  renameCategory(categoryId, { name, color }) {
    const index = this.categories.findIndex((cat) => cat.id === categoryId);
    if (index === -1) {
      throw new Error("Categoria não encontrada.");
    }

    this.#assertUniqueCategoryName(name, categoryId);
    const updated = this.categories[index].withUpdates({ name, color });
    this.categories[index] = updated;
    this.#persistCategories();
    return updated;
  }

  deleteCategory(categoryId) {
    const exists = this.categories.some((cat) => cat.id === categoryId);
    if (!exists) {
      throw new Error("Categoria não encontrada.");
    }

    this.categories = this.categories.filter((cat) => cat.id !== categoryId);
    this.books = this.books.map((book) =>
      book.categoryId === categoryId ? book.withUpdates({ categoryId: null }) : book
    );

    this.#persistCategories();
    this.#persistBooks();
  }

  getCategoryCounts() {
    const counts = {
      [VIRTUAL_CATEGORIES.ALL]: 0,
      [VIRTUAL_CATEGORIES.UNCATEGORIZED]: 0,
      [VIRTUAL_CATEGORIES.WISHLIST]: 0,
      [VIRTUAL_CATEGORIES.SERIES]: this.getSeriesSummary().length,
    };

    for (const category of this.categories) {
      counts[category.id] = 0;
    }

    for (const book of this.books) {
      if (book.isWishlist) {
        counts[VIRTUAL_CATEGORIES.WISHLIST] += 1;
        continue;
      }

      counts[VIRTUAL_CATEGORIES.ALL] += 1;
      if (!book.categoryId || counts[book.categoryId] === undefined) {
        counts[VIRTUAL_CATEGORIES.UNCATEGORIZED] += 1;
      } else {
        counts[book.categoryId] += 1;
      }
    }

    return counts;
  }

  getBookById(bookId) {
    return this.books.find((book) => book.id === bookId) || null;
  }

  getAllBooks() {
    return [...this.books];
  }

  getTotalBookCount() {
    return this.books.length;
  }

  findDuplicateBook({ isbn = "", title = "", author = "", seriesVolume = null } = {}) {
    const parsedInput = parsePublicationCode(isbn);
    const cleanIsbn = stripIsbn(isbn);
    const normTitle = sanitizeText(title).toLowerCase();
    const normAuthor = sanitizeText(author).toLowerCase();
    const effectiveVolume =
      seriesVolume !== null && seriesVolume !== undefined && String(seriesVolume).trim() !== ""
        ? Number(seriesVolume)
        : parsedInput.volume;

    return (
      this.books.find((book) => {
        if (parsedInput.type === "issn") {
          const parsedBook = parsePublicationCode(book.isbn);
          if (parsedBook.type === "issn" && parsedBook.code === parsedInput.code) {
            if (
              effectiveVolume !== null &&
              Number.isFinite(effectiveVolume) &&
              book.seriesVolume !== null &&
              Number(book.seriesVolume) === effectiveVolume
            ) {
              return true;
            }
            if (
              normTitle &&
              normAuthor &&
              book.title.toLowerCase() === normTitle &&
              book.author.toLowerCase() === normAuthor
            ) {
              return true;
            }
            return false;
          }
        } else if (cleanIsbn) {
          const bookCleanIsbn = stripIsbn(book.isbn);
          if (bookCleanIsbn) {
            return bookCleanIsbn === cleanIsbn;
          }
        }
        return (
          normTitle &&
          normAuthor &&
          book.title.toLowerCase() === normTitle &&
          book.author.toLowerCase() === normAuthor
        );
      }) || null
    );
  }

  findTemplateByIssn(rawCode) {
    const parsed = parsePublicationCode(rawCode);
    if (parsed.type !== "issn") {
      return null;
    }

    const matchingBooks = this.books.filter((book) => {
      const p = parsePublicationCode(book.isbn);
      return p.type === "issn" && p.code === parsed.code;
    });

    if (matchingBooks.length === 0) {
      return null;
    }

    const template = matchingBooks.find((b) => b.seriesName && b.author) || matchingBooks[0];

    let nextVolume = parsed.volume;
    if (nextVolume === null) {
      const maxVol = matchingBooks.reduce(
        (acc, b) =>
          b.seriesVolume !== null && Number.isFinite(b.seriesVolume) && b.seriesVolume > acc
            ? b.seriesVolume
            : acc,
        0
      );
      if (maxVol > 0) {
        nextVolume = Math.floor(maxVol) + 1;
      }
    }

    const baseName =
      template.seriesName ||
      template.title
        .replace(/\s*(?:[-–—:]\s*)?(?:vol(?:ume)?\.?|livro|#|v\.)\s*\d+.*$/i, "")
        .trim() ||
      template.title;

    const suggestedTitle =
      nextVolume !== null ? `${baseName} — Vol. ${nextVolume}` : baseName;

    return {
      title: suggestedTitle,
      author: template.author || "",
      categoryId: template.categoryId || null,
      shelfLocation: template.shelfLocation || "",
      format: template.format || "",
      publisher: template.publisher || "",
      seriesName: template.seriesName || baseName,
      seriesVolume: nextVolume,
      seriesTotalVolumes: template.seriesTotalVolumes ?? null,
      isbn: parsed.formatted,
      year: null,
      pages: template.pages ?? null,
      coverUrl: "",
      source: "Sua estante (ISSN)",
      fromLocalIssn: true,
    };
  }

  addBook(bookData) {
    const validCategoryId = this.#resolveValidCategoryId(bookData.categoryId);
    const book = new Book({ ...bookData, categoryId: validCategoryId });
    this.books.unshift(book);
    this.#persistBooks();
    return book;
  }

  addBooksBatch(bookItems, { skipDuplicates = true } = {}) {
    if (!Array.isArray(bookItems) || bookItems.length === 0) {
      throw new Error("Nenhum livro válido na fila para salvar.");
    }

    const addedBooks = [];
    let skippedCount = 0;

    for (const item of bookItems) {
      if (skipDuplicates && this.findDuplicateBook(item)) {
        skippedCount += 1;
        continue;
      }

      const validCategoryId = this.#resolveValidCategoryId(item.categoryId);
      const book = new Book({ ...item, categoryId: validCategoryId });
      this.books.unshift(book);
      addedBooks.push(book);
    }

    if (addedBooks.length > 0) {
      this.#persistBooks();
    }

    return {
      addedBooks,
      addedCount: addedBooks.length,
      skippedCount,
    };
  }

  updateBook(bookId, changes) {
    const index = this.books.findIndex((book) => book.id === bookId);
    if (index === -1) {
      throw new Error("Livro não encontrado.");
    }

    const validCategoryId =
      changes.categoryId !== undefined
        ? this.#resolveValidCategoryId(changes.categoryId)
        : this.books[index].categoryId;

    const updated = this.books[index].withUpdates({
      ...changes,
      categoryId: validCategoryId,
    });
    this.books[index] = updated;
    this.#persistBooks();
    return updated;
  }

  deleteBook(bookId) {
    const initialLength = this.books.length;
    this.books = this.books.filter((book) => book.id !== bookId);
    if (this.books.length === initialLength) {
      throw new Error("Livro não encontrado.");
    }
    this.#persistBooks();
  }

  /* ------------------------------------------------------------------------
     Edição em Massa (Bulk Actions)
     ------------------------------------------------------------------------ */

  bulkUpdateBooks(
    bookIds,
    {
      categoryId = undefined,
      shelfLocation = undefined,
      addTags = [],
      format = undefined,
      status = undefined,
      seriesName = undefined,
      seriesTotalVolumes = undefined,
      publisher = undefined,
    } = {}
  ) {
    const idSet = new Set(Array.isArray(bookIds) ? bookIds : []);
    if (idSet.size === 0) {
      throw new Error("Selecione pelo menos um livro para editar em massa.");
    }

    const extraTags = normalizeTags(addTags);
    const validCategoryId =
      categoryId !== undefined
        ? categoryId === ""
          ? null
          : this.#resolveValidCategoryId(categoryId)
        : undefined;

    let updatedCount = 0;
    this.books = this.books.map((book) => {
      if (!idSet.has(book.id)) return book;
      const changes = {};
      if (validCategoryId !== undefined) {
        changes.categoryId = validCategoryId;
      }
      if (shelfLocation !== undefined && !book.isWishlist) {
        changes.shelfLocation = shelfLocation;
      }
      if (format !== undefined) {
        changes.format = format;
      }
      if (status !== undefined && !book.isWishlist) {
        changes.status = status;
      }
      if (seriesName !== undefined) {
        changes.seriesName = seriesName;
      }
      if (seriesTotalVolumes !== undefined) {
        changes.seriesTotalVolumes = seriesTotalVolumes;
      }
      if (publisher !== undefined) {
        changes.publisher = publisher;
      }
      if (extraTags.length > 0) {
        changes.tags = normalizeTags([...book.tags, ...extraTags]);
      }
      updatedCount += 1;
      return book.withUpdates(changes);
    });

    if (updatedCount > 0) {
      this.#persistBooks();
    }
    return updatedCount;
  }

  bulkDeleteBooks(bookIds) {
    const idSet = new Set(Array.isArray(bookIds) ? bookIds : []);
    if (idSet.size === 0) return 0;
    const before = this.books.length;
    this.books = this.books.filter((book) => !idSet.has(book.id));
    const removed = before - this.books.length;
    if (removed > 0) {
      this.#persistBooks();
    }
    return removed;
  }

  getShelfLocations() {
    const map = new Map();
    for (const book of this.books) {
      if (book.isWishlist || !book.shelfLocation) {
        continue;
      }
      const key = book.shelfLocation.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { name: book.shelfLocation, count: 1 });
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }

  updateReadingProgress(bookId, newCurrentPage) {
    const book = this.getBookById(bookId);
    if (!book) {
      throw new Error("Livro não encontrado.");
    }
    if (book.isWishlist) {
      throw new Error("Mova o livro para a estante antes de registrar progresso de leitura.");
    }

    const parsedPage = Number.parseInt(String(newCurrentPage), 10);
    if (Number.isNaN(parsedPage) || parsedPage < 0) {
      throw new Error("Informe um número de página válido (0 ou maior).");
    }

    const today = getTodayIsoDate();
    const previousPage = book.currentPage || 0;
    const effectiveNewPage =
      book.pages !== null && parsedPage >= book.pages ? book.pages : parsedPage;
    const pagesDelta = effectiveNewPage - previousPage;

    const changes = { currentPage: effectiveNewPage };

    if (effectiveNewPage > 0 && !book.startedAt) {
      changes.startedAt = today;
    }

    if (book.pages !== null && effectiveNewPage >= book.pages) {
      changes.status = READING_STATUS.READ;
      if (!book.finishedAt) {
        changes.finishedAt = today;
      }
    } else if (effectiveNewPage > 0 && book.status === READING_STATUS.SHELF) {
      changes.status = READING_STATUS.READING;
    }

    if (pagesDelta > 0) {
      changes.readingSessions = this.#mergeSessionEntry(book.readingSessions, {
        date: today,
        pagesDelta,
        currentPage: effectiveNewPage,
      });
    }

    return this.updateBook(bookId, changes);
  }

  toggleBoxVolume(bookId, volumeIdOrNumber) {
    const book = this.getBookById(bookId);
    if (!book) {
      throw new Error("Livro não encontrado.");
    }
    if (book.isWishlist) {
      throw new Error("Mova o box para a estante antes de marcar volumes lidos.");
    }
    if (!book.isBox() || !Array.isArray(book.boxVolumes) || book.boxVolumes.length === 0) {
      throw new Error("Este item não possui volumes de box configurados.");
    }

    const today = getTodayIsoDate();
    let matched = false;
    const nextVolumes = book.boxVolumes.map((vol) => {
      const isTarget =
        vol.id === volumeIdOrNumber || String(vol.number) === String(volumeIdOrNumber);
      if (!isTarget) return { ...vol };
      matched = true;
      const nextRead = !vol.read;
      return {
        ...vol,
        read: nextRead,
        finishedAt: nextRead ? today : null,
      };
    });

    if (!matched) {
      throw new Error("Volume do box não encontrado.");
    }

    const readCount = nextVolumes.filter((v) => v.read).length;
    const totalCount = nextVolumes.length;
    const changes = { boxVolumes: nextVolumes };

    if (book.status !== READING_STATUS.LENT) {
      if (readCount === 0) {
        changes.status = READING_STATUS.SHELF;
        changes.finishedAt = null;
      } else if (readCount < totalCount) {
        changes.status = READING_STATUS.READING;
        if (!book.startedAt) changes.startedAt = today;
        changes.finishedAt = null;
      } else {
        changes.status = READING_STATUS.READ;
        if (!book.startedAt) changes.startedAt = today;
        if (!book.finishedAt) changes.finishedAt = today;
      }
    }

    return this.updateBook(bookId, changes);
  }

  addReadingSession(bookId, { date = getTodayIsoDate(), pagesDelta = 0 } = {}) {
    const book = this.getBookById(bookId);
    if (!book) throw new Error("Livro não encontrado.");
    if (book.isWishlist) {
      throw new Error("Mova o livro para a estante antes de registrar sessões de leitura.");
    }
    const delta = Number.parseInt(String(pagesDelta), 10);
    if (Number.isNaN(delta) || delta <= 0) {
      throw new Error("Informe uma quantidade positiva de páginas lidas.");
    }
    const nextPage =
      book.pages !== null
        ? Math.min(book.pages, (book.currentPage || 0) + delta)
        : (book.currentPage || 0) + delta;

    const changes = {
      currentPage: nextPage,
      readingSessions: this.#mergeSessionEntry(book.readingSessions, {
        date: date || getTodayIsoDate(),
        pagesDelta: delta,
        currentPage: nextPage,
      }),
    };
    if (!book.startedAt) changes.startedAt = date || getTodayIsoDate();
    if (book.pages !== null && nextPage >= book.pages) {
      changes.status = READING_STATUS.READ;
      if (!book.finishedAt) changes.finishedAt = date || getTodayIsoDate();
    } else if (book.status === READING_STATUS.SHELF) {
      changes.status = READING_STATUS.READING;
    }
    return this.updateBook(bookId, changes);
  }

  #mergeSessionEntry(existingSessions, { date, pagesDelta, currentPage }) {
    const list = Array.isArray(existingSessions)
      ? existingSessions.map((s) => ({ ...s }))
      : [];
    const sameDayIdx = list.findIndex((s) => s.date === date);
    if (sameDayIdx !== -1) {
      list[sameDayIdx] = {
        ...list[sameDayIdx],
        pagesDelta: Number(list[sameDayIdx].pagesDelta || 0) + pagesDelta,
        currentPage: currentPage ?? list[sameDayIdx].currentPage,
      };
    } else {
      list.push({ date, pagesDelta, currentPage });
    }
    return list;
  }

  /* ------------------------------------------------------------------------
     Histórico de Releituras
     ------------------------------------------------------------------------ */

  addRereadEntry(bookId, { startedAt = null, finishedAt = null, rating = null, notes = "" }) {
    const book = this.getBookById(bookId);
    if (!book) {
      throw new Error("Livro não encontrado.");
    }
    if (book.isWishlist) {
      throw new Error("Mova o livro para a estante antes de registrar releituras.");
    }

    const hasAnyField =
      Boolean(sanitizeText(startedAt)) ||
      Boolean(sanitizeText(finishedAt)) ||
      Boolean(sanitizeText(notes)) ||
      (rating !== null && rating !== "" && Number(rating) > 0);

    if (!hasAnyField) {
      throw new Error("Informe ao menos uma data, avaliação ou impressão para a releitura.");
    }

    const nextHistory = [
      ...book.readingHistory,
      {
        startedAt: startedAt || null,
        finishedAt: finishedAt || null,
        rating: rating || null,
        notes: sanitizeText(notes),
      },
    ];

    return this.updateBook(bookId, { readingHistory: nextHistory });
  }

  deleteRereadEntry(bookId, entryId) {
    const book = this.getBookById(bookId);
    if (!book) {
      throw new Error("Livro não encontrado.");
    }
    const nextHistory = book.readingHistory.filter((entry) => entry.id !== entryId);
    return this.updateBook(bookId, { readingHistory: nextHistory });
  }

  returnLentBook(bookId) {
    const book = this.getBookById(bookId);
    if (!book) {
      throw new Error("Livro não encontrado.");
    }
    return this.updateBook(bookId, {
      status: READING_STATUS.SHELF,
      loan: null,
    });
  }

  addQuote(bookId, { text, page = null }) {
    const book = this.getBookById(bookId);
    if (!book) {
      throw new Error("Livro não encontrado.");
    }
    if (!isNonEmptyText(text)) {
      throw new Error("Digite o texto da citação antes de salvar.");
    }

    const nextQuotes = [
      ...book.quotes,
      {
        text: sanitizeText(text),
        page,
      },
    ];
    return this.updateBook(bookId, { quotes: nextQuotes });
  }

  deleteQuote(bookId, quoteId) {
    const book = this.getBookById(bookId);
    if (!book) {
      throw new Error("Livro não encontrado.");
    }
    const nextQuotes = book.quotes.filter((quote) => quote.id !== quoteId);
    return this.updateBook(bookId, { quotes: nextQuotes });
  }

  moveWishlistToLibrary(bookId) {
    const book = this.getBookById(bookId);
    if (!book) {
      throw new Error("Livro não encontrado.");
    }
    return this.updateBook(bookId, {
      isWishlist: false,
      status: READING_STATUS.SHELF,
    });
  }

  getOverdueLoanCount() {
    return this.books.filter((book) => !book.isWishlist && book.isOverdueLoan()).length;
  }

  /* ------------------------------------------------------------------------
     Séries, Coleções & Rastreador de Volumes Faltantes
     ------------------------------------------------------------------------ */

  getSeriesSummary() {
    const groups = new Map();

    for (const book of this.books) {
      if (!book.seriesName) {
        continue;
      }
      const key = book.seriesName.toLowerCase();
      if (!groups.has(key)) {
        groups.set(key, {
          name: book.seriesName,
          books: [],
          declaredTotal: null,
        });
      }
      const group = groups.get(key);
      group.books.push(book);
      if (
        book.seriesTotalVolumes !== null &&
        (group.declaredTotal === null || book.seriesTotalVolumes > group.declaredTotal)
      ) {
        group.declaredTotal = book.seriesTotalVolumes;
      }
    }

    const summaries = [];
    for (const group of groups.values()) {
      const sortedBooks = [...group.books].sort((a, b) => {
        const volA = a.seriesVolume ?? Number.POSITIVE_INFINITY;
        const volB = b.seriesVolume ?? Number.POSITIVE_INFINITY;
        if (volA !== volB) return volA - volB;
        return a.title.localeCompare(b.title, "pt-BR");
      });

      const ownedBooks = sortedBooks.filter((b) => !b.isWishlist);
      const wishlistBooks = sortedBooks.filter((b) => b.isWishlist);
      const readCount = ownedBooks.filter((b) => b.status === READING_STATUS.READ).length;
      const readingCount = ownedBooks.filter((b) => b.status === READING_STATUS.READING).length;

      const maxVolumeSeen = sortedBooks.reduce(
        (acc, b) => (b.seriesVolume !== null && b.seriesVolume > acc ? Math.ceil(b.seriesVolume) : acc),
        0
      );
      const totalExpected = Math.max(
        group.declaredTotal || 0,
        ownedBooks.length,
        maxVolumeSeen,
        1
      );

      // Calcula volumes inteiros faltantes entre #1 e totalExpected (nem na estante nem nos desejos)
      const presentIntVolumes = new Set();
      for (const b of sortedBooks) {
        if (b.seriesVolume !== null && Number.isInteger(b.seriesVolume)) {
          presentIntVolumes.add(b.seriesVolume);
        }
      }

      const missingVolumes = [];
      const scanCap = Math.min(totalExpected, 200);
      if (scanCap > 1) {
        for (let v = 1; v <= scanCap; v += 1) {
          if (!presentIntVolumes.has(v)) {
            missingVolumes.push(v);
          }
        }
      }

      const readPercentage = Math.min(100, Math.round((readCount / totalExpected) * 100));
      const ownedPercentage = Math.min(100, Math.round((ownedBooks.length / totalExpected) * 100));

      summaries.push({
        name: group.name,
        books: sortedBooks,
        primaryAuthor: sortedBooks[0]?.author || "Autor desconhecido",
        defaultCategoryId: sortedBooks[0]?.categoryId || null,
        ownedCount: ownedBooks.length,
        wishlistCount: wishlistBooks.length,
        readCount,
        readingCount,
        totalExpected,
        declaredTotal: group.declaredTotal,
        missingVolumes,
        readPercentage,
        ownedPercentage,
      });
    }

    return summaries.sort(
      (a, b) => b.readPercentage - a.readPercentage || a.name.localeCompare(b.name, "pt-BR")
    );
  }

  /**
   * Adiciona um ou mais volumes faltantes de uma série direto na Lista de Desejos.
   */
  addMissingVolumesToWishlist({
    seriesName,
    volumes = [],
    totalVolumes = null,
    author = "Autor desconhecido",
    categoryId = null,
  }) {
    const cleanSeries = sanitizeText(seriesName);
    if (!cleanSeries) {
      throw new Error("Nome da série inválido.");
    }

    const existingVols = new Set(
      this.books
        .filter((b) => b.seriesName.toLowerCase() === cleanSeries.toLowerCase() && b.seriesVolume !== null)
        .map((b) => b.seriesVolume)
    );

    const added = [];
    for (const rawVol of volumes) {
      const vol = Number(rawVol);
      if (!Number.isFinite(vol) || vol <= 0 || existingVols.has(vol)) {
        continue;
      }
      const created = this.addBook({
        title: `${cleanSeries} — Vol. ${vol}`,
        author: sanitizeText(author) || "Autor desconhecido",
        categoryId,
        seriesName: cleanSeries,
        seriesVolume: vol,
        seriesTotalVolumes: totalVolumes || null,
        isWishlist: true,
        status: READING_STATUS.SHELF,
      });
      existingVols.add(vol);
      added.push(created);
    }

    return added;
  }

  getSeriesSuggestions() {
    const seen = new Map();
    for (const book of this.books) {
      if (book.seriesName) {
        const key = book.seriesName.toLowerCase();
        if (!seen.has(key)) {
          seen.set(key, book.seriesName);
        }
      }
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }

  getShareableData() {
    const categories = this.getCategories().map((cat) => ({
      id: cat.id,
      name: cat.name,
      color: cat.color,
    }));

    const books = this.books.map((book) => ({
      id: book.id,
      title: book.title,
      author: book.author,
      categoryId: book.categoryId,
      seriesName: book.seriesName,
      seriesVolume: book.seriesVolume,
      seriesTotalVolumes: book.seriesTotalVolumes,
      format: book.format,
      boxCoverType: book.boxCoverType,
      boxVolumes: book.boxVolumes.map((v) => ({ ...v })),
      status: book.status,
      isWishlist: book.isWishlist,
      rating: book.rating,
      year: book.year,
      pages: book.pages,
      tags: [...book.tags],
      coverUrl: book.coverUrl,
    }));

    return { categories, books };
  }

  getAllTags({ onlyWishlist = false } = {}) {
    const map = new Map();

    for (const book of this.books) {
      if (onlyWishlist !== book.isWishlist) {
        continue;
      }
      for (const tag of book.tags) {
        const key = tag.toLowerCase();
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { name: tag, count: 1 });
        }
      }
    }

    return [...map.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR")
    );
  }

  /* ------------------------------------------------------------------------
   * Catálogo Próprio de Tags (tags avulsas, cores, renomear e mesclar)
   * ------------------------------------------------------------------------ */

  #normalizeCatalogColor(color) {
    const clean = sanitizeText(String(color || ""));
    return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean.toLowerCase() : "#2f5249";
  }

  #getRawTagCatalog() {
    const list = Array.isArray(this.settings?.tagCatalog) ? this.settings.tagCatalog : [];
    const map = new Map();
    for (const item of list) {
      const name = sanitizeText(item?.name || "").slice(0, 32);
      if (!name) continue;
      const key = name.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { name, color: this.#normalizeCatalogColor(item?.color) });
      }
    }
    return [...map.values()];
  }

  #saveTagCatalog(entries) {
    const latest = this.repository.loadSettings();
    this.settings = {
      ...latest,
      tagCatalog: entries,
      updatedAt: new Date().toISOString(),
    };
    this.repository.saveSettings(this.settings);
  }

  getTagCatalog() {
    const catalog = this.#getRawTagCatalog();
    const map = new Map();

    for (const item of catalog) {
      map.set(item.name.toLowerCase(), {
        name: item.name,
        color: item.color,
        count: 0,
        inCatalog: true,
      });
    }

    for (const book of this.books) {
      for (const tag of book.tags) {
        const key = tag.toLowerCase();
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { name: tag, color: null, count: 1, inCatalog: false });
        }
      }
    }

    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }

  getTagColorMap() {
    const colorMap = new Map();
    for (const item of this.#getRawTagCatalog()) {
      colorMap.set(item.name.toLowerCase(), item.color);
    }
    return colorMap;
  }

  upsertCatalogTag({ name, color = "#2f5249" } = {}) {
    const cleanName = sanitizeText(name).replace(/^#+/, "").slice(0, 32);
    if (!cleanName) {
      throw new Error("Informe um nome válido para a tag.");
    }
    const safeColor = this.#normalizeCatalogColor(color);
    const current = this.#getRawTagCatalog();
    const key = cleanName.toLowerCase();
    const idx = current.findIndex((item) => item.name.toLowerCase() === key);

    if (idx !== -1) {
      current[idx] = { name: cleanName, color: safeColor };
    } else {
      current.push({ name: cleanName, color: safeColor });
    }
    current.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    this.#saveTagCatalog(current);
    return { name: cleanName, color: safeColor };
  }

  renameOrMergeTag(oldName, newName, color = null) {
    const cleanOld = sanitizeText(oldName).replace(/^#+/, "");
    const cleanNew = sanitizeText(newName).replace(/^#+/, "").slice(0, 32);
    if (!cleanOld || !cleanNew) {
      throw new Error("Informe o nome atual e o novo nome da tag.");
    }

    const oldKey = cleanOld.toLowerCase();
    const newKey = cleanNew.toLowerCase();

    let affectedBooks = 0;
    this.books = this.books.map((book) => {
      if (!book.tags.some((t) => t.toLowerCase() === oldKey)) {
        return book;
      }
      affectedBooks += 1;
      const replaced = book.tags.map((t) => (t.toLowerCase() === oldKey ? cleanNew : t));
      return book.withUpdates({ tags: normalizeTags(replaced) });
    });
    if (affectedBooks > 0) {
      this.#persistBooks();
    }

    const catalog = this.#getRawTagCatalog();
    const oldEntry = catalog.find((item) => item.name.toLowerCase() === oldKey);
    const newEntry = catalog.find((item) => item.name.toLowerCase() === newKey);
    const resolvedColor = color
      ? this.#normalizeCatalogColor(color)
      : newEntry?.color || oldEntry?.color || "#2f5249";

    const filtered = catalog.filter(
      (item) => item.name.toLowerCase() !== oldKey && item.name.toLowerCase() !== newKey
    );
    filtered.push({ name: cleanNew, color: resolvedColor });
    filtered.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    this.#saveTagCatalog(filtered);

    return { affectedBooks, merged: Boolean(newEntry && oldKey !== newKey), name: cleanNew };
  }

  deleteCatalogTag(name, { removeFromBooks = false } = {}) {
    const clean = sanitizeText(name).replace(/^#+/, "");
    if (!clean) return { affectedBooks: 0 };
    const key = clean.toLowerCase();

    const filtered = this.#getRawTagCatalog().filter(
      (item) => item.name.toLowerCase() !== key
    );
    this.#saveTagCatalog(filtered);

    let affectedBooks = 0;
    if (removeFromBooks) {
      this.books = this.books.map((book) => {
        if (!book.tags.some((t) => t.toLowerCase() === key)) return book;
        affectedBooks += 1;
        return book.withUpdates({
          tags: book.tags.filter((t) => t.toLowerCase() !== key),
        });
      });
      if (affectedBooks > 0) {
        this.#persistBooks();
      }
    }

    return { affectedBooks };
  }

  getTagSuggestions() {
    const seen = new Map();
    for (const item of this.#getRawTagCatalog()) {
      const key = item.name.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, item.name);
      }
    }
    for (const book of this.books) {
      for (const tag of book.tags) {
        const key = tag.toLowerCase();
        if (!seen.has(key)) {
          seen.set(key, tag);
        }
      }
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }

  queryBooks({
    categoryId = VIRTUAL_CATEGORIES.ALL,
    status = STATUS_FILTERS.ALL,
    shelfLocation = "",
    tag = "",
    seriesName = "",
    search = "",
    sortBy = SORT_OPTIONS.RECENT,
  } = {}) {
    const normalizedQuery = sanitizeText(search).toLowerCase();
    const normalizedSeries = sanitizeText(seriesName).toLowerCase();
    const normalizedLocation = sanitizeText(shelfLocation).toLowerCase();
    const isWishlistTab = categoryId === VIRTUAL_CATEGORIES.WISHLIST;

    const filtered = this.books.filter((book) => {
      if (normalizedSeries) {
        if (book.seriesName.toLowerCase() !== normalizedSeries) {
          return false;
        }
      } else if (isWishlistTab) {
        if (!book.isWishlist) {
          return false;
        }
      } else {
        if (book.isWishlist) {
          return false;
        }
        if (!this.#matchesCategory(book, categoryId)) {
          return false;
        }
        if (normalizedLocation && book.shelfLocation.toLowerCase() !== normalizedLocation) {
          return false;
        }
        if (status === STATUS_FILTERS.OVERDUE) {
          if (!book.isOverdueLoan()) {
            return false;
          }
        } else if (status !== STATUS_FILTERS.ALL && book.status !== status) {
          return false;
        }
      }

      if (tag && !book.hasTag(tag)) {
        return false;
      }

      return book.matchesQuery(normalizedQuery);
    });

    return this.#sortBooks(filtered, sortBy);
  }

  getAnnualGoal() {
    const current = Number(this.settings?.annualGoal);
    return Number.isInteger(current) && current >= 1 ? current : DEFAULT_ANNUAL_GOAL;
  }

  setAnnualGoal(goal) {
    const normalized = normalizeAnnualGoal(goal);
    const latest = this.repository.loadSettings();
    this.settings = { ...latest, annualGoal: normalized, updatedAt: new Date().toISOString() };
    this.repository.saveSettings(this.settings);
    return normalized;
  }

  getStatistics(referenceYear = new Date().getFullYear()) {
    const yearPrefix = `${referenceYear}-`;
    const ownedBooks = this.books.filter((book) => !book.isWishlist);
    const wishlistCount = this.books.length - ownedBooks.length;

    let readThisYear = 0;
    let rereadsThisYear = 0;
    let totalReadAllTime = 0;
    let readingNow = 0;
    let pagesRead = 0;
    let pagesReadThisYear = 0;
    let ratingSum = 0;
    let ratedCount = 0;
    let totalInvested = 0;
    let pricedOwnedCount = 0;
    const wishlistEstimatedCost = this.books
      .filter((b) => b.isWishlist && b.price !== null)
      .reduce((acc, b) => acc + Number(b.price || 0), 0);

    const categoryBuckets = new Map();
    for (const category of this.categories) {
      categoryBuckets.set(category.id, {
        id: category.id,
        name: category.name,
        color: category.color,
        count: 0,
      });
    }
    let uncategorizedCount = 0;

    const authorReadCounts = new Map();
    const yearRatedBooks = [];

    let totalOwnedVolumes = 0;

    for (const book of ownedBooks) {
      const volumeCount = book.getVolumeCount();
      totalOwnedVolumes += volumeCount;

      if (book.isBox() && book.boxVolumes.length > 0) {
        const readVols = book.boxVolumes.filter((v) => v.read);
        totalReadAllTime += readVols.length;

        if (
          book.status === READING_STATUS.READING ||
          (readVols.length > 0 && readVols.length < book.boxVolumes.length)
        ) {
          readingNow += 1;
        }

        const perVolPages = book.pages ? Math.round(book.pages / book.boxVolumes.length) : 0;
        if (book.currentPage !== null && book.currentPage > 0) {
          pagesRead += book.currentPage;
        } else if (book.pages && readVols.length > 0) {
          pagesRead +=
            readVols.length === book.boxVolumes.length
              ? book.pages
              : Math.round((book.pages * readVols.length) / book.boxVolumes.length);
        }

        let boxReadInYear = 0;
        for (const vol of readVols) {
          const volDate = vol.finishedAt || book.finishedAt || book.updatedAt || book.createdAt || "";
          if (volDate.startsWith(yearPrefix)) {
            readThisYear += 1;
            boxReadInYear += 1;
            pagesReadThisYear += perVolPages;
          }
        }

        if (boxReadInYear > 0) {
          const aKey = book.author.toLowerCase();
          const prev = authorReadCounts.get(aKey);
          authorReadCounts.set(aKey, {
            name: prev ? prev.name : book.author,
            count: (prev ? prev.count : 0) + boxReadInYear,
          });
          if (book.rating !== null) {
            yearRatedBooks.push({
              title: book.title,
              author: book.author,
              rating: book.rating,
            });
          }
        }
      } else if (book.status === READING_STATUS.READ) {
        totalReadAllTime += 1;
        const completionDate = book.finishedAt || book.updatedAt || book.createdAt || "";
        const bookPages = book.pages || book.currentPage || 0;
        pagesRead += bookPages;

        if (completionDate.startsWith(yearPrefix)) {
          readThisYear += 1;
          pagesReadThisYear += bookPages;
          const aKey = book.author.toLowerCase();
          const prev = authorReadCounts.get(aKey);
          authorReadCounts.set(aKey, {
            name: prev ? prev.name : book.author,
            count: (prev ? prev.count : 0) + 1,
          });
          if (book.rating !== null) {
            yearRatedBooks.push({
              title: book.title,
              author: book.author,
              rating: book.rating,
            });
          }
        }
      } else {
        if (book.status === READING_STATUS.READING) {
          readingNow += 1;
        }
        pagesRead += book.currentPage || 0;
      }

      // Conta releituras concluídas
      for (const reread of book.readingHistory || []) {
        totalReadAllTime += 1;
        const rereadPages = book.pages || 0;
        pagesRead += rereadPages;
        const rDate = reread.finishedAt || reread.startedAt || reread.createdAt || "";
        if (rDate.startsWith(yearPrefix)) {
          readThisYear += 1;
          rereadsThisYear += 1;
          pagesReadThisYear += rereadPages;
          const aKey = book.author.toLowerCase();
          const prev = authorReadCounts.get(aKey);
          authorReadCounts.set(aKey, {
            name: prev ? prev.name : book.author,
            count: (prev ? prev.count : 0) + 1,
          });
          if (reread.rating !== null) {
            yearRatedBooks.push({
              title: `${book.title} (releitura)`,
              author: book.author,
              rating: reread.rating,
            });
          }
        }
      }

      if (book.rating !== null) {
        ratingSum += book.rating;
        ratedCount += 1;
      }
      if (book.price !== null) {
        totalInvested += Number(book.price || 0);
        pricedOwnedCount += 1;
      }

      if (book.categoryId && categoryBuckets.has(book.categoryId)) {
        categoryBuckets.get(book.categoryId).count += volumeCount;
      } else {
        uncategorizedCount += volumeCount;
      }
    }

    const rawDistribution = [...categoryBuckets.values()].filter((item) => item.count > 0);
    if (uncategorizedCount > 0) {
      rawDistribution.push({
        id: VIRTUAL_CATEGORIES.UNCATEGORIZED,
        name: "Sem categoria",
        color: "#9a9186",
        count: uncategorizedCount,
      });
    }

    const totalOwned = totalOwnedVolumes;
    const categoryDistribution = rawDistribution
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"))
      .map((item) => ({
        ...item,
        percentage: totalOwned > 0 ? Math.round((item.count / totalOwned) * 100) : 0,
      }));

    const annualGoal = this.getAnnualGoal();
    const goalPercentage = Math.min(100, Math.round((readThisYear / annualGoal) * 100));

    const topAuthors = [...authorReadCounts.values()]
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"))
      .slice(0, 5);

    const topRatedBooks = (
      yearRatedBooks.length > 0
        ? yearRatedBooks
        : ownedBooks
            .filter((b) => b.rating !== null)
            .map((b) => ({ title: b.title, author: b.author, rating: b.rating }))
    )
      .sort((a, b) => b.rating - a.rating || a.title.localeCompare(b.title, "pt-BR"))
      .slice(0, 5);

    return {
      year: referenceYear,
      annualGoal,
      readThisYear,
      rereadsThisYear,
      goalPercentage,
      pagesRead,
      pagesReadThisYear,
      readingNow,
      totalOwned,
      totalReadAllTime,
      wishlistCount,
      ratedCount,
      averageRating: ratedCount > 0 ? ratingSum / ratedCount : null,
      totalInvested: Math.round(totalInvested * 100) / 100,
      wishlistEstimatedCost: Math.round(wishlistEstimatedCost * 100) / 100,
      pricedOwnedCount,
      diary: this.getReadingDiaryStats(referenceYear),
      financial: this.getFinancialSummary(referenceYear),
      categoryDistribution,
      topAuthors,
      topRatedBooks,
    };
  }

  /* ------------------------------------------------------------------------
   * Painel Financeiro do Acervo e Coleções
   * ------------------------------------------------------------------------ */

  getFinancialSummary(referenceYear = new Date().getFullYear()) {
    const ownedBooks = this.books.filter((b) => !b.isWishlist);
    let totalInvested = 0;
    let pricedOwnedCount = 0;
    let totalCoverValue = 0;
    let comparedCoverSum = 0;
    let comparedPaidSum = 0;
    let comparedCount = 0;

    const monthlyMap = new Map();
    const yearlyMap = new Map();

    for (const book of ownedBooks) {
      const hasPaid = book.price !== null && book.price !== undefined;
      const hasCover = book.coverPrice !== null && book.coverPrice !== undefined;

      if (hasPaid) {
        const paid = Number(book.price);
        totalInvested += paid;
        pricedOwnedCount += 1;

        const refDate = String(book.purchasedAt || book.createdAt || "").slice(0, 10);
        if (/^\d{4}-\d{2}/.test(refDate)) {
          const ym = refDate.slice(0, 7);
          const yr = refDate.slice(0, 4);
          monthlyMap.set(ym, (monthlyMap.get(ym) || 0) + paid);
          yearlyMap.set(yr, (yearlyMap.get(yr) || 0) + paid);
        }
      }

      if (hasCover) {
        totalCoverValue += Number(book.coverPrice);
      } else if (hasPaid) {
        totalCoverValue += Number(book.price);
      }

      if (hasPaid && hasCover) {
        comparedCoverSum += Number(book.coverPrice);
        comparedPaidSum += Number(book.price);
        comparedCount += 1;
      }
    }

    const totalSavings = Math.round((comparedCoverSum - comparedPaidSum) * 100) / 100;
    const savingsPercentage =
      comparedCoverSum > 0
        ? Math.round(((comparedCoverSum - comparedPaidSum) / comparedCoverSum) * 100)
        : 0;

    const globalAvgPrice = pricedOwnedCount > 0 ? totalInvested / pricedOwnedCount : 0;

    const seriesSummary = this.getSeriesSummary();
    const seriesCostBreakdown = [];
    let seriesMissingEstimatedCost = 0;

    for (const series of seriesSummary) {
      const missingCount = Array.isArray(series.missingVolumes) ? series.missingVolumes.length : 0;
      if (missingCount === 0) continue;

      const pricedInSeries = series.books.filter(
        (b) => (b.price !== null && b.price !== undefined) || (b.coverPrice !== null && b.coverPrice !== undefined)
      );
      const unitEstimate =
        pricedInSeries.length > 0
          ? pricedInSeries.reduce((acc, b) => acc + Number(b.price ?? b.coverPrice ?? 0), 0) /
            pricedInSeries.length
          : globalAvgPrice;

      const estimatedCost = Math.round(unitEstimate * missingCount * 100) / 100;
      seriesMissingEstimatedCost += estimatedCost;
      seriesCostBreakdown.push({
        name: series.name,
        missingCount,
        unitEstimate: Math.round(unitEstimate * 100) / 100,
        estimatedCost,
      });
    }

    seriesCostBreakdown.sort((a, b) => b.estimatedCost - a.estimatedCost);

    const monthlySpending = [...monthlyMap.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 6)
      .reverse()
      .map(([month, total]) => ({
        month,
        total: Math.round(total * 100) / 100,
      }));

    const yearlySpending = [...yearlyMap.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 5)
      .map(([year, total]) => ({
        year,
        total: Math.round(total * 100) / 100,
      }));

    return {
      referenceYear,
      totalInvested: Math.round(totalInvested * 100) / 100,
      totalCoverValue: Math.round(totalCoverValue * 100) / 100,
      comparedCount,
      totalSavings,
      savingsPercentage,
      globalAvgPrice: Math.round(globalAvgPrice * 100) / 100,
      seriesMissingEstimatedCost: Math.round(seriesMissingEstimatedCost * 100) / 100,
      seriesCostBreakdown: seriesCostBreakdown.slice(0, 5),
      monthlySpending,
      yearlySpending,
    };
  }

  getAnnualRecapData(referenceYear = new Date().getFullYear()) {
    const stats = this.getStatistics(referenceYear);
    return {
      year: stats.year,
      readThisYear: stats.readThisYear,
      rereadsThisYear: stats.rereadsThisYear,
      annualGoal: stats.annualGoal,
      goalPercentage: stats.goalPercentage,
      pagesReadThisYear: stats.pagesReadThisYear || stats.pagesRead,
      averageRating: stats.averageRating,
      topAuthors: stats.topAuthors,
      topRatedBooks: stats.topRatedBooks,
    };
  }

  /* ------------------------------------------------------------------------
     Diário de Sessões, Streak e Previsão de Término
     ------------------------------------------------------------------------ */

  getReadingDiaryStats(referenceYear = new Date().getFullYear(), todayIso = getTodayIsoDate()) {
    const dailyMap = new Map();

    for (const book of this.books) {
      if (book.isWishlist) continue;
      for (const s of book.readingSessions || []) {
        if (!s?.date || !s?.pagesDelta) continue;
        dailyMap.set(s.date, (dailyMap.get(s.date) || 0) + Number(s.pagesDelta));
      }
    }

    const activeDates = [...dailyMap.keys()].sort();
    const totalSessionPages = [...dailyMap.values()].reduce((acc, v) => acc + v, 0);
    const activeDaysCount = activeDates.length;
    const avgPagesPerDay =
      activeDaysCount > 0 ? Math.max(1, Math.round(totalSessionPages / activeDaysCount)) : 0;

    // Calcula streak atual (dias consecutivos terminando hoje ou ontem) e maior streak
    const stepBackOneDay = (iso) => {
      const [y, m, d] = iso.split("-").map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d - 1));
      return dt.toISOString().slice(0, 10);
    };

    let currentStreak = 0;
    let cursor = dailyMap.has(todayIso) ? todayIso : stepBackOneDay(todayIso);
    while (dailyMap.has(cursor)) {
      currentStreak += 1;
      cursor = stepBackOneDay(cursor);
    }

    let longestStreak = 0;
    let run = 0;
    let prevDate = null;
    for (const dt of activeDates) {
      if (prevDate && stepBackOneDay(dt) === prevDate) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prevDate = dt;
    }

    // Mapa de calor dos últimos 84 dias (12 semanas) para renderização compacta
    const heatmapDays = [];
    let heatCursor = todayIso;
    for (let i = 0; i < 84; i += 1) {
      heatmapDays.unshift({
        date: heatCursor,
        pages: dailyMap.get(heatCursor) || 0,
      });
      heatCursor = stepBackOneDay(heatCursor);
    }

    // Previsão de término para livros atualmente em leitura
    const effectivePace = avgPagesPerDay > 0 ? avgPagesPerDay : 20;
    const activeBookEstimates = this.books
      .filter((b) => !b.isWishlist && b.status === READING_STATUS.READING && b.pages)
      .map((b) => {
        const remainingPages = Math.max(0, b.pages - (b.currentPage || 0));
        const estimatedDays =
          remainingPages === 0 ? 0 : Math.max(1, Math.ceil(remainingPages / effectivePace));
        return {
          bookId: b.id,
          title: b.title,
          remainingPages,
          estimatedDays,
          usingDefaultPace: avgPagesPerDay === 0,
        };
      });

    return {
      year: referenceYear,
      activeDaysCount,
      totalSessionPages,
      avgPagesPerDay,
      currentStreak,
      longestStreak,
      heatmapDays,
      activeBookEstimates,
    };
  }

  /* ------------------------------------------------------------------------
     Estantes Inteligentes (Filtros Salvos Dinâmicos)
     ------------------------------------------------------------------------ */

  getSmartShelves() {
    return normalizeSmartShelves(this.settings?.smartShelves || []);
  }

  addSmartShelf({ name, color = "#6b3fa0", criteria = {} }) {
    const cleanName = sanitizeText(name);
    if (!cleanName) {
      throw new Error("Informe um nome para a Estante Inteligente.");
    }
    const existing = this.getSmartShelves();
    if (existing.some((s) => s.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error("Já existe uma Estante Inteligente com esse nome.");
    }
    const next = normalizeSmartShelves([...existing, { name: cleanName, color, criteria }]);
    const latest = this.repository.loadSettings();
    this.settings = { ...latest, smartShelves: next, updatedAt: new Date().toISOString() };
    this.repository.saveSettings(this.settings);
    return next[next.length - 1];
  }

  deleteSmartShelf(shelfId) {
    const existing = this.getSmartShelves();
    const next = existing.filter((s) => s.id !== shelfId);
    const latest = this.repository.loadSettings();
    this.settings = { ...latest, smartShelves: next, updatedAt: new Date().toISOString() };
    this.repository.saveSettings(this.settings);
  }

  querySmartShelf(shelfId, { search = "", sortBy = SORT_OPTIONS.RECENT } = {}) {
    const shelf = this.getSmartShelves().find((s) => s.id === shelfId);
    if (!shelf) return [];
    const c = shelf.criteria || {};
    const extraQuery = sanitizeText(search).toLowerCase();
    const savedQuery = sanitizeText(c.search || "").toLowerCase();

    const matched = this.books.filter((book) => {
      if (Boolean(c.isWishlist) !== Boolean(book.isWishlist)) return false;
      if (!c.isWishlist && c.status && c.status !== "all") {
        if (c.status === STATUS_FILTERS.OVERDUE) {
          if (!book.isOverdueLoan()) return false;
        } else if (book.status !== c.status) {
          return false;
        }
      }
      if (c.categoryId && book.categoryId !== c.categoryId) return false;
      if (c.tag && !book.hasTag(c.tag)) return false;
      if (c.format && book.format !== c.format) return false;
      if (c.minPages !== null && (book.pages === null || book.pages < c.minPages)) return false;
      if (c.maxPages !== null && (book.pages === null || book.pages > c.maxPages)) return false;
      if (c.minRating !== null && (book.rating === null || book.rating < c.minRating)) return false;
      if (savedQuery && !book.matchesQuery(savedQuery)) return false;
      if (extraQuery && !book.matchesQuery(extraQuery)) return false;
      return true;
    });

    return this.#sortBooks(matched, sortBy);
  }

  getSmartShelfCounts() {
    const counts = {};
    for (const shelf of this.getSmartShelves()) {
      counts[shelf.id] = this.querySmartShelf(shelf.id).length;
    }
    return counts;
  }

  loadSampleData(customSampleBooks = null) {
    const usingCustomSamples =
      Array.isArray(customSampleBooks) && customSampleBooks.length > 0;
    const booksSource = usingCustomSamples ? customSampleBooks : SAMPLE_BOOKS;

    const categoryIdByName = new Map();

    // Garante categorias padrão apenas quando usando os exemplos nativos;
    // na curadoria dinâmica, cria apenas as categorias dos livros configurados.
    const neededCategoryNames = new Set(
      usingCustomSamples ? [] : SAMPLE_CATEGORIES.map((c) => c.name)
    );
    for (const item of booksSource) {
      if (item?.categoryName) {
        neededCategoryNames.add(sanitizeText(item.categoryName));
      }
    }

    for (const catName of neededCategoryNames) {
      if (!catName) continue;
      const existing = this.categories.find(
        (cat) => cat.name.toLowerCase() === catName.toLowerCase()
      );
      if (existing) {
        categoryIdByName.set(catName.toLowerCase(), existing.id);
      } else {
        const preset = SAMPLE_CATEGORIES.find(
          (c) => c.name.toLowerCase() === catName.toLowerCase()
        );
        const created = this.addCategory({
          name: catName,
          color: preset?.color || "#2f5249",
        });
        categoryIdByName.set(catName.toLowerCase(), created.id);
      }
    }

    let addedCount = 0;
    for (const sampleBook of booksSource) {
      if (!sampleBook?.title || !sampleBook?.author) continue;
      const alreadyExists = this.books.some(
        (book) =>
          book.title.toLowerCase() === String(sampleBook.title).trim().toLowerCase() &&
          book.author.toLowerCase() === String(sampleBook.author).trim().toLowerCase()
      );

      if (!alreadyExists) {
        const catKey = sanitizeText(sampleBook.categoryName || "").toLowerCase();
        this.addBook({
          ...sampleBook,
          categoryId: catKey ? categoryIdByName.get(catKey) || null : null,
        });
        addedCount += 1;
      }
    }

    return addedCount;
  }

  createStateSnapshot() {
    return {
      categories: this.categories.map((cat) => cat.toJSON()),
      books: this.books.map((book) => book.toJSON()),
      settings: { ...this.repository.loadSettings() },
    };
  }

  restoreStateSnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.books) || !Array.isArray(snapshot.categories)) {
      return;
    }
    this.categories = snapshot.categories.map((raw) => new Category(raw));
    this.books = snapshot.books.map((raw) => new Book(raw));
    if (snapshot.settings) {
      this.settings = { ...snapshot.settings };
      this.repository.saveSettings(this.settings);
    }
    this.#persistCategories();
    this.#persistBooks();
  }

  exportBackupJson() {
    return this.repository.exportSnapshot();
  }

  async exportEncryptedBackupJson(password) {
    const plainJson = this.exportBackupJson();
    return encryptBackupPayload(plainJson, password);
  }

  importBackupJson(rawJson) {
    const { categories, books, settings } = this.repository.parseSnapshot(rawJson);
    const hydratedCategories = categories.map((item) => new Category(item));
    const validIds = new Set(hydratedCategories.map((cat) => cat.id));

    const hydratedBooks = books.map((item) => {
      const safeCategoryId = validIds.has(item.categoryId) ? item.categoryId : null;
      return new Book({ ...item, categoryId: safeCategoryId });
    });

    this.categories = hydratedCategories;
    this.books = hydratedBooks;

    if (settings && typeof settings === "object") {
      const latest = this.repository.loadSettings();
      const mergedSettings = { ...latest };
      if (settings.annualGoal !== undefined) {
        try {
          mergedSettings.annualGoal = normalizeAnnualGoal(settings.annualGoal);
        } catch {
          // Ignora meta inválida
        }
      }
      if (Array.isArray(settings.tagCatalog)) {
        mergedSettings.tagCatalog = settings.tagCatalog;
      }
      if (Array.isArray(settings.smartShelves)) {
        mergedSettings.smartShelves = normalizeSmartShelves(settings.smartShelves);
      }
      this.settings = mergedSettings;
      this.repository.saveSettings(this.settings);
    }

    this.#persistCategories();
    this.#persistBooks();
  }

  async importEncryptedBackupJson(rawEncryptedJson, password) {
    const decryptedJson = await decryptBackupPayload(rawEncryptedJson, password);
    this.importBackupJson(decryptedJson);
  }

  exportBackupCsv() {
    const categoriesById = new Map(this.categories.map((cat) => [cat.id, cat]));
    return serializeBooksToCsv(this.books, categoriesById);
  }

  importBackupCsv(rawCsv) {
    const records = parseCsvToBookRecords(rawCsv);
    const existingIsbns = new Set(
      this.books
        .filter((book) => !isLikelyIssn(book.isbn))
        .map((book) => stripIsbn(book.isbn))
        .filter(Boolean)
    );
    const existingKeys = new Set(
      this.books.map((book) => `${book.title.toLowerCase()}::${book.author.toLowerCase()}`)
    );

    let addedCount = 0;
    let skippedCount = 0;
    let createdCategoriesCount = 0;

    for (const record of records) {
      const cleanIsbn = stripIsbn(record.isbn);
      const dedupKey = `${record.title.toLowerCase()}::${record.author.toLowerCase()}`;

      const isRecordIssn = isLikelyIssn(record.isbn);
      if ((!isRecordIssn && cleanIsbn && existingIsbns.has(cleanIsbn)) || existingKeys.has(dedupKey)) {
        skippedCount += 1;
        continue;
      }

      let categoryId = null;
      if (record.categoryName) {
        const match = this.categories.find(
          (cat) => cat.name.toLowerCase() === record.categoryName.toLowerCase()
        );
        if (match) {
          categoryId = match.id;
        } else {
          const created = this.addCategory({ name: record.categoryName });
          categoryId = created.id;
          createdCategoriesCount += 1;
        }
      }

      try {
        this.addBook({ ...record, categoryId });
        if (cleanIsbn && !isRecordIssn) existingIsbns.add(cleanIsbn);
        existingKeys.add(dedupKey);
        addedCount += 1;
      } catch {
        skippedCount += 1;
      }
    }

    return { addedCount, skippedCount, createdCategoriesCount };
  }

  #assertUniqueCategoryName(name, ignoreCategoryId = null) {
    const normalized = String(name || "").trim().toLowerCase();
    const duplicated = this.categories.some(
      (cat) => cat.id !== ignoreCategoryId && cat.name.toLowerCase() === normalized
    );
    if (duplicated) {
      throw new Error("Já existe uma categoria com esse nome.");
    }
  }

  #resolveValidCategoryId(categoryId) {
    if (!categoryId) {
      return null;
    }
    return this.categories.some((cat) => cat.id === categoryId) ? categoryId : null;
  }

  #matchesCategory(book, selectedCategoryId) {
    if (selectedCategoryId === VIRTUAL_CATEGORIES.ALL) {
      return true;
    }
    if (selectedCategoryId === VIRTUAL_CATEGORIES.UNCATEGORIZED) {
      return !book.categoryId;
    }
    return book.categoryId === selectedCategoryId;
  }

  #sortBooks(books, sortBy) {
    const copy = [...books];
    switch (sortBy) {
      case SORT_OPTIONS.RATING_DESC:
        return copy.sort(
          (a, b) =>
            (b.rating || 0) - (a.rating || 0) || a.title.localeCompare(b.title, "pt-BR")
        );
      case SORT_OPTIONS.SERIES_ASC:
        return copy.sort((a, b) => {
          const sA = a.seriesName || "\uffff";
          const sB = b.seriesName || "\uffff";
          const cmp = sA.localeCompare(sB, "pt-BR");
          if (cmp !== 0) return cmp;
          const vA = a.seriesVolume ?? Number.POSITIVE_INFINITY;
          const vB = b.seriesVolume ?? Number.POSITIVE_INFINITY;
          if (vA !== vB) return vA - vB;
          return a.title.localeCompare(b.title, "pt-BR");
        });
      case SORT_OPTIONS.TITLE_ASC:
        return copy.sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
      case SORT_OPTIONS.TITLE_DESC:
        return copy.sort((a, b) => b.title.localeCompare(a.title, "pt-BR"));
      case SORT_OPTIONS.AUTHOR_ASC:
        return copy.sort((a, b) => a.author.localeCompare(b.author, "pt-BR"));
      case SORT_OPTIONS.YEAR_DESC:
        return copy.sort((a, b) => (b.year || 0) - (a.year || 0));
      case SORT_OPTIONS.RECENT:
      default:
        return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
  }

  #persistBooks() {
    this.repository.saveBooks(this.books.map((book) => book.toJSON()));
  }

  #persistCategories() {
    this.repository.saveCategories(this.categories.map((cat) => cat.toJSON()));
  }
}
