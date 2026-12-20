import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Book } from "../src/domain/Book.js";
import { Category } from "../src/domain/Category.js";
import { READING_STATUS } from "../src/domain/constants.js";
import {
  parseCsvToBookRecords,
  serializeBooksToCsv,
} from "../src/utils/CsvSerializer.js";

describe("CsvSerializer (Excel, Skoob e Goodreads)", () => {
  it("exporta CSV UTF-8 com BOM e reimporta preservando séries e campos especiais", () => {
    const cat = new Category({ id: "cat_1", name: "Ficção Científica" });
    const book = new Book({
      title: "Duna, Edição Especial",
      author: "Frank Herbert",
      categoryId: cat.id,
      seriesName: "Crônicas de Duna",
      seriesVolume: 1,
      seriesTotalVolumes: 6,
      status: READING_STATUS.READ,
      rating: 5,
      pages: 680,
      currentPage: 680,
      tags: ["sci-fi", "capa dura"],
      notes: 'Citação com "aspas" e vírgula, preservada.',
    });

    const csv = serializeBooksToCsv([book], new Map([[cat.id, cat]]));
    assert.equal(csv.startsWith("\uFEFF"), true);

    const parsed = parseCsvToBookRecords(csv);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].title, "Duna, Edição Especial");
    assert.equal(parsed[0].seriesName, "Crônicas de Duna");
    assert.equal(parsed[0].seriesVolume, "1");
    assert.equal(parsed[0].seriesTotalVolumes, "6");
    assert.equal(parsed[0].rating, 5);
    assert.equal(parsed[0].notes, 'Citação com "aspas" e vírgula, preservada.');
  });

  it("interpreta CSV exportado do Goodreads/Excel com delimitador ponto-e-vírgula e ISBN escapado", () => {
    const sample = [
      'Title;Author;ISBN13;Exclusive Shelf;My Rating;Date Read;Number of Pages',
      'Clean Code;Robert C. Martin;="9780132350884";read;5;2026/02/10;464',
      'The Pragmatic Programmer;Andrew Hunt;="9780135957059";to-read;0;;352',
    ].join("\n");

    const records = parseCsvToBookRecords(sample);
    assert.equal(records.length, 2);
    assert.equal(records[0].isbn, "9780132350884");
    assert.equal(records[0].status, READING_STATUS.READ);
    assert.equal(records[0].finishedAt, "2026-02-10");
    assert.equal(records[1].isWishlist, true);
  });
});
