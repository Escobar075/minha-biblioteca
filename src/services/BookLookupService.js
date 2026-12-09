import { LOOKUP_CONFIG } from "../domain/constants.js";
import {
  isLikelyIsbn,
  isNonEmptyText,
  sanitizeText,
  stripIsbn,
} from "../utils/validators.js";

/**
 * Serviço de busca externa de metadados e capas de livros.
 * Consulta Google Books API com fallback automático para Open Library API.
 * Recebe `fetchImpl` via construtor (DIP) para facilitar testes unitários.
 */
export class BookLookupService {
  /**
   * @param {typeof fetch} [fetchImpl]
   */
  constructor(fetchImpl = window.fetch.bind(window)) {
    this.fetch = fetchImpl;
  }

  /**
   * Busca livros por ISBN (detecção automática) ou por título/autor.
   * @param {string} rawQuery
   * @returns {Promise<Array<{
   *   title: string,
   *   author: string,
   *   year: number | null,
   *   pages: number | null,
   *   isbn: string,
   *   coverUrl: string,
   *   source: string
   * }>>}
   */
  async search(rawQuery) {
    const query = sanitizeText(rawQuery);
    if (!isNonEmptyText(query)) {
      throw new Error("Digite um ISBN ou título para buscar.");
    }

    if (isLikelyIsbn(query)) {
      const book = await this.lookupByIsbn(query);
      return book ? [book] : [];
    }

    const googleResults = await this.#searchGoogleBooks(query);
    if (googleResults.length > 0) {
      return googleResults;
    }

    return this.#searchOpenLibrary(query);
  }

  /**
   * Consulta metadados combinados pelo ISBN usando Google Books + Open Library.
   * @param {string} rawIsbn
   */
  async lookupByIsbn(rawIsbn) {
    const cleanIsbn = stripIsbn(rawIsbn);
    if (!isLikelyIsbn(cleanIsbn)) {
      throw new Error("Informe um ISBN-10 ou ISBN-13 válido.");
    }

    const [googleMatches, openLibraryMatches] = await Promise.all([
      this.#searchGoogleBooks(`isbn:${cleanIsbn}`, 1),
      this.#searchOpenLibrary(`isbn:${cleanIsbn}`, 1),
    ]);

    const primary = googleMatches[0] || openLibraryMatches[0];
    const secondary = googleMatches[0] ? openLibraryMatches[0] : null;

    if (!primary) {
      return null;
    }

    const fallbackCover = `${LOOKUP_CONFIG.OPEN_LIBRARY_COVER_BY_ISBN}/${cleanIsbn}-L.jpg?default=false`;

    return {
      title: primary.title || secondary?.title || "",
      author: primary.author || secondary?.author || "",
      year: primary.year ?? secondary?.year ?? null,
      pages: primary.pages ?? secondary?.pages ?? null,
      isbn: primary.isbn || secondary?.isbn || cleanIsbn,
      coverUrl: primary.coverUrl || secondary?.coverUrl || fallbackCover,
      source: primary.source,
    };
  }

  async #searchGoogleBooks(query, maxResults = LOOKUP_CONFIG.MAX_RESULTS) {
    const url = new URL(LOOKUP_CONFIG.GOOGLE_BOOKS_API);
    url.searchParams.set("q", query);
    url.searchParams.set("maxResults", String(maxResults));
    url.searchParams.set("printType", "books");

    const payload = await this.#fetchJsonSafe(url.toString());
    if (!payload || !Array.isArray(payload.items)) {
      return [];
    }

    return payload.items
      .map((item) => this.#mapGoogleBook(item))
      .filter((book) => Boolean(book.title));
  }

  async #searchOpenLibrary(query, limit = LOOKUP_CONFIG.MAX_RESULTS) {
    const url = new URL(LOOKUP_CONFIG.OPEN_LIBRARY_SEARCH_API);
    if (query.startsWith("isbn:")) {
      url.searchParams.set("isbn", query.slice(5));
    } else {
      url.searchParams.set("q", query);
    }
    url.searchParams.set("limit", String(limit));
    url.searchParams.set(
      "fields",
      "title,author_name,first_publish_year,number_of_pages_median,isbn,cover_i"
    );

    const payload = await this.#fetchJsonSafe(url.toString());
    if (!payload || !Array.isArray(payload.docs)) {
      return [];
    }

    return payload.docs
      .map((doc) => this.#mapOpenLibraryDoc(doc))
      .filter((book) => Boolean(book.title));
  }

  #mapGoogleBook(item) {
    const info = item?.volumeInfo || {};
    const identifiers = Array.isArray(info.industryIdentifiers)
      ? info.industryIdentifiers
      : [];

    const isbn13 = identifiers.find((id) => id.type === "ISBN_13")?.identifier;
    const isbn10 = identifiers.find((id) => id.type === "ISBN_10")?.identifier;
    const isbn = isbn13 || isbn10 || "";

    const rawThumbnail =
      info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || "";
    const coverUrl = this.#upgradeGoogleCover(rawThumbnail, isbn);

    return {
      title: sanitizeText(info.title),
      author: Array.isArray(info.authors) ? sanitizeText(info.authors.join(", ")) : "",
      year: this.#extractYear(info.publishedDate),
      pages: Number.isInteger(info.pageCount) && info.pageCount > 0 ? info.pageCount : null,
      isbn: sanitizeText(isbn),
      coverUrl,
      source: "Google Books",
    };
  }

  #mapOpenLibraryDoc(doc) {
    const isbnList = Array.isArray(doc.isbn) ? doc.isbn : [];
    const preferredIsbn =
      isbnList.find((code) => stripIsbn(code).length === 13) || isbnList[0] || "";

    let coverUrl = "";
    if (doc.cover_i) {
      coverUrl = `${LOOKUP_CONFIG.OPEN_LIBRARY_COVER_BY_ID}/${doc.cover_i}-M.jpg`;
    } else if (preferredIsbn) {
      coverUrl = `${LOOKUP_CONFIG.OPEN_LIBRARY_COVER_BY_ISBN}/${stripIsbn(preferredIsbn)}-M.jpg?default=false`;
    }

    return {
      title: sanitizeText(doc.title),
      author: Array.isArray(doc.author_name)
        ? sanitizeText(doc.author_name.slice(0, 2).join(", "))
        : "",
      year: this.#extractYear(doc.first_publish_year),
      pages:
        Number.isInteger(doc.number_of_pages_median) && doc.number_of_pages_median > 0
          ? doc.number_of_pages_median
          : null,
      isbn: sanitizeText(preferredIsbn),
      coverUrl,
      source: "Open Library",
    };
  }

  #upgradeGoogleCover(rawUrl, isbn) {
    if (rawUrl) {
      return rawUrl.replace(/^http:\/\//i, "https://").replace("&edge=curl", "");
    }
    if (isbn) {
      return `${LOOKUP_CONFIG.OPEN_LIBRARY_COVER_BY_ISBN}/${stripIsbn(isbn)}-M.jpg?default=false`;
    }
    return "";
  }

  #extractYear(rawDate) {
    if (!rawDate) {
      return null;
    }
    const match = String(rawDate).match(/\b(1\d{3}|20\d{2})\b/);
    return match ? Number.parseInt(match[1], 10) : null;
  }

  async #fetchJsonSafe(url) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      LOOKUP_CONFIG.REQUEST_TIMEOUT_MS
    );

    try {
      const response = await this.fetch(url, { signal: controller.signal });
      if (!response.ok) {
        return null;
      }
      return await response.json();
    } catch {
      return null;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }
}
