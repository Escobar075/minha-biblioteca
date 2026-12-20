import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatDatePtBr,
  isDateOverdue,
  isLikelyIsbn,
  normalizeCoverUrl,
  normalizeCurrentPage,
  normalizeLoan,
  normalizeRating,
  normalizeSeriesTotal,
  normalizeSeriesVolume,
  normalizeSlug,
  normalizeTags,
  stripIsbn,
} from "../src/utils/validators.js";

describe("validators", () => {
  it("normaliza e reconhece ISBN-10 e ISBN-13", () => {
    assert.equal(stripIsbn("978-85-7608-267-5"), "9788576082675");
    assert.equal(isLikelyIsbn("978-8576082675"), true);
    assert.equal(isLikelyIsbn("8576082675"), true);
    assert.equal(isLikelyIsbn("Duna"), false);
  });

  it("promove URLs HTTP de capa para HTTPS e bloqueia protocolos inseguros", () => {
    assert.equal(
      normalizeCoverUrl("http://covers.openlibrary.org/b/isbn/9788576082675-M.jpg"),
      "https://covers.openlibrary.org/b/isbn/9788576082675-M.jpg"
    );
    assert.throws(() => normalizeCoverUrl("javascript:alert(1)"));
  });

  it("valida página atual contra o total de páginas", () => {
    assert.equal(normalizeCurrentPage(120, 400), 120);
    assert.throws(() => normalizeCurrentPage(450, 400));
    assert.throws(() => normalizeCurrentPage(-1, 400));
  });

  it("valida avaliação de 1 a 5 estrelas", () => {
    assert.equal(normalizeRating(5), 5);
    assert.equal(normalizeRating(0), null);
    assert.throws(() => normalizeRating(6));
  });

  it("normaliza tags removendo # e duplicatas case-insensitive", () => {
    assert.deepEqual(normalizeTags("#Favorito, capa dura, favorito;  Estudo "), [
      "Favorito",
      "capa dura",
      "Estudo",
    ]);
  });

  it("valida volume e total de volumes da série", () => {
    assert.equal(normalizeSeriesVolume("2,5"), 2.5);
    assert.equal(normalizeSeriesTotal(6, 2.5), 6);
    assert.throws(() => normalizeSeriesTotal(2, 3));
  });

  it("normaliza slugs para URL pública de estante", () => {
    assert.equal(normalizeSlug("Miguel Picanço! 2026"), "miguel-picanco-2026");
  });

  it("valida datas de empréstimo e identifica atrasos", () => {
    assert.deepEqual(
      normalizeLoan({
        status: "lent",
        loan: { lentTo: "Ana", lentAt: "2026-10-01", dueDate: "2026-10-20" },
      }),
      { lentTo: "Ana", lentAt: "2026-10-01", dueDate: "2026-10-20" }
    );
    assert.throws(() =>
      normalizeLoan({
        status: "lent",
        loan: { lentTo: "Ana", lentAt: "2026-10-20", dueDate: "2026-10-01" },
      })
    );
    assert.equal(isDateOverdue("2026-10-01", "2026-10-10"), true);
    assert.equal(isDateOverdue("2026-10-20", "2026-10-10"), false);
    assert.equal(formatDatePtBr("2026-12-05"), "05/12/2026");
  });
});
