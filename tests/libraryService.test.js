import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { READING_STATUS, VIRTUAL_CATEGORIES } from "../src/domain/constants.js";
import { StorageRepository } from "../src/repositories/StorageRepository.js";
import { LibraryService } from "../src/services/LibraryService.js";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

describe("LibraryService", () => {
  it("executa CRUD completo e move livros para Sem categoria ao excluir categoria", () => {
    const repo = new StorageRepository(createMemoryStorage());
    const service = new LibraryService(repo);

    const cat = service.addCategory({ name: "Tecnologia", color: "#2f5249" });
    const book = service.addBook({
      title: "Código Limpo",
      author: "Robert C. Martin",
      categoryId: cat.id,
      pages: 425,
    });

    assert.equal(service.getCategoryCounts()[cat.id], 1);
    service.deleteCategory(cat.id);

    const reloaded = service.getBookById(book.id);
    assert.equal(reloaded.categoryId, null);
    assert.equal(service.getCategoryCounts()[VIRTUAL_CATEGORIES.UNCATEGORIZED], 1);
  });

  it("automatiza status e datas ao atualizar progresso de leitura até 100%", () => {
    const repo = new StorageRepository(createMemoryStorage());
    const service = new LibraryService(repo);

    const book = service.addBook({
      title: "Arquitetura Limpa",
      author: "Robert C. Martin",
      pages: 400,
    });

    const half = service.updateReadingProgress(book.id, 200);
    assert.equal(half.status, READING_STATUS.READING);
    assert.ok(half.startedAt);
    assert.equal(half.finishedAt, null);

    const done = service.updateReadingProgress(book.id, 400);
    assert.equal(done.status, READING_STATUS.READ);
    assert.ok(done.finishedAt);
  });

  it("agrupa séries e calcula barra de conclusão corretamente", () => {
    const repo = new StorageRepository(createMemoryStorage());
    const service = new LibraryService(repo);

    service.addBook({
      title: "Duna",
      author: "Frank Herbert",
      seriesName: "Crônicas de Duna",
      seriesVolume: 1,
      seriesTotalVolumes: 4,
      status: READING_STATUS.READ,
    });
    service.addBook({
      title: "Messias de Duna",
      author: "Frank Herbert",
      seriesName: "Crônicas de Duna",
      seriesVolume: 2,
      seriesTotalVolumes: 4,
      status: READING_STATUS.READ,
    });
    service.addBook({
      title: "Filhos de Duna",
      author: "Frank Herbert",
      seriesName: "Crônicas de Duna",
      seriesVolume: 3,
      seriesTotalVolumes: 4,
      isWishlist: true,
    });

    const series = service.getSeriesSummary();
    assert.equal(series.length, 1);
    assert.equal(series[0].name, "Crônicas de Duna");
    assert.equal(series[0].ownedCount, 2);
    assert.equal(series[0].wishlistCount, 1);
    assert.equal(series[0].readCount, 2);
    assert.equal(series[0].totalExpected, 4);
    assert.equal(series[0].readPercentage, 50);
  });

  it("omite dados privados (empréstimos e notas) no payload de compartilhamento público", () => {
    const repo = new StorageRepository(createMemoryStorage());
    const service = new LibraryService(repo);

    service.addBook({
      title: "Dom Casmurro",
      author: "Machado de Assis",
      status: READING_STATUS.LENT,
      loan: { lentTo: "Pessoa Privada", lentAt: "2026-10-01" },
      notes: "Anotação particular",
    });

    const shared = service.getShareableData();
    assert.equal(shared.books.length, 1);
    assert.equal(shared.books[0].loan, undefined);
    assert.equal(shared.books[0].notes, undefined);
  });
});
