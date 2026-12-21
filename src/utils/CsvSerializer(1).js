import { READING_STATUS, READING_STATUS_LABELS } from "../domain/constants.js";

/**
 * Serializador e parser puro de arquivos CSV (RFC 4180).
 * Compatível com Excel (UTF-8 BOM), Google Sheets, Skoob e Goodreads.
 * Sem dependência de DOM.
 */

const EXPORT_COLUMNS = Object.freeze([
  "titulo",
  "autor",
  "categoria",
  "localizacao",
  "serie",
  "volume_serie",
  "total_volumes_serie",
  "status",
  "lista_desejos",
  "ano",
  "paginas",
  "pagina_atual",
  "avaliacao",
  "tags",
  "isbn",
  "capa_url",
  "inicio_leitura",
  "termino_leitura",
  "emprestado_para",
  "data_emprestimo",
  "previsao_devolucao",
  "notas",
]);

const STATUS_ALIASES = Object.freeze({
  shelf: READING_STATUS.SHELF,
  "na estante": READING_STATUS.SHELF,
  estante: READING_STATUS.SHELF,
  tenho: READING_STATUS.SHELF,
  owned: READING_STATUS.SHELF,
  reading: READING_STATUS.READING,
  lendo: READING_STATUS.READING,
  "currently-reading": READING_STATUS.READING,
  read: READING_STATUS.READ,
  lido: READING_STATUS.READ,
  concluido: READING_STATUS.READ,
  lent: READING_STATUS.LENT,
  emprestado: READING_STATUS.LENT,
});

const WISHLIST_STATUS_ALIASES = new Set([
  "to-read",
  "quero ler",
  "desejado",
  "wishlist",
  "lista de desejos",
  "vou ler",
]);

export function serializeBooksToCsv(books, categoriesById) {
  const lines = [EXPORT_COLUMNS.join(",")];

  for (const book of books) {
    const category = book.categoryId ? categoriesById.get(book.categoryId) : null;
    const row = [
      book.title,
      book.author,
      category ? category.name : "",
      book.shelfLocation || "",
      book.seriesName || "",
      book.seriesVolume ?? "",
      book.seriesTotalVolumes ?? "",
      READING_STATUS_LABELS[book.status] || book.status,
      book.isWishlist ? "sim" : "nao",
      book.year ?? "",
      book.pages ?? "",
      book.currentPage ?? "",
      book.rating ?? "",
      Array.isArray(book.tags) ? book.tags.join("; ") : "",
      book.isbn || "",
      book.coverUrl || "",
      book.startedAt || "",
      book.finishedAt || "",
      book.loan?.lentTo || "",
      book.loan?.lentAt || "",
      book.loan?.dueDate || "",
      book.notes || "",
    ];

    lines.push(row.map(escapeCsvCell).join(","));
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

export function parseCsvToBookRecords(rawCsv) {
  if (typeof rawCsv !== "string" || !rawCsv.trim()) {
    throw new Error("O arquivo CSV está vazio.");
  }

  const cleaned = rawCsv.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(cleaned);
  const rows = parseDelimitedRows(cleaned, delimiter).filter((row) =>
    row.some((cell) => cell.trim() !== "")
  );

  if (rows.length < 2) {
    throw new Error("O arquivo CSV precisa conter cabeçalho e pelo menos um livro.");
  }

  const headers = rows[0].map(normalizeHeader);
  const records = [];

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const fieldMap = {};
    for (let col = 0; col < headers.length; col += 1) {
      fieldMap[headers[col]] = (row[col] ?? "").trim();
    }

    const mapped = mapRowToBookRecord(fieldMap);
    if (mapped) {
      records.push(mapped);
    }
  }

  if (records.length === 0) {
    throw new Error(
      "Nenhum livro válido encontrado no CSV. Verifique se há colunas de Título e Autor."
    );
  }

  return records;
}

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",;\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;

  for (const ch of firstLine) {
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ",") commas += 1;
      if (ch === ";") semicolons += 1;
    }
  }

  return semicolons > commas ? ";" : ",";
}

function parseDelimitedRows(text, delimiter) {
  const rows = [];
  let currentRow = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell);
      currentCell = "";
    } else if (ch === "\r" && next === "\n") {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }

  if (currentCell !== "" || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows;
}

function normalizeHeader(header) {
  return String(header || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function pick(map, keys) {
  for (const key of keys) {
    if (map[key] !== undefined && map[key] !== "") {
      return map[key];
    }
  }
  return "";
}

function cleanIsbnValue(value) {
  return String(value || "")
    .replace(/^=/, "")
    .replace(/["']/g, "")
    .trim();
}

function normalizeFlexibleDate(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }

  const slashYmd = raw.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (slashYmd) {
    return `${slashYmd[1]}-${slashYmd[2].padStart(2, "0")}-${slashYmd[3].padStart(2, "0")}`;
  }

  const brDmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (brDmy) {
    return `${brDmy[3]}-${brDmy[2].padStart(2, "0")}-${brDmy[1].padStart(2, "0")}`;
  }

  return null;
}

function mapRowToBookRecord(map) {
  const title = pick(map, ["titulo", "title", "livro", "nome", "book_title"]);
  const author = pick(map, ["autor", "author", "autores", "authors", "author_l_f"]);

  if (!title || !author) {
    return null;
  }

  const rawStatus = pick(map, ["status", "exclusive_shelf", "situacao", "estante_leitura"])
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  const rawWishlist = pick(map, ["lista_desejos", "wishlist", "desejado", "quero_comprar"])
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  const isWishlist =
    ["sim", "true", "1", "yes", "s", "x"].includes(rawWishlist) ||
    WISHLIST_STATUS_ALIASES.has(rawStatus);

  const status = isWishlist
    ? READING_STATUS.SHELF
    : STATUS_ALIASES[rawStatus] || READING_STATUS.SHELF;

  const categoryName = pick(map, ["categoria", "category", "estante", "genero", "genre"]);
  const shelfLocation = pick(map, [
    "localizacao",
    "localizacao_fisica",
    "prateleira",
    "estante_fisica",
    "shelf_location",
    "location",
  ]);
  const seriesName = pick(map, ["serie", "series", "saga", "colecao", "collection"]);
  const seriesVolume = pick(map, ["volume_serie", "series_volume", "volume", "numero_volume"]);
  const seriesTotalVolumes = pick(map, [
    "total_volumes_serie",
    "series_total_volumes",
    "total_volumes",
  ]);

  const rawTags = pick(map, ["tags", "etiquetas", "bookshelves", "marcadores"]);
  const tags = rawTags
    ? rawTags
        .split(/[;,]/)
        .map((t) => t.trim())
        .filter((t) => t && !WISHLIST_STATUS_ALIASES.has(t.toLowerCase()) && !STATUS_ALIASES[t.toLowerCase()])
    : [];

  const isbn = cleanIsbnValue(pick(map, ["isbn", "isbn13", "isbn_13", "isbn10"]));
  const year = pick(map, ["ano", "year", "original_publication_year", "year_published", "ano_publicacao"]);
  const pages = pick(map, ["paginas", "pages", "number_of_pages", "total_paginas"]);
  const currentPage = pick(map, ["pagina_atual", "current_page"]);
  const rawRating = pick(map, ["avaliacao", "rating", "my_rating", "nota"]);
  const parsedRating = Number.parseInt(rawRating, 10);
  const rating = !Number.isNaN(parsedRating) && parsedRating >= 1 && parsedRating <= 5 ? parsedRating : null;

  const coverUrl = pick(map, ["capa_url", "cover_url", "capa", "cover"]);
  const startedAt = normalizeFlexibleDate(pick(map, ["inicio_leitura", "started_at", "date_started"]));
  const finishedAt = normalizeFlexibleDate(pick(map, ["termino_leitura", "finished_at", "date_read"]));

  const lentTo = pick(map, ["emprestado_para", "lent_to"]);
  const lentAt = normalizeFlexibleDate(pick(map, ["data_emprestimo", "lent_at"]));
  const dueDate = normalizeFlexibleDate(pick(map, ["previsao_devolucao", "due_date"]));
  const notes = pick(map, ["notas", "notes", "my_review", "private_notes", "resenha", "observacoes"]);

  return {
    title,
    author,
    categoryName,
    shelfLocation,
    seriesName,
    seriesVolume: seriesVolume || null,
    seriesTotalVolumes: seriesTotalVolumes || null,
    status,
    isWishlist,
    year: year || null,
    pages: pages || null,
    currentPage: currentPage || null,
    rating,
    tags,
    isbn,
    coverUrl,
    startedAt,
    finishedAt,
    loan: status === READING_STATUS.LENT ? { lentTo, lentAt, dueDate } : null,
    notes,
  };
}
