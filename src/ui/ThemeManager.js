/**
 * Gerenciador de tema visual (Light / Dark Mode) com detecção de preferência
 * do sistema, padrão global definido pelo administrador, persistência via repositório
 * e atualização dinâmica do theme-color do PWA.
 */
export class ThemeManager {
  constructor(repository, toggleButton, { siteConfigService = null } = {}) {
    this.repository = repository;
    this.toggleButton = toggleButton;
    this.siteConfig = siteConfigService;
    this.themeColorMeta = document.querySelector('meta[name="theme-color"]');
    this.mediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
  }

  init() {
    const initialTheme = this.#resolvePreferredTheme();
    this.#applyTheme(initialTheme);

    if (this.toggleButton) {
      this.toggleButton.addEventListener("click", () => this.toggle());
    }

    if (this.mediaQuery && typeof this.mediaQuery.addEventListener === "function") {
      this.mediaQuery.addEventListener("change", () => {
        if (!this.repository.loadSettings().theme) {
          this.#applyTheme(this.#resolvePreferredTheme());
        }
      });
    }

    if (this.siteConfig) {
      this.siteConfig.onChange(() => {
        if (!this.repository.loadSettings().theme) {
          this.#applyTheme(this.#resolvePreferredTheme());
        } else {
          this.#syncMetaThemeColor();
        }
      });
    }
  }

  getCurrentTheme() {
    return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  }

  toggle() {
    const nextTheme = this.getCurrentTheme() === "dark" ? "light" : "dark";
    const currentSettings = this.repository.loadSettings();
    this.repository.saveSettings({ ...currentSettings, theme: nextTheme });
    this.#applyTheme(nextTheme);
    return nextTheme;
  }

  #resolvePreferredTheme() {
    const userSaved = this.repository.loadSettings().theme;
    if (userSaved === "dark" || userSaved === "light") {
      return userSaved;
    }

    const globalScheme = this.siteConfig?.getConfig()?.defaultColorScheme;
    if (globalScheme === "dark" || globalScheme === "light") {
      return globalScheme;
    }

    return this.mediaQuery?.matches ? "dark" : "light";
  }

  #applyTheme(theme) {
    const isDark = theme === "dark";
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    this.#syncMetaThemeColor();

    if (this.toggleButton) {
      this.toggleButton.textContent = isDark ? "☀ Tema claro" : "☾ Tema escuro";
      this.toggleButton.setAttribute("aria-pressed", String(isDark));
      this.toggleButton.setAttribute(
        "aria-label",
        isDark ? "Mudar para tema claro" : "Mudar para tema escuro"
      );
    }
  }

  #syncMetaThemeColor() {
    if (!this.themeColorMeta) {
      return;
    }
    const computedBg = getComputedStyle(document.documentElement)
      .getPropertyValue("--color-accent-primary")
      .trim();
    const isDark = this.getCurrentTheme() === "dark";
    this.themeColorMeta.setAttribute("content", isDark ? "#151412" : computedBg || "#2f5249");
  }
}
