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
  isNonEmptyText,
  normalizeAnnualGoal,
  sanitizeText,
  stripIsbn,
} from "../utils/validators.js";

/**
 * Camada de serviço que concentra todas as regras de negócio da biblioteca:
 * CRUD de livros e categorias, cadastro em lote, localização física na estante,
 * detecção de duplicatas, empréstimos, progresso, avaliações, citações,
 * tags múltiplas, lista de desejos, séries/coleções, estatísticas e backup AES-256.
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

  getTotalBookCount() {
    return this.books.length;
  }

  findDuplicateBook({ isbn = "", title = "", author = "" } = {}) {
    const cleanIsbn = stripIsbn(isbn);
    const normTitle = sanitizeText(title).toLowerCase();
    const normAuthor = sanitizeText(author).toLowerCase();

    return (
      this.books.find((book) => {
        if (cleanIsbn && stripIsbn(book.isbn) === cleanIsbn) {
          return true;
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
    const changes = { currentPage: parsedPage };

    if (parsedPage > 0 && !book.startedAt) {
      changes.startedAt = today;
    }

    if (book.pages !== null && parsedPage >= book.pages) {
      changes.currentPage = book.pages;
      changes.status = READING_STATUS.READ;
      if (!book.finishedAt) {
        changes.finishedAt = today;
      }
    } else if (parsedPage > 0 && book.status === READING_STATUS.SHELF) {
      changes.status = READING_STATUS.READING;
    }

    return this.updateBook(bookId, changes);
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

      const readPercentage = Math.min(100, Math.round((readCount / totalExpected) * 100));
      const ownedPercentage = Math.min(100, Math.round((ownedBooks.length / totalExpected) * 100));

      summaries.push({
        name: group.name,
        books: sortedBooks,
        ownedCount: ownedBooks.length,
        wishlistCount: wishlistBooks.length,
        readCount,
        readingCount,
        totalExpected,
        declaredTotal: group.declaredTotal,
        readPercentage,
        ownedPercentage,
      });
    }

    return summaries.sort(
      (a, b) => b.readPercentage - a.readPercentage || a.name.localeCompare(b.name, "pt-BR")
    );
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

  getTagSuggestions() {
    const seen = new Map();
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
    let totalReadAllTime = 0;
    let readingNow = 0;
    let pagesRead = 0;
    let ratingSum = 0;
    let ratedCount = 0;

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

    for (const book of ownedBooks) {
      if (book.status === READING_STATUS.READ) {
        totalReadAllTime += 1;
        const completionDate = book.finishedAt || book.updatedAt || book.createdAt || "";
        if (completionDate.startsWith(yearPrefix)) {
          readThisYear += 1;
        }
        pagesRead += book.pages || book.currentPage || 0;
      } else {
        if (book.status === READING_STATUS.READING) {
          readingNow += 1;
        }
        pagesRead += book.currentPage || 0;
      }

      if (book.rating !== null) {
        ratingSum += book.rating;
        ratedCount += 1;
      }

      if (book.categoryId && categoryBuckets.has(book.categoryId)) {
        categoryBuckets.get(book.categoryId).count += 1;
      } else {
        uncategorizedCount += 1;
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

    const totalOwned = ownedBooks.length;
    const categoryDistribution = rawDistribution
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"))
      .map((item) => ({
        ...item,
        percentage: totalOwned > 0 ? Math.round((item.count / totalOwned) * 100) : 0,
      }));

    const annualGoal = this.getAnnualGoal();
    const goalPercentage = Math.min(100, Math.round((readThisYear / annualGoal) * 100));

    return {
      year: referenceYear,
      annualGoal,
      readThisYear,
      goalPercentage,
      pagesRead,
      readingNow,
      totalOwned,
      totalReadAllTime,
      wishlistCount,
      ratedCount,
      averageRating: ratedCount > 0 ? ratingSum / ratedCount : null,
      categoryDistribution,
    };
  }

  loadSampleData() {
    const categoryIdByName = new Map();

    for (const sampleCat of SAMPLE_CATEGORIES) {
      const existing = this.categories.find(
        (cat) => cat.name.toLowerCase() === sampleCat.name.toLowerCase()
      );
      const category = existing || this.addCategory(sampleCat);
      categoryIdByName.set(sampleCat.name, category.id);
    }

    let addedCount = 0;
    for (const sampleBook of SAMPLE_BOOKS) {
      const alreadyExists = this.books.some(
        (book) =>
          book.title.toLowerCase() === sampleBook.title.toLowerCase() &&
          book.author.toLowerCase() === sampleBook.author.toLowerCase()
      );

      if (!alreadyExists) {
        this.addBook({
          ...sampleBook,
          categoryId: categoryIdByName.get(sampleBook.categoryName) || null,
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

    if (settings && settings.annualGoal !== undefined) {
      try {
        const goal = normalizeAnnualGoal(settings.annualGoal);
        const latest = this.repository.loadSettings();
        this.settings = { ...latest, annualGoal: goal };
        this.repository.saveSettings(this.settings);
      } catch {
        // Ignora meta inválida
      }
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
      this.books.map((book) => stripIsbn(book.isbn)).filter(Boolean)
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

      if ((cleanIsbn && existingIsbns.has(cleanIsbn)) || existingKeys.has(dedupKey)) {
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
        if (cleanIsbn) existingIsbns.add(cleanIsbn);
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
