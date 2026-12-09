/**
 * Gerenciador de tema visual (Light / Dark Mode) com detecção de preferência
 * do sistema, persistência via repositório e atualização do theme-color do PWA.
 */
export class ThemeManager {
  /**
   * @param {import("../repositories/StorageRepository.js").StorageRepository} repository
   * @param {HTMLButtonElement | null} toggleButton
   */
  constructor(repository, toggleButton) {
    this.repository = repository;
    this.toggleButton = toggleButton;
    this.themeColorMeta = document.querySelector('meta[name="theme-color"]');
    this.mediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
  }

  init() {
    const savedTheme = this.repository.loadSettings().theme;
    const initialTheme = savedTheme || (this.mediaQuery?.matches ? "dark" : "light");
    this.#applyTheme(initialTheme);

    if (this.toggleButton) {
      this.toggleButton.addEventListener("click", () => this.toggle());
    }

    if (this.mediaQuery && typeof this.mediaQuery.addEventListener === "function") {
      this.mediaQuery.addEventListener("change", (event) => {
        if (!this.repository.loadSettings().theme) {
          this.#applyTheme(event.matches ? "dark" : "light");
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

  #applyTheme(theme) {
    const isDark = theme === "dark";
    document.documentElement.dataset.theme = isDark ? "dark" : "light";

    if (this.themeColorMeta) {
      this.themeColorMeta.setAttribute("content", isDark ? "#151412" : "#2f5249");
    }

    if (this.toggleButton) {
      this.toggleButton.textContent = isDark ? "☀ Tema claro" : "☾ Tema escuro";
      this.toggleButton.setAttribute("aria-pressed", String(isDark));
      this.toggleButton.setAttribute(
        "aria-label",
        isDark ? "Mudar para tema claro" : "Mudar para tema escuro"
      );
    }
  }
}
