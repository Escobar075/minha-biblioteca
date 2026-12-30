import {
  BOOK_FORMATS,
  BOOK_FORMAT_LABELS,
  READING_STATUS,
  READING_STATUS_LABELS,
} from "../domain/constants.js";

/**
 * Serializador e parser puro de arquivos CSV (RFC 4180).
 * Compatível com Excel (UTF-8 BOM), Google Sheets, Skoob e Goodreads
 * (incluindo ISBNs no formato ="978...", datas YYYY/MM/DD ou DD/MM/YYYY,
 * prateleiras/shelves, formato/binding, editora e valor pago).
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
  "formato",
  "capa_box",
  "volumes_box",
  "editora",
  "valor",
  "data_compra",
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
  "nao lido": READING_STATUS.SHELF,
  reading: READING_STATUS.READING,
  lendo: READING_STATUS.READING,
  "currently-reading": READING_STATUS.READING,
  "em andamento": READING_STATUS.READING,
  read: READING_STATUS.READ,
  lido: READING_STATUS.READ,
  concluido: READING_STATUS.READ,
  relendo: READING_STATUS.READING,
  lent: READING_STATUS.LENT,
  emprestado: READING_STATUS.LENT,
});

const WISHLIST_STATUS_ALIASES = new Set([
  "to-read",
  "quero ler",
  "desejado",
  "desejo",
  "wishlist",
  "lista de desejos",
  "vou ler",
  "quero-ler",
]);

const FORMAT_ALIASES = Object.freeze({
  paperback: BOOK_FORMATS.PAPERBACK,
  brochura: BOOK_FORMATS.PAPERBACK,
  "capa comum": BOOK_FORMATS.PAPERBACK,
  "mass market paperback": BOOK_FORMATS.PAPERBACK,
  "trade paperback": BOOK_FORMATS.PAPERBACK,
  hardcover: BOOK_FORMATS.HARDCOVER,
  "capa dura": BOOK_FORMATS.HARDCOVER,
  manga: BOOK_FORMATS.MANGA,
  hq: BOOK_FORMATS.MANGA,
  "mangá / hq": BOOK_FORMATS.MANGA,
  "graphic novel": BOOK_FORMATS.MANGA,
  box: BOOK_FORMATS.BOX,
  "box / coleção": BOOK_FORMATS.BOX,
  colecao: BOOK_FORMATS.BOX,
  ebook: BOOK_FORMATS.EBOOK,
  "e-book": BOOK_FORMATS.EBOOK,
  "kindle edition": BOOK_FORMATS.EBOOK,
  kindle: BOOK_FORMATS.EBOOK,
  audiobook: BOOK_FORMATS.AUDIOBOOK,
  audiolivro: BOOK_FORMATS.AUDIOBOOK,
  audible: BOOK_FORMATS.AUDIOBOOK,
});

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
      typeof book.getFormatDisplayLabel === "function"
        ? book.getFormatDisplayLabel()
        : book.format
          ? BOOK_FORMAT_LABELS[book.format] || book.format
          : "",
      book.boxCoverType || "",
      Array.isArray(book.boxVolumes) && book.boxVolumes.length > 0
        ? book.boxVolumes
            .map((v, idx) => `[${v.read ? "x" : " "}] ${v.number || idx + 1}${v.title ? `: ${v.title}` : ""}`)
            .join(" | ")
        : "",
      book.publisher || "",
      book.price !== null && book.price !== undefined ? String(book.price).replace(".", ",") : "",
      book.purchasedAt || "",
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
    .replace(/^_+|_+$/g, "");
}

function pickField(map, keys) {
  for (const key of keys) {
    if (map[key] !== undefined && map[key] !== "") {
      return map[key];
    }
  }
  return "";
}

/**
 * Remove wrappers de fórmula Excel usados pelo Goodreads (ex.: ="9788576082675" ou ="").
 */
function cleanExcelIsbn(raw) {
  return String(raw || "")
    .trim()
    .replace(/^=+/, "")
    .replace(/^"+|"+$/g, "")
    .trim();
}

/**
 * Converte datas de Goodreads (YYYY/MM/DD), Skoob (DD/MM/YYYY) ou ISO (YYYY-MM-DD) para YYYY-MM-DD.
 */
function parseFlexibleDate(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;

  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
  }

  const brMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2].padStart(2, "0")}-${brMatch[1].padStart(2, "0")}`;
  }

  return null;
}

function normalizeFormatValue(raw) {
  const clean = String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  if (!clean) return "";
  if (clean.startsWith("box")) return BOOK_FORMATS.BOX;
  return FORMAT_ALIASES[clean] || "";
}

function normalizeBoxCoverCsvValue(rawCover, rawFormat) {
  const probe = `${rawCover || ""} ${rawFormat || ""}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  if (!probe) return "";
  if (probe.includes("hardcover") || probe.includes("capa dura")) return "hardcover";
  if (
    probe.includes("paperback") ||
    probe.includes("brochura") ||
    probe.includes("capa comum") ||
    probe.includes("capa normal")
  ) {
    return "paperback";
  }
  if (probe.includes("manga") || probe.includes("hq")) return "manga";
  return "";
}

function parseBoxVolumesCsv(raw) {
  const text = String(raw || "").trim();
  if (!text) return [];
  return text
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((entry, idx) => {
      const m = entry.match(/^\[(x|X|\s)?\]\s*(?:\d+\s*(?::|-|—)?\s*)?(.*)$/);
      if (m) {
        return {
          number: idx + 1,
          read: Boolean(m[1] && m[1].toLowerCase() === "x"),
          title: (m[2] || "").trim(),
        };
      }
      return {
        number: idx + 1,
        read: false,
        title: entry,
      };
    });
}

function mapRowToBookRecord(map) {
  const title = pickField(map, ["titulo", "title", "livro", "nome", "book_title"]);
  const mainAuthor = pickField(map, ["autor", "author", "autores", "authors", "author_l_f"]);
  const extraAuthors = pickField(map, ["additional_authors"]);
  const author = extraAuthors && mainAuthor
    ? `${mainAuthor}, ${extraAuthors}`
    : mainAuthor || "Autor desconhecido";

  if (!title) {
    return null;
  }

  const rawStatus = pickField(map, [
    "status",
    "exclusive_shelf",
    "estante",
    "situacao",
    "reading_status",
  ]);
  const normStatus = rawStatus
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  const rawWishlist = pickField(map, ["lista_desejos", "wishlist", "desejo"]).toLowerCase();
  const isWishlist =
    ["sim", "true", "1", "yes", "s"].includes(rawWishlist) ||
    WISHLIST_STATUS_ALIASES.has(normStatus);

  const status = STATUS_ALIASES[normStatus] || READING_STATUS.SHELF;

  const rawIsbn13 = cleanExcelIsbn(pickField(map, ["isbn13", "isbn_13"]));
  const rawIsbn = cleanExcelIsbn(pickField(map, ["isbn", "isbn10", "isbn_10"]));
  const isbn = rawIsbn13 || rawIsbn;

  const rawBookshelves = pickField(map, ["bookshelves", "prateleiras", "prateleira"]);
  const rawTags = pickField(map, ["tags", "etiquetas"]);
  const combinedTags = [rawTags, rawBookshelves]
    .filter(Boolean)
    .join(", ")
    .split(/[,;]+/)
    .map((t) => t.trim())
    .filter((t) => t && !WISHLIST_STATUS_ALIASES.has(t.toLowerCase()) && !STATUS_ALIASES[t.toLowerCase()]);

  const categoryName =
    pickField(map, ["categoria", "category", "genero", "genre"]) ||
    (combinedTags.length > 0 && !rawTags ? combinedTags[0] : "");

  const rawRating = pickField(map, ["avaliacao", "my_rating", "rating", "nota"]);
  const parsedRating = Number.parseFloat(String(rawRating || "").replace(",", "."));
  const rating =
    Number.isFinite(parsedRating) && parsedRating >= 1 && parsedRating <= 5
      ? Math.round(parsedRating)
      : null;

  const notesParts = [
    pickField(map, ["notas", "notes", "my_review", "resenha"]),
    pickField(map, ["private_notes"]),
  ].filter(Boolean);

  return {
    title,
    author,
    categoryName,
    shelfLocation: pickField(map, ["localizacao", "shelf_location", "estante_fisica"]),
    seriesName: pickField(map, ["serie", "series", "colecao"]),
    seriesVolume: pickField(map, ["volume_serie", "series_volume", "volume"]) || null,
    seriesTotalVolumes:
      pickField(map, ["total_volumes_serie", "series_total_volumes", "total_volumes"]) || null,
    format: normalizeFormatValue(pickField(map, ["formato", "format", "binding", "acabamento"])),
    boxCoverType: normalizeBoxCoverCsvValue(
      pickField(map, ["capa_box", "box_cover_type"]),
      pickField(map, ["formato", "format", "binding", "acabamento"])
    ),
    boxVolumes: parseBoxVolumesCsv(pickField(map, ["volumes_box", "box_volumes"])),
    publisher: pickField(map, ["editora", "publisher"]),
    price: pickField(map, ["valor", "preco", "price", "valor_pago"]) || null,
    purchasedAt: parseFlexibleDate(pickField(map, ["data_compra", "purchased_at"])),
    status,
    isWishlist,
    year:
      pickField(map, [
        "ano",
        "year",
        "year_published",
        "original_publication_year",
        "ano_publicacao",
      ]) || null,
    pages: pickField(map, ["paginas", "number_of_pages", "pages", "total_paginas"]) || null,
    currentPage: pickField(map, ["pagina_atual", "current_page"]) || null,
    rating,
    tags: combinedTags,
    isbn,
    coverUrl: pickField(map, ["capa_url", "cover_url", "capa"]),
    startedAt: parseFlexibleDate(pickField(map, ["inicio_leitura", "started_at", "date_started"])),
    finishedAt: parseFlexibleDate(
      pickField(map, ["termino_leitura", "finished_at", "date_read", "lido_em"])
    ),
    loan:
      status === READING_STATUS.LENT
        ? {
            lentTo: pickField(map, ["emprestado_para", "lent_to"]),
            lentAt: parseFlexibleDate(pickField(map, ["data_emprestimo", "lent_at"])),
            dueDate: parseFlexibleDate(pickField(map, ["previsao_devolucao", "due_date"])),
          }
        : null,
    notes: notesParts.join(" — "),
  };
}
