import { SupabaseRepository } from "../repositories/SupabaseRepository.js";
import {
  generateId,
  getTodayIsoDate,
  isValidHexColor,
  normalizeIsoDate,
  sanitizeText,
  stripDangerousKeys,
} from "../utils/validators.js";

const SITE_CONFIG_STORAGE_KEY = "minha_biblioteca_site_config_v1";
const MAX_AUDIT_ENTRIES = 15;
const MAX_VISUAL_PRESETS = 12;
const MAX_SCHEDULED_EVENTS = 24;
const MAX_CUSTOM_SAMPLES = 20;
const VISUAL_PRESET_FORMAT = "minha-biblioteca-visual-preset-v1";

export const SEASONAL_THEMES = Object.freeze([
  Object.freeze({
    id: "default",
    name: "Editorial Clássico",
    icon: "📖",
    description: "Paleta editorial padrão em verde floresta e papel creme.",
    swatches: ["#2f5249", "#b85d3b", "#faf7f2"],
    suggestedBannerIcon: "📚",
    suggestedBannerText: "",
  }),
  Object.freeze({
    id: "natal",
    name: "Natal",
    icon: "🎄",
    description: "Verde pinheiro, vermelho natalino, dourado festivo e neve sutil.",
    swatches: ["#1b5e3a", "#c62828", "#d4af37"],
    suggestedBannerIcon: "🎄",
    suggestedBannerText: "Feliz Natal! Que suas festas sejam repletas de ótimas histórias.",
  }),
  Object.freeze({
    id: "halloween",
    name: "Halloween",
    icon: "🎃",
    description: "Laranja abóbora, roxo místico e atmosfera literária de mistério.",
    swatches: ["#d95d1e", "#6b3fa0", "#261c2c"],
    suggestedBannerIcon: "🎃",
    suggestedBannerText: "Especial de Halloween: explore seus livros de suspense, terror e fantasia!",
  }),
  Object.freeze({
    id: "dia-das-maes",
    name: "Dia das Mães",
    icon: "💐",
    description: "Rosa floral acolhedor, terracota suave e dourado rosé.",
    swatches: ["#b83b66", "#d97b93", "#fdf5f7"],
    suggestedBannerIcon: "💐",
    suggestedBannerText: "Feliz Dia das Mães! Celebre com livros que inspiram afeto e sabedoria.",
  }),
  Object.freeze({
    id: "dia-dos-pais",
    name: "Dia dos Pais",
    icon: "👔",
    description: "Azul marinho clássico, couro caramelo e tons sob medida.",
    swatches: ["#1e3a5f", "#a66332", "#f2f5f9"],
    suggestedBannerIcon: "👔",
    suggestedBannerText: "Feliz Dia dos Pais! Descubra leituras marcantes para compartilhar.",
  }),
  Object.freeze({
    id: "dia-do-livro",
    name: "Dia Mundial do Livro",
    icon: "🏛️",
    description: "Azul royal literário, âmbar dourado e pergaminho clássico.",
    swatches: ["#274c77", "#c98a2c", "#f9f6ef"],
    suggestedBannerIcon: "📚",
    suggestedBannerText: "Feliz Dia Mundial do Livro! Hora de atualizar suas metas e leituras.",
  }),
  Object.freeze({
    id: "ano-novo",
    name: "Ano Novo",
    icon: "✨",
    description: "Azul meia-noite e dourado champanhe para novas metas de leitura.",
    swatches: ["#1f2a44", "#c59b27", "#f7f6f2"],
    suggestedBannerIcon: "✨",
    suggestedBannerText: "Feliz Ano Novo! Defina sua nova meta anual de leitura na estante.",
  }),
  Object.freeze({
    id: "pascoa",
    name: "Páscoa",
    icon: "🐣",
    description: "Lavanda suave, verde primavera e chocolate artesanal.",
    swatches: ["#6d597a", "#588157", "#faf6fc"],
    suggestedBannerIcon: "🐣",
    suggestedBannerText: "Feliz Páscoa! Aproveite o feriado para colocar a leitura em dia.",
  }),
  Object.freeze({
    id: "outubro-rosa",
    name: "Outubro Rosa",
    icon: "🎀",
    description: "Rosa solidário vibrante com superfícies leves e acolhedoras.",
    swatches: ["#c93b76", "#e06d9b", "#fdf4f8"],
    suggestedBannerIcon: "🎀",
    suggestedBannerText: "Outubro Rosa: prevenção e cuidado em todos os capítulos da vida.",
  }),
  Object.freeze({
    id: "novembro-azul",
    name: "Novembro Azul",
    icon: "💙",
    description: "Azul cobalto e ciano sereno em apoio à saúde integral.",
    swatches: ["#1d5fa7", "#3b82c4", "#f2f7fc"],
    suggestedBannerIcon: "💙",
    suggestedBannerText: "Novembro Azul: cuidar da saúde também faz parte da nossa história.",
  }),
  Object.freeze({
    id: "festas-juninas",
    name: "Festas Juninas & Cultura",
    icon: "🎉",
    description: "Terracota festivo, amarelo solar e bandeirinhas culturais.",
    swatches: ["#c84b31", "#e09f24", "#fdf8ef"],
    suggestedBannerIcon: "🎉",
    suggestedBannerText: "Viva a cultura e a literatura brasileira! Boas leituras!",
  }),
  Object.freeze({
    id: "custom",
    name: "Personalizado",
    icon: "🎨",
    description: "Escolha livremente as cores principais e de fundo do site.",
    swatches: ["#2f5249", "#b85d3b", "#faf7f2"],
    suggestedBannerIcon: "✨",
    suggestedBannerText: "",
  }),
]);

export const ANNUAL_CALENDAR_TEMPLATE = Object.freeze([
  Object.freeze({
    title: "Dia Mundial do Livro",
    seasonalTheme: "dia-do-livro",
    startMd: "04-20",
    endMd: "04-26",
    priority: 60,
    bannerIcon: "📚",
    bannerText: "Feliz Dia Mundial do Livro! Hora de atualizar suas metas e leituras.",
  }),
  Object.freeze({
    title: "Dia das Mães",
    seasonalTheme: "dia-das-maes",
    startMd: "05-01",
    endMd: "05-12",
    priority: 70,
    bannerIcon: "💐",
    bannerText: "Feliz Dia das Mães! Celebre com livros que inspiram afeto e sabedoria.",
  }),
  Object.freeze({
    title: "Festas Juninas & Cultura",
    seasonalTheme: "festas-juninas",
    startMd: "06-12",
    endMd: "06-30",
    priority: 40,
    bannerIcon: "🎉",
    bannerText: "Viva a cultura e a literatura brasileira! Boas leituras!",
  }),
  Object.freeze({
    title: "Dia dos Pais",
    seasonalTheme: "dia-dos-pais",
    startMd: "08-01",
    endMd: "08-12",
    priority: 70,
    bannerIcon: "👔",
    bannerText: "Feliz Dia dos Pais! Descubra leituras marcantes para compartilhar.",
  }),
  Object.freeze({
    title: "Outubro Rosa",
    seasonalTheme: "outubro-rosa",
    startMd: "10-01",
    endMd: "10-24",
    priority: 30,
    bannerIcon: "🎀",
    bannerText: "Outubro Rosa: prevenção e cuidado em todos os capítulos da vida.",
  }),
  Object.freeze({
    title: "Halloween",
    seasonalTheme: "halloween",
    startMd: "10-25",
    endMd: "11-01",
    priority: 80,
    bannerIcon: "🎃",
    bannerText: "Especial de Halloween: explore seus livros de suspense, terror e fantasia!",
  }),
  Object.freeze({
    title: "Novembro Azul",
    seasonalTheme: "novembro-azul",
    startMd: "11-02",
    endMd: "11-30",
    priority: 30,
    bannerIcon: "💙",
    bannerText: "Novembro Azul: cuidar da saúde também faz parte da nossa história.",
  }),
  Object.freeze({
    title: "Natal",
    seasonalTheme: "natal",
    startMd: "12-15",
    endMd: "12-26",
    priority: 90,
    bannerIcon: "🎄",
    bannerText: "Feliz Natal! Que suas festas sejam repletas de ótimas histórias.",
  }),
  Object.freeze({
    title: "Ano Novo",
    seasonalTheme: "ano-novo",
    startMd: "12-27",
    endMd: "01-05",
    priority: 85,
    bannerIcon: "✨",
    bannerText: "Feliz Ano Novo! Defina sua nova meta anual de leitura na estante.",
  }),
]);

const VALID_THEME_IDS = new Set(SEASONAL_THEMES.map((t) => t.id));
const THEME_NAMES_BY_ID = new Map(SEASONAL_THEMES.map((t) => [t.id, t.name]));

export const DEFAULT_SITE_CONFIG = Object.freeze({
  seasonalTheme: "default",
  scheduledEvents: Object.freeze([]),
  decorationsEnabled: true,
  customColors: Object.freeze({
    accentPrimary: "#2f5249",
    accentWarm: "#b85d3b",
    bgPage: "#faf7f2",
    bgSidebar: "#f3ede3",
  }),
  bannerEnabled: false,
  bannerIcon: "🎄",
  bannerText: "",
  bannerLink: "",
  bannerExpiresAt: "",
  brandTitle: "Minha Biblioteca",
  brandSubtitle: "Acervo Pessoal",
  brandMark: "MB",
  defaultColorScheme: "auto", // "auto" | "light" | "dark"
  defaultAnnualGoal: 12,
  allowSignups: true,
  showSampleButton: true,
  customSampleBooks: Object.freeze([]),
  maintenanceNotice: "",
  savedVisualPresets: Object.freeze([]),
  auditLog: Object.freeze([]),
  updatedAt: null,
});

/**
 * Avalia um único item de agendamento sazonal em relação a `todayIso` (AAAA-MM-DD).
 */
export function evaluateSingleScheduledEvent(event, todayIso = getTodayIsoDate()) {
  if (!event || event.enabled === false) {
    return { isActiveNow: false, status: "paused" };
  }

  const start = String(event.startDate || "").trim();
  const end = String(event.endDate || "").trim();
  if (!start || !end) {
    return { isActiveNow: false, status: "incomplete" };
  }

  if (event.repeatYearly) {
    const todayMd = todayIso.slice(5, 10);
    const startMd = start.slice(5, 10);
    const endMd = end.slice(5, 10);

    if (startMd <= endMd) {
      const active = todayMd >= startMd && todayMd <= endMd;
      return {
        isActiveNow: active,
        status: active ? "active" : todayMd < startMd ? "upcoming" : "ended",
      };
    }

    // Período que cruza virada de ano (ex.: 12-27 até 01-05)
    const active = todayMd >= startMd || todayMd <= endMd;
    return {
      isActiveNow: active,
      status: active ? "active" : "upcoming",
    };
  }

  if (todayIso < start) {
    return { isActiveNow: false, status: "upcoming" };
  }
  if (todayIso > end) {
    return { isActiveNow: false, status: "ended" };
  }
  return { isActiveNow: true, status: "active" };
}

/**
 * Avalia toda a fila de agendamentos sazonais (`scheduledEvents`) por prioridade.
 * - Se houver 1 ou mais eventos ativos na data atual, vence o de maior `priority`.
 * - Caso contrário, aplica o tema base (`config.seasonalTheme`) e a faixa base.
 */
export function evaluateThemeSchedule(config, todayIso = getTodayIsoDate()) {
  const events = Array.isArray(config?.scheduledEvents) ? config.scheduledEvents : [];
  const activeMatches = [];

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    const check = evaluateSingleScheduledEvent(ev, todayIso);
    if (check.isActiveNow) {
      activeMatches.push({ event: ev, index: i });
    }
  }

  if (activeMatches.length > 0) {
    activeMatches.sort((a, b) => {
      const pDiff = Number(b.event.priority || 0) - Number(a.event.priority || 0);
      if (pDiff !== 0) return pDiff;
      return a.index - b.index;
    });

    const winner = activeMatches[0].event;
    return {
      isScheduled: true,
      status: "active",
      isActiveNow: true,
      activeEvent: winner,
      competingCount: activeMatches.length,
      effectiveTheme: winner.seasonalTheme || "default",
      effectiveCustomColors: winner.customColors || config?.customColors || DEFAULT_SITE_CONFIG.customColors,
      effectiveBannerEnabled: Boolean(winner.bannerEnabled && sanitizeText(winner.bannerText)),
      effectiveBannerIcon: winner.bannerIcon || "✨",
      effectiveBannerText: winner.bannerText || "",
      effectiveBannerLink: winner.bannerLink || "",
    };
  }

  return {
    isScheduled: events.some((e) => e && e.enabled !== false),
    status: events.some((e) => e && e.enabled !== false) ? "standby" : "disabled",
    isActiveNow: false,
    activeEvent: null,
    competingCount: 0,
    effectiveTheme: config?.seasonalTheme || "default",
    effectiveCustomColors: config?.customColors || DEFAULT_SITE_CONFIG.customColors,
    effectiveBannerEnabled:
      Boolean(config?.bannerEnabled) &&
      (!config?.bannerExpiresAt || todayIso <= String(config.bannerExpiresAt).slice(0, 10)),
    effectiveBannerIcon: config?.bannerIcon || "✨",
    effectiveBannerText: config?.bannerText || "",
    effectiveBannerLink: config?.bannerLink || "",
  };
}

/**
 * Gerencia a configuração visual e funcional global do site (aplicada a TODOS os visitantes),
 * incluindo fila de agendamentos sazonais por prioridade, presets visuais e Audit Log.
 */
export class SiteConfigService {
  constructor({ authService = null, fetchImpl = typeof window !== "undefined" ? window.fetch.bind(window) : null, storage = null, storageEngine = null } = {}) {
    this.auth = authService;
    this.fetch = fetchImpl;
    this.storage = storageEngine || storage || (typeof window !== "undefined" ? window.localStorage : null);
    this.config = this.#loadFromCache();
    this.previewOverride = null;
    this.listeners = new Set();
  }

  getDefaultConfig() {
    return this.#cloneConfig(DEFAULT_SITE_CONFIG);
  }

  getConfig() {
    return this.#cloneConfig(this.previewOverride || this.config);
  }

  getPublishedConfig() {
    return this.#cloneConfig(this.config);
  }

  isPreviewing() {
    return Boolean(this.previewOverride);
  }

  getThemeCatalog() {
    return SEASONAL_THEMES;
  }

  getScheduleStatus(targetConfig = this.getConfig(), todayRef = getTodayIsoDate()) {
    const iso = todayRef instanceof Date ? getTodayIsoDate(todayRef) : todayRef;
    return evaluateThemeSchedule(targetConfig, iso);
  }

  evaluateEventStatus(event, todayIso = getTodayIsoDate()) {
    return evaluateSingleScheduledEvent(event, todayIso);
  }

  onChange(listener) {
    this.listeners.add(listener);
    listener(this.getConfig());
    return () => this.listeners.delete(listener);
  }

  applyToDocument(targetConfig = this.getConfig(), { forcePreviewTheme = false } = {}) {
    if (typeof document === "undefined") {
      return;
    }

    const root = document.documentElement;
    const schedule = evaluateThemeSchedule(targetConfig);

    const chosenTheme = forcePreviewTheme ? targetConfig.seasonalTheme : schedule.effectiveTheme;
    const chosenColors = forcePreviewTheme
      ? targetConfig.customColors
      : schedule.effectiveCustomColors;
    const chosenBannerEnabled = forcePreviewTheme
      ? Boolean(targetConfig.bannerEnabled)
      : schedule.effectiveBannerEnabled;
    const chosenBannerIcon = forcePreviewTheme
      ? targetConfig.bannerIcon
      : schedule.effectiveBannerIcon;
    const chosenBannerText = forcePreviewTheme
      ? targetConfig.bannerText
      : schedule.effectiveBannerText;
    const chosenBannerLink = forcePreviewTheme
      ? targetConfig.bannerLink
      : schedule.effectiveBannerLink;

    const themeId = VALID_THEME_IDS.has(chosenTheme) ? chosenTheme : "default";

    if (themeId === "default") {
      delete root.dataset.seasonal;
    } else {
      root.dataset.seasonal = themeId;
    }

    root.dataset.decorations = targetConfig.decorationsEnabled ? "on" : "off";

    const customVars = [
      "--custom-accent-primary",
      "--custom-accent-warm",
      "--custom-bg-page",
      "--custom-bg-sidebar",
    ];
    if (themeId === "custom" && chosenColors) {
      const c = chosenColors;
      if (isValidHexColor(c.accentPrimary)) {
        root.style.setProperty("--custom-accent-primary", c.accentPrimary);
      }
      if (isValidHexColor(c.accentWarm)) {
        root.style.setProperty("--custom-accent-warm", c.accentWarm);
      }
      if (isValidHexColor(c.bgPage)) {
        root.style.setProperty("--custom-bg-page", c.bgPage);
      }
      if (isValidHexColor(c.bgSidebar)) {
        root.style.setProperty("--custom-bg-sidebar", c.bgSidebar);
      }
    } else {
      for (const prop of customVars) {
        root.style.removeProperty(prop);
      }
    }

    const brandTitleEl = document.getElementById("brand-title-text");
    const brandSubEl = document.getElementById("brand-subtitle-text");
    const brandMarkEl = document.getElementById("brand-mark-text");
    if (brandTitleEl) {
      brandTitleEl.textContent = targetConfig.brandTitle || DEFAULT_SITE_CONFIG.brandTitle;
    }
    if (brandSubEl) {
      brandSubEl.textContent = targetConfig.brandSubtitle || DEFAULT_SITE_CONFIG.brandSubtitle;
    }
    if (brandMarkEl) {
      brandMarkEl.textContent = (targetConfig.brandMark || DEFAULT_SITE_CONFIG.brandMark)
        .slice(0, 3)
        .toUpperCase();
    }

    this.#renderGlobalBanner({
      ...targetConfig,
      bannerEnabled: chosenBannerEnabled,
      bannerIcon: chosenBannerIcon,
      bannerText: chosenBannerText,
      bannerLink: chosenBannerLink,
    });
  }

  previewConfig(partialOrFull, { forcePreviewTheme = true } = {}) {
    this.previewOverride = this.#normalizeConfig({
      ...this.getConfig(),
      ...partialOrFull,
    });
    this.applyToDocument(this.previewOverride, { forcePreviewTheme });
    this.#notify();
    return this.getConfig();
  }

  clearPreview() {
    this.previewOverride = null;
    this.applyToDocument(this.config);
    this.#notify();
    return this.getConfig();
  }

  /* ------------------------------------------------------------------------
     Fila de Agendamentos Sazonais (CRUD + Prioridade + Calendário Anual)
     ------------------------------------------------------------------------ */

  buildScheduledEventItem(rawEvent) {
    const themeId = VALID_THEME_IDS.has(rawEvent?.seasonalTheme)
      ? rawEvent.seasonalTheme
      : "default";
    const themeMeta = SEASONAL_THEMES.find((t) => t.id === themeId);

    const startDate = normalizeIsoDate(rawEvent?.startDate, "data de início do agendamento");
    const endDate = normalizeIsoDate(rawEvent?.endDate, "data de término do agendamento");
    const repeatYearly = Boolean(rawEvent?.repeatYearly);

    if (!startDate || !endDate) {
      throw new Error("Informe a data de início e a data de término do evento.");
    }
    if (!repeatYearly && endDate < startDate) {
      throw new Error("A data de término não pode ser anterior à data de início.");
    }

    const parsedPriority = Number.parseInt(String(rawEvent?.priority ?? 50), 10);
    const priority = Number.isNaN(parsedPriority)
      ? 50
      : Math.min(100, Math.max(1, parsedPriority));

    const title =
      sanitizeText(String(rawEvent?.title || "")).slice(0, 60) ||
      themeMeta?.name ||
      "Evento Sazonal";

    const bannerText = sanitizeText(String(rawEvent?.bannerText ?? "")).slice(0, 180);
    const bannerIcon =
      sanitizeText(String(rawEvent?.bannerIcon || themeMeta?.suggestedBannerIcon || "✨")).slice(
        0,
        8
      ) || "✨";
    const safeLink = sanitizeText(String(rawEvent?.bannerLink || ""));
    const bannerLink = /^https:\/\//i.test(safeLink) ? safeLink.slice(0, 300) : "";

    const rawColors =
      rawEvent?.customColors && typeof rawEvent.customColors === "object"
        ? rawEvent.customColors
        : this.getConfig().customColors;

    return {
      id: sanitizeText(String(rawEvent?.id || "")) || generateId("sched"),
      title,
      seasonalTheme: themeId,
      startDate,
      endDate,
      repeatYearly,
      priority,
      enabled: rawEvent?.enabled === undefined ? true : Boolean(rawEvent.enabled),
      bannerEnabled: Boolean(bannerText),
      bannerIcon,
      bannerText,
      bannerLink,
      customColors: {
        accentPrimary: isValidHexColor(rawColors.accentPrimary)
          ? rawColors.accentPrimary
          : DEFAULT_SITE_CONFIG.customColors.accentPrimary,
        accentWarm: isValidHexColor(rawColors.accentWarm)
          ? rawColors.accentWarm
          : DEFAULT_SITE_CONFIG.customColors.accentWarm,
        bgPage: isValidHexColor(rawColors.bgPage)
          ? rawColors.bgPage
          : DEFAULT_SITE_CONFIG.customColors.bgPage,
        bgSidebar: isValidHexColor(rawColors.bgSidebar)
          ? rawColors.bgSidebar
          : DEFAULT_SITE_CONFIG.customColors.bgSidebar,
      },
    };
  }

  buildAnnualCalendarEvents(referenceYear = new Date().getFullYear(), existingEvents = []) {
    const existingThemes = new Set(
      (Array.isArray(existingEvents) ? existingEvents : []).map(
        (ev) => `${ev.seasonalTheme}::${String(ev.startDate || "").slice(5, 10)}`
      )
    );

    const created = [];
    for (const item of ANNUAL_CALENDAR_TEMPLATE) {
      const startDate = `${referenceYear}-${item.startMd}`;
      const endYear = item.endMd < item.startMd ? referenceYear + 1 : referenceYear;
      const endDate = `${endYear}-${item.endMd}`;
      const key = `${item.seasonalTheme}::${item.startMd}`;

      if (existingThemes.has(key)) {
        continue;
      }

      created.push(
        this.buildScheduledEventItem({
          title: item.title,
          seasonalTheme: item.seasonalTheme,
          startDate,
          endDate,
          repeatYearly: true,
          priority: item.priority,
          enabled: true,
          bannerIcon: item.bannerIcon,
          bannerText: item.bannerText,
        })
      );
    }

    return created;
  }

  /* ------------------------------------------------------------------------
     Presets Visuais (Salvar na lista, aplicar, excluir e exportar/importar JSON)
     ------------------------------------------------------------------------ */

  extractVisualOnly(sourceConfig = this.getConfig()) {
    const norm = this.#normalizeConfig(sourceConfig);
    return {
      seasonalTheme: norm.seasonalTheme,
      customColors: { ...norm.customColors },
      bannerEnabled: norm.bannerEnabled,
      bannerIcon: norm.bannerIcon,
      bannerText: norm.bannerText,
      bannerLink: norm.bannerLink,
    };
  }

  exportVisualPresetJson(name = "", sourceConfig = this.getConfig()) {
    const cleanName = sanitizeText(String(name || "")).slice(0, 50) || "Preset Visual";
    const visual = this.extractVisualOnly(sourceConfig);
    return JSON.stringify(
      {
        format: VISUAL_PRESET_FORMAT,
        name: cleanName,
        exportedAt: new Date().toISOString(),
        visual,
      },
      null,
      2
    );
  }

  parseVisualPresetJson(rawJson) {
    let parsed;
    try {
      parsed = stripDangerousKeys(JSON.parse(rawJson));
    } catch {
      throw new Error("O arquivo selecionado não contém um JSON válido.");
    }

    const visualSource =
      parsed && typeof parsed === "object" && parsed.visual && typeof parsed.visual === "object"
        ? parsed.visual
        : parsed;

    if (!visualSource || typeof visualSource !== "object") {
      throw new Error("Estrutura de preset visual inválida.");
    }

    const normalized = this.#normalizeConfig({
      seasonalTheme: visualSource.seasonalTheme,
      customColors: visualSource.customColors,
      bannerEnabled: visualSource.bannerEnabled,
      bannerIcon: visualSource.bannerIcon,
      bannerText: visualSource.bannerText,
      bannerLink: visualSource.bannerLink,
    });

    return {
      name: sanitizeText(String(parsed?.name || "")).slice(0, 50) || "Preset Importado",
      visual: this.extractVisualOnly(normalized),
    };
  }

  async saveNamedVisualPreset(name, sourceConfig = this.getConfig()) {
    const cleanName = sanitizeText(String(name || "")).slice(0, 50);
    if (!cleanName) {
      throw new Error("Informe um nome para salvar o preset visual.");
    }

    const visual = this.extractVisualOnly(sourceConfig);
    const existing = Array.isArray(this.config.savedVisualPresets)
      ? [...this.config.savedVisualPresets]
      : [];

    const presetEntry = {
      id: generateId("preset"),
      name: cleanName,
      savedAt: new Date().toISOString(),
      visual,
    };

    const filtered = existing.filter(
      (item) => item.name.toLowerCase() !== cleanName.toLowerCase()
    );
    const nextPresets = [presetEntry, ...filtered].slice(0, MAX_VISUAL_PRESETS);

    await this.publishGlobalConfig(
      {
        ...this.getConfig(),
        savedVisualPresets: nextPresets,
      },
      { customSummary: `Preset visual salvo: "${cleanName}"` }
    );

    return presetEntry;
  }

  async deleteNamedVisualPreset(presetId) {
    const existing = Array.isArray(this.config.savedVisualPresets)
      ? this.config.savedVisualPresets
      : [];
    const target = existing.find((item) => item.id === presetId);
    const nextPresets = existing.filter((item) => item.id !== presetId);

    await this.publishGlobalConfig(
      {
        ...this.getConfig(),
        savedVisualPresets: nextPresets,
      },
      { customSummary: target ? `Preset visual removido: "${target.name}"` : "Preset visual removido" }
    );
  }

  /* ------------------------------------------------------------------------
     Sincronização Remota, Publicação com Audit Log e Reversão em 1 Clique
     ------------------------------------------------------------------------ */

  async loadFromRemote() {
    const authCfg = this.auth.getConfig();
    if (!authCfg.projectUrl || !authCfg.anonKey) {
      this.applyToDocument(this.config);
      return this.getConfig();
    }

    try {
      const repo = new SupabaseRepository(
        {
          projectUrl: authCfg.projectUrl,
          anonKey: authCfg.anonKey,
          authService: this.auth,
        },
        this.fetch
      );
      const remoteRaw = await repo.fetchGlobalSiteSettings();
      if (remoteRaw && typeof remoteRaw === "object") {
        this.config = this.#normalizeConfig(remoteRaw);
        this.#saveToCache(this.config);
        if (!this.previewOverride) {
          this.applyToDocument(this.config);
        }
        this.#notify();
      }
    } catch {
      // Mantém configuração em cache offline
    }

    return this.getConfig();
  }

  async publishGlobalConfig(nextRawConfig, { customSummary = "" } = {}) {
    await this.auth.verifyAdminSession();

    const authCfg = this.auth.getConfig();
    if (!authCfg.projectUrl || !authCfg.anonKey) {
      throw new Error("Configure a URL e a anon key do Supabase antes de publicar.");
    }

    const previousPublished = this.getPublishedConfig();
    const authorEmail = this.auth.getUser()?.email || "admin";
    const nowIso = new Date().toISOString();

    const candidate = this.#normalizeConfig({
      ...previousPublished,
      ...nextRawConfig,
      savedVisualPresets:
        nextRawConfig.savedVisualPresets !== undefined
          ? nextRawConfig.savedVisualPresets
          : previousPublished.savedVisualPresets,
      auditLog: previousPublished.auditLog,
      updatedAt: nowIso,
    });

    const summary =
      sanitizeText(customSummary) || this.#buildChangeSummary(previousPublished, candidate);

    const auditEntry = {
      id: generateId("audit"),
      at: nowIso,
      author: authorEmail,
      summary,
      snapshot: this.#buildAuditSnapshot(candidate),
    };

    const nextAuditLog = [auditEntry, ...(previousPublished.auditLog || [])].slice(
      0,
      MAX_AUDIT_ENTRIES
    );

    const finalConfig = this.#normalizeConfig({
      ...candidate,
      auditLog: nextAuditLog,
    });

    const repo = new SupabaseRepository(
      {
        projectUrl: authCfg.projectUrl,
        anonKey: authCfg.anonKey,
        authService: this.auth,
      },
      this.fetch
    );

    await repo.saveGlobalSiteSettings(finalConfig);
    this.config = finalConfig;
    this.previewOverride = null;
    this.#saveToCache(this.config);
    this.applyToDocument(this.config);
    this.#notify();
    return this.getConfig();
  }

  async revertToAuditEntry(auditId) {
    const entries = Array.isArray(this.config.auditLog) ? this.config.auditLog : [];
    const target = entries.find((entry) => entry.id === auditId);
    if (!target || !target.snapshot) {
      throw new Error("Registro de histórico não encontrado para restauração.");
    }

    const whenLabel = new Date(target.at).toLocaleString("pt-BR");
    return this.publishGlobalConfig(
      {
        ...this.config,
        ...target.snapshot,
        savedVisualPresets: this.config.savedVisualPresets,
      },
      { customSummary: `Configuração revertida para versão de ${whenLabel}` }
    );
  }

  #buildAuditSnapshot(cfg) {
    return {
      seasonalTheme: cfg.seasonalTheme,
      scheduledEvents: Array.isArray(cfg.scheduledEvents)
        ? cfg.scheduledEvents.map((e) => ({ ...e, customColors: { ...e.customColors } }))
        : [],
      decorationsEnabled: cfg.decorationsEnabled,
      customColors: { ...cfg.customColors },
      bannerEnabled: cfg.bannerEnabled,
      bannerIcon: cfg.bannerIcon,
      bannerText: cfg.bannerText,
      bannerLink: cfg.bannerLink,
      brandTitle: cfg.brandTitle,
      brandSubtitle: cfg.brandSubtitle,
      brandMark: cfg.brandMark,
      defaultColorScheme: cfg.defaultColorScheme,
      defaultAnnualGoal: cfg.defaultAnnualGoal,
      allowSignups: cfg.allowSignups,
      showSampleButton: cfg.showSampleButton,
      customSampleBooks: Array.isArray(cfg.customSampleBooks) ? cfg.customSampleBooks.map((b) => ({ ...b })) : [],
      maintenanceNotice: cfg.maintenanceNotice,
    };
  }

  #buildChangeSummary(prev, next) {
    const changes = [];

    if (prev.seasonalTheme !== next.seasonalTheme) {
      const themeLabel = THEME_NAMES_BY_ID.get(next.seasonalTheme) || next.seasonalTheme;
      changes.push(`Tema base alterado para ${themeLabel}`);
    } else if (
      next.seasonalTheme === "custom" &&
      JSON.stringify(prev.customColors) !== JSON.stringify(next.customColors)
    ) {
      changes.push("Cores personalizadas atualizadas");
    }

    if (JSON.stringify(prev.scheduledEvents) !== JSON.stringify(next.scheduledEvents)) {
      const count = next.scheduledEvents.length;
      changes.push(
        count > 0
          ? `Fila de agendamentos atualizada (${count} ${count === 1 ? "evento" : "eventos"})`
          : "Fila de agendamentos limpa"
      );
    }

    if (prev.bannerEnabled !== next.bannerEnabled) {
      changes.push(
        next.bannerEnabled ? "Faixa comemorativa ativada" : "Faixa comemorativa desativada"
      );
    } else if (next.bannerEnabled && prev.bannerText !== next.bannerText) {
      changes.push("Mensagem da faixa comemorativa atualizada");
    }

    if (
      prev.brandTitle !== next.brandTitle ||
      prev.brandSubtitle !== next.brandSubtitle ||
      prev.brandMark !== next.brandMark
    ) {
      changes.push(`Marca atualizada (${next.brandTitle})`);
    }

    if (prev.allowSignups !== next.allowSignups) {
      changes.push(next.allowSignups ? "Cadastros abertos" : "Cadastros fechados");
    }

    if (prev.defaultColorScheme !== next.defaultColorScheme) {
      changes.push(`Cor padrão: ${next.defaultColorScheme}`);
    }

    if (prev.defaultAnnualGoal !== next.defaultAnnualGoal) {
      changes.push(`Meta anual sugerida: ${next.defaultAnnualGoal}`);
    }

    if (prev.showSampleButton !== next.showSampleButton) {
      changes.push(
        next.showSampleButton ? "Botão de exemplos ativado" : "Botão de exemplos ocultado"
      );
    }

    if (JSON.stringify(prev.customSampleBooks) !== JSON.stringify(next.customSampleBooks)) {
      changes.push(
        next.customSampleBooks.length > 0
          ? `Curadoria de exemplos atualizada (${next.customSampleBooks.length} livros)`
          : "Curadoria de exemplos restaurada ao padrão"
      );
    }

    if (prev.maintenanceNotice !== next.maintenanceNotice) {
      changes.push(
        next.maintenanceNotice ? "Aviso global publicado" : "Aviso global removido"
      );
    }

    if (changes.length === 0) {
      return "Configurações globais republicadas";
    }

    return changes.join(" • ").slice(0, 220);
  }

  #renderGlobalBanner(cfg) {
    const bannerEl = document.getElementById("seasonal-global-banner");
    if (!bannerEl) {
      return;
    }

    const hasSeasonalText = Boolean(cfg.bannerEnabled && sanitizeText(cfg.bannerText));
    const hasMaintenanceText = Boolean(sanitizeText(cfg.maintenanceNotice));

    if (!hasSeasonalText && !hasMaintenanceText) {
      bannerEl.hidden = true;
      bannerEl.replaceChildren();
      return;
    }

    bannerEl.hidden = false;
    bannerEl.replaceChildren();
    bannerEl.className = `seasonal-banner${
      hasMaintenanceText && !hasSeasonalText ? " seasonal-banner--notice" : ""
    }`;

    const contentWrap = document.createElement("div");
    contentWrap.className = "seasonal-banner__content";

    if (hasSeasonalText) {
      const iconSpan = document.createElement("span");
      iconSpan.className = "seasonal-banner__icon";
      iconSpan.setAttribute("aria-hidden", "true");
      iconSpan.textContent = cfg.bannerIcon || "✨";

      const textSpan = document.createElement("span");
      textSpan.className = "seasonal-banner__text";
      textSpan.textContent = sanitizeText(cfg.bannerText);

      contentWrap.append(iconSpan, textSpan);

      if (cfg.bannerLink && /^https?:\/\//i.test(cfg.bannerLink)) {
        const linkEl = document.createElement("a");
        linkEl.href = cfg.bannerLink;
        linkEl.target = "_blank";
        linkEl.rel = "noopener noreferrer";
        linkEl.className = "seasonal-banner__link";
        linkEl.textContent = "Saiba mais →";
        contentWrap.appendChild(linkEl);
      }
    }

    if (hasMaintenanceText) {
      const noticeSpan = document.createElement("span");
      noticeSpan.className = "seasonal-banner__notice";
      noticeSpan.textContent = sanitizeText(cfg.maintenanceNotice);
      contentWrap.appendChild(noticeSpan);
    }

    bannerEl.appendChild(contentWrap);
  }

  #normalizeScheduledEvents(raw) {
    let rawList = Array.isArray(raw.scheduledEvents) ? [...raw.scheduledEvents] : [];

    // Retrocompatibilidade: migra agendamento único antigo (scheduleEnabled/scheduleStart/scheduleEnd)
    if (
      rawList.length === 0 &&
      raw.scheduleEnabled &&
      raw.scheduleStart &&
      raw.scheduleEnd
    ) {
      const themeLabel = THEME_NAMES_BY_ID.get(raw.seasonalTheme) || "Evento Sazonal";
      rawList.push({
        id: generateId("sched"),
        title: themeLabel,
        seasonalTheme: raw.seasonalTheme || "default",
        startDate: raw.scheduleStart,
        endDate: raw.scheduleEnd,
        repeatYearly: Boolean(raw.scheduleRepeatYearly),
        priority: 50,
        enabled: true,
        bannerEnabled: Boolean(raw.bannerEnabled),
        bannerIcon: raw.bannerIcon || "✨",
        bannerText: raw.bannerText || "",
        bannerLink: raw.bannerLink || "",
        customColors: raw.customColors,
      });
    }

    const normalized = [];
    for (const item of rawList.slice(0, MAX_SCHEDULED_EVENTS)) {
      if (!item || typeof item !== "object") continue;
      try {
        normalized.push(this.buildScheduledEventItem(item));
      } catch {
        // Ignora item corrompido
      }
    }

    return normalized.sort((a, b) => {
      const pDiff = Number(b.priority || 0) - Number(a.priority || 0);
      if (pDiff !== 0) return pDiff;
      return String(a.startDate).localeCompare(String(b.startDate));
    });
  }

  #normalizeConfig(raw) {
    const clean = stripDangerousKeys(raw && typeof raw === "object" ? raw : {});
    const themeId = VALID_THEME_IDS.has(clean.seasonalTheme)
      ? clean.seasonalTheme
      : DEFAULT_SITE_CONFIG.seasonalTheme;

    const scheduledEvents = this.#normalizeScheduledEvents(clean);

    const rawCustom =
      clean.customColors && typeof clean.customColors === "object" ? clean.customColors : {};
    const customColors = {
      accentPrimary: isValidHexColor(rawCustom.accentPrimary)
        ? rawCustom.accentPrimary
        : DEFAULT_SITE_CONFIG.customColors.accentPrimary,
      accentWarm: isValidHexColor(rawCustom.accentWarm)
        ? rawCustom.accentWarm
        : DEFAULT_SITE_CONFIG.customColors.accentWarm,
      bgPage: isValidHexColor(rawCustom.bgPage)
        ? rawCustom.bgPage
        : DEFAULT_SITE_CONFIG.customColors.bgPage,
      bgSidebar: isValidHexColor(rawCustom.bgSidebar)
        ? rawCustom.bgSidebar
        : DEFAULT_SITE_CONFIG.customColors.bgSidebar,
    };

    const scheme = ["auto", "light", "dark"].includes(clean.defaultColorScheme)
      ? clean.defaultColorScheme
      : "auto";

    const parsedGoal = Number.parseInt(String(clean.defaultAnnualGoal ?? 12), 10);
    const defaultAnnualGoal =
      Number.isInteger(parsedGoal) && parsedGoal >= 1 && parsedGoal <= 1000 ? parsedGoal : 12;

    const safeLink = sanitizeText(String(clean.bannerLink || ""));
    const validLink = /^https:\/\//i.test(safeLink) ? safeLink.slice(0, 300) : "";

    const normalizedPresets = Array.isArray(clean.savedVisualPresets)
      ? clean.savedVisualPresets
          .filter((item) => item && typeof item === "object" && item.visual)
          .slice(0, MAX_VISUAL_PRESETS)
          .map((item) => {
            const v = item.visual;
            const vc = v.customColors && typeof v.customColors === "object" ? v.customColors : {};
            return {
              id: sanitizeText(String(item.id || "")) || generateId("preset"),
              name: sanitizeText(String(item.name || "Preset")).slice(0, 50) || "Preset",
              savedAt: sanitizeText(String(item.savedAt || "")) || new Date().toISOString(),
              visual: {
                seasonalTheme: VALID_THEME_IDS.has(v.seasonalTheme) ? v.seasonalTheme : "default",
                customColors: {
                  accentPrimary: isValidHexColor(vc.accentPrimary)
                    ? vc.accentPrimary
                    : DEFAULT_SITE_CONFIG.customColors.accentPrimary,
                  accentWarm: isValidHexColor(vc.accentWarm)
                    ? vc.accentWarm
                    : DEFAULT_SITE_CONFIG.customColors.accentWarm,
                  bgPage: isValidHexColor(vc.bgPage)
                    ? vc.bgPage
                    : DEFAULT_SITE_CONFIG.customColors.bgPage,
                  bgSidebar: isValidHexColor(vc.bgSidebar)
                    ? vc.bgSidebar
                    : DEFAULT_SITE_CONFIG.customColors.bgSidebar,
                },
                bannerEnabled: Boolean(v.bannerEnabled),
                bannerIcon: sanitizeText(String(v.bannerIcon || "✨")).slice(0, 8) || "✨",
                bannerText: sanitizeText(String(v.bannerText || "")).slice(0, 180),
                bannerLink: /^https:\/\//i.test(String(v.bannerLink || ""))
                  ? sanitizeText(String(v.bannerLink)).slice(0, 300)
                  : "",
              },
            };
          })
      : [];

    const normalizedAudit = Array.isArray(clean.auditLog)
      ? clean.auditLog
          .filter((entry) => entry && typeof entry === "object" && entry.snapshot)
          .slice(0, MAX_AUDIT_ENTRIES)
          .map((entry) => ({
            id: sanitizeText(String(entry.id || "")) || generateId("audit"),
            at: sanitizeText(String(entry.at || "")) || new Date().toISOString(),
            author: sanitizeText(String(entry.author || "admin")).slice(0, 80),
            summary: sanitizeText(String(entry.summary || "Alteração publicada")).slice(0, 220),
            snapshot: entry.snapshot,
          }))
      : [];

    const normalizedSamples = Array.isArray(clean.customSampleBooks)
      ? clean.customSampleBooks
          .filter((item) => item && typeof item === "object" && sanitizeText(item.title) && sanitizeText(item.author))
          .slice(0, MAX_CUSTOM_SAMPLES)
          .map((item) => ({
            title: sanitizeText(String(item.title)).slice(0, 120),
            author: sanitizeText(String(item.author)).slice(0, 100),
            categoryName: sanitizeText(String(item.categoryName || "Destaques")).slice(0, 50) || "Destaques",
            year: Number.isInteger(Number(item.year)) && Number(item.year) >= 1000 ? Number(item.year) : null,
            pages: Number.isInteger(Number(item.pages)) && Number(item.pages) > 0 ? Number(item.pages) : null,
            isbn: sanitizeText(String(item.isbn || "")).slice(0, 30),
            coverUrl: /^https:\/\//i.test(String(item.coverUrl || "")) ? sanitizeText(String(item.coverUrl)).slice(0, 350) : "",
            seriesName: sanitizeText(String(item.seriesName || "")).slice(0, 80),
            seriesVolume: item.seriesVolume ? Number(item.seriesVolume) : null,
            seriesTotalVolumes: item.seriesTotalVolumes ? Number(item.seriesTotalVolumes) : null,
            notes: sanitizeText(String(item.notes || "")).slice(0, 300),
            isWishlist: Boolean(item.isWishlist),
          }))
      : [];

    return {
      seasonalTheme: themeId,
      scheduledEvents,
      decorationsEnabled:
        clean.decorationsEnabled === undefined ? true : Boolean(clean.decorationsEnabled),
      customColors,
      bannerEnabled: Boolean(clean.bannerEnabled),
      bannerIcon: sanitizeText(String(clean.bannerIcon || "✨")).slice(0, 8) || "✨",
      bannerText: sanitizeText(String(clean.bannerText || "")).slice(0, 180),
      bannerLink: validLink,
      bannerExpiresAt: /^\d{4}-\d{2}-\d{2}$/.test(String(clean.bannerExpiresAt || "").trim())
        ? String(clean.bannerExpiresAt).trim()
        : "",
      brandTitle:
        sanitizeText(String(clean.brandTitle || "")).slice(0, 40) ||
        DEFAULT_SITE_CONFIG.brandTitle,
      brandSubtitle:
        sanitizeText(String(clean.brandSubtitle || "")).slice(0, 50) ||
        DEFAULT_SITE_CONFIG.brandSubtitle,
      brandMark:
        sanitizeText(String(clean.brandMark || "")).slice(0, 3).toUpperCase() ||
        DEFAULT_SITE_CONFIG.brandMark,
      defaultColorScheme: scheme,
      defaultAnnualGoal,
      allowSignups: clean.allowSignups === undefined ? true : Boolean(clean.allowSignups),
      showSampleButton:
        clean.showSampleButton === undefined ? true : Boolean(clean.showSampleButton),
      customSampleBooks: normalizedSamples,
      maintenanceNotice: sanitizeText(String(clean.maintenanceNotice || "")).slice(0, 220),
      savedVisualPresets: normalizedPresets,
      auditLog: normalizedAudit,
      updatedAt: clean.updatedAt || null,
    };
  }

  #cloneConfig(cfg) {
    return {
      ...cfg,
      customColors: { ...(cfg.customColors || DEFAULT_SITE_CONFIG.customColors) },
      scheduledEvents: Array.isArray(cfg.scheduledEvents)
        ? cfg.scheduledEvents.map((e) => ({
            ...e,
            customColors: { ...(e.customColors || DEFAULT_SITE_CONFIG.customColors) },
          }))
        : [],
      savedVisualPresets: Array.isArray(cfg.savedVisualPresets)
        ? cfg.savedVisualPresets.map((p) => ({
            ...p,
            visual: {
              ...p.visual,
              customColors: { ...p.visual.customColors },
            },
          }))
        : [],
      customSampleBooks: Array.isArray(cfg.customSampleBooks)
        ? cfg.customSampleBooks.map((b) => ({ ...b }))
        : [],
      auditLog: Array.isArray(cfg.auditLog)
        ? cfg.auditLog.map((e) => ({ ...e, snapshot: { ...e.snapshot } }))
        : [],
    };
  }

  #loadFromCache() {
    try {
      const raw = this.storage.getItem(SITE_CONFIG_STORAGE_KEY);
      if (!raw) {
        return this.#normalizeConfig(DEFAULT_SITE_CONFIG);
      }
      return this.#normalizeConfig(JSON.parse(raw));
    } catch {
      return this.#normalizeConfig(DEFAULT_SITE_CONFIG);
    }
  }

  #saveToCache(cfg) {
    try {
      this.storage.setItem(SITE_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    } catch {
      // Ignora erro de quota
    }
  }

  #notify() {
    const current = this.getConfig();
    for (const listener of this.listeners) {
      listener(current);
    }
  }
}
