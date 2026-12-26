import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BOOK_FORMATS, READING_STATUS } from "../src/domain/constants.js";
import { StorageRepository } from "../src/repositories/StorageRepository.js";
import { resolveSeriesAgainstLibrary } from "../src/services/BookLookupService.js";
import { LibraryService } from "../src/services/LibraryService.js";
import { normalizeTags } from "../src/utils/validators.js";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

describe("Edição em massa expandida, total de volumes e tags ilimitadas", () => {
  it("atualiza em massa livros de uma coleção específica sem alterar outras séries", () => {
    const service = new LibraryService(new StorageRepository(createMemoryStorage()));
    const catMangas = service.addCategory({ name: "Mangás" });

    const v1 = service.addBook({
      title: "Code Geass Vol. 1",
      author: "Ichiro Okouchi",
      seriesName: "Code Geass",
      seriesVolume: 1,
    });
    const v2 = service.addBook({
      title: "Code Geass Vol. 2",
      author: "Ichiro Okouchi",
      seriesName: "Code Geass",
      seriesVolume: 2,
    });
    const other = service.addBook({
      title: "Duna",
      author: "Frank Herbert",
      seriesName: "Crônicas de Duna",
      seriesVolume: 1,
    });

    const seriesIds = service
      .getAllBooks()
      .filter((b) => b.seriesName.toLowerCase() === "code geass")
      .map((b) => b.id);

    const updated = service.bulkUpdateBooks(seriesIds, {
      categoryId: catMangas.id,
      status: READING_STATUS.READ,
      format: BOOK_FORMATS.MANGA,
      seriesTotalVolumes: 8,
      publisher: "JBC",
      addTags: ["coleção", "mecha"],
    });

    assert.equal(updated, 2);
    for (const id of [v1.id, v2.id]) {
      const book = service.getBookById(id);
      assert.equal(book.categoryId, catMangas.id);
      assert.equal(book.status, READING_STATUS.READ);
      assert.equal(book.format, BOOK_FORMATS.MANGA);
      assert.equal(book.seriesTotalVolumes, 8);
      assert.equal(book.publisher, "JBC");
      assert.equal(book.hasTag("mecha"), true);
    }

    const untouched = service.getBookById(other.id);
    assert.equal(untouched.categoryId, null);
    assert.equal(untouched.publisher, "");
  });

  it("atualiza em massa todos os livros de uma categoria (incluindo Sem categoria)", () => {
    const service = new LibraryService(new StorageRepository(createMemoryStorage()));
    const catSciFi = service.addCategory({ name: "Sci-Fi" });

    const b1 = service.addBook({ title: "Fundação", author: "Isaac Asimov" });
    const b2 = service.addBook({ title: "Eu, Robô", author: "Isaac Asimov" });
    const b3 = service.addBook({
      title: "Livro na Wishlist",
      author: "Autor",
      isWishlist: true,
    });

    const uncategorizedIds = service
      .getAllBooks()
      .filter((b) => !b.isWishlist && !b.categoryId)
      .map((b) => b.id);

    const updated = service.bulkUpdateBooks(uncategorizedIds, {
      categoryId: catSciFi.id,
      shelfLocation: "Estante A • Prateleira 3",
    });

    assert.equal(updated, 2);
    assert.equal(service.getBookById(b1.id).categoryId, catSciFi.id);
    assert.equal(service.getBookById(b2.id).shelfLocation, "Estante A • Prateleira 3");
    assert.equal(service.getBookById(b3.id).categoryId, null);
  });

  it("autopreenche seriesTotalVolumes e sugere próximo volume com base na coleção existente", () => {
    const service = new LibraryService(new StorageRepository(createMemoryStorage()));
    service.addBook({
      title: "Kaiju No. 8 Vol. 1",
      author: "Naoya Matsumoto",
      seriesName: "Kaiju No. 8",
      seriesVolume: 1,
      seriesTotalVolumes: 14,
    });

    const summary = service.getSeriesSummary();
    const resolved = resolveSeriesAgainstLibrary({
      title: "Kaiju No. 8",
      seriesName: "kaiju no. 8",
      seriesVolume: null,
      existingSeries: summary.map((s) => ({
        name: s.name,
        totalVolumes: s.declaredTotal ?? s.totalExpected,
        books: s.books,
      })),
    });

    assert.equal(resolved.matchedExisting, true);
    assert.equal(resolved.seriesName, "Kaiju No. 8");
    assert.equal(resolved.seriesVolume, 2);
    assert.equal(resolved.seriesTotalVolumes, 14);
  });

  it("suporta tags sem limite artificial preservando deduplicação case-insensitive", () => {
    const rawTags = Array.from({ length: 20 }, (_, i) => `tag-${i + 1}`);
    const withDuplicates = [...rawTags, "TAG-1", "#tag-5"];
    const normalized = normalizeTags(withDuplicates);
    assert.equal(normalized.length, 20);

    const service = new LibraryService(new StorageRepository(createMemoryStorage()));
    const book = service.addBook({
      title: "Livro com Muitas Tags",
      author: "Autor Teste",
      tags: normalized,
    });
    assert.equal(book.tags.length, 20);
    assert.equal(book.hasTag("tag-20"), true);
  });
});
