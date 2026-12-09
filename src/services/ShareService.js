import { normalizeSlug, stripDangerousKeys } from "../utils/validators.js";

/**
 * Serviço de geração e leitura de links públicos somente leitura para
 * Lista de Desejos, Favoritos ou Acervo completo.
 */
export class ShareService {
  constructor({ cloudRepository }) {
    this.cloudRepository = cloudRepository;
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
