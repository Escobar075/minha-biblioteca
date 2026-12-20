/**
 * Serviço de Cache Offline de Capas em IndexedDB.
 * Armazena miniaturas otimizadas (máx. 240px de largura) localmente no object store
 * `cover_cache` para que as capas continuem visíveis mesmo sem conexão à internet.
 */
const MAX_THUMB_WIDTH = 240;
const THUMB_QUALITY = 0.78;
const MAX_IN_MEMORY_URLS = 200;

export class CoverCacheService {
  /**
   * @param {{ localRepository: any, fetchImpl?: typeof fetch }} deps
   */
  constructor({ localRepository, fetchImpl = typeof window !== "undefined" ? window.fetch.bind(window) : null }) {
    this.local = localRepository;
    this.fetch = fetchImpl;
    this.objectUrlMap = new Map();
    this.inFlight = new Map();
  }

  isSupported() {
    return Boolean(
      this.local &&
        typeof this.local.getCachedCover === "function" &&
        typeof this.local.saveCachedCover === "function" &&
        typeof URL !== "undefined" &&
        typeof URL.createObjectURL === "function"
    );
  }

  /**
   * Retorna imediatamente a ObjectURL se já estiver em memória ou em IndexedDB.
   * Se não estiver em cache e houver internet, baixa e otimiza em segundo plano.
   * @param {string} coverUrl
   * @returns {Promise<string | null>}
   */
  async getCachedObjectUrl(coverUrl) {
    if (!coverUrl || !this.isSupported()) return null;

    if (this.objectUrlMap.has(coverUrl)) {
      return this.objectUrlMap.get(coverUrl);
    }

    const blob = await this.local.getCachedCover(coverUrl);
    if (blob) {
      return this.#rememberObjectUrl(coverUrl, blob);
    }

    return null;
  }

  /**
   * Baixa a capa remota, redimensiona para miniatura otimizada e grava no IndexedDB.
   * @param {string} coverUrl
   * @returns {Promise<string | null>}
   */
  async cacheCoverInBackground(coverUrl) {
    if (!coverUrl || !this.isSupported() || !this.fetch) return null;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
    if (this.objectUrlMap.has(coverUrl)) return this.objectUrlMap.get(coverUrl);
    if (this.inFlight.has(coverUrl)) return this.inFlight.get(coverUrl);

    const task = (async () => {
      try {
        const existing = await this.local.getCachedCover(coverUrl);
        if (existing) {
          return this.#rememberObjectUrl(coverUrl, existing);
        }

        const response = await this.fetch(coverUrl, { mode: "cors" });
        if (!response.ok) return null;
        const rawBlob = await response.blob();
        if (!rawBlob || !rawBlob.type.startsWith("image/")) return null;

        const thumbBlob = await this.#compressThumbnail(rawBlob);
        await this.local.saveCachedCover(coverUrl, thumbBlob);
        return this.#rememberObjectUrl(coverUrl, thumbBlob);
      } catch {
        // Silencioso caso o servidor de imagem não envie cabeçalhos CORS
        return null;
      } finally {
        this.inFlight.delete(coverUrl);
      }
    })();

    this.inFlight.set(coverUrl, task);
    return task;
  }

  async getStats() {
    if (!this.isSupported() || typeof this.local.getCoverCacheStats !== "function") {
      return { count: 0, bytes: 0 };
    }
    return this.local.getCoverCacheStats();
  }

  async clearCache() {
    for (const objUrl of this.objectUrlMap.values()) {
      try {
        URL.revokeObjectURL(objUrl);
      } catch {
        // Ignora
      }
    }
    this.objectUrlMap.clear();
    if (this.local && typeof this.local.clearCoverCache === "function") {
      await this.local.clearCoverCache();
    }
  }

  #rememberObjectUrl(coverUrl, blob) {
    if (this.objectUrlMap.size >= MAX_IN_MEMORY_URLS) {
      const oldestKey = this.objectUrlMap.keys().next().value;
      const oldestUrl = this.objectUrlMap.get(oldestKey);
      if (oldestUrl) {
        try {
          URL.revokeObjectURL(oldestUrl);
        } catch {
          // Ignora
        }
      }
      this.objectUrlMap.delete(oldestKey);
    }
    const objUrl = URL.createObjectURL(blob);
    this.objectUrlMap.set(coverUrl, objUrl);
    return objUrl;
  }

  async #compressThumbnail(rawBlob) {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
      return rawBlob;
    }
    try {
      const bitmap = await createImageBitmap(rawBlob);
      const scale = bitmap.width > MAX_THUMB_WIDTH ? MAX_THUMB_WIDTH / bitmap.width : 1;
      const targetW = Math.max(1, Math.round(bitmap.width * scale));
      const targetH = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        bitmap.close();
        return rawBlob;
      }
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);
      bitmap.close();

      const compressed = await new Promise((resolve) => {
        canvas.toBlob((b) => resolve(b || rawBlob), "image/webp", THUMB_QUALITY);
      });
      return compressed && compressed.size < rawBlob.size ? compressed : rawBlob;
    } catch {
      return rawBlob;
    }
  }
}
