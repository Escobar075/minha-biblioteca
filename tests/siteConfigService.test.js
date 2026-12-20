import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SiteConfigService } from "../src/services/SiteConfigService.js";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

describe("SiteConfigService — Fila Sazonal por Prioridade e Presets", () => {
  it("escolhe automaticamente o evento de maior prioridade quando dois períodos coincidem", () => {
    const service = new SiteConfigService({
      storageEngine: createMemoryStorage(),
    });

    const evLow = service.buildScheduledEventItem({
      title: "Outubro Rosa",
      seasonalTheme: "outubro-rosa",
      startDate: "2026-10-01",
      endDate: "2026-10-31",
      repeatYearly: true,
      priority: 40,
      bannerText: "Outubro Rosa",
    });

    const evHigh = service.buildScheduledEventItem({
      title: "Halloween",
      seasonalTheme: "halloween",
      startDate: "2026-10-25",
      endDate: "2026-11-02",
      repeatYearly: true,
      priority: 80,
      bannerText: "Feliz Halloween!",
    });

    const config = {
      ...service.getDefaultConfig(),
      seasonalTheme: "default",
      scheduledEvents: [evLow, evHigh],
    };

    // Dia 28 de outubro: ambos ativos -> vence Halloween (prioridade 80)
    const statusOverlap = service.getScheduleStatus(config, new Date(2026, 9, 28));
    assert.equal(statusOverlap.isActiveNow, true);
    assert.equal(statusOverlap.activeEvent.title, "Halloween");
    assert.equal(statusOverlap.competingCount, 2);

    // Dia 10 de outubro: só Outubro Rosa ativo
    const statusSingle = service.getScheduleStatus(config, new Date(2026, 9, 10));
    assert.equal(statusSingle.isActiveNow, true);
    assert.equal(statusSingle.activeEvent.title, "Outubro Rosa");

    // Dia 15 de março: nenhum ativo -> volta ao Tema Base
    const statusNone = service.getScheduleStatus(config, new Date(2026, 2, 15));
    assert.equal(statusNone.isActiveNow, false);
    assert.equal(statusNone.activeEvent, null);
  });

  it("exporta e reimporta presets visuais preservando cores e faixa comemorativa", () => {
    const service = new SiteConfigService({
      storageEngine: createMemoryStorage(),
    });

    const rawJson = service.exportVisualPresetJson("Natal Dourado", {
      ...service.getDefaultConfig(),
      seasonalTheme: "natal",
      bannerEnabled: true,
      bannerIcon: "🎄",
      bannerText: "Boas Festas!",
      customColors: {
        accentPrimary: "#8c1d18",
        accentWarm: "#c59b27",
        bgPage: "#fdf8f2",
        bgSidebar: "#f5ece2",
      },
    });

    const parsed = service.parseVisualPresetJson(rawJson);
    assert.equal(parsed.name, "Natal Dourado");
    assert.equal(parsed.visual.seasonalTheme, "natal");
    assert.equal(parsed.visual.bannerEnabled, true);
    assert.equal(parsed.visual.bannerText, "Boas Festas!");
    assert.equal(parsed.visual.customColors.accentPrimary, "#8c1d18");
  });
});
