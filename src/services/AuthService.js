import { SECURITY_CONFIG, STORAGE_KEYS } from "../domain/constants.js";
import { stripDangerousKeys } from "../utils/validators.js";

/**
 * Serviço de Autenticação Multiusuário via Supabase Auth (GoTrue REST API v1).
 * 100% client-side com fetch nativo — sem SDK externo ou etapa de build, compatível com GitHub Pages.
 *
 * Recursos de Segurança:
 * - Privilégio de administrador verificado 100% no banco (`public.check_is_admin()` / `library_profiles.is_admin`)
 *   sem expor nenhum e-mail no código-fonte público
 * - Suporte a CAPTCHA (Cloudflare Turnstile / hCaptcha) contra criação massiva de contas por bots
 * - Expiração automática por inatividade (`inactivityTimeoutMs`)
 * - Modo de sessão volátil (`sessionStorage`) ou persistente (`localStorage`)
 * - Logout global (`signOut({ scope: "global" })`) revogando tokens em todos os aparelhos
 */
export class AuthService {
  constructor(options = {}) {
    this.localStorage = options.storageEngine || window.localStorage;
    this.sessionStorage =
      options.sessionStorageEngine ||
      (typeof window !== "undefined" && window.sessionStorage
        ? window.sessionStorage
        : this.localStorage);
    this.fetch = options.fetchImpl || window.fetch.bind(window);
    this.inactivityTimeoutMs =
      Number(options.inactivityTimeoutMs) || SECURITY_CONFIG.DEFAULT_INACTIVITY_TIMEOUT_MS;

    this.defaultConfig = {
      projectUrl: String(options.defaultConfig?.projectUrl || "").trim().replace(/\/+$/, ""),
      anonKey: String(options.defaultConfig?.anonKey || "").trim(),
      captchaSiteKey: String(options.defaultConfig?.captchaSiteKey || "").trim(),
      captchaProvider:
        String(options.defaultConfig?.captchaProvider || "turnstile").trim().toLowerCase() ===
        "hcaptcha"
          ? "hcaptcha"
          : "turnstile",
    };

    this.config = this.#loadConfig();
    this.session = this.#loadSession();
    this.listeners = new Set();
    this.inactivityTimer = null;
    this.activityEventsBound = false;

    if (this.isAuthenticated()) {
      if (this.#isSessionExpiredByInactivity()) {
        this.#clearSession("session-expired");
      } else {
        this.touchActivity();
        this.#startInactivityMonitor();
      }
    }
  }

  getConfig() {
    return { ...this.config };
  }

  getDefaultConfig() {
    return { ...this.defaultConfig };
  }

  getCaptchaConfig() {
    return {
      enabled: Boolean(this.defaultConfig.captchaSiteKey),
      siteKey: this.defaultConfig.captchaSiteKey,
      provider: this.defaultConfig.captchaProvider,
    };
  }

  isSessionStorageMode() {
    return this.localStorage.getItem(STORAGE_KEYS.AUTH_STORAGE_MODE) === "session";
  }

  setSessionStorageMode(useSessionOnly) {
    const mode = useSessionOnly ? "session" : "local";
    this.localStorage.setItem(STORAGE_KEYS.AUTH_STORAGE_MODE, mode);
    if (this.session) {
      this.#persistSessionPayload(this.session);
    }
  }

  /**
   * Retorna true quando o banco de dados marcou `is_admin = true` para o usuário logado.
   */
  isAdmin() {
    return Boolean(this.isAuthenticated() && this.session?.user?.isAdmin === true);
  }

  /**
   * Consulta o servidor Supabase (Auth + RPC `check_is_admin`) para sincronizar
   * a flag `is_admin` diretamente do banco de dados.
   * @returns {Promise<boolean>}
   */
  async refreshAdminStatus() {
    if (!this.isAuthenticated() || !this.isConfigured()) {
      return false;
    }

    const token = await this.getValidAccessToken();
    const user = this.getUser();
    if (!token || !user?.id) {
      return false;
    }

    try {
      const isDbAdmin = await this.#queryDatabaseAdminFlag(token, user.id);
      if (Boolean(this.session?.user?.isAdmin) !== isDbAdmin) {
        this.#setSession(
          {
            ...this.session,
            user: {
              ...this.session.user,
              isAdmin: isDbAdmin,
            },
          },
          "admin-status-updated"
        );
      }
      return isDbAdmin;
    } catch {
      return Boolean(this.session?.user?.isAdmin);
    }
  }

  /**
   * Valida no servidor (GET /auth/v1/user + RPC `check_is_admin`) se o JWT ativo
   * possui e-mail confirmado e `is_admin = true` no Postgres.
   */
  async verifyAdminSession() {
    if (!this.isAuthenticated()) {
      throw new Error("Faça login antes de acessar o painel administrativo.");
    }

    const token = await this.getValidAccessToken();
    if (!token) {
      throw new Error("Sessão administrativa expirada. Entre novamente.");
    }

    const rawUser = await this.#fetchRawUser(token);
    const normalized = this.#normalizeUser(rawUser);
    const isConfirmed = Boolean(rawUser.email_confirmed_at || rawUser.confirmed_at);

    if (!isConfirmed) {
      throw new Error("Confirme seu e-mail antes de acessar o painel administrativo.");
    }

    const isDbAdmin = await this.#queryDatabaseAdminFlag(token, normalized.id);
    if (!isDbAdmin) {
      this.#setSession(
        {
          ...this.session,
          user: { ...normalized, isAdmin: false },
        },
        "admin-status-updated"
      );
      throw new Error("Acesso restrito: sua conta não possui permissão de administrador no banco.");
    }

    this.#setSession(
      {
        ...this.session,
        user: { ...normalized, isAdmin: true },
      },
      "admin-verified"
    );

    return true;
  }

  hasDefaultConfig() {
    return Boolean(
      this.defaultConfig.projectUrl &&
        /^https:\/\//i.test(this.defaultConfig.projectUrl) &&
        this.defaultConfig.anonKey
    );
  }

  isConfigured() {
    return Boolean(
      this.config.projectUrl &&
        /^https:\/\//i.test(this.config.projectUrl) &&
        this.config.anonKey
    );
  }

  configureProject({ projectUrl, anonKey }) {
    const cleanUrl = String(projectUrl || "").trim().replace(/\/+$/, "");
    const cleanKey = String(anonKey || "").trim();

    if (!cleanUrl || !/^https:\/\//i.test(cleanUrl)) {
      throw new Error("Informe a URL HTTPS do projeto Supabase (ex.: https://xxxx.supabase.co).");
    }
    if (/\/(rest|auth|storage)\/v1$/i.test(cleanUrl)) {
      throw new Error(
        "Informe apenas a URL base do projeto (sem /rest/v1 ou /auth/v1 no final)."
      );
    }
    if (!cleanKey) {
      throw new Error("Informe a chave pública (anon key) do projeto Supabase.");
    }

    this.config = { projectUrl: cleanUrl, anonKey: cleanKey };
    this.localStorage.setItem(STORAGE_KEYS.AUTH_CONFIG, JSON.stringify(this.config));
    this.#notify("config-updated");
    return this.getConfig();
  }

  resetConfigToDefault() {
    this.localStorage.removeItem(STORAGE_KEYS.AUTH_CONFIG);
    this.config = this.#loadConfig();
    this.#notify("config-updated");
    return this.getConfig();
  }

  isAuthenticated() {
    return Boolean(this.session?.accessToken && this.session?.user?.id);
  }

  getUser() {
    return this.session?.user ? { ...this.session.user } : null;
  }

  getSession() {
    return this.session ? { ...this.session } : null;
  }

  onAuthStateChange(listener) {
    this.listeners.add(listener);
    listener({
      event: "initial",
      user: this.getUser(),
      isAuthenticated: this.isAuthenticated(),
      isConfigured: this.isConfigured(),
      isAdmin: this.isAdmin(),
    });
    return () => this.listeners.delete(listener);
  }

  touchActivity() {
    if (!this.isAuthenticated()) {
      return;
    }
    try {
      this.#getSessionStorage().setItem(STORAGE_KEYS.AUTH_LAST_ACTIVITY, String(Date.now()));
    } catch {
      // Ignora caso storage esteja indisponível
    }
  }

  async handleAuthCallbackFromUrl() {
    if (typeof window === "undefined" || !window.location?.hash) {
      return { authenticated: false, event: null };
    }

    const hash = window.location.hash.replace(/^#/, "");
    if (!hash.includes("access_token=")) {
      return { authenticated: false, event: null };
    }

    const params = new URLSearchParams(hash);
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token") || "";
    const expiresIn = Number.parseInt(params.get("expires_in") || "3600", 10);
    const callbackType = params.get("type") || "oauth";

    try {
      const cleanUrl = `${window.location.pathname}${window.location.search}`;
      window.history.replaceState(null, "", cleanUrl);
    } catch {
      // Ignora caso o ambiente não permita replaceState
    }

    if (!accessToken || !this.isConfigured()) {
      return { authenticated: false, event: null };
    }

    const rawUser = await this.#fetchRawUser(accessToken);
    const user = this.#normalizeUser(rawUser);
    const isDbAdmin = await this.#queryDatabaseAdminFlag(accessToken, user.id).catch(() => false);
    user.isAdmin = isDbAdmin;

    this.#setSession(
      {
        accessToken,
        refreshToken,
        expiresAt: Date.now() + expiresIn * 1000,
        user,
      },
      "signed-in"
    );

    return { authenticated: true, event: callbackType };
  }

  async getValidAccessToken() {
    if (!this.isAuthenticated()) {
      return null;
    }

    if (this.#isSessionExpiredByInactivity()) {
      this.#clearSession("session-expired");
      return null;
    }

    const now = Date.now();
    if (this.session.expiresAt && now < this.session.expiresAt - 60_000) {
      return this.session.accessToken;
    }

    if (!this.session.refreshToken) {
      return this.session.accessToken;
    }

    try {
      await this.refreshSession();
      return this.session?.accessToken || null;
    } catch {
      return null;
    }
  }

  async signUp({ email, password, displayName = "", captchaToken = "" }) {
    this.#assertConfigured();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPass = String(password || "");

    if (!cleanEmail || !cleanEmail.includes("@")) {
      throw new Error("Informe um endereço de e-mail válido.");
    }
    if (cleanPass.length < 6) {
      throw new Error("A senha deve ter pelo menos 6 caracteres.");
    }

    const redirectTo = this.#getRedirectUrl();
    const payloadBody = {
      email: cleanEmail,
      password: cleanPass,
      data: {
        display_name: String(displayName || "").trim() || cleanEmail.split("@")[0],
      },
    };
    if (redirectTo) {
      payloadBody.options = { emailRedirectTo: redirectTo };
    }
    if (captchaToken) {
      payloadBody.gotrue_meta_security = { captcha_token: String(captchaToken).trim() };
    }

    const response = await this.fetch(`${this.config.projectUrl}/auth/v1/signup`, {
      method: "POST",
      headers: this.#baseHeaders(),
      body: JSON.stringify(payloadBody),
    });

    const data = await this.#parseResponse(response, "Não foi possível criar a conta.");
    const sessionObj = data?.session && typeof data.session === "object" ? data.session : data;
    const rawUser = data?.user || sessionObj?.user || null;

    if (sessionObj?.access_token && rawUser) {
      const normalized = this.#normalizeAuthPayload(data);
      normalized.user.isAdmin = await this.#queryDatabaseAdminFlag(
        normalized.accessToken,
        normalized.user.id
      ).catch(() => false);
      this.#setSession(normalized, "signed-up");
      return { requiresEmailConfirmation: false, user: this.getUser() };
    }

    return {
      requiresEmailConfirmation: true,
      user: rawUser ? this.#normalizeUser(rawUser) : null,
    };
  }

  async signInWithPassword({ email, password, captchaToken = "" }) {
    this.#assertConfigured();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPass = String(password || "");

    if (!cleanEmail || !cleanPass) {
      throw new Error("Preencha e-mail e senha para entrar.");
    }

    const payloadBody = { email: cleanEmail, password: cleanPass };
    if (captchaToken) {
      payloadBody.gotrue_meta_security = { captcha_token: String(captchaToken).trim() };
    }

    const response = await this.fetch(
      `${this.config.projectUrl}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: this.#baseHeaders(),
        body: JSON.stringify(payloadBody),
      }
    );

    const data = await this.#parseResponse(response, "E-mail ou senha inválidos.");
    const normalized = this.#normalizeAuthPayload(data);
    normalized.user.isAdmin = await this.#queryDatabaseAdminFlag(
      normalized.accessToken,
      normalized.user.id
    ).catch(() => false);
    this.#setSession(normalized, "signed-in");
    return this.getUser();
  }

  async signInWithMagicLink(email, { captchaToken = "" } = {}) {
    this.#assertConfigured();
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      throw new Error("Informe um e-mail válido para receber o link de acesso.");
    }

    const redirectTo = this.#getRedirectUrl();
    const payloadBody = {
      email: cleanEmail,
      create_user: true,
      options: { emailRedirectTo: redirectTo },
    };
    if (captchaToken) {
      payloadBody.gotrue_meta_security = { captcha_token: String(captchaToken).trim() };
    }

    const response = await this.fetch(`${this.config.projectUrl}/auth/v1/otp`, {
      method: "POST",
      headers: this.#baseHeaders(),
      body: JSON.stringify(payloadBody),
    });

    await this.#parseResponse(response, "Não foi possível enviar o link mágico.");
    return true;
  }

  getGoogleOAuthUrl() {
    this.#assertConfigured();
    const url = new URL(`${this.config.projectUrl}/auth/v1/authorize`);
    url.searchParams.set("provider", "google");
    url.searchParams.set("redirect_to", this.#getRedirectUrl());
    return url.toString();
  }

  signInWithGoogle() {
    window.location.assign(this.getGoogleOAuthUrl());
  }

  async resetPassword(email, { captchaToken = "" } = {}) {
    this.#assertConfigured();
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      throw new Error("Informe um e-mail válido para recuperar sua senha.");
    }

    const payloadBody = {
      email: cleanEmail,
      redirect_to: this.#getRedirectUrl(),
    };
    if (captchaToken) {
      payloadBody.gotrue_meta_security = { captcha_token: String(captchaToken).trim() };
    }

    const response = await this.fetch(`${this.config.projectUrl}/auth/v1/recover`, {
      method: "POST",
      headers: this.#baseHeaders(),
      body: JSON.stringify(payloadBody),
    });

    await this.#parseResponse(response, "Não foi possível enviar o e-mail de recuperação.");
    return true;
  }

  async refreshSession() {
    this.#assertConfigured();
    if (!this.session?.refreshToken) {
      throw new Error("Sessão expirada. Faça login novamente.");
    }

    const previousIsAdmin = Boolean(this.session?.user?.isAdmin);
    const response = await this.fetch(
      `${this.config.projectUrl}/auth/v1/token?grant_type=refresh_token`,
      {
        method: "POST",
        headers: this.#baseHeaders(),
        body: JSON.stringify({ refresh_token: this.session.refreshToken }),
      }
    );

    if (!response.ok) {
      this.#clearSession("signed-out");
      throw new Error("Sua sessão expirou. Entre novamente.");
    }

    const data = await response.json();
    const normalized = this.#normalizeAuthPayload(data);
    normalized.user.isAdmin = previousIsAdmin;
    this.#setSession(normalized, "token-refreshed");
    return this.getSession();
  }

  async signOut({ scope = "local" } = {}) {
    if (this.isConfigured() && this.session?.accessToken) {
      const logoutUrl =
        scope === "global"
          ? `${this.config.projectUrl}/auth/v1/logout?scope=global`
          : `${this.config.projectUrl}/auth/v1/logout`;
      try {
        await this.fetch(logoutUrl, {
          method: "POST",
          headers: this.#baseHeaders({
            Authorization: `Bearer ${this.session.accessToken}`,
          }),
        });
      } catch {
        // Logout local é garantido mesmo offline
      }
    }

    this.#clearSession("signed-out");
  }

  async signOutGlobal() {
    return this.signOut({ scope: "global" });
  }

  /* ------------------------------------------------------------------------
     Auxiliares Privados
     ------------------------------------------------------------------------ */

  async #queryDatabaseAdminFlag(accessToken, userId) {
    const headers = this.#baseHeaders({
      Authorization: `Bearer ${accessToken}`,
    });

    // Preferencial: função RPC SECURITY DEFINER `check_is_admin()`
    const rpcRes = await this.fetch(`${this.config.projectUrl}/rest/v1/rpc/check_is_admin`, {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });

    if (rpcRes.ok) {
      const value = await rpcRes.json();
      return value === true;
    }

    // Fallback: consulta direta protegida por RLS na própria linha do usuário
    if (userId) {
      const profileRes = await this.fetch(
        `${this.config.projectUrl}/rest/v1/library_profiles?user_id=eq.${encodeURIComponent(
          userId
        )}&select=is_admin&limit=1`,
        {
          method: "GET",
          headers,
        }
      );
      if (profileRes.ok) {
        const rows = await profileRes.json();
        return Boolean(Array.isArray(rows) && rows[0]?.is_admin === true);
      }
    }

    return false;
  }

  #getSessionStorage() {
    return this.isSessionStorageMode() ? this.sessionStorage : this.localStorage;
  }

  #persistSessionPayload(sessionPayload) {
    const serialized = JSON.stringify(sessionPayload);
    if (this.isSessionStorageMode()) {
      this.sessionStorage.setItem(STORAGE_KEYS.AUTH_SESSION, serialized);
      this.localStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
    } else {
      this.localStorage.setItem(STORAGE_KEYS.AUTH_SESSION, serialized);
      if (this.sessionStorage !== this.localStorage) {
        this.sessionStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
      }
    }
  }

  #isSessionExpiredByInactivity() {
    if (!this.isAuthenticated()) {
      return false;
    }
    try {
      const raw =
        this.#getSessionStorage().getItem(STORAGE_KEYS.AUTH_LAST_ACTIVITY) ||
        this.localStorage.getItem(STORAGE_KEYS.AUTH_LAST_ACTIVITY);
      if (!raw) {
        return false;
      }
      const lastActivity = Number(raw);
      return Number.isFinite(lastActivity) && Date.now() - lastActivity > this.inactivityTimeoutMs;
    } catch {
      return false;
    }
  }

  #startInactivityMonitor() {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    if (!this.activityEventsBound) {
      this.activityEventsBound = true;
      const onUserActivity = () => this.touchActivity();
      for (const evt of ["pointerdown", "keydown"]) {
        document.addEventListener(evt, onUserActivity, { passive: true });
      }
    }

    if (this.inactivityTimer) {
      window.clearInterval(this.inactivityTimer);
    }

    this.inactivityTimer = window.setInterval(() => {
      if (this.isAuthenticated() && this.#isSessionExpiredByInactivity()) {
        this.#clearSession("session-expired");
      }
    }, 60_000);
  }

  #stopInactivityMonitor() {
    if (this.inactivityTimer && typeof window !== "undefined") {
      window.clearInterval(this.inactivityTimer);
      this.inactivityTimer = null;
    }
  }

  #assertConfigured() {
    if (!this.isConfigured()) {
      throw new Error(
        "Configure primeiro a URL e a chave pública (anon key) do seu projeto Supabase."
      );
    }
  }

  #baseHeaders(extra = {}) {
    return {
      apikey: this.config.anonKey,
      "Content-Type": "application/json",
      ...extra,
    };
  }

  #getRedirectUrl() {
    if (typeof window === "undefined") {
      return "";
    }
    return `${window.location.origin}${window.location.pathname}`;
  }

  async #fetchRawUser(accessToken) {
    const response = await this.fetch(`${this.config.projectUrl}/auth/v1/user`, {
      method: "GET",
      headers: this.#baseHeaders({
        Authorization: `Bearer ${accessToken}`,
      }),
    });
    return this.#parseResponse(response, "Não foi possível validar sua sessão.");
  }

  async #parseResponse(response, fallbackMessage) {
    let payload = null;
    try {
      payload = stripDangerousKeys(await response.json());
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const msg =
        payload?.msg ||
        payload?.error_description ||
        payload?.message ||
        payload?.error ||
        fallbackMessage;
      throw new Error(msg);
    }

    return payload || {};
  }

  #normalizeAuthPayload(data) {
    const sessionObj = data?.session && typeof data.session === "object" ? data.session : data;
    const expiresIn = Number(sessionObj.expires_in || 3600);
    return {
      accessToken: sessionObj.access_token,
      refreshToken: sessionObj.refresh_token || "",
      expiresAt: Date.now() + expiresIn * 1000,
      user: this.#normalizeUser(data?.user || sessionObj?.user || {}),
    };
  }

  #normalizeUser(raw) {
    const metadata = raw.user_metadata || {};
    const email = raw.email || "";
    const displayName =
      metadata.display_name ||
      metadata.full_name ||
      metadata.name ||
      (email ? email.split("@")[0] : "Leitor");

    return {
      id: raw.id || "",
      email,
      displayName,
      avatarUrl: metadata.avatar_url || "",
      emailConfirmed: Boolean(raw.email_confirmed_at || raw.confirmed_at),
      isAdmin: Boolean(this.session?.user?.isAdmin),
    };
  }

  #setSession(nextSession, event) {
    this.session = nextSession;
    this.#persistSessionPayload(nextSession);
    this.touchActivity();
    this.#startInactivityMonitor();
    this.#notify(event);
  }

  #clearSession(event) {
    this.session = null;
    this.#stopInactivityMonitor();
    this.localStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
    this.localStorage.removeItem(STORAGE_KEYS.AUTH_LAST_ACTIVITY);
    if (this.sessionStorage !== this.localStorage) {
      this.sessionStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
      this.sessionStorage.removeItem(STORAGE_KEYS.AUTH_LAST_ACTIVITY);
    }
    this.#notify(event);
  }

  #notify(event) {
    const payload = {
      event,
      user: this.getUser(),
      isAuthenticated: this.isAuthenticated(),
      isConfigured: this.isConfigured(),
      isAdmin: this.isAdmin(),
    };
    for (const listener of this.listeners) {
      listener(payload);
    }
  }

  #loadConfig() {
    try {
      const raw = this.localStorage.getItem(STORAGE_KEYS.AUTH_CONFIG);
      if (raw) {
        const parsed = stripDangerousKeys(JSON.parse(raw));
        if (parsed?.projectUrl && parsed?.anonKey) {
          return {
            projectUrl: String(parsed.projectUrl).trim().replace(/\/+$/, ""),
            anonKey: String(parsed.anonKey).trim(),
          };
        }
      }
    } catch {
      // Fallback para defaultConfig
    }

    if (this.hasDefaultConfig()) {
      return {
        projectUrl: this.defaultConfig.projectUrl,
        anonKey: this.defaultConfig.anonKey,
      };
    }

    return { projectUrl: "", anonKey: "" };
  }

  #loadSession() {
    try {
      const raw =
        this.sessionStorage.getItem(STORAGE_KEYS.AUTH_SESSION) ||
        this.localStorage.getItem(STORAGE_KEYS.AUTH_SESSION);
      if (!raw) return null;
      const parsed = stripDangerousKeys(JSON.parse(raw));
      return parsed?.accessToken && parsed?.user?.id ? parsed : null;
    } catch {
      return null;
    }
  }
}
