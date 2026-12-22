import { SCANNER_CONFIG } from "../domain/constants.js";
import { stripIsbn } from "../utils/validators.js";

/**
 * Componente isolado de leitura de código de barras (ISBN / EAN-13 / EAN-8) pela câmera.
 * Suporta leitura única (`start`) e leitura contínua em lote (`startContinuous` — Modo Rajada).
 * Utiliza BarcodeDetector nativo quando disponível e carrega `html5-qrcode` sob demanda
 * como fallback para Safari (iOS) e Firefox.
 */
export class BarcodeScanner {
  constructor() {
    this.isRunning = false;
    this.mediaStream = null;
    this.animationFrameId = null;
    this.html5Scanner = null;
    this.activeContainer = null;
    this.recentScans = new Map();
  }

  /**
   * Inicia leitura única e encerra a câmera assim que o primeiro código válido é lido.
   */
  async start(container, { onDetected, onError }) {
    return this.#launch(container, {
      continuous: false,
      cooldownMs: 0,
      onDetected,
      onError,
    });
  }

  /**
   * Inicia leitura contínua (Modo Rajada) mantendo a câmera ativa para cadastrar
   * dezenas de livros em sequência com intervalo de cooldown contra leituras repetidas.
   */
  async startContinuous(
    container,
    { onDetected, onError, cooldownMs = SCANNER_CONFIG.BATCH_COOLDOWN_MS }
  ) {
    return this.#launch(container, {
      continuous: true,
      cooldownMs,
      onDetected,
      onError,
    });
  }

  async #launch(container, { continuous, cooldownMs, onDetected, onError }) {
    await this.stop();

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      onError("Acesso à câmera indisponível neste navegador ou conexão (requer HTTPS).");
      return;
    }

    this.activeContainer = container;
    this.isRunning = true;
    this.recentScans.clear();

    const nativeDetector = await this.#createNativeDetector();
    if (nativeDetector) {
      await this.#startNativeMode(container, nativeDetector, {
        continuous,
        cooldownMs,
        onDetected,
        onError,
      });
      return;
    }

    await this.#startFallbackMode(container, {
      continuous,
      cooldownMs,
      onDetected,
      onError,
    });
  }

  /**
   * Encerra a câmera, cancela loops de leitura e limpa o container.
   */
  async stop() {
    this.isRunning = false;

    if (this.animationFrameId !== null) {
      window.cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }

    if (this.html5Scanner) {
      try {
        await this.html5Scanner.stop();
        await this.html5Scanner.clear();
      } catch {
        // Ignora erro caso o scanner já esteja parado
      }
      this.html5Scanner = null;
    }

    if (this.activeContainer) {
      this.activeContainer.replaceChildren();
      this.activeContainer = null;
    }
  }

  #isInCooldown(isbn, cooldownMs) {
    if (!cooldownMs || cooldownMs <= 0) {
      return false;
    }
    const now = Date.now();
    const last = this.recentScans.get(isbn) || 0;
    if (now - last < cooldownMs) {
      return true;
    }
    this.recentScans.set(isbn, now);
    return false;
  }

  async #createNativeDetector() {
    if (typeof window.BarcodeDetector !== "function") {
      return null;
    }

    try {
      const supported = await window.BarcodeDetector.getSupportedFormats();
      const formats = SCANNER_CONFIG.NATIVE_FORMATS.filter((fmt) =>
        supported.includes(fmt)
      );
      if (formats.length === 0) {
        return null;
      }
      return new window.BarcodeDetector({ formats });
    } catch {
      return null;
    }
  }

  async #startNativeMode(container, detector, { continuous, cooldownMs, onDetected, onError }) {
    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      const video = document.createElement("video");
      video.className = "scanner-video";
      video.autoplay = true;
      video.muted = true;
      video.playsInline = true;
      video.srcObject = this.mediaStream;

      const guide = document.createElement("div");
      guide.className = "scanner-guide";
      guide.setAttribute("aria-hidden", "true");

      container.replaceChildren(video, guide);
      await video.play();

      const detectLoop = async () => {
        if (!this.isRunning) {
          return;
        }

        try {
          const barcodes = await detector.detect(video);
          const match = this.#extractBestBarcode(barcodes.map((b) => b.rawValue));
          if (match) {
            if (!continuous) {
              await this.stop();
              onDetected(match);
              return;
            }
            if (!this.#isInCooldown(match, cooldownMs)) {
              guide.classList.add("is-flash");
              window.setTimeout(() => guide.classList.remove("is-flash"), 260);
              onDetected(match);
            }
          }
        } catch {
          // Ignora frame inválido e tenta o próximo
        }

        this.animationFrameId = window.requestAnimationFrame(detectLoop);
      };

      this.animationFrameId = window.requestAnimationFrame(detectLoop);
    } catch {
      await this.stop();
      onError("Não foi possível acessar a câmera. Verifique as permissões do navegador.");
    }
  }

  async #startFallbackMode(container, { continuous, cooldownMs, onDetected, onError }) {
    try {
      await this.#loadFallbackLibrary();
      if (!this.isRunning || typeof window.Html5Qrcode !== "function") {
        return;
      }

      const targetId = `scanner-region-${Date.now()}`;
      const region = document.createElement("div");
      region.id = targetId;
      region.className = "scanner-fallback-region";
      container.replaceChildren(region);

      this.html5Scanner = new window.Html5Qrcode(targetId);
      await this.html5Scanner.start(
        { facingMode: "environment" },
        {
          fps: SCANNER_CONFIG.FPS,
          qrbox: { width: 250, height: 110 },
        },
        async (decodedText) => {
          const cleaned = stripIsbn(decodedText);
          if (cleaned.length >= 8) {
            if (!continuous) {
              await this.stop();
              onDetected(cleaned);
              return;
            }
            if (!this.#isInCooldown(cleaned, cooldownMs)) {
              onDetected(cleaned);
            }
          }
        },
        () => {
          // Leitura contínua sem código no frame atual
        }
      );
    } catch {
      await this.stop();
      onError("Não foi possível iniciar o leitor de código de barras neste dispositivo.");
    }
  }

  #extractBestBarcode(rawValues) {
    for (const raw of rawValues) {
      const cleaned = stripIsbn(raw);
      if (
        (cleaned.length === 13 || cleaned.length === 15 || cleaned.length === 18) &&
        (cleaned.startsWith("978") || cleaned.startsWith("979") || cleaned.startsWith("977"))
      ) {
        return cleaned;
      }
      if (cleaned.length === 8 || cleaned.length === 10 || cleaned.length === 13) {
        return cleaned;
      }
    }
    return null;
  }

  #loadFallbackLibrary() {
    if (typeof window.Html5Qrcode === "function") {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const existing = document.querySelector(
        `script[src="${SCANNER_CONFIG.FALLBACK_SCRIPT_URL}"]`
      );
      if (existing) {
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error("Falha ao carregar scanner.")), {
          once: true,
        });
        return;
      }

      const script = document.createElement("script");
      script.src = SCANNER_CONFIG.FALLBACK_SCRIPT_URL;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Falha ao carregar leitor de código de barras."));
      document.head.appendChild(script);
    });
  }
}
