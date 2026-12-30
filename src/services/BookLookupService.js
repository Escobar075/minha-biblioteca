import { LOOKUP_CONFIG } from "../domain/constants.js";
import {
  isLikelyIsbn,
  isNonEmptyText,
  parsePublicationCode,
  sanitizeText,
  stripIsbn,
} from "../utils/validators.js";

/**
 * Converte ISBN-13 (iniciado em 978) para ISBN-10 com dígito verificador módulo 11.
 * @param {string} isbn13
 * @returns {string | null}
 */
export function convertIsbn13To10(isbn13) {
  const clean = stripIsbn(isbn13);
  if (clean.length !== 13 || !clean.startsWith("978")) {
    return null;
  }
  const core = clean.slice(3, 12);
  if (!/^\d{9}$/.test(core)) {
    return null;
  }
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(core[i]) * (10 - i);
  }
  const remainder = (11 - (sum % 11)) % 11;
  const check = remainder === 10 ? "X" : String(remainder);
  return `${core}${check}`;
}

/**
 * Converte ISBN-10 para ISBN-13 (prefixo 978) com dígito verificador módulo 10.
 * @param {string} isbn10
 * @returns {string | null}
 */
export function convertIsbn10To13(isbn10) {
  const clean = stripIsbn(isbn10);
  if (clean.length !== 10 || !/^\d{9}[\dX]$/.test(clean)) {
    return null;
  }
  const body = `978${clean.slice(0, 9)}`;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return `${body}${check}`;
}

function normalizeForMatch(text) {
  return sanitizeText(String(text || ""))
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseVolumeNumber(raw) {
  if (raw === null || raw === undefined) return null;
  const num = Number.parseFloat(String(raw).replace(",", "."));
  if (Number.isNaN(num) || num <= 0 || num > 999) {
    return null;
  }
  return Math.round(num * 10) / 10;
}

function cleanSeriesCandidate(raw) {
  const cleaned = sanitizeText(String(raw || ""))
    .replace(/^[\s:;\-–—•|,(\[\]]+/, "")
    .replace(/[\s:;\-–—•|,(\[\]]+$/, "")
    .replace(/^(?:s[ée]rie|cole[çc][ãa]o|saga|trilogia|duologia|series)\s*[:\-–—]\s*/i, "")
    .trim();
  return cleaned.length >= 2 ? cleaned : "";
}

/**
 * Extrai nome da série/coleção e número do volume a partir de campos oficiais
 * (ex.: Open Library `series`) ou padrões comuns em títulos e subtítulos em
 * português e inglês (Vol., Volume, Livro, Tomo, Parte, Book, #N).
 *
 * @param {{ title?: string, subtitle?: string, seriesField?: string | string[] }} input
 * @returns {{ seriesName: string, seriesVolume: number | null }}
 */
export function extractSeriesInfo({ title = "", subtitle = "", seriesField = "" } = {}) {
  let seriesName = "";
  let seriesVolume = null;

  // Camada 1: campo oficial `series` (ex.: Open Library)
  const rawSeriesList = Array.isArray(seriesField)
    ? seriesField
    : seriesField
      ? [seriesField]
      : [];

  for (const rawEntry of rawSeriesList) {
    const entry = sanitizeText(String(rawEntry || ""));
    if (!entry) continue;

    const volInField = entry.match(
      /(?:[,;:\-–—]\s*|\s+)(?:vol(?:ume)?\.?|livro|book|tomo|parte|part|v\.|#)\s*0*(\d+(?:[.,]\d+)?)/i
    );
    if (volInField) {
      const parsedVol = parseVolumeNumber(volInField[1]);
      const namePart = cleanSeriesCandidate(entry.slice(0, volInField.index));
      if (namePart) seriesName = seriesName || namePart;
      if (parsedVol !== null && seriesVolume === null) seriesVolume = parsedVol;
    } else if (!seriesName) {
      seriesName = cleanSeriesCandidate(entry);
    }
  }

  const fullTitle = sanitizeText(title);
  const cleanSub = sanitizeText(subtitle);
  const combined =
    cleanSub && !fullTitle.toLowerCase().includes(cleanSub.toLowerCase())
      ? `${fullTitle}: ${cleanSub}`
      : fullTitle;

  // Camada 2A: parênteses com série e volume — ex.: "Império de Tempestades (Trono de Vidro, Livro 5)"
  const parenMatch = combined.match(
    /\(([^()]{2,80}?)(?:[,;:\-–—]\s*|\s+)(?:vol(?:ume)?\.?|livro|book|tomo|parte|part|v\.|#)\s*0*(\d+(?:[.,]\d+)?)\s*\)/i
  );
  if (parenMatch) {
    const candidateName = cleanSeriesCandidate(parenMatch[1]);
    const parsedVol = parseVolumeNumber(parenMatch[2]);
    if (candidateName && !seriesName) seriesName = candidateName;
    if (parsedVol !== null && seriesVolume === null) seriesVolume = parsedVol;
  }

  // Camada 2B: subtítulo explícito — ex.: "Série Trono de Vidro - Vol. 5" ou "Livro 2"
  if (cleanSub && (!seriesName || seriesVolume === null)) {
    const subSeriesVol = cleanSub.match(
      /^(.{2,70}?)(?:[,;:\-–—]\s*|\s+)(?:vol(?:ume)?\.?|livro|book|tomo|parte|part|v\.|#)\s*0*(\d+(?:[.,]\d+)?)\b/i
    );
    if (subSeriesVol) {
      const candidateName = cleanSeriesCandidate(subSeriesVol[1]);
      const parsedVol = parseVolumeNumber(subSeriesVol[2]);
      if (candidateName && !seriesName) seriesName = candidateName;
      if (parsedVol !== null && seriesVolume === null) seriesVolume = parsedVol;
    } else if (seriesVolume === null) {
      const subOnlyVol = cleanSub.match(
        /^(?:vol(?:ume)?\.?|livro|book|tomo|parte|part|v\.|#)\s*0*(\d+(?:[.,]\d+)?)\b/i
      );
      if (subOnlyVol) {
        const parsedVol = parseVolumeNumber(subOnlyVol[1]);
        if (parsedVol !== null) {
          seriesVolume = parsedVol;
          if (!seriesName && fullTitle) {
            seriesName = cleanSeriesCandidate(fullTitle);
          }
        }
      }
    }
  }

  // Camada 2C: padrão direto no título — ex.: "Kaiju No. 8 - Vol. 5", "Duna: Livro 1", "Code Geass #2"
  if (!seriesName || seriesVolume === null) {
    const titleVolMatch = combined.match(
      /^(.{2,80}?)(?:\s*[:\-–—,]\s*|\s+)(?:vol(?:ume)?\.?|livro|book|tomo|parte|part|v\.|#)\s*0*(\d+(?:[.,]\d+)?)\b/i
    );
    if (titleVolMatch) {
      const candidateName = cleanSeriesCandidate(titleVolMatch[1]);
      const parsedVol = parseVolumeNumber(titleVolMatch[2]);
      if (candidateName && !seriesName) seriesName = candidateName;
      if (parsedVol !== null && seriesVolume === null) seriesVolume = parsedVol;
    }
  }

  // Camada 2D: mangás/HQs com número solto no final — ex.: "Code Geass 02" ou "Naruto - 12"
  if (!seriesName && seriesVolume === null && fullTitle) {
    const trailingNum = fullTitle.match(/^(.{3,65}?)(?:\s+|\s*[\-–—]\s*)0*(\d{1,3})$/);
    if (trailingNum) {
      const candidateName = cleanSeriesCandidate(trailingNum[1]);
      const parsedVol = parseVolumeNumber(trailingNum[2]);
      // Evita falsos positivos como "1984" ou títulos terminando em "No. 8"
      const hasLetter = /[a-zA-ZÀ-ÿ]/.test(candidateName);
      const endsWithNumberWord = /(?:\bno\.?|\bn[º°]|\bpart|\bcap\.?)$/i.test(candidateName);
      if (candidateName && hasLetter && parsedVol !== null && parsedVol <= 200 && !endsWithNumberWord) {
        seriesName = candidateName;
        seriesVolume = parsedVol;
      }
    }
  }

  return {
    seriesName,
    seriesVolume,
  };
}

/**
 * Cruza os dados retornados da busca com as coleções já cadastradas na estante do usuário
 * para padronizar o nome da série, preencher o total de volumes conhecido e sugerir
 * o próximo volume quando a API não informar a numeração.
 *
 * @param {{
 *   title?: string,
 *   seriesName?: string,
 *   seriesVolume?: number | null,
 *   existingSeries?: Array<{ name: string, totalVolumes?: number | null, books?: Array<{ seriesVolume?: number | null }> }>,
 *   seriesSuggestions?: string[]
 * }} params
 * @returns {{ seriesName: string, seriesVolume: number | null, seriesTotalVolumes: number | null, matchedExisting: boolean }}
 */

/**
 * Detecta se os metadados externos descrevem um Box / Coleção, o tipo de capa
 * dos volumes internos (capa dura, brochura ou mangá) e a quantidade de volumes.
 */
export function extractBoxInfo({
  title = "",
  subtitle = "",
  description = "",
  formatField = "",
} = {}) {
  const combined = [title, subtitle, description, formatField]
    .map((part) => sanitizeText(String(part || "")))
    .filter(Boolean)
    .join(" ");

  if (!combined) {
    return { isBox: false, format: "", boxCoverType: "", boxVolumeCount: null };
  }

  const normalized = combined
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  let coverType = "";
  if (/\b(?:capa\s+dura|hardcover|hardback|cartonado)\b/i.test(normalized)) {
    coverType = "hardcover";
  } else if (
    /\b(?:brochura|capa\s+comum|capa\s+normal|capa\s+mole|paperback|softcover)\b/i.test(
      normalized
    )
  ) {
    coverType = "paperback";
  } else if (/\b(?:manga|tankobon|quadrinhos)\b/i.test(normalized)) {
    coverType = "manga";
  }

  const hasBoxKeyword =
    /\b(?:box|caixa|estojo|coffret|boxed\s+set|box\s+set)\b/i.test(normalized);
  const countMatch = normalized.match(
    /\b(\d{1,2})\s*(?:volumes?|vols?\.?|livros?|tomos?|books?)\b/i
  );
  let volumeCount = countMatch ? Number.parseInt(countMatch[1], 10) : null;
  if (volumeCount !== null && (volumeCount < 2 || volumeCount > 50)) {
    volumeCount = null;
  }

  if (volumeCount === null && hasBoxKeyword) {
    if (/\bduologia\b/i.test(normalized)) volumeCount = 2;
    else if (/\btrilogia\b/i.test(normalized)) volumeCount = 3;
    else if (/\btetralogia\b/i.test(normalized)) volumeCount = 4;
  }

  const isBox =
    hasBoxKeyword ||
    (volumeCount !== null && /\b(?:colecao|trilogia|tetralogia|saga\s+completa)\b/i.test(normalized));

  return {
    isBox,
    format: isBox ? "box" : coverType,
    boxCoverType: isBox ? coverType : "",
    boxVolumeCount: isBox ? volumeCount : null,
  };
}

export function resolveSeriesAgainstLibrary({
  title = "",
  seriesName = "",
  seriesVolume = null,
  existingSeries = [],
  seriesSuggestions = [],
} = {}) {
  const catalog =
    Array.isArray(existingSeries) && existingSeries.length > 0
      ? existingSeries
      : (seriesSuggestions || []).map((name) => ({ name, totalVolumes: null, books: [] }));

  const normDetected = normalizeForMatch(seriesName);
  const normTitle = normalizeForMatch(title);

  let matchedEntry = null;

  if (normDetected) {
    matchedEntry =
      catalog.find((entry) => normalizeForMatch(entry.name) === normDetected) ||
      catalog.find((entry) => {
        const normEntry = normalizeForMatch(entry.name);
        return (
          normEntry.length >= 4 &&
          (normEntry.includes(normDetected) || normDetected.includes(normEntry))
        );
      }) ||
      null;
  }

  if (!matchedEntry && normTitle) {
    const sortedByLen = [...catalog].sort(
      (a, b) => normalizeForMatch(b.name).length - normalizeForMatch(a.name).length
    );
    matchedEntry =
      sortedByLen.find((entry) => {
        const normEntry = normalizeForMatch(entry.name);
        return normEntry.length >= 4 && normTitle.includes(normEntry);
      }) || null;
  }

  if (!matchedEntry) {
    return {
      seriesName: sanitizeText(seriesName),
      seriesVolume: seriesVolume ?? null,
      seriesTotalVolumes: null,
      matchedExisting: false,
    };
  }

  let resolvedVolume = seriesVolume ?? null;
  if (resolvedVolume === null && Array.isArray(matchedEntry.books) && matchedEntry.books.length > 0) {
    const maxVol = matchedEntry.books.reduce(
      (acc, b) => (b?.seriesVolume != null && b.seriesVolume > acc ? b.seriesVolume : acc),
      0
    );
    if (maxVol > 0) {
      resolvedVolume = Math.floor(maxVol) + 1;
    }
  }

  return {
    seriesName: matchedEntry.name,
    seriesVolume: resolvedVolume,
    seriesTotalVolumes: matchedEntry.totalVolumes ?? null,
    matchedExisting: true,
  };
}

/**
 * Serviço de busca externa de metadados, capas e coleção/série de livros.
 *
 * Estratégia em cascata inteligente para ISBN:
 * 1) Consulta em paralelo BrasilAPI (CBL / Mercado Editorial), Google Books e
 *    Open Library (busca + endpoint direto `/isbn/{isbn}.json`) combinando os
 *    melhores campos (título em português, autor, páginas, ano, capa e série/volume).
 * 2) Caso o primeiro passe não retorne resultado, tenta busca relaxada no Google Books
 *    (sem prefixo `isbn:`) e conversão automática entre ISBN-13 e ISBN-10.
 *
 * Recebe `fetchImpl` via construtor (DIP) para facilitar testes unitários.
 */
export class BookLookupService {
  /**
   * @param {typeof fetch} [fetchImpl]
   */
  constructor(fetchImpl = window.fetch.bind(window)) {
    this.fetch = fetchImpl;
  }

  async search(rawQuery) {
    const query = sanitizeText(rawQuery);
    if (!isNonEmptyText(query)) {
      throw new Error("Digite um ISBN ou título para buscar.");
    }

    const parsedCode = parsePublicationCode(query);
    if (parsedCode.type === "isbn") {
      const book = await this.lookupByIsbn(parsedCode.code);
      return book ? [book] : [];
    }
    if (parsedCode.type === "issn") {
      const periodical = await this.lookupByIssn(query);
      return periodical ? [periodical] : [];
    }

    const googleResults = await this.#searchGoogleBooks(query);
    if (googleResults.length > 0) {
      return googleResults;
    }

    const openLibResults = await this.#searchOpenLibrary(query);
    if (openLibResults.length > 0) {
      return openLibResults;
    }

    return this.searchManga(query);
  }

  async searchManga(rawQuery, limit = LOOKUP_CONFIG.MAX_RESULTS) {
    const jikanResults = await this.searchMangaJikan(rawQuery, limit);
    if (jikanResults.length > 0) {
      return jikanResults;
    }
    return this.searchMangaAniList(rawQuery, limit);
  }

  async searchMangaJikan(rawQuery, limit = LOOKUP_CONFIG.MAX_RESULTS) {
    const query = sanitizeText(rawQuery);
    if (!isNonEmptyText(query)) {
      throw new Error("Digite o nome do mangá ou HQ para buscar.");
    }
    if (!LOOKUP_CONFIG.JIKAN_MANGA_API) {
      return [];
    }

    const url = new URL(LOOKUP_CONFIG.JIKAN_MANGA_API);
    url.searchParams.set("q", query);
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("sfw", "true");

    const payload = await this.#fetchJsonSafe(url.toString());
    if (!payload || !Array.isArray(payload.data)) {
      return [];
    }

    return payload.data
      .map((item) => this.#mapJikanManga(item))
      .filter((entry) => Boolean(entry.title));
  }

  #mapJikanManga(item) {
    const title = sanitizeText(item?.title || item?.title_english || "");
    const authors = Array.isArray(item?.authors)
      ? item.authors
          .map((a) => {
            const raw = sanitizeText(a?.name || "");
            if (raw.includes(",")) {
              const [last, first] = raw.split(",").map((part) => part.trim());
              return first ? `${first} ${last}` : raw;
            }
            return raw;
          })
          .filter(Boolean)
      : [];

    const coverUrl =
      item?.images?.jpg?.large_image_url ||
      item?.images?.webp?.large_image_url ||
      item?.images?.jpg?.image_url ||
      "";

    const year = this.#extractYear(
      item?.published?.prop?.from?.year || item?.published?.from || ""
    );
    const totalVolumes =
      Number.isInteger(item?.volumes) && item.volumes > 0 ? item.volumes : null;
    const rawSynopsis = sanitizeText(String(item?.synopsis || ""))
      .replace(/\s*\[Written by MAL Rewrite\]/i, "")
      .trim();

    return {
      title,
      author: authors.slice(0, 2).join(", "),
      year,
      pages: null,
      isbn: "",
      coverUrl: coverUrl.replace(/^http:\/\//i, "https://"),
      isFallbackCover: false,
      seriesName: title,
      seriesVolume: null,
      seriesTotalVolumes: totalVolumes,
      format: "manga",
      notes: rawSynopsis.slice(0, 500),
      source: "Jikan (MyAnimeList)",
    };
  }

  async searchMangaAniList(rawQuery, limit = LOOKUP_CONFIG.MAX_RESULTS) {
    const query = sanitizeText(rawQuery);
    if (!isNonEmptyText(query)) {
      throw new Error("Digite o nome do mangá ou HQ para buscar.");
    }
    if (!LOOKUP_CONFIG.ANILIST_GRAPHQL_API) {
      return [];
    }

    const gql = `
      query ($search: String, $perPage: Int) {
        Page(page: 1, perPage: $perPage) {
          media(search: $search, type: MANGA, isAdult: false) {
            title { romaji english native }
            volumes
            startDate { year }
            coverImage { extraLarge large }
            description(asHtml: false)
            staff(perPage: 4) {
              edges {
                role
                node { name { full } }
              }
            }
          }
        }
      }
    `;

    const controller = new AbortController();
    const timeoutId = globalThis.setTimeout(
      () => controller.abort(),
      LOOKUP_CONFIG.REQUEST_TIMEOUT_MS
    );

    try {
      const response = await this.fetch(LOOKUP_CONFIG.ANILIST_GRAPHQL_API, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query: gql, variables: { search: query, perPage: limit } }),
        signal: controller.signal,
      });
      if (!response.ok) return [];
      const payload = await response.json();
      const mediaList = payload?.data?.Page?.media;
      if (!Array.isArray(mediaList)) return [];
      return mediaList
        .map((item) => this.#mapAniListManga(item))
        .filter((entry) => Boolean(entry.title));
    } catch {
      return [];
    } finally {
      globalThis.clearTimeout(timeoutId);
    }
  }

  #mapAniListManga(item) {
    const title = sanitizeText(
      item?.title?.english || item?.title?.romaji || item?.title?.native || ""
    );
    const staffEdges = Array.isArray(item?.staff?.edges) ? item.staff.edges : [];
    const authors = [];
    for (const edge of staffEdges) {
      const fullName = sanitizeText(edge?.node?.name?.full || "");
      if (fullName && !authors.includes(fullName)) {
        authors.push(fullName);
      }
    }

    const coverUrl = item?.coverImage?.extraLarge || item?.coverImage?.large || "";
    const year = this.#extractYear(item?.startDate?.year || "");
    const totalVolumes =
      Number.isInteger(item?.volumes) && item.volumes > 0 ? item.volumes : null;
    const rawSynopsis = sanitizeText(
      String(item?.description || "").replace(/<[^>]+>/g, " ")
    );

    return {
      title,
      author: authors.slice(0, 2).join(", "),
      year,
      pages: null,
      isbn: "",
      coverUrl: coverUrl.replace(/^http:\/\//i, "https://"),
      isFallbackCover: false,
      seriesName: title,
      seriesVolume: null,
      seriesTotalVolumes: totalVolumes,
      format: "manga",
      notes: rawSynopsis.slice(0, 500),
      source: "AniList",
    };
  }

  async lookupByIsbn(rawIsbn) {
    const cleanIsbn = stripIsbn(rawIsbn);
    if (!isLikelyIsbn(cleanIsbn)) {
      throw new Error("Informe um ISBN-10 ou ISBN-13 válido.");
    }

    // Fase 1: consulta paralela nas 3 bases (4 endpoints) com o ISBN original
    const [brasilMatch, googleStrict, openLibSearch, openLibDirect] = await Promise.all([
      this.#searchBrasilApi(cleanIsbn),
      this.#searchGoogleBooks(`isbn:${cleanIsbn}`, 1),
      this.#searchOpenLibrary(`isbn:${cleanIsbn}`, 1),
      this.#fetchOpenLibraryByIsbn(cleanIsbn),
    ]);

    const candidates = [
      brasilMatch,
      googleStrict[0] || null,
      openLibDirect,
      openLibSearch[0] || null,
    ].filter(Boolean);

    // Fase 2: fallback se nada foi encontrado na fase 1
    // (Google Books sem prefixo `isbn:` + versão convertida ISBN-13 <-> ISBN-10)
    if (candidates.length === 0) {
      const altIsbn =
        cleanIsbn.length === 13
          ? convertIsbn13To10(cleanIsbn)
          : convertIsbn10To13(cleanIsbn);

      const fallbackCalls = [this.#searchGoogleBooksRelaxed(cleanIsbn, altIsbn)];
      if (altIsbn) {
        fallbackCalls.push(
          this.#searchBrasilApi(altIsbn),
          this.#searchGoogleBooks(`isbn:${altIsbn}`, 1).then((res) => res[0] || null),
          this.#fetchOpenLibraryByIsbn(altIsbn)
        );
      }

      const fallbackResults = await Promise.all(fallbackCalls);
      for (const item of fallbackResults) {
        if (item) {
          candidates.push(item);
        }
      }
    }

    if (candidates.length === 0) {
      return null;
    }

    return this.#mergeCandidates(candidates, cleanIsbn);
  }

  async lookupByIssn(rawCode) {
    const parsed = parsePublicationCode(rawCode);
    if (parsed.type !== "issn") {
      throw new Error("Informe um ISSN ou código de barras 977 válido.");
    }

    const [googleResults, openLibResults] = await Promise.all([
      this.#searchGoogleBooks(`issn:${parsed.formatted}`, 1),
      this.#searchOpenLibrary(parsed.formatted, 1),
    ]);

    const candidates = [googleResults[0] || null, openLibResults[0] || null].filter(Boolean);
    if (candidates.length === 0) {
      return null;
    }

    const merged = this.#mergeCandidates(candidates, parsed.formatted);
    let enriched = {
      ...merged,
      isbn: parsed.formatted,
      seriesVolume: parsed.volume ?? merged.seriesVolume ?? null,
    };

    const needsEnrichment =
      !enriched.coverUrl ||
      enriched.coverUrl.includes("default=false") ||
      !enriched.seriesTotalVolumes;
    const lookupTitle = enriched.seriesName || enriched.title;
    if (needsEnrichment && lookupTitle) {
      try {
        const mangaMatches = await this.searchManga(lookupTitle, 1);
        const top = mangaMatches[0];
        if (top) {
          enriched = {
            ...enriched,
            coverUrl:
              !enriched.coverUrl || enriched.coverUrl.includes("default=false")
                ? top.coverUrl || enriched.coverUrl
                : enriched.coverUrl,
            seriesTotalVolumes: enriched.seriesTotalVolumes ?? top.seriesTotalVolumes ?? null,
            notes: enriched.notes || top.notes || "",
          };
        }
      } catch {
        // Mantém os metadados encontrados via Google Books / Open Library
      }
    }

    return enriched;
  }

  #mergeCandidates(candidates, requestedIsbn) {
    const priorityScore = (src) => {
      if (src.startsWith("BrasilAPI")) return 3;
      if (src === "Google Books") return 2;
      return 1;
    };

    const sorted = [...candidates].sort(
      (a, b) => priorityScore(b.source || "") - priorityScore(a.source || "")
    );

    const pickFirst = (getter) => {
      for (const item of sorted) {
        const val = getter(item);
        if (val !== null && val !== undefined && val !== "") {
          return val;
        }
      }
      return null;
    };

    const realCover =
      pickFirst((c) => (c.coverUrl && !c.isFallbackCover ? c.coverUrl : "")) ||
      pickFirst((c) => c.coverUrl) ||
      `${LOOKUP_CONFIG.OPEN_LIBRARY_COVER_BY_ISBN}/${requestedIsbn}-L.jpg?default=false`;

    const primarySource = sorted[0]?.source || "Busca ISBN";

    return {
      title: pickFirst((c) => c.title) || "",
      author: pickFirst((c) => c.author) || "",
      year: pickFirst((c) => c.year),
      pages: pickFirst((c) => c.pages),
      isbn: pickFirst((c) => c.isbn) || requestedIsbn,
      coverUrl: realCover,
      seriesName: pickFirst((c) => c.seriesName) || "",
      seriesVolume: pickFirst((c) => c.seriesVolume),
      format:
        candidates.some((c) => c.format === "box")
          ? "box"
          : pickFirst((c) => c.format) || "",
      boxCoverType: pickFirst((c) => c.boxCoverType) || "",
      boxVolumeCount: pickFirst((c) => c.boxVolumeCount),
      publisher: pickFirst((c) => c.publisher) || "",
      source: primarySource,
    };
  }

  async #searchBrasilApi(cleanIsbn) {
    if (!LOOKUP_CONFIG.BRASIL_API_ISBN) {
      return null;
    }
    const url = `${LOOKUP_CONFIG.BRASIL_API_ISBN}/${encodeURIComponent(cleanIsbn)}`;
    const payload = await this.#fetchJsonSafe(url);
    if (!payload || !payload.title) {
      return null;
    }

    const title = sanitizeText(payload.title);
    const subtitle = sanitizeText(payload.subtitle);
    const fullTitle =
      subtitle && !title.toLowerCase().includes(subtitle.toLowerCase())
        ? `${title}: ${subtitle}`
        : title;

    const authors = Array.isArray(payload.authors)
      ? payload.authors.map((a) => sanitizeText(String(a))).filter(Boolean)
      : [];

    const rawCover = sanitizeText(payload.cover_url || "");
    const coverUrl = rawCover ? rawCover.replace(/^http:\/\//i, "https://") : "";

    const providerLabel = sanitizeText(payload.provider || "").toUpperCase();
    const source = providerLabel ? `BrasilAPI (${providerLabel})` : "BrasilAPI (CBL)";
    const seriesInfo = extractSeriesInfo({ title, subtitle });
    const boxInfo = extractBoxInfo({
      title,
      subtitle,
      description: payload.synopsis || "",
      formatField: payload.format || "",
    });

    return {
      title: fullTitle,
      author: authors.join(", "),
      year: this.#extractYear(payload.year),
      pages:
        Number.isInteger(payload.page_count) && payload.page_count > 0
          ? payload.page_count
          : null,
      isbn: sanitizeText(payload.isbn) || cleanIsbn,
      coverUrl,
      isFallbackCover: false,
      seriesName: seriesInfo.seriesName,
      seriesVolume: seriesInfo.seriesVolume,
      format: boxInfo.format,
      boxCoverType: boxInfo.boxCoverType,
      boxVolumeCount: boxInfo.boxVolumeCount,
      publisher: sanitizeText(payload.publisher || ""),
      source,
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

  async #searchGoogleBooksRelaxed(cleanIsbn, altIsbn) {
    const matches = await this.#searchGoogleBooks(cleanIsbn, 3);
    if (matches.length === 0) {
      return null;
    }

    const targets = new Set([cleanIsbn, altIsbn].filter(Boolean));
    const exact = matches.find((m) => targets.has(stripIsbn(m.isbn)));
    return exact || matches[0];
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

  async #fetchOpenLibraryByIsbn(cleanIsbn) {
    if (!LOOKUP_CONFIG.OPEN_LIBRARY_ISBN_API) {
      return null;
    }
    const url = `${LOOKUP_CONFIG.OPEN_LIBRARY_ISBN_API}/${encodeURIComponent(cleanIsbn)}.json`;
    const payload = await this.#fetchJsonSafe(url);
    if (!payload || !payload.title) {
      return null;
    }

    const title = sanitizeText(payload.title);
    const subtitle = sanitizeText(payload.subtitle);
    const fullTitle =
      subtitle && !title.toLowerCase().includes(subtitle.toLowerCase())
        ? `${title}: ${subtitle}`
        : title;

    const isbn13 = Array.isArray(payload.isbn_13) ? payload.isbn_13[0] : "";
    const isbn10 = Array.isArray(payload.isbn_10) ? payload.isbn_10[0] : "";
    const coverId = Array.isArray(payload.covers)
      ? payload.covers.find((id) => Number.isInteger(id) && id > 0)
      : null;

    const coverUrl = coverId
      ? `${LOOKUP_CONFIG.OPEN_LIBRARY_COVER_BY_ID}/${coverId}-L.jpg`
      : "";

    const rawBy = sanitizeText(payload.by_statement || "")
      .replace(/^by\s+/i, "")
      .replace(/\.$/, "");

    const seriesInfo = extractSeriesInfo({
      title,
      subtitle,
      seriesField: payload.series,
    });
    const boxInfo = extractBoxInfo({
      title,
      subtitle,
      formatField: payload.physical_format || "",
    });

    return {
      title: fullTitle,
      author: rawBy,
      year: this.#extractYear(payload.publish_date),
      pages:
        Number.isInteger(payload.number_of_pages) && payload.number_of_pages > 0
          ? payload.number_of_pages
          : null,
      isbn: sanitizeText(isbn13 || isbn10 || cleanIsbn),
      coverUrl,
      isFallbackCover: false,
      seriesName: seriesInfo.seriesName,
      seriesVolume: seriesInfo.seriesVolume,
      format: boxInfo.format,
      boxCoverType: boxInfo.boxCoverType,
      boxVolumeCount: boxInfo.boxVolumeCount,
      publisher: Array.isArray(payload.publishers) ? sanitizeText(String(payload.publishers[0] || "")) : "",
      source: "Open Library",
    };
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
    const hasGoogleImage = Boolean(rawThumbnail);
    const coverUrl = this.#upgradeGoogleCover(rawThumbnail, isbn);

    const title = sanitizeText(info.title);
    const subtitle = sanitizeText(info.subtitle);
    const seriesInfo = extractSeriesInfo({ title, subtitle });
    const boxInfo = extractBoxInfo({
      title,
      subtitle,
      description: info.description || "",
    });

    return {
      title,
      author: Array.isArray(info.authors) ? sanitizeText(info.authors.join(", ")) : "",
      year: this.#extractYear(info.publishedDate),
      pages: Number.isInteger(info.pageCount) && info.pageCount > 0 ? info.pageCount : null,
      isbn: sanitizeText(isbn),
      coverUrl,
      isFallbackCover: !hasGoogleImage,
      seriesName: seriesInfo.seriesName,
      seriesVolume: seriesInfo.seriesVolume,
      format: boxInfo.format,
      boxCoverType: boxInfo.boxCoverType,
      boxVolumeCount: boxInfo.boxVolumeCount,
      publisher: sanitizeText(info.publisher || ""),
      source: "Google Books",
    };
  }

  #mapOpenLibraryDoc(doc) {
    const isbnList = Array.isArray(doc.isbn) ? doc.isbn : [];
    const preferredIsbn =
      isbnList.find((code) => stripIsbn(code).length === 13) || isbnList[0] || "";

    let coverUrl = "";
    let isFallbackCover = false;
    if (doc.cover_i) {
      coverUrl = `${LOOKUP_CONFIG.OPEN_LIBRARY_COVER_BY_ID}/${doc.cover_i}-M.jpg`;
    } else if (preferredIsbn) {
      coverUrl = `${LOOKUP_CONFIG.OPEN_LIBRARY_COVER_BY_ISBN}/${stripIsbn(preferredIsbn)}-M.jpg?default=false`;
      isFallbackCover = true;
    }

    const title = sanitizeText(doc.title);
    const seriesInfo = extractSeriesInfo({ title });

    return {
      title,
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
      isFallbackCover,
      seriesName: seriesInfo.seriesName,
      seriesVolume: seriesInfo.seriesVolume,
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
    const timeoutId = globalThis.setTimeout(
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
      globalThis.clearTimeout(timeoutId);
    }
  }
}
