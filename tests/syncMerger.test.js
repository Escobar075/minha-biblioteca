import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mergeLibraries, mergeRecordsById } from "../src/utils/SyncMerger.js";

describe("SyncMerger (Merge Granular Offline-First)", () => {
  it("preserva edições concorrentes offline em livros diferentes sem sobrescrever", () => {
    const localState = {
      categories: [
        { id: "cat_1", name: "Sci-Fi", color: "#3b6ea5", updatedAt: "2026-12-01T10:00:00Z" },
      ],
      books: [
        {
          id: "book_a",
          title: "Duna (editado no celular)",
          author: "Frank Herbert",
          categoryId: "cat_1",
          updatedAt: "2026-12-05T09:00:00Z",
        },
        {
          id: "book_b",
          title: "Fundação (versão antiga)",
          author: "Isaac Asimov",
          categoryId: "cat_1",
          updatedAt: "2026-12-01T10:00:00Z",
        },
      ],
    };

    const remoteState = {
      categories: [
        { id: "cat_1", name: "Sci-Fi", color: "#3b6ea5", updatedAt: "2026-12-01T10:00:00Z" },
      ],
      books: [
        {
          id: "book_a",
          title: "Duna (versão antiga)",
          author: "Frank Herbert",
          categoryId: "cat_1",
          updatedAt: "2026-12-01T10:00:00Z",
        },
        {
          id: "book_b",
          title: "Fundação (editado no PC)",
          author: "Isaac Asimov",
          categoryId: "cat_1",
          updatedAt: "2026-12-05T10:00:00Z",
        },
      ],
    };

    const merged = mergeLibraries(localState, remoteState);
    const byId = new Map(merged.books.map((b) => [b.id, b]));

    assert.equal(byId.get("book_a").title, "Duna (editado no celular)");
    assert.equal(byId.get("book_b").title, "Fundação (editado no PC)");
    assert.equal(merged.stats.books.updatedFromRemote, 1);
  });

  it("propaga exclusões por tombstone (deletedAt) e respeita restauração mais recente", () => {
    const resultDeleteWins = mergeRecordsById(
      [{ id: "b1", title: "Livro 1", updatedAt: "2026-12-01T10:00:00Z" }],
      [{ id: "b1", updatedAt: "2026-12-02T10:00:00Z", deletedAt: "2026-12-02T10:00:00Z" }]
    );

    assert.equal(resultDeleteWins.active.length, 0);
    assert.equal(resultDeleteWins.tombstones.length, 1);

    const resultRestoreWins = mergeRecordsById(
      [{ id: "b1", title: "Livro 1 Restaurado", updatedAt: "2026-12-03T10:00:00Z", deletedAt: null }],
      [{ id: "b1", updatedAt: "2026-12-02T10:00:00Z", deletedAt: "2026-12-02T10:00:00Z" }]
    );

    assert.equal(resultRestoreWins.active.length, 1);
    assert.equal(resultRestoreWins.tombstones.length, 0);
    assert.equal(resultRestoreWins.active[0].title, "Livro 1 Restaurado");
  });

  it("garante integridade referencial limpando categoryId se a categoria foi excluída no remoto", () => {
    const merged = mergeLibraries(
      {
        categories: [{ id: "cat_old", name: "Antiga", updatedAt: "2026-12-01T10:00:00Z" }],
        books: [{ id: "b1", title: "Livro", categoryId: "cat_old", updatedAt: "2026-12-02T10:00:00Z" }],
      },
      {
        categories: [],
        categoryTombstones: [
          { id: "cat_old", updatedAt: "2026-12-04T10:00:00Z", deletedAt: "2026-12-04T10:00:00Z" },
        ],
        books: [],
      }
    );

    assert.equal(merged.categories.length, 0);
    assert.equal(merged.books.length, 1);
    assert.equal(merged.books[0].categoryId, null);
  });
});
