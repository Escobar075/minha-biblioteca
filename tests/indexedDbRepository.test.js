import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { STORAGE_KEYS } from "../src/domain/constants.js";
import { IndexedDbRepository } from "../src/repositories/IndexedDbRepository.js";
import { LibraryService } from "../src/services/LibraryService.js";

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

function createFakeIndexedDbFactory() {
  const stores = new Map();

  function getStoreMap(name) {
    if (!stores.has(name)) {
      stores.set(name, new Map());
    }
    return stores.get(name);
  }

  return {
    open(dbName) {
      const request = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      };

      queueMicrotask(() => {
        const kv = getStoreMap(dbName);
        const db = {
          objectStoreNames: { contains: () => true },
          createObjectStore() {},
          transaction() {
            return {
              objectStore() {
                return {
                  get(key) {
                    const req = { result: undefined, onsuccess: null, onerror: null };
                    queueMicrotask(() => {
                      req.result = kv.has(key) ? structuredClone(kv.get(key)) : undefined;
                      if (req.onsuccess) req.onsuccess();
                    });
                    return req;
                  },
                  put(value, key) {
                    const req = { result: key, onsuccess: null, onerror: null };
                    queueMicrotask(() => {
                      kv.set(key, structuredClone(value));
                      if (req.onsuccess) req.onsuccess();
                    });
                    return req;
                  },
                };
              },
            };
          },
        };

        request.result = db;
        if (request.onupgradeneeded) {
          request.onupgradeneeded({ target: { result: db } });
        }
        if (request.onsuccess) {
          request.onsuccess({ target: { result: db } });
        }
      });

      return request;
    },
  };
}

describe("IndexedDbRepository", () => {
  it("migra dados legados do localStorage para IndexedDB na primeira inicialização", async () => {
    const legacyBooks = [
      { id: "b1", title: "Duna", author: "Frank Herbert", shelfLocation: "Sala • Estante A" },
    ];
    const fallbackStorage = createMemoryStorage({
      [STORAGE_KEYS.BOOKS]: JSON.stringify(legacyBooks),
    });
    const idbFactory = createFakeIndexedDbFactory();

    const repo = new IndexedDbRepository({ idbFactory, fallbackStorage });
    await repo.init();

    assert.equal(repo.usingIndexedDb, true);
    assert.equal(repo.loadBooks().length, 1);
    assert.equal(repo.loadBooks()[0].shelfLocation, "Sala • Estante A");

    // Cria segunda instância com localStorage vazio para provar que foi persistido no IndexedDB
    const secondRepo = new IndexedDbRepository({
      idbFactory,
      fallbackStorage: createMemoryStorage(),
    });
    await secondRepo.init();
    assert.equal(secondRepo.loadBooks().length, 1);
    assert.equal(secondRepo.loadBooks()[0].title, "Duna");
  });

  it("integra-se com LibraryService para cadastro em lote e filtro por localização física", async () => {
    const repo = new IndexedDbRepository({
      idbFactory: createFakeIndexedDbFactory(),
      fallbackStorage: createMemoryStorage(),
    });
    await repo.init();

    const service = new LibraryService(repo);
    const batchResult = service.addBooksBatch([
      {
        title: "Código Limpo",
        author: "Robert C. Martin",
        isbn: "9788576082675",
        shelfLocation: "Escritório • Prateleira 1",
      },
      {
        title: "Código Limpo (duplicado)",
        author: "Robert C. Martin",
        isbn: "978-8576082675",
        shelfLocation: "Escritório • Prateleira 1",
      },
      {
        title: "Neuromancer",
        author: "William Gibson",
        isbn: "9788576573005",
        shelfLocation: "Sala • Estante B",
      },
    ]);

    assert.equal(batchResult.addedCount, 2);
    assert.equal(batchResult.skippedCount, 1);

    const locations = service.getShelfLocations();
    assert.equal(locations.length, 2);

    const officeBooks = service.queryBooks({ shelfLocation: "Escritório • Prateleira 1" });
    assert.equal(officeBooks.length, 1);
    assert.equal(officeBooks[0].title, "Código Limpo");

    await repo.flush();
    assert.equal(repo.getStorageInfo().engine, "IndexedDB");
    assert.equal(repo.getStorageInfo().bookCount, 2);
  });
});
