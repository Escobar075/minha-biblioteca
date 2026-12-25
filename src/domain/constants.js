/**
 * Constantes imutáveis e enums do domínio Minha Biblioteca.
 */

export const STORAGE_KEYS = Object.freeze({
  BOOKS: "minha_biblioteca_books_v1",
  CATEGORIES: "minha_biblioteca_categories_v1",
  SETTINGS: "minha_biblioteca_settings_v1",
  TOMBSTONES: "minha_biblioteca_tombstones_v1",
  AUTH_CONFIG: "minha_biblioteca_auth_config_v1",
  AUTH_SESSION: "minha_biblioteca_auth_session_v1",
  AUTH_STORAGE_MODE: "minha_biblioteca_auth_storage_mode_v1",
  AUTH_LAST_ACTIVITY: "minha_biblioteca_auth_last_activity_v1",
});

export const SECURITY_CONFIG = Object.freeze({
  DEFAULT_INACTIVITY_TIMEOUT_MS: 3 * 24 * 60 * 60 * 1000, // 3 dias
  MIN_BACKUP_PASSWORD_LENGTH: 8,
  PBKDF2_ITERATIONS: 250000,
});

export const VIRTUAL_CATEGORIES = Object.freeze({
  ALL: "__all__",
  UNCATEGORIZED: "__uncategorized__",
  WISHLIST: "__wishlist__",
  SERIES: "__series__",
});

export const READING_STATUS = Object.freeze({
  SHELF: "shelf",
  READING: "reading",
  READ: "read",
  LENT: "lent",
});

export const STATUS_FILTERS = Object.freeze({
  ALL: "all",
  OVERDUE: "overdue",
});

export const READING_STATUS_LABELS = Object.freeze({
  [READING_STATUS.SHELF]: "Na estante",
  [READING_STATUS.READING]: "Lendo",
  [READING_STATUS.READ]: "Lido",
  [READING_STATUS.LENT]: "Emprestado",
});


export const BOOK_FORMATS = Object.freeze({
  PAPERBACK: "paperback",
  HARDCOVER: "hardcover",
  MANGA: "manga",
  BOX: "box",
  EBOOK: "ebook",
  AUDIOBOOK: "audiobook",
});

export const BOOK_FORMAT_LABELS = Object.freeze({
  [BOOK_FORMATS.PAPERBACK]: "Brochura",
  [BOOK_FORMATS.HARDCOVER]: "Capa dura",
  [BOOK_FORMATS.MANGA]: "Mangá / HQ",
  [BOOK_FORMATS.BOX]: "Box / Coleção",
  [BOOK_FORMATS.EBOOK]: "E-book",
  [BOOK_FORMATS.AUDIOBOOK]: "Audiolivro",
});

export const SORT_OPTIONS = Object.freeze({
  RECENT: "recent",
  RATING_DESC: "rating-desc",
  SERIES_ASC: "series-asc",
  TITLE_ASC: "title-asc",
  TITLE_DESC: "title-desc",
  AUTHOR_ASC: "author-asc",
  YEAR_DESC: "year-desc",
});

export const LOOKUP_CONFIG = Object.freeze({
  BRASIL_API_ISBN: "https://brasilapi.com.br/api/isbn/v1",
  GOOGLE_BOOKS_API: "https://www.googleapis.com/books/v1/volumes",
  OPEN_LIBRARY_SEARCH_API: "https://openlibrary.org/search.json",
  OPEN_LIBRARY_ISBN_API: "https://openlibrary.org/isbn",
  OPEN_LIBRARY_COVER_BY_ISBN: "https://covers.openlibrary.org/b/isbn",
  OPEN_LIBRARY_COVER_BY_ID: "https://covers.openlibrary.org/b/id",
  JIKAN_MANGA_API: "https://api.jikan.moe/v4/manga",
  ANILIST_GRAPHQL_API: "https://graphql.anilist.co",
  MAX_RESULTS: 6,
  REQUEST_TIMEOUT_MS: 8000,
});

export const SCANNER_CONFIG = Object.freeze({
  FALLBACK_SCRIPT_URL: "https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js",
  NATIVE_FORMATS: Object.freeze(["ean_13", "ean_8", "upc_a", "code_128"]),
  FPS: 10,
  BATCH_COOLDOWN_MS: 1800,
});

export const DEFAULT_CATEGORY_COLOR = "#2f5249";
export const DEFAULT_ANNUAL_GOAL = 12;

export const SAMPLE_CATEGORIES = Object.freeze([
  Object.freeze({ name: "Engenharia de Software", color: "#2f5249" }),
  Object.freeze({ name: "Ficção Científica", color: "#3b6ea5" }),
  Object.freeze({ name: "Clássicos", color: "#b85d3b" }),
]);

export const SAMPLE_BOOKS = Object.freeze([
  Object.freeze({
    title: "Código Limpo: Habilidades Práticas do Agile Software",
    author: "Robert C. Martin",
    categoryName: "Engenharia de Software",
    shelfLocation: "Escritório • Prateleira 1",
    seriesName: "Série Robert C. Martin",
    seriesVolume: 1,
    seriesTotalVolumes: 3,
    status: READING_STATUS.READ,
    isWishlist: false,
    tags: Object.freeze(["favorito", "clean code", "estudo"]),
    year: 2009,
    pages: 425,
    currentPage: 425,
    rating: 5,
    startedAt: "2026-01-10",
    finishedAt: "2026-02-02",
    isbn: "978-8576082675",
    coverUrl: "https://covers.openlibrary.org/b/isbn/9788576082675-M.jpg?default=false",
    notes: "Referência essencial sobre nomes significativos, funções pequenas e refatoração contínua.",
    quotes: Object.freeze([
      Object.freeze({
        text: "Deixe o acampamento mais limpo do que você o encontrou.",
        page: 14,
      }),
    ]),
  }),
  Object.freeze({
    title: "Arquitetura Limpa",
    author: "Robert C. Martin",
    categoryName: "Engenharia de Software",
    shelfLocation: "Escritório • Prateleira 1",
    seriesName: "Série Robert C. Martin",
    seriesVolume: 2,
    seriesTotalVolumes: 3,
    status: READING_STATUS.READING,
    isWishlist: false,
    tags: Object.freeze(["arquitetura", "estudo"]),
    year: 2019,
    pages: 432,
    currentPage: 268,
    rating: 5,
    startedAt: "2026-11-05",
    isbn: "978-8550804606",
    coverUrl: "https://covers.openlibrary.org/b/isbn/9788550804606-M.jpg?default=false",
    notes: "Princípios SOLID e separação de fronteiras entre domínio e infraestrutura.",
    quotes: Object.freeze([
      Object.freeze({
        text: "Uma boa arquitetura maximiza o número de decisões ainda não tomadas.",
        page: 138,
      }),
    ]),
  }),
  Object.freeze({
    title: "Duna",
    author: "Frank Herbert",
    categoryName: "Ficção Científica",
    shelfLocation: "Sala • Estante A (Nível 2)",
    seriesName: "Crônicas de Duna",
    seriesVolume: 1,
    seriesTotalVolumes: 6,
    status: READING_STATUS.SHELF,
    isWishlist: false,
    tags: Object.freeze(["capa dura", "sci-fi"]),
    year: 1965,
    pages: 680,
    rating: 4,
    isbn: "978-8576573135",
    coverUrl: "https://covers.openlibrary.org/b/isbn/9788576573135-M.jpg?default=false",
    notes: "Edição especial de capa dura na prateleira principal.",
  }),
  Object.freeze({
    title: "Dom Casmurro",
    author: "Machado de Assis",
    categoryName: "Clássicos",
    shelfLocation: "Sala • Estante B (Clássicos)",
    status: READING_STATUS.LENT,
    isWishlist: false,
    tags: Object.freeze(["favorito", "literatura brasileira"]),
    year: 1899,
    pages: 256,
    currentPage: 256,
    rating: 5,
    isbn: "978-8594318602",
    coverUrl: "https://covers.openlibrary.org/b/isbn/9788594318602-M.jpg?default=false",
    notes: "Emprestado para leitura do clube do livro.",
    loan: Object.freeze({
      lentTo: "Marina Souza",
      lentAt: "2026-10-15",
      dueDate: "2026-11-15",
    }),
  }),
  Object.freeze({
    title: "O Programador Pragmático: De Aprendiz a Mestre",
    author: "Andrew Hunt, David Thomas",
    categoryName: "Engenharia de Software",
    status: READING_STATUS.SHELF,
    isWishlist: true,
    tags: Object.freeze(["prioridade", "estudo"]),
    year: 2010,
    pages: 344,
    isbn: "978-8577807000",
    coverUrl: "https://covers.openlibrary.org/b/isbn/9788577807000-M.jpg?default=false",
    notes: "Próxima compra planejada para reforçar boas práticas de desenvolvimento.",
  }),
]);
