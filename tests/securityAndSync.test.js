import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SECURITY_CONFIG, STORAGE_KEYS } from "../src/domain/constants.js";
import { CloudSyncRepository } from "../src/repositories/CloudSyncRepository.js";
import { StorageRepository } from "../src/repositories/StorageRepository.js";
import { AuthService } from "../src/services/AuthService.js";
import {
  isRestrictedNetworkHost,
  normalizeCoverUrl,
  stripDangerousKeys,
} from "../src/utils/validators.js";

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

describe("Segurança (Anti-SSRF IPv6, Prototype Pollution e Sessão)", () => {
  it("bloqueia endereços IPv4 privados, IPv6 link-local/ULA e IPv4 mapeado em IPv6", () => {
    const blockedHosts = [
      "localhost",
      "127.0.0.1",
      "10.0.0.5",
      "192.168.1.10",
      "169.254.169.254",
      "::1",
      "[fe80::1]",
      "[fc00::abcd]",
      "[fd12:3456::1]",
      "[::ffff:127.0.0.1]",
      "[::ffff:7f00:1]",
    ];

    for (const host of blockedHosts) {
      assert.equal(isRestrictedNetworkHost(host), true, `Deveria bloquear ${host}`);
    }

    assert.equal(isRestrictedNetworkHost("covers.openlibrary.org"), false);
    assert.throws(() => normalizeCoverUrl("https://[::ffff:127.0.0.1]/capa.jpg"));
    assert.throws(() => normalizeCoverUrl("https://[fe80::1]/capa.jpg"));
  });

  it("remove chaves perigosas (__proto__, constructor, prototype) recursivamente", () => {
    const raw = JSON.parse('{"title":"Duna","__proto__":{"polluted":true},"nested":{"constructor":"x"}}');
    const clean = stripDangerousKeys(raw);

    assert.equal(clean.title, "Duna");
    assert.equal(Object.prototype.hasOwnProperty.call(clean, "__proto__"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(clean.nested, "constructor"), false);
    assert.equal(({}).polluted, undefined);
  });

  it("usa timeout padrão de inatividade de 3 dias e aceita resposta aninhada de signUp", async () => {
    assert.equal(SECURITY_CONFIG.DEFAULT_INACTIVITY_TIMEOUT_MS, 3 * 24 * 60 * 60 * 1000);

    const storage = createMemoryStorage();
    const fakeFetch = async (url) => {
      if (String(url).includes("/auth/v1/signup")) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              session: {
                access_token: "jwt-token-123",
                refresh_token: "ref-456",
                expires_in: 3600,
              },
              user: {
                id: "user-1",
                email: "leitor@exemplo.com",
                user_metadata: { display_name: "Leitor" },
              },
            };
          },
        };
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return false;
        },
      };
    };

    const auth = new AuthService({
      storageEngine: storage,
      sessionStorageEngine: storage,
      fetchImpl: fakeFetch,
      defaultConfig: {
        projectUrl: "https://demo.supabase.co",
        anonKey: "anon-key-demo",
      },
    });

    const res = await auth.signUp({
      email: "leitor@exemplo.com",
      password: "Password123!",
      displayName: "Leitor",
    });

    assert.equal(res.requiresEmailConfirmation, false);
    assert.equal(auth.isAuthenticated(), true);
    assert.equal(auth.isAdmin(), false);
    assert.equal(auth.getUser().displayName, "Leitor");
  });
});

describe("CloudSyncRepository — Isolamento de Conta e Replace-Local", () => {
  it("limpa livros, categorias e tombstones locais ao chamar clearLocalUserData()", () => {
    const storage = createMemoryStorage();
    const localRepo = new StorageRepository(storage);
    const cloud = new CloudSyncRepository(localRepo, { storageEngine: storage });

    cloud.saveCategories([{ id: "c1", name: "Sci-Fi" }]);
    cloud.saveBooks([{ id: "b1", title: "Duna" }]);
    cloud.saveBooks([]); // gera tombstone para b1

    assert.equal(cloud.getTombstones().books.length, 1);

    cloud.clearLocalUserData();

    assert.equal(localRepo.loadBooks().length, 0);
    assert.equal(localRepo.loadCategories().length, 0);
    assert.equal(cloud.getTombstones().books.length, 0);
    assert.equal(storage.getItem(STORAGE_KEYS.TOMBSTONES), JSON.stringify({ books: [], categories: [] }));
  });

  it("zera o snapshot retornado em replace-local quando a conta remota ainda está vazia", async () => {
    const storage = createMemoryStorage();
    const localRepo = new StorageRepository(storage);
    localRepo.saveBooks([{ id: "guest_1", title: "Livro do Convidado" }]);

    const fakeRemote = {
      getProviderName: () => "FakeCloud",
      pullSnapshot: async () => null,
      pushSnapshot: async () => {},
      testConnection: async () => true,
    };

    const cloud = new CloudSyncRepository(localRepo, {
      storageEngine: storage,
      providerFactory: () => fakeRemote,
    });

    const result = await cloud.syncNow({ interactive: true, strategy: "replace-local" });
    assert.equal(result.action, "pulled");
    assert.deepEqual(result.snapshot.books, []);
    assert.deepEqual(result.snapshot.categories, []);
  });
});
