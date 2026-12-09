/**
 * Adaptador de sincronização remota via Google Drive API v3 (pasta segura appDataFolder).
 * Carrega Google Identity Services (GIS) sob demanda para autenticação OAuth2 client-side
 * compatível com GitHub Pages (requer um OAuth Client ID configurado no Google Cloud).
 */

const GIS_SCRIPT_URL = "https://accounts.google.com/gsi/client";
const DRIVE_FILES_API = "https://www.googleapis.com/drive/v3/files";
const DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3/files";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const SYNC_FILENAME = "minha-biblioteca-sync.json";

export class GoogleDriveRepository {
  /**
   * @param {{ clientId: string }} config
   * @param {typeof fetch} [fetchImpl]
   */
  constructor(config, fetchImpl = window.fetch.bind(window)) {
    this.clientId = String(config?.clientId || "").trim();
    this.fetch = fetchImpl;
    this.accessToken = null;
    this.tokenExpiresAt = 0;
    this.cachedFileId = null;
  }

  getProviderName() {
    return "Google Drive";
  }

  #assertConfig() {
    if (!this.clientId || !this.clientId.includes(".apps.googleusercontent.com")) {
      throw new Error(
        "Informe um OAuth Client ID válido do Google Cloud (terminando em .apps.googleusercontent.com)."
      );
    }
  }

  async testConnection() {
    this.#assertConfig();
    await this.#ensureAccessToken({ interactive: true });
    await this.#findSyncFileId();
    return true;
  }

  async pullSnapshot({ interactive = false } = {}) {
    this.#assertConfig();
    const token = await this.#ensureAccessToken({ interactive });
    if (!token) {
      return null;
    }

    const fileId = await this.#findSyncFileId();
    if (!fileId) {
      return null;
    }

    const response = await this.fetch(`${DRIVE_FILES_API}/${fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      throw new Error(`Erro ao ler arquivo do Google Drive (${response.status}).`);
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

  async pushSnapshot(snapshot, { interactive = false } = {}) {
    this.#assertConfig();
    const token = await this.#ensureAccessToken({ interactive });
    if (!token) {
      throw new Error("Autorize o acesso ao Google Drive clicando em Sincronizar.");
    }

    const fileId = await this.#findSyncFileId();
    const jsonBody = JSON.stringify(snapshot, null, 2);

    if (fileId) {
      const response = await this.fetch(`${DRIVE_UPLOAD_API}/${fileId}?uploadType=media`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: jsonBody,
      });

      if (!response.ok) {
        throw new Error(`Erro ao atualizar backup no Google Drive (${response.status}).`);
      }
      return;
    }

    const boundary = `mb_sync_${Date.now()}`;
    const metadata = JSON.stringify({
      name: SYNC_FILENAME,
      parents: ["appDataFolder"],
      mimeType: "application/json",
    });

    const multipartBody = [
      `--${boundary}`,
      "Content-Type: application/json; charset=UTF-8",
      "",
      metadata,
      `--${boundary}`,
      "Content-Type: application/json",
      "",
      jsonBody,
      `--${boundary}--`,
    ].join("\r\n");

    const response = await this.fetch(`${DRIVE_UPLOAD_API}?uploadType=multipart`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    });

    if (!response.ok) {
      throw new Error(`Erro ao criar backup no Google Drive (${response.status}).`);
    }

    const created = await response.json();
    this.cachedFileId = created?.id || null;
  }

  async #findSyncFileId() {
    if (this.cachedFileId) {
      return this.cachedFileId;
    }

    const url = new URL(DRIVE_FILES_API);
    url.searchParams.set("spaces", "appDataFolder");
    url.searchParams.set("q", `name='${SYNC_FILENAME}' and trashed=false`);
    url.searchParams.set("fields", "files(id, modifiedTime)");
    url.searchParams.set("pageSize", "1");

    const response = await this.fetch(url.toString(), {
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });

    if (!response.ok) {
      throw new Error(`Erro ao consultar Google Drive (${response.status}).`);
    }

    const data = await response.json();
    const first = Array.isArray(data.files) ? data.files[0] : null;
    this.cachedFileId = first?.id || null;
    return this.cachedFileId;
  }

  async #ensureAccessToken({ interactive = false } = {}) {
    if (this.accessToken && Date.now() < this.tokenExpiresAt - 60_000) {
      return this.accessToken;
    }

    if (!interactive) {
      return null;
    }

    await this.#loadGisScript();

    return new Promise((resolve, reject) => {
      if (!window.google?.accounts?.oauth2) {
        reject(new Error("Biblioteca de autenticação do Google indisponível."));
        return;
      }

      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: this.clientId,
        scope: DRIVE_SCOPE,
        callback: (tokenResponse) => {
          if (tokenResponse?.error) {
            reject(new Error(`Autorização Google cancelada: ${tokenResponse.error}`));
            return;
          }
          this.accessToken = tokenResponse.access_token;
          const expiresIn = Number(tokenResponse.expires_in || 3600);
          this.tokenExpiresAt = Date.now() + expiresIn * 1000;
          resolve(this.accessToken);
        },
      });

      tokenClient.requestAccessToken({ prompt: "" });
    });
  }

  #loadGisScript() {
    if (window.google?.accounts?.oauth2) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
      if (existing) {
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error("Falha ao carregar GIS.")), {
          once: true,
        });
        return;
      }

      const script = document.createElement("script");
      script.src = GIS_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () =>
        reject(new Error("Não foi possível carregar o Google Identity Services."));
      document.head.appendChild(script);
    });
  }
}
