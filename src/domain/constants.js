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

export const BOX_COVER_TYPES = Object.freeze({
  PAPERBACK: "paperback",
  HARDCOVER: "hardcover",
  MANGA: "manga",
});

export const BOX_COVER_TYPE_LABELS = Object.freeze({
  [BOX_COVER_TYPES.PAPERBACK]: "Brochura (capa comum)",
  [BOX_COVER_TYPES.HARDCOVER]: "Capa dura",
  [BOX_COVER_TYPES.MANGA]: "Mangá / HQ",
});

export const BOX_COVER_SHORT_LABELS = Object.freeze({
  [BOX_COVER_TYPES.PAPERBACK]: "Brochura",
  [BOX_COVER_TYPES.HARDCOVER]: "Capa dura",
  [BOX_COVER_TYPES.MANGA]: "Mangá / HQ",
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
    title: "Duna",
    author: "Frank Herbert",
    categoryName: "Ficção Científica",
    status: READING_STATUS.READ,
    year: 1965,
    pages: 680,
    currentPage: 680,
    rating: 5,
    format: BOOK_FORMATS.HARDCOVER,
    publisher: "Aleph",
    price: 79.9,
    coverPrice: 99.9,
    purchasedAt: "2026-02-14",
    startedAt: "2026-02-15",
    finishedAt: "2026-03-04",
    isbn: "9788576573135",
    coverUrl: "https://covers.openlibrary.org/b/isbn/9780441172719-L.jpg",
    seriesName: "Crônicas de Duna",
    seriesVolume: 1,
    seriesTotalVolumes: 6,
    shelfLocation: "Sala • Prateleira 1",
    tags: ["clássico", "sci-fi", "favorito"],
    notes: "Clássico indispensável de ficção científica ambientado no planeta deserto Arrakis.",
    quotes: [
      {
        text: "Não terei medo. O medo é o assassino da mente.",
        page: 18,
      },
    ],
  }),
  Object.freeze({
    title: "O Messias de Duna",
    author: "Frank Herbert",
    categoryName: "Ficção Científica",
    status: READING_STATUS.READING,
    year: 1969,
    pages: 272,
    currentPage: 135,
    rating: 4,
    format: BOOK_FORMATS.HARDCOVER,
    publisher: "Aleph",
    price: 54.9,
    coverPrice: 69.9,
    purchasedAt: "2026-03-10",
    startedAt: "2026-03-12",
    isbn: "9788576573432",
    coverUrl: "https://covers.openlibrary.org/b/isbn/9780593098233-L.jpg",
    seriesName: "Crônicas de Duna",
    seriesVolume: 2,
    seriesTotalVolumes: 6,
    shelfLocation: "Sala • Prateleira 1",
    tags: ["sci-fi", "série"],
    notes: "Continuação direta de Duna, explorando as consequências políticas do império de Paul Atreides.",
  }),
  Object.freeze({
    title: "1984",
    author: "George Orwell",
    categoryName: "Clássicos",
    status: READING_STATUS.READ,
    year: 1949,
    pages: 416,
    currentPage: 416,
    rating: 5,
    format: BOOK_FORMATS.PAPERBACK,
    publisher: "Companhia das Letras",
    price: 39.9,
    coverPrice: 54.9,
    purchasedAt: "2026-01-18",
    startedAt: "2026-01-20",
    finishedAt: "2026-02-02",
    isbn: "9788535914849",
    coverUrl: "https://covers.openlibrary.org/b/isbn/9780451524935-L.jpg",
    shelfLocation: "Quarto • Estante B",
    tags: ["distopia", "clássico"],
    notes: "Distopia atemporal sobre vigilância, linguagem e controle histórico.",
  }),
  Object.freeze({
    title: "Código Limpo",
    author: "Robert C. Martin",
    categoryName: "Tecnologia",
    status: READING_STATUS.SHELF,
    year: 2009,
    pages: 425,
    format: BOOK_FORMATS.PAPERBACK,
    publisher: "Alta Books",
    price: 89.9,
    coverPrice: 119.9,
    purchasedAt: "2026-04-05",
    isbn: "9788576082675",
    coverUrl: "https://covers.openlibrary.org/b/isbn/9780132350884-L.jpg",
    shelfLocation: "Escritório • Mesa",
    tags: ["engenharia", "boas-práticas"],
    notes: "Referência prática para escrever código legível, testável e fácil de manter.",
  }),
  Object.freeze({
    title: "Filhos de Duna",
    author: "Frank Herbert",
    categoryName: "Ficção Científica",
    status: READING_STATUS.SHELF,
    isWishlist: true,
    year: 1976,
    pages: 560,
    format: BOOK_FORMATS.HARDCOVER,
    publisher: "Aleph",
    price: 69.9,
    coverPrice: 89.9,
    isbn: "9788576573951",
    coverUrl: "https://covers.openlibrary.org/b/isbn/9780593098240-L.jpg",
    seriesName: "Crônicas de Duna",
    seriesVolume: 3,
    seriesTotalVolumes: 6,
    tags: ["sci-fi", "desejo"],
    notes: "Terceiro volume das Crônicas de Duna — salvo na Lista de Desejos.",
  }),
]);
