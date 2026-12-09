/**
 * Adaptador de sincronização remota para Firebase Realtime Database (REST API).
 * Funciona diretamente no navegador sem build ou SDK externo.
 */
export class FirebaseRepository {
  /**
   * @param {{
   *   databaseUrl: string,
   *   syncPath: string,
   *   authToken?: string
   * }} config
   * @param {typeof fetch} [fetchImpl]
   */
  constructor(config, fetchImpl = window.fetch.bind(window)) {
    this.databaseUrl = String(config?.databaseUrl || "").trim().replace(/\/+$/, "");
    this.syncPath = String(config?.syncPath || "minha-biblioteca/default")
      .trim()
      .replace(/^\/+|\/+$/g, "");
    this.authToken = String(config?.authToken || "").trim();
    this.fetch = fetchImpl;
  }

  getProviderName() {
    return "Firebase";
  }

  #assertConfig() {
    if (!this.databaseUrl || !/^https:\/\//i.test(this.databaseUrl)) {
      throw new Error(
        "Informe a URL HTTPS do Firebase Realtime Database (ex.: https://meu-app-default-rtdb.firebaseio.com)."
      );
    }
    if (!this.syncPath) {
      throw new Error("Informe o caminho de sincronização no Firebase (ex.: bibliotecas/pessoal).");
    }
  }

  #buildUrl() {
    const safePath = this.syncPath
      .split("/")
      .filter(Boolean)
      .map(encodeURIComponent)
      .join("/");
    const url = new URL(`${this.databaseUrl}/${safePath}.json`);
    if (this.authToken) {
      url.searchParams.set("auth", this.authToken);
    }
    return url.toString();
  }

  async testConnection() {
    this.#assertConfig();
    const response = await this.fetch(this.#buildUrl(), { method: "GET" });
    if (!response.ok) {
      throw new Error(`Falha ao conectar no Firebase (${response.status}). Verifique URL e regras.`);
    }
    return true;
  }

  async pullSnapshot() {
    this.#assertConfig();
    const response = await this.fetch(this.#buildUrl(), { method: "GET" });
    if (!response.ok) {
      throw new Error(`Erro ao baixar dados do Firebase (${response.status}).`);
    }

    const payload = await response.json();
    if (!payload || typeof payload !== "object") {
      return null;
    }

    return {
      updatedAt: payload.updatedAt || new Date(0).toISOString(),
      categories: Array.isArray(payload.categories) ? payload.categories : [],
      books: Array.isArray(payload.books) ? payload.books : [],
      settings: payload.settings && typeof payload.settings === "object" ? payload.settings : null,
    };
  }

  async pushSnapshot(snapshot) {
    this.#assertConfig();
    const response = await this.fetch(this.#buildUrl(), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(snapshot),
    });

    if (!response.ok) {
      throw new Error(`Erro ao enviar dados para o Firebase (${response.status}).`);
    }
  }
}
