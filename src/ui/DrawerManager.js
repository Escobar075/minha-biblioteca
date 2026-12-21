/**
 * Gerenciador acessível do menu lateral retrátil (drawer) para telas mobile (<= 860px).
 * Mantém o comportamento fixo em desktop e oferece navegação estilo app nativo no celular.
 */
export class DrawerManager {
  /**
   * @param {{
   *   sidebar: HTMLElement | null,
   *   backdrop: HTMLElement | null,
   *   openButton: HTMLButtonElement | null,
   *   closeButton: HTMLButtonElement | null
   * }} elements
   * @param {{ breakpointPx?: number }} [options]
   */
  constructor(elements, options = {}) {
    this.sidebar = elements.sidebar;
    this.backdrop = elements.backdrop;
    this.openButton = elements.openButton;
    this.closeButton = elements.closeButton;
    this.breakpointPx = options.breakpointPx || 860;

    this.mediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia(`(max-width: ${this.breakpointPx}px)`)
        : null;
    this.isDrawerOpen = false;
  }

  init() {
    if (!this.sidebar) {
      return;
    }

    if (this.openButton) {
      this.openButton.addEventListener("click", () => this.toggle());
    }
    if (this.closeButton) {
      this.closeButton.addEventListener("click", () => this.close());
    }
    if (this.backdrop) {
      this.backdrop.addEventListener("click", () => this.close());
    }

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.isDrawerOpen) {
        this.close();
      }
    });

    if (this.mediaQuery) {
      const handleBreakpointChange = () => {
        if (!this.isMobile()) {
          this.#applyState(false, { restoreFocus: false });
        } else {
          this.#syncAria();
        }
      };

      if (typeof this.mediaQuery.addEventListener === "function") {
        this.mediaQuery.addEventListener("change", handleBreakpointChange);
      }
      handleBreakpointChange();
    }
  }

  isMobile() {
    return this.mediaQuery ? this.mediaQuery.matches : window.innerWidth <= this.breakpointPx;
  }

  isOpen() {
    return this.isDrawerOpen;
  }

  open() {
    if (!this.isMobile()) {
      return;
    }
    this.#applyState(true);
    if (this.closeButton) {
      this.closeButton.focus();
    }
  }

  close() {
    if (!this.isDrawerOpen) {
      return;
    }
    this.#applyState(false, { restoreFocus: true });
  }

  /**
   * Fecha o menu automaticamente após uma navegação/ação em telas mobile.
   */
  closeIfMobile() {
    if (this.isMobile() && this.isDrawerOpen) {
      this.#applyState(false, { restoreFocus: false });
    }
  }

  toggle() {
    if (this.isDrawerOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  #applyState(open, { restoreFocus = false } = {}) {
    this.isDrawerOpen = Boolean(open);

    if (this.sidebar) {
      this.sidebar.classList.toggle("is-open", this.isDrawerOpen);
    }
    if (this.backdrop) {
      this.backdrop.hidden = !this.isDrawerOpen;
    }
    document.body.classList.toggle("is-drawer-open", this.isDrawerOpen);

    this.#syncAria();

    if (!this.isDrawerOpen && restoreFocus && this.openButton && this.isMobile()) {
      this.openButton.focus();
    }
  }

  #syncAria() {
    const mobile = this.isMobile();
    if (this.openButton) {
      this.openButton.setAttribute("aria-expanded", String(this.isDrawerOpen));
    }
    if (this.sidebar) {
      if (mobile) {
        this.sidebar.setAttribute("aria-hidden", String(!this.isDrawerOpen));
        this.sidebar.inert = !this.isDrawerOpen;
      } else {
        this.sidebar.removeAttribute("aria-hidden");
        this.sidebar.inert = false;
      }
    }
  }
}
