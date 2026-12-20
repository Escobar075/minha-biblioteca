import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BOOK_FORMATS, READING_STATUS } from "../src/domain/constants.js";
import { StorageRepository } from "../src/repositories/StorageRepository.js";
import { LibraryService } from "../src/services/LibraryService.js";
import { parseCsvToBookRecords } from "../src/utils/CsvSerializer.js";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

describe("Minha Biblioteca v4.1 — Bulk Actions, Skoob/Goodreads, Orçamento, Diário e Estantes Inteligentes", () => {
  it("executa edição em massa (categoria, localização física, formato e tags)", () => {
    const service = new LibraryService(new StorageRepository(createMemoryStorage()));
    const cat = service.addCategory({ name: "Fantasia" });
    const b1 = service.addBook({ title: "Livro 1", author: "Autor A" });
    const b2 = service.addBook({ title: "Livro 2", author: "Autor B" });

    const count = service.bulkUpdateBooks([b1.id, b2.id], {
      categoryId: cat.id,
      shelfLocation: "Sala • Prateleira 1",
      format: BOOK_FORMATS.HARDCOVER,
      addTags: "coleção, favorito",
    });

    assert.equal(count, 2);
    const updated1 = service.getBookById(b1.id);
    assert.equal(updated1.categoryId, cat.id);
    assert.equal(updated1.shelfLocation, "Sala • Prateleira 1");
    assert.equal(updated1.format, BOOK_FORMATS.HARDCOVER);
    assert.ok(updated1.hasTag("coleção"));
  });

  it("importa CSV do Goodreads (ISBN com fórmula) e do Skoob (datas DD/MM/YYYY)", () => {
    const goodreadsCsv = [
      "Title,Author,ISBN13,My Rating,Publisher,Binding,Number of Pages,Year Published,Date Read,Exclusive Shelf,Bookshelves",
      '"Dune","Frank Herbert","=\"9780441172719\"",5,"Ace","Paperback",688,1965,2026/05/12,read,"sci-fi, classics"',
    ].join("\n");

    const grRecords = parseCsvToBookRecords(goodreadsCsv);
    assert.equal(grRecords.length, 1);
    assert.equal(grRecords[0].isbn, "9780441172719");
    assert.equal(grRecords[0].publisher, "Ace");
    assert.equal(grRecords[0].format, BOOK_FORMATS.PAPERBACK);
    assert.equal(grRecords[0].finishedAt, "2026-05-12");
    assert.equal(grRecords[0].status, READING_STATUS.READ);

    const skoobCsv = [
      "Título;Autor;Editora;Ano;Páginas;ISBN;Nota;Estante;Lido em",
      "Trono de Vidro;Sarah J. Maas;Galera Record;2013;392;9788501401380;5;Quero ler;15/08/2026",
    ].join("\n");

    const skRecords = parseCsvToBookRecords(skoobCsv);
    assert.equal(skRecords.length, 1);
    assert.equal(skRecords[0].isWishlist, true);
    assert.equal(skRecords[0].finishedAt, "2026-08-15");
    assert.equal(skRecords[0].publisher, "Galera Record");
  });

  it("calcula orçamento do acervo, custo dos desejos, streak e previsão de término", () => {
    const service = new LibraryService(new StorageRepository(createMemoryStorage()));
    const b1 = service.addBook({
      title: "O Nome do Vento",
      author: "Patrick Rothfuss",
      pages: 656,
      price: "59,90",
      format: BOOK_FORMATS.HARDCOVER,
      status: READING_STATUS.READING,
    });
    service.addBook({
      title: "O Temor do Sábio",
      author: "Patrick Rothfuss",
      price: 74.5,
      isWishlist: true,
    });

    service.addReadingSession(b1.id, { date: "2026-12-19", pagesDelta: 40 });
    service.addReadingSession(b1.id, { date: "2026-12-20", pagesDelta: 60 });

    const stats = service.getStatistics(2026);
    assert.equal(stats.totalInvested, 59.9);
    assert.equal(stats.wishlistEstimatedCost, 74.5);

    const diary = service.getReadingDiaryStats(2026, "2026-12-20");
    assert.equal(diary.currentStreak, 2);
    assert.equal(diary.avgPagesPerDay, 50);
    assert.equal(diary.activeBookEstimates.length, 1);
    assert.equal(diary.activeBookEstimates[0].remainingPages, 556);
    assert.equal(diary.activeBookEstimates[0].estimatedDays, 12);
  });

  it("cria e consulta Estantes Inteligentes com múltiplos critérios", () => {
    const service = new LibraryService(new StorageRepository(createMemoryStorage()));
    service.addBook({ title: "Calhamaço", author: "Autor", pages: 520, status: READING_STATUS.SHELF });
    service.addBook({ title: "Curto", author: "Autor", pages: 180, status: READING_STATUS.SHELF });
    service.addBook({ title: "Já Lido", author: "Autor", pages: 600, status: READING_STATUS.READ });

    const smart = service.addSmartShelf({
      name: "Não lidos +400 págs",
      criteria: { status: READING_STATUS.SHELF, minPages: 400 },
    });

    const results = service.querySmartShelf(smart.id);
    assert.equal(results.length, 1);
    assert.equal(results[0].title, "Calhamaço");
  });
});
