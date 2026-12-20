import { normalizeSlug, stripDangerousKeys } from "../utils/validators.js";

/**
 * Serviço de geração, leitura e compartilhamento nativo (Web Share API)
 * de links públicos somente leitura e cards visuais (Retrospectiva PNG).
 */
export class ShareService {
  constructor({ cloudRepository, navigatorApi = null } = {}) {
    this.cloudRepository = cloudRepository;
    this.nav = navigatorApi || (typeof navigator !== "undefined" ? navigator : null);
  }

  canNativeShare() {
    return Boolean(this.nav && typeof this.nav.share === "function");
  }

  canNativeShareFile(file) {
    if (!this.canNativeShare()) return false;
    if (typeof this.nav.canShare !== "function") return false;
    try {
      return Boolean(this.nav.canShare({ files: [file] }));
    } catch {
      return false;
    }
  }

  /**
   * Compartilha uma URL via Web Share API (WhatsApp, Telegram, Instagram etc.)
   * com fallback automático para a área de transferência em navegadores desktop.
   */
  async shareLink({ title, text = "", url }) {
    if (!url) {
      throw new Error("URL de compartilhamento inválida.");
    }

    if (this.canNativeShare()) {
      try {
        await this.nav.share({ title, text, url });
        return { method: "native" };
      } catch (error) {
        if (error?.name === "AbortError") {
          return { method: "cancelled" };
        }
      }
    }

    if (this.nav?.clipboard && typeof this.nav.clipboard.writeText === "function") {
      await this.nav.clipboard.writeText(url);
      return { method: "clipboard" };
    }

    return { method: "manual", url };
  }

  /**
   * Compartilha uma imagem Blob (ex.: Card PNG da Retrospectiva) via Web Share API
   * com fallback automático para download direto do arquivo PNG.
   */
  async shareImageBlob({ blob, filename, title, text = "" }) {
    if (!blob) {
      throw new Error("Imagem inválida para compartilhamento.");
    }

    if (typeof File !== "undefined") {
      const file = new File([blob], filename, { type: blob.type || "image/png" });
      if (this.canNativeShareFile(file)) {
        try {
          await this.nav.share({ files: [file], title, text });
          return { method: "native" };
        } catch (error) {
          if (error?.name === "AbortError") {
            return { method: "cancelled" };
          }
        }
      }
    }

    if (typeof URL !== "undefined" && typeof document !== "undefined") {
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(objectUrl);
    }

    return { method: "download" };
  }

  buildPublicProfileUrl(slug, tab = "desejos") {
    const cleanSlug = normalizeSlug(slug);
    if (!cleanSlug) {
      throw new Error("Informe um apelido (slug) válido para gerar o link público.");
    }

    const base = `${window.location.origin}${window.location.pathname}`;
    const url = new URL(base);
    url.searchParams.set("perfil", cleanSlug);
    url.searchParams.set("aba", tab);
    return url.toString();
  }

  buildStandaloneShareUrl({ ownerName, tab = "desejos", books = [] }) {
    const compact = {
      n: String(ownerName || "Minha Biblioteca").slice(0, 50),
      t: tab,
      b: books.slice(0, 60).map((book) => ({
        t: book.title,
        a: book.author,
        s: book.seriesName || "",
        v: book.seriesVolume ?? null,
        st: book.status,
        w: book.isWishlist ? 1 : 0,
        r: book.rating ?? null,
        y: book.year ?? null,
        c: book.coverUrl || "",
      })),
    };

    const encoded = this.#encodeBase64Url(JSON.stringify(compact));
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = new URL(base);
    url.searchParams.set("compartilhado", encoded);
    url.searchParams.set("aba", tab);
    return url.toString();
  }

  parseShareParamsFromUrl(search = window.location.search) {
    const params = new URLSearchParams(search);
    const slug = normalizeSlug(params.get("perfil") || "");
    const encoded = params.get("compartilhado") || "";
    const tab = params.get("aba") || "desejos";

    if (slug) {
      return { mode: "profile", slug, tab };
    }
    if (encoded) {
      return { mode: "standalone", encoded, tab };
    }
    return null;
  }

  async loadSharedView(shareParams) {
    if (shareParams.mode === "standalone") {
      const parsed = stripDangerousKeys(JSON.parse(this.#decodeBase64Url(shareParams.encoded)));
      const books = (Array.isArray(parsed?.b) ? parsed.b : []).map((item) => ({
        title: item.t || "Sem título",
        author: item.a || "Autor desconhecido",
        seriesName: item.s || "",
        seriesVolume: item.v ?? null,
        status: item.st || "shelf",
        isWishlist: Boolean(item.w),
        rating: item.r ?? null,
        year: item.y ?? null,
        coverUrl: item.c || "",
        tags: [],
      }));

      return {
        displayName: parsed?.n || "Biblioteca Compartilhada",
        allowedTabs: [shareParams.tab],
        activeTab: shareParams.tab,
        books,
        categories: [],
        updatedAt: null,
      };
    }

    const supabaseRepo = this.cloudRepository.getActiveSupabaseRepository();
    if (!supabaseRepo) {
      throw new Error(
        "Este link de perfil requer a configuração do projeto Supabase no aplicativo."
      );
    }

    const profile = stripDangerousKeys(
      await supabaseRepo.fetchPublicProfileBySlug(shareParams.slug)
    );
    if (!profile || !profile.public_snapshot) {
      throw new Error("Perfil não encontrado ou configurado como privado.");
    }

    const allowedTabs = [];
    if (profile.share_wishlist) allowedTabs.push("desejos");
    if (profile.share_favorites) allowedTabs.push("favoritos");
    if (profile.share_library) allowedTabs.push("acervo");

    if (allowedTabs.length === 0) {
      throw new Error("O dono deste perfil não habilitou nenhuma aba pública.");
    }

    const activeTab = allowedTabs.includes(shareParams.tab) ? shareParams.tab : allowedTabs[0];

    return {
      displayName: profile.display_name || `@${profile.slug}`,
      slug: profile.slug,
      allowedTabs,
      activeTab,
      books: Array.isArray(profile.public_snapshot.books) ? profile.public_snapshot.books : [],
      categories: Array.isArray(profile.public_snapshot.categories)
        ? profile.public_snapshot.categories
        : [],
      updatedAt: profile.updated_at || null,
    };
  }

  #encodeBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = "";
    for (const b of bytes) {
      binary += String.fromCharCode(b);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  #decodeBase64Url(encoded) {
    const padded = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
}
