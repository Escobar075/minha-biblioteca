/**
 * Utilitários puros de validação, sanitização, datas, tags, séries e segurança.
 * Sem efeitos colaterais e sem dependência de DOM.
 */

const HEX_COLOR_PATTERN = /^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/;
const ISBN_10_PATTERN = /^\d{9}[\dX]$/;
const ISBN_13_PATTERN = /^(978|979)\d{10}$/;
const ISSN_8_PATTERN = /^\d{7}[\dX]$/;
const EAN_977_PATTERN = /^977\d{10}$/;
const EAN_977_ADDON_PATTERN = /^(977\d{10})(\d{2}|\d{5})$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ALLOWED_IMAGE_PROTOCOLS = new Set(["http:", "https:"]);
const DANGEROUS_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_TAG_LENGTH = 32;

/**
 * Remove recursivamente chaves perigosas (__proto__, constructor, prototype)
 * para prevenir Prototype Pollution ao importar JSON/CSV ou dados remotos.
 */
export function stripDangerousKeys(value) {
  if (Array.isArray(value)) {
    return value.map((item) => stripDangerousKeys(item));
  }
  if (!value || typeof value !== "object") {
    return value;
  }

  const clean = {};
  for (const [key, val] of Object.entries(value)) {
    if (DANGEROUS_OBJECT_KEYS.has(key)) {
      continue;
    }
    clean[key] = stripDangerousKeys(val);
  }
  return clean;
}

/**
 * Verifica se o hostname aponta para rede local, loopback ou link-local (proteção anti-SSRF).
 */
function isRestrictedIpv4Tuple(a, b) {
  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

export function isRestrictedNetworkHost(hostname) {
  const host = String(hostname || "")
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");

  if (!host) {
    return true;
  }

  if (
    host === "localhost" ||
    host === "::1" ||
    host === "::" ||
    host === "0:0:0:0:0:0:0:1" ||
    host === "0:0:0:0:0:0:0:0" ||
    host === "0.0.0.0" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    return isRestrictedIpv4Tuple(Number(ipv4Match[1]), Number(ipv4Match[2]));
  }

  // IPv4 mapeado em IPv6 (decimal: ::ffff:127.0.0.1 ou hex: ::ffff:7f00:1)
  const mappedDec = host.match(/^::ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (mappedDec) {
    return isRestrictedIpv4Tuple(Number(mappedDec[1]), Number(mappedDec[2]));
  }
  const mappedHex = host.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = Number.parseInt(mappedHex[1], 16);
    const a = (hi >> 8) & 0xff;
    const b = hi & 0xff;
    return isRestrictedIpv4Tuple(a, b);
  }

  // IPv6 Unique Local (fc00::/7 -> fc.. ou fd..) e Link-Local (fe80::/10 -> fe8..feb)
  if (/^(fc|fd)[0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host)) {
    return true;
  }

  return false;
}

export function sanitizeText(value) {
  if (typeof value !== "string") {
    return "";
  }
  return value.trim();
}

export function isNonEmptyText(value) {
  return sanitizeText(value).length > 0;
}

export function isValidHexColor(color) {
  return typeof color === "string" && HEX_COLOR_PATTERN.test(color.trim());
}

export function stripIsbn(value) {
  return sanitizeText(String(value ?? ""))
    .toUpperCase()
    .replace(/[^0-9X]/g, "");
}

export function isLikelyIsbn(value) {
  const cleaned = stripIsbn(value);
  return ISBN_13_PATTERN.test(cleaned) || ISBN_10_PATTERN.test(cleaned);
}

export function computeIssnCheckDigit(sevenDigits) {
  if (!/^\d{7}$/.test(String(sevenDigits || ""))) {
    return null;
  }
  let sum = 0;
  for (let i = 0; i < 7; i += 1) {
    sum += Number(sevenDigits[i]) * (8 - i);
  }
  const rem = sum % 11;
  if (rem === 0) return "0";
  if (rem === 1) return "X";
  return String(11 - rem);
}

export function convertEan977ToIssn(rawValue) {
  const cleaned = stripIsbn(rawValue);
  if (!EAN_977_PATTERN.test(cleaned) && !EAN_977_ADDON_PATTERN.test(cleaned)) {
    return null;
  }
  const core7 = cleaned.slice(3, 10);
  const check = computeIssnCheckDigit(core7);
  return check ? `${core7.slice(0, 4)}-${core7.slice(4, 7)}${check}` : null;
}

export function formatIssn(value) {
  const converted = convertEan977ToIssn(value);
  if (converted) return converted;
  const cleaned = stripIsbn(value);
  if (ISSN_8_PATTERN.test(cleaned)) {
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 8)}`;
  }
  return sanitizeText(String(value ?? ""));
}

export function parsePublicationCode(rawValue) {
  const trimmed = sanitizeText(String(rawValue ?? ""));
  if (!trimmed) {
    return { type: null, code: "", formatted: "", rawClean: "", volume: null };
  }

  // Suporta "1519-4132 00002" ou "15194132 00002"
  const issnWithVol = trimmed.match(/^(\d{4}-?\d{3}[\dXx])\s+(\d{1,5})$/);
  if (issnWithVol) {
    const cleanIssn = stripIsbn(issnWithVol[1]);
    const parsedVol = Number.parseInt(issnWithVol[2], 10);
    const volume = Number.isInteger(parsedVol) && parsedVol > 0 && parsedVol <= 9999 ? parsedVol : null;
    return {
      type: "issn",
      code: cleanIssn,
      formatted: `${cleanIssn.slice(0, 4)}-${cleanIssn.slice(4, 8)}`,
      rawClean: cleanIssn,
      volume,
    };
  }

  const cleaned = stripIsbn(trimmed);

  // EAN-13 977 + add-on de 2 ou 5 dígitos (ex.: "9771519413001 00002" ou "977151941300100002")
  const eanAddon = cleaned.match(EAN_977_ADDON_PATTERN);
  if (eanAddon) {
    const formatted = convertEan977ToIssn(eanAddon[1]);
    const parsedVol = Number.parseInt(eanAddon[2], 10);
    const volume = Number.isInteger(parsedVol) && parsedVol > 0 && parsedVol <= 9999 ? parsedVol : null;
    return {
      type: "issn",
      code: stripIsbn(formatted),
      formatted,
      rawClean: eanAddon[1],
      volume,
    };
  }

  // EAN-13 977 sem add-on
  if (EAN_977_PATTERN.test(cleaned)) {
    const formatted = convertEan977ToIssn(cleaned);
    return {
      type: "issn",
      code: stripIsbn(formatted),
      formatted,
      rawClean: cleaned,
      volume: null,
    };
  }

  // ISSN-8 direto
  if (ISSN_8_PATTERN.test(cleaned)) {
    return {
      type: "issn",
      code: cleaned,
      formatted: `${cleaned.slice(0, 4)}-${cleaned.slice(4, 8)}`,
      rawClean: cleaned,
      volume: null,
    };
  }

  // ISBN-13 / ISBN-10
  if (ISBN_13_PATTERN.test(cleaned) || ISBN_10_PATTERN.test(cleaned)) {
    return {
      type: "isbn",
      code: cleaned,
      formatted: cleaned,
      rawClean: cleaned,
      volume: null,
    };
  }

  return { type: null, code: "", formatted: "", rawClean: cleaned, volume: null };
}

export function isLikelyIssn(value) {
  return parsePublicationCode(value).type === "issn";
}

export function isLikelyPublicationCode(value) {
  return parsePublicationCode(value).type !== null;
}

export function getIdentifierLabel(value) {
  return isLikelyIssn(value) ? "ISSN" : "ISBN";
}

export function normalizeCoverUrl(url) {
  const trimmed = sanitizeText(url);
  if (!trimmed) {
    return "";
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Informe uma URL de capa válida (começando com https://).");
  }

  if (!ALLOWED_IMAGE_PROTOCOLS.has(parsed.protocol)) {
    throw new Error("A URL da capa deve usar o protocolo HTTP ou HTTPS.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("URLs de capa não podem conter credenciais embutidas.");
  }

  if (isRestrictedNetworkHost(parsed.hostname)) {
    throw new Error("URLs de rede local ou endereços privados não são permitidos.");
  }

  if (parsed.protocol === "http:") {
    parsed.protocol = "https:";
  }

  return parsed.toString();
}

export function normalizeYear(year) {
  if (year === null || year === undefined || String(year).trim() === "") {
    return null;
  }

  const parsed = Number.parseInt(String(year), 10);
  const maxYear = new Date().getFullYear() + 1;

  if (Number.isNaN(parsed) || parsed < 1000 || parsed > maxYear) {
    throw new Error(`Informe um ano de publicação válido entre 1000 e ${maxYear}.`);
  }

  return parsed;
}

export function normalizePages(pages) {
  if (pages === null || pages === undefined || String(pages).trim() === "") {
    return null;
  }

  const parsed = Number.parseInt(String(pages), 10);
  if (Number.isNaN(parsed) || parsed <= 0) {
    throw new Error("O número de páginas deve ser um inteiro positivo.");
  }

  return parsed;
}

export function normalizeCurrentPage(currentPage, totalPages = null) {
  if (
    currentPage === null ||
    currentPage === undefined ||
    String(currentPage).trim() === ""
  ) {
    return null;
  }

  const parsed = Number.parseInt(String(currentPage), 10);
  if (Number.isNaN(parsed) || parsed < 0) {
    throw new Error("A página atual deve ser zero ou um número inteiro positivo.");
  }

  if (totalPages !== null && parsed > totalPages) {
    throw new Error(
      `A página atual (${parsed}) não pode ser maior que o total de páginas (${totalPages}).`
    );
  }

  return parsed;
}

export function normalizeRating(rating) {
  if (
    rating === null ||
    rating === undefined ||
    String(rating).trim() === "" ||
    Number(rating) === 0
  ) {
    return null;
  }

  const parsed = Number.parseInt(String(rating), 10);
  if (Number.isNaN(parsed) || parsed < 1 || parsed > 5) {
    throw new Error("A avaliação deve estar entre 1 e 5 estrelas.");
  }

  return parsed;
}

export function normalizeSeriesVolume(volume) {
  if (volume === null || volume === undefined || String(volume).trim() === "") {
    return null;
  }

  const normalizedStr = String(volume).trim().replace(",", ".");
  const parsed = Number.parseFloat(normalizedStr);
  if (Number.isNaN(parsed) || parsed <= 0 || parsed > 9999) {
    throw new Error("O número do volume da série deve ser um número positivo (ex.: 1, 2 ou 2.5).");
  }

  return Math.round(parsed * 10) / 10;
}

export function normalizeSeriesTotal(totalVolumes, currentVolume = null) {
  if (
    totalVolumes === null ||
    totalVolumes === undefined ||
    String(totalVolumes).trim() === ""
  ) {
    return null;
  }

  const parsed = Number.parseInt(String(totalVolumes), 10);
  if (Number.isNaN(parsed) || parsed <= 0 || parsed > 9999) {
    throw new Error("O total de volumes da série deve ser um número inteiro positivo.");
  }

  if (currentVolume !== null && currentVolume > parsed) {
    throw new Error(
      `O volume atual (#${currentVolume}) não pode ser maior que o total da série (${parsed}).`
    );
  }

  return parsed;
}

export function normalizeSlug(raw) {
  return sanitizeText(String(raw ?? ""))
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function normalizeTags(rawTags) {
  const rawList = Array.isArray(rawTags)
    ? rawTags
    : typeof rawTags === "string"
      ? rawTags.split(/[,;\n]+/)
      : [];

  const seen = new Set();
  const result = [];

  for (const item of rawList) {
    const cleaned = sanitizeText(String(item ?? ""))
      .replace(/^#+/, "")
      .replace(/\s+/g, " ")
      .slice(0, MAX_TAG_LENGTH)
      .trim();

    if (!cleaned) {
      continue;
    }

    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(cleaned);
  }

  return result;
}

export function normalizeAnnualGoal(goal) {
  const parsed = Number.parseInt(String(goal), 10);
  if (Number.isNaN(parsed) || parsed < 1 || parsed > 1000) {
    throw new Error("Defina uma meta anual válida entre 1 e 1000 livros.");
  }
  return parsed;
}

export function normalizeIsoDate(value, fieldLabel = "data") {
  const trimmed = sanitizeText(value);
  if (!trimmed) {
    return null;
  }

  const match = trimmed.match(ISO_DATE_PATTERN);
  if (!match) {
    throw new Error(`Informe uma ${fieldLabel} válida no formato AAAA-MM-DD.`);
  }

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const probe = new Date(Date.UTC(year, month - 1, day));

  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new Error(`A ${fieldLabel} informada não existe no calendário.`);
  }

  return trimmed;
}

export function normalizeLoan({ status, loan }) {
  if (status !== "lent") {
    return { lentTo: "", lentAt: null, dueDate: null };
  }

  const raw = loan && typeof loan === "object" ? loan : {};
  const lentTo = sanitizeText(raw.lentTo);
  const lentAt = normalizeIsoDate(raw.lentAt, "data do empréstimo");
  const dueDate = normalizeIsoDate(raw.dueDate, "previsão de devolução");

  if (lentAt && dueDate && dueDate < lentAt) {
    throw new Error(
      "A previsão de devolução não pode ser anterior à data do empréstimo."
    );
  }

  return { lentTo, lentAt, dueDate };
}

export function normalizeQuotes(quotes, totalPages = null) {
  if (!Array.isArray(quotes)) {
    return [];
  }

  const normalized = [];
  for (const item of quotes) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const text = sanitizeText(item.text);
    if (!text) {
      continue;
    }

    let page = null;
    if (
      item.page !== null &&
      item.page !== undefined &&
      String(item.page).trim() !== ""
    ) {
      const parsed = Number.parseInt(String(item.page), 10);
      if (Number.isNaN(parsed) || parsed <= 0) {
        throw new Error("A página da citação deve ser um número inteiro positivo.");
      }
      if (totalPages !== null && parsed > totalPages) {
        throw new Error(
          `A página da citação (${parsed}) excede o total de páginas do livro (${totalPages}).`
        );
      }
      page = parsed;
    }

    normalized.push({
      id: sanitizeText(item.id) || generateId("quote"),
      text,
      page,
      createdAt: sanitizeText(item.createdAt) || new Date().toISOString(),
    });
  }

  return normalized;
}

export function getTodayIsoDate(referenceDate = new Date()) {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, "0");
  const day = String(referenceDate.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isDateOverdue(isoDate, todayIso = getTodayIsoDate()) {
  if (!isoDate || !ISO_DATE_PATTERN.test(isoDate)) {
    return false;
  }
  return isoDate < todayIso;
}

export function formatDatePtBr(isoDate) {
  if (!isoDate) {
    return "";
  }
  const match = String(isoDate).match(ISO_DATE_PATTERN);
  if (!match) {
    return String(isoDate);
  }
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function generateId(prefix = "item") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${randomPart}`;
}

export function normalizeReadingHistory(history) {
  if (!Array.isArray(history)) {
    return [];
  }

  const normalized = [];
  for (const item of history) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const startedAt = normalizeIsoDate(item.startedAt, "data de início da releitura");
    const finishedAt = normalizeIsoDate(item.finishedAt, "data de término da releitura");

    if (startedAt && finishedAt && finishedAt < startedAt) {
      throw new Error(
        "A data de término da releitura não pode ser anterior à data de início."
      );
    }

    const rating = normalizeRating(item.rating);
    const notes = sanitizeText(item.notes).slice(0, 600);

    if (!startedAt && !finishedAt && !notes && rating === null) {
      continue;
    }

    normalized.push({
      id: sanitizeText(item.id) || generateId("reread"),
      startedAt,
      finishedAt,
      rating,
      notes,
      createdAt: sanitizeText(item.createdAt) || new Date().toISOString(),
    });
  }

  return normalized;
}

export function normalizePrice(value) {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }
  const cleaned = String(value)
    .replace(/R\$/gi, "")
    .replace(/\s+/g, "")
    .replace(/\.(?=\d{3}(?:\D|$))/g, "")
    .replace(",", ".");
  const parsed = Number.parseFloat(cleaned);
  if (Number.isNaN(parsed) || parsed < 0 || parsed > 1000000) {
    throw new Error("Informe um valor válido (ex.: 49,90).");
  }
  return Math.round(parsed * 100) / 100;
}

export function formatCurrencyBrl(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "R$ 0,00";
  return num.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function normalizeReadingSessions(sessions) {
  if (!Array.isArray(sessions)) {
    return [];
  }
  const normalized = [];
  for (const item of sessions) {
    if (!item || typeof item !== "object") continue;
    let date = null;
    try {
      date = normalizeIsoDate(item.date, "data da sessão");
    } catch {
      continue;
    }
    if (!date) continue;
    const pagesDelta = Number.parseInt(String(item.pagesDelta ?? 0), 10);
    if (Number.isNaN(pagesDelta) || pagesDelta <= 0) continue;

    normalized.push({
      id: sanitizeText(item.id) || generateId("sess"),
      date,
      pagesDelta,
      currentPage:
        item.currentPage !== null && item.currentPage !== undefined
          ? Number.parseInt(String(item.currentPage), 10) || null
          : null,
      createdAt: sanitizeText(item.createdAt) || new Date().toISOString(),
    });
  }
  return normalized.slice(-365);
}

export function normalizeSmartShelves(shelves) {
  if (!Array.isArray(shelves)) {
    return [];
  }
  const normalized = [];
  for (const item of shelves.slice(0, 20)) {
    if (!item || typeof item !== "object") continue;
    const name = sanitizeText(String(item.name || "")).slice(0, 50);
    if (!name) continue;
    const c = item.criteria && typeof item.criteria === "object" ? item.criteria : {};
    const parseOptInt = (v) => {
      if (v === null || v === undefined || String(v).trim() === "") return null;
      const n = Number.parseInt(String(v), 10);
      return Number.isNaN(n) || n < 0 ? null : n;
    };
    normalized.push({
      id: sanitizeText(String(item.id || "")) || generateId("smart"),
      name,
      color: isValidHexColor(item.color) ? item.color.trim() : "#6b3fa0",
      criteria: {
        status: sanitizeText(String(c.status || "all")) || "all",
        isWishlist: Boolean(c.isWishlist),
        categoryId: sanitizeText(String(c.categoryId || "")) || "",
        tag: sanitizeText(String(c.tag || "")),
        format: sanitizeText(String(c.format || "")),
        minPages: parseOptInt(c.minPages),
        maxPages: parseOptInt(c.maxPages),
        minRating: parseOptInt(c.minRating),
        search: sanitizeText(String(c.search || "")),
      },
    });
  }
  return normalized;
}

export function normalizeBoxCoverType(value) {
  const clean = sanitizeText(String(value ?? ""))
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!clean) return "";
  if (clean === "hardcover" || clean.includes("capa dura") || clean.includes("hardback")) {
    return "hardcover";
  }
  if (
    clean === "paperback" ||
    clean.includes("brochura") ||
    clean.includes("capa comum") ||
    clean.includes("capa normal") ||
    clean.includes("capa mole")
  ) {
    return "paperback";
  }
  if (clean === "manga" || clean.includes("hq") || clean.includes("quadrinho")) {
    return "manga";
  }
  return "";
}

export function normalizeBoxVolumes(rawVolumes, { isWishlist = false } = {}) {
  if (!Array.isArray(rawVolumes)) {
    return [];
  }
  const normalized = [];
  for (let i = 0; i < Math.min(rawVolumes.length, 100); i += 1) {
    const item = rawVolumes[i];
    if (typeof item === "string") {
      normalized.push({
        id: generateId("bvol"),
        number: i + 1,
        title: sanitizeText(item).slice(0, 120),
        read: false,
        finishedAt: null,
      });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const read = isWishlist ? false : Boolean(item.read);
    let finishedAt = null;
    if (read && item.finishedAt) {
      try {
        finishedAt = normalizeIsoDate(item.finishedAt, "data de conclusão do volume");
      } catch {
        finishedAt = null;
      }
    }
    normalized.push({
      id: sanitizeText(String(item.id || "")) || generateId("bvol"),
      number: normalized.length + 1,
      title: sanitizeText(String(item.title || "")).slice(0, 120),
      read,
      finishedAt,
    });
  }
  return normalized;
}
