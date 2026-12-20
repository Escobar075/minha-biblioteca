import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { READING_STATUS } from "../src/domain/constants.js";
import { StorageRepository } from "../src/repositories/StorageRepository.js";
import { LibraryService } from "../src/services/LibraryService.js";
import { SiteConfigService } from "../src/services/SiteConfigService.js";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

describe("Minha Biblioteca v4.0 — Volumes Faltantes, Releituras, Retrospectiva e Curadoria", () => {
  it("calcula volumes faltantes em uma série e adiciona à Lista de Desejos em 1 clique", () => {
    const service = new LibraryService(new StorageRepository(createMemoryStorage()));

    service.addBook({
      title: "Code Geass Vol. 2",
      author: "Ichiro Okouchi",
      seriesName: "Code Geass",
      seriesVolume: 2,
      seriesTotalVolumes: 8,
    });
    service.addBook({
      title: "Code Geass Vol. 5",
      author: "Ichiro Okouchi",
      seriesName: "Code Geass",
      seriesVolume: 5,
      seriesTotalVolumes: 8,
    });

    const [series] = service.getSeriesSummary();
    assert.deepEqual(series.missingVolumes, [1, 3, 4, 6, 7, 8]);

    const added = service.addMissingVolumesToWishlist({
      seriesName: series.name,
      volumes: [1, 3],
      totalVolumes: series.totalExpected,
      author: series.primaryAuthor,
    });

    assert.equal(added.length, 2);
    assert.equal(added[0].isWishlist, true);
    assert.equal(added[0].seriesVolume, 1);

    const [updatedSeries] = service.getSeriesSummary();
    assert.deepEqual(updatedSeries.missingVolumes, [4, 6, 7, 8]);
    assert.equal(updatedSeries.wishlistCount, 2);
  });

  it("registra histórico de releituras sem sobrescrever a primeira leitura e contabiliza na retrospectiva", () => {
    const service = new LibraryService(new StorageRepository(createMemoryStorage()));

    const book = service.addBook({
      title: "Duna",
      author: "Frank Herbert",
      pages: 680,
      status: READING_STATUS.READ,
      rating: 5,
      startedAt: "2024-01-05",
      finishedAt: "2024-02-01",
    });

    const updated = service.addRereadEntry(book.id, {
      startedAt: "2026-06-01",
      finishedAt: "2026-06-20",
      rating: 5,
      notes: "Ainda melhor na segunda leitura.",
    });

    assert.equal(updated.finishedAt, "2024-02-01");
    assert.equal(updated.readingHistory.length, 1);
    assert.equal(updated.getReadCount(), 2);

    const recap2026 = service.getAnnualRecapData(2026);
    assert.equal(recap2026.readThisYear, 1);
    assert.equal(recap2026.rereadsThisYear, 1);
    assert.equal(recap2026.pagesReadThisYear, 680);
    assert.equal(recap2026.topAuthors[0].name, "Frank Herbert");
  });

  it("carrega livros de exemplo a partir da curadoria dinâmica do SiteConfigService", () => {
    const siteCfg = new SiteConfigService({ storageEngine: createMemoryStorage() });
    const normalized = siteCfg.previewConfig({
      customSampleBooks: [
        {
          title: "Um Conto de Natal",
          author: "Charles Dickens",
          categoryName: "Especial de Natal",
          year: 1843,
          pages: 128,
        },
      ],
    });

    const service = new LibraryService(new StorageRepository(createMemoryStorage()));
    const added = service.loadSampleData(normalized.customSampleBooks);
    assert.equal(added, 1);
    assert.equal(service.getAllBooks()[0].title, "Um Conto de Natal");
    assert.equal(service.getCategories()[0].name, "Especial de Natal");
  });
});
