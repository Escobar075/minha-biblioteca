/**
 * Gerenciador de recursos PWA (Service Worker offline, botão de instalação
 * e aviso de nova versão disponível com atualização sob demanda).
 * Compatível com GitHub Pages (HTTPS em subpasta) e servidores locais.
 */
export class PwaManager {
  /**
   * @param {HTMLButtonElement | null} installButton
   * @param {{
   *   onNotify?: (message: string) => void,
   *   onUpdateAvailable?: (applyUpdate: () => void) => void
   * }} [callbacks]
   */
  constructor(installButton, callbacks = {}) {
    this.installButton = installButton;
    this.onNotify = callbacks.onNotify || (() => {});
    this.onUpdateAvailable = callbacks.onUpdateAvailable || null;
    this.deferredPrompt = null;
    this.userRequestedUpdate = false;
    this.isReloading = false;
    this.updatePrompted = false;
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

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!this.userRequestedUpdate || this.isReloading) {
        return;
      }
      this.isReloading = true;
      window.location.reload();
    });

    const promptForUpdate = (waitingWorker) => {
      if (!waitingWorker || this.updatePrompted || typeof this.onUpdateAvailable !== "function") {
        return;
      }
      this.updatePrompted = true;
      this.onUpdateAvailable(() => {
        this.userRequestedUpdate = true;
        waitingWorker.postMessage({ type: "SKIP_WAITING" });
      });
    };

    const register = () => {
      navigator.serviceWorker
        .register("./sw.js")
        .then((registration) => {
          if (registration.waiting && navigator.serviceWorker.controller) {
            promptForUpdate(registration.waiting);
          }

          registration.addEventListener("updatefound", () => {
            const newWorker = registration.installing;
            if (!newWorker) return;
            newWorker.addEventListener("statechange", () => {
              if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                promptForUpdate(newWorker);
              }
            });
          });
        })
        .catch(() => {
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
