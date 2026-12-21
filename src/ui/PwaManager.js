/**
 * Gerenciador de recursos PWA (Service Worker offline e botão de instalação).
 * Compatível com GitHub Pages (HTTPS em subpasta) e servidores locais.
 */
export class PwaManager {
  /**
   * @param {HTMLButtonElement | null} installButton
   * @param {{ onNotify?: (message: string) => void }} [callbacks]
   */
  constructor(installButton, callbacks = {}) {
    this.installButton = installButton;
    this.onNotify = callbacks.onNotify || (() => {});
    this.deferredPrompt = null;
  }

  init() {
    this.#registerServiceWorker();
    this.#bindInstallPrompt();
  }

  #registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
      return;
    }

    const isSecureContext =
      window.location.protocol === "https:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";

    if (!isSecureContext) {
      return;
    }

    const register = () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {
        // Silencioso para não interromper uso caso o ambiente bloqueie SW
      });
    };

    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register, { once: true });
    }
  }

  #bindInstallPrompt() {
    if (!this.installButton) {
      return;
    }

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      this.deferredPrompt = event;
      this.installButton.hidden = false;
    });

    this.installButton.addEventListener("click", async () => {
      if (!this.deferredPrompt) {
        return;
      }

      this.deferredPrompt.prompt();
      const { outcome } = await this.deferredPrompt.userChoice;
      this.deferredPrompt = null;
      this.installButton.hidden = true;

      if (outcome === "accepted") {
        this.onNotify("Minha Biblioteca instalada no seu dispositivo!");
      }
    });

    window.addEventListener("appinstalled", () => {
      this.deferredPrompt = null;
      this.installButton.hidden = true;
    });
  }
}
