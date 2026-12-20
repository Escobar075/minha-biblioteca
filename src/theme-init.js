/**
 * Inicialização síncrona do tema, fila de agendamentos sazonais por prioridade e
 * visual comemorativo antes da primeira pintura (zero FOUC).
 * Carregado no <head> antes dos arquivos CSS para manter index.html sem JavaScript inline.
 */
(function applyInitialThemeAndSeasonal() {
  try {
    var rawUserSettings = window.localStorage.getItem("minha_biblioteca_settings_v1");
    var savedTheme = null;
    if (rawUserSettings) {
      var parsedUser = JSON.parse(rawUserSettings);
      if (parsedUser && (parsedUser.theme === "dark" || parsedUser.theme === "light")) {
        savedTheme = parsedUser.theme;
      }
    }

    var rawSiteConfig = window.localStorage.getItem("minha_biblioteca_site_config_v1");
    var siteConfig = null;
    if (rawSiteConfig) {
      siteConfig = JSON.parse(rawSiteConfig);
    }

    if (!savedTheme && siteConfig) {
      if (siteConfig.defaultColorScheme === "dark" || siteConfig.defaultColorScheme === "light") {
        savedTheme = siteConfig.defaultColorScheme;
      }
    }

    var prefersDark =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    var theme = savedTheme || (prefersDark ? "dark" : "light");

    var root = document.documentElement;
    root.dataset.theme = theme;

    if (siteConfig && typeof siteConfig === "object") {
      var now = new Date();
      var todayIso =
        now.getFullYear() +
        "-" +
        String(now.getMonth() + 1).padStart(2, "0") +
        "-" +
        String(now.getDate()).padStart(2, "0");
      var todayMd = todayIso.slice(5, 10);

      var effectiveTheme =
        typeof siteConfig.seasonalTheme === "string" ? siteConfig.seasonalTheme : "default";
      var effectiveColors = siteConfig.customColors || null;

      var events = Array.isArray(siteConfig.scheduledEvents) ? siteConfig.scheduledEvents : [];
      var bestEvent = null;

      for (var i = 0; i < events.length; i += 1) {
        var ev = events[i];
        if (!ev || ev.enabled === false || !ev.startDate || !ev.endDate) continue;

        var active = false;
        if (ev.repeatYearly) {
          var sMd = String(ev.startDate).slice(5, 10);
          var eMd = String(ev.endDate).slice(5, 10);
          active = sMd <= eMd ? todayMd >= sMd && todayMd <= eMd : todayMd >= sMd || todayMd <= eMd;
        } else {
          active = todayIso >= String(ev.startDate) && todayIso <= String(ev.endDate);
        }

        if (active) {
          if (!bestEvent || Number(ev.priority || 0) > Number(bestEvent.priority || 0)) {
            bestEvent = ev;
          }
        }
      }

      if (bestEvent) {
        effectiveTheme = bestEvent.seasonalTheme || "default";
        if (bestEvent.customColors) {
          effectiveColors = bestEvent.customColors;
        }
      }

      if (effectiveTheme && effectiveTheme !== "default") {
        root.dataset.seasonal = effectiveTheme;
        if (effectiveTheme === "custom" && effectiveColors) {
          if (effectiveColors.accentPrimary) {
            root.style.setProperty("--custom-accent-primary", effectiveColors.accentPrimary);
          }
          if (effectiveColors.accentWarm) {
            root.style.setProperty("--custom-accent-warm", effectiveColors.accentWarm);
          }
          if (effectiveColors.bgPage) {
            root.style.setProperty("--custom-bg-page", effectiveColors.bgPage);
          }
          if (effectiveColors.bgSidebar) {
            root.style.setProperty("--custom-bg-sidebar", effectiveColors.bgSidebar);
          }
        }
      }
    }

    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", theme === "dark" ? "#151412" : "#2f5249");
    }
  } catch (_) {
    // Fallback silencioso caso o navegador bloqueie acesso ao localStorage
  }
})();
