import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Book } from "../src/domain/Book.js";
import { BOOK_FORMATS, BOX_COVER_TYPES, READING_STATUS } from "../src/domain/constants.js";
import { StorageRepository } from "../src/repositories/StorageRepository.js";
import { extractBoxInfo } from "../src/services/BookLookupService.js";
import { LibraryService } from "../src/services/LibraryService.js";
import { parseCsvToBookRecords, serializeBooksToCsv } from "../src/utils/CsvSerializer.js";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

describe("Box / Coleção — Capa interna, Checklist com títulos e Estatísticas por volume", () => {
  it("armazena tipo de capa do box, títulos por volume e sincroniza status automaticamente", () => {
    const book = new Book({
      title: "Box Sherlock Holmes — Obra Completa",
      author: "Arthur Conan Doyle",
      format: BOOK_FORMATS.BOX,
      boxCoverType: BOX_COVER_TYPES.HARDCOVER,
      boxVolumes: [
        { title: "Um Estudo em Vermelho", read: true, finishedAt: "2026-03-10" },
        { title: "O Signo dos Quatro", read: true, finishedAt: "2026-04-02" },
        { title: "O Cão dos Baskerville", read: false },
        { title: "O Vale do Medo", read: false },
      ],
    });

    assert.equal(book.getFormatDisplayLabel(), "Box • Capa dura");
    assert.equal(book.status, READING_STATUS.READING);
    assert.deepEqual(book.getBoxProgress(), { readCount: 2, totalCount: 4, percentage: 50 });
    assert.equal(book.getVolumeCount(), 4);
    assert.equal(book.matchesQuery("baskerville"), true);
  });

  it("alterna leitura de volumes via toggleBoxVolume e conta cada volume como um livro nas estatísticas", () => {
    const repo = new StorageRepository(createMemoryStorage());
    const service = new LibraryService(repo);
    const currentYear = new Date().getFullYear();

    const box = service.addBook({
      title: "Box Crepúsculo",
      author: "Stephenie Meyer",
      format: BOOK_FORMATS.BOX,
      boxCoverType: BOX_COVER_TYPES.PAPERBACK,
      boxVolumes: [
        { title: "Crepúsculo", read: true, finishedAt: `${currentYear}-02-10` },
        { title: "Lua Nova", read: true, finishedAt: `${currentYear}-03-12` },
        { title: "Eclipse", read: false },
        { title: "Amanhecer", read: false },
      ],
    });

    let stats = service.getStatistics(currentYear);
    assert.equal(stats.totalOwned, 4);
    assert.equal(stats.totalReadAllTime, 2);
    assert.equal(stats.readThisYear, 2);

    const after3 = service.toggleBoxVolume(box.id, box.boxVolumes[2].id);
    assert.equal(after3.status, READING_STATUS.READING);
    assert.equal(after3.getBoxProgress().readCount, 3);

    const after4 = service.toggleBoxVolume(box.id, after3.boxVolumes[3].id);
    assert.equal(after4.status, READING_STATUS.READ);
    assert.equal(after4.getBoxProgress().percentage, 100);

    stats = service.getStatistics(currentYear);
    assert.equal(stats.readThisYear, 4);
    assert.equal(stats.totalReadAllTime, 4);
  });

  it("detecta Box, capa dura/brochura e quantidade de volumes no lookup externo", () => {
    const sherlock = extractBoxInfo({
      title: "Box Sherlock Holmes - Obra Completa - Capa Dura - 4 volumes",
    });
    assert.equal(sherlock.isBox, true);
    assert.equal(sherlock.format, "box");
    assert.equal(sherlock.boxCoverType, "hardcover");
    assert.equal(sherlock.boxVolumeCount, 4);

    const twilight = extractBoxInfo({
      title: "Box Saga Crepúsculo",
      subtitle: "Coleção com 4 livros - Brochura",
    });
    assert.equal(twilight.isBox, true);
    assert.equal(twilight.boxCoverType, "paperback");
    assert.equal(twilight.boxVolumeCount, 4);
  });

  it("preserva capa do box e checklist de volumes ao exportar e reimportar CSV", () => {
    const box = new Book({
      title: "Box Sherlock Holmes",
      author: "Arthur Conan Doyle",
      format: BOOK_FORMATS.BOX,
      boxCoverType: BOX_COVER_TYPES.HARDCOVER,
      boxVolumes: [
        { title: "Um Estudo em Vermelho", read: true },
        { title: "O Cão dos Baskerville", read: false },
      ],
    });

    const csv = serializeBooksToCsv([box], new Map());
    const parsed = parseCsvToBookRecords(csv);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].format, BOOK_FORMATS.BOX);
    assert.equal(parsed[0].boxCoverType, BOX_COVER_TYPES.HARDCOVER);
    assert.equal(parsed[0].boxVolumes.length, 2);
    assert.equal(parsed[0].boxVolumes[0].title, "Um Estudo em Vermelho");
    assert.equal(parsed[0].boxVolumes[0].read, true);
    assert.equal(parsed[0].boxVolumes[1].title, "O Cão dos Baskerville");
    assert.equal(parsed[0].boxVolumes[1].read, false);
  });
});
