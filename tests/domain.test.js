import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Book } from "../src/domain/Book.js";
import { Category } from "../src/domain/Category.js";
import { READING_STATUS } from "../src/domain/constants.js";

describe("Entidades de Domínio (Book e Category)", () => {
  it("cria Book válido com série, progresso percentual e busca integrada", () => {
    const book = new Book({
      title: "Duna",
      author: "Frank Herbert",
      seriesName: "Crônicas de Duna",
      seriesVolume: 1,
      seriesTotalVolumes: 6,
      pages: 680,
      currentPage: 340,
      status: READING_STATUS.READING,
      tags: ["sci-fi", "favorito"],
      quotes: [{ text: "O medo é o assassino da mente.", page: 18 }],
    });

    assert.equal(book.getSeriesBadgeText(), "Crônicas de Duna • #1/6");
    assert.deepEqual(book.getReadingProgress(), {
      percentage: 50,
      currentPage: 340,
      totalPages: 680,
    });
    assert.equal(book.matchesQuery("assassino da mente"), true);
    assert.equal(book.matchesQuery("crônicas de duna"), true);
    assert.equal(book.hasTag("SCI-FI"), true);
  });

  it("impede criação de Book sem título/autor ou com término anterior ao início", () => {
    assert.throws(() => new Book({ title: "", author: "Autor" }));
    assert.throws(() => new Book({ title: "Livro", author: "   " }));
    assert.throws(
      () =>
        new Book({
          title: "Livro",
          author: "Autor",
          startedAt: "2026-05-10",
          finishedAt: "2026-05-01",
        })
    );
  });

  it("identifica empréstimo atrasado corretamente", () => {
    const lent = new Book({
      title: "Dom Casmurro",
      author: "Machado de Assis",
      status: READING_STATUS.LENT,
      loan: { lentTo: "Carlos", lentAt: "2026-01-01", dueDate: "2026-01-15" },
    });

    assert.equal(lent.isOverdueLoan("2026-01-20"), true);
    assert.equal(lent.isOverdueLoan("2026-01-10"), false);
  });

  it("mantém imutabilidade e atualiza updatedAt em Category.withUpdates()", () => {
    const cat = new Category({
      name: "Ficção",
      color: "#3b6ea5",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    const renamed = cat.withUpdates({ name: "Ficção Científica" });

    assert.equal(cat.name, "Ficção");
    assert.equal(renamed.name, "Ficção Científica");
    assert.equal(renamed.id, cat.id);
    assert.notEqual(renamed.updatedAt, cat.updatedAt);
  });
});
