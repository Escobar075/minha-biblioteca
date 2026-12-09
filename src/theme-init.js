/**
 * Inicialização síncrona do tema antes da primeira pintura (elimina FOUC no Dark Mode).
 * Carregado no <head> antes dos arquivos CSS para manter index.html sem JavaScript inline.
 */
(function applyInitialTheme() {
  try {
    var raw = window.localStorage.getItem("minha_biblioteca_settings_v1");
    var savedTheme = null;
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && (parsed.theme === "dark" || parsed.theme === "light")) {
        savedTheme = parsed.theme;
      }
    }

    var prefersDark =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    var theme = savedTheme || (prefersDark ? "dark" : "light");

    document.documentElement.dataset.theme = theme;

    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", theme === "dark" ? "#151412" : "#2f5249");
    }
  } catch (_) {
    // Fallback silencioso caso o navegador bloqueie acesso ao localStorage
  }
})();
