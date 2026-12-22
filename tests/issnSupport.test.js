import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BookLookupService } from "../src/services/BookLookupService.js";
import { LibraryService } from "../src/services/LibraryService.js";
import {
  convertEan977ToIssn,
  getIdentifierLabel,
  isLikelyIssn,
  parsePublicationCode,
} from "../src/utils/validators.js";

function createMemoryRepo() {
  let books = [];
  let categories = [];
  let settings = { annualGoal: 12 };
  return {
    loadBooks: () => books,
    saveBooks: (next) => {
      books = next;
    },
    loadCategories: () => categories,
    saveCategories: (next) => {
      categories = next;
    },
    loadSettings: () => settings,
    saveSettings: (next) => {
      settings = next;
    },
  };
}

describe("Suporte a ISSN, EAN-13 (977) e add-on de volume", () => {
  it("converte EAN-13 9771519413001 para ISSN 1519-4132 e extrai volume do add-on 00001/00002", () => {
    assert.equal(convertEan977ToIssn("9771519413001"), "1519-4132");
    assert.equal(isLikelyIssn("1519-4132"), true);
    assert.equal(getIdentifierLabel("1519-4132"), "ISSN");
    assert.equal(getIdentifierLabel("9788576082675"), "ISBN");

    const v1 = parsePublicationCode("9771519413001 00001");
    assert.equal(v1.type, "issn");
    assert.equal(v1.formatted, "1519-4132");
    assert.equal(v1.volume, 1);

    const v2 = parsePublicationCode("977151941300100002");
    assert.equal(v2.type, "issn");
    assert.equal(v2.formatted, "1519-4132");
    assert.equal(v2.volume, 2);
  });

  it("permite múltiplos volumes com o mesmo ISSN sem falso positivo e autopreenche próximos volumes", () => {
    const service = new LibraryService(createMemoryRepo());
    const cat = service.addCategory({ name: "Mangás", color: "#b85d3b" });

    service.addBook({
      title: "Rurouni Kenshin — Vol. 1",
      author: "Nobuhiro Watsuki",
      categoryId: cat.id,
      shelfLocation: "Estante Mangás",
      publisher: "JBC",
      seriesName: "Rurouni Kenshin",
      seriesVolume: 1,
      seriesTotalVolumes: 28,
      isbn: "1519-4132",
    });

    // Mesmo ISSN, volume diferente -> NÃO é duplicado
    assert.equal(
      service.findDuplicateBook({ isbn: "1519-4132", seriesVolume: 2 }),
      null
    );

    // Mesmo ISSN e mesmo volume -> É duplicado
    assert.ok(
      service.findDuplicateBook({ isbn: "9771519413001 00001" })
    );

    // Autopreenchimento do Vol. 2 a partir do EAN 977 + add-on 00002
    const template = service.findTemplateByIssn("9771519413001 00002");
    assert.ok(template);
    assert.equal(template.title, "Rurouni Kenshin — Vol. 2");
    assert.equal(template.author, "Nobuhiro Watsuki");
    assert.equal(template.seriesName, "Rurouni Kenshin");
    assert.equal(template.seriesVolume, 2);
    assert.equal(template.seriesTotalVolumes, 28);
    assert.equal(template.categoryId, cat.id);
    assert.equal(template.shelfLocation, "Estante Mangás");
    assert.equal(template.publisher, "JBC");
    assert.equal(template.isbn, "1519-4132");
  });

  it("consulta APIs por ISSN preservando o volume do add-on 00002", async () => {
    const mockFetch = async (url) => {
      if (String(url).includes("googleapis.com")) {
        return {
          ok: true,
          json: async () => ({
            items: [
              {
                volumeInfo: {
                  title: "Rurouni Kenshin",
                  authors: ["Nobuhiro Watsuki"],
                  publishedDate: "2001",
                },
              },
            ],
          }),
        };
      }
      return { ok: false };
    };

    const lookup = new BookLookupService(mockFetch);
    const results = await lookup.search("9771519413001 00002");
    assert.equal(results.length, 1);
    assert.equal(results[0].isbn, "1519-4132");
    assert.equal(results[0].seriesVolume, 2);
  });
});
