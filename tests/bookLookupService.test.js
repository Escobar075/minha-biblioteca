import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BookLookupService,
  convertIsbn10To13,
  convertIsbn13To10,
  extractSeriesInfo,
  resolveSeriesAgainstLibrary,
} from "../src/services/BookLookupService.js";

function createJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
  };
}

describe("BookLookupService — Conversão ISBN, Séries e Cascata", () => {
  it("converte corretamente entre ISBN-13 (978) e ISBN-10, incluindo dígito X", () => {
    assert.equal(convertIsbn13To10("978-8576082675"), "8576082675");
    assert.equal(convertIsbn10To13("8576082675"), "9788576082675");
    assert.equal(convertIsbn13To10("9780804429573"), "080442957X");
    assert.equal(convertIsbn10To13("080442957X"), "9780804429573");
    assert.equal(convertIsbn13To10("9791234567890"), null);
  });

  it("extrai série e volume de campos oficiais, parênteses, subtítulos e mangás sem falsos positivos", () => {
    assert.deepEqual(
      extractSeriesInfo({
        title: "Império de Tempestades (Trono de Vidro, Livro 5)",
      }),
      { seriesName: "Trono de Vidro", seriesVolume: 5 }
    );

    assert.deepEqual(
      extractSeriesInfo({
        title: "Kaiju No. 8 - Vol. 5",
      }),
      { seriesName: "Kaiju No. 8", seriesVolume: 5 }
    );

    assert.deepEqual(
      extractSeriesInfo({
        title: "Code Geass 02",
      }),
      { seriesName: "Code Geass", seriesVolume: 2 }
    );

    assert.deepEqual(
      extractSeriesInfo({
        title: "Duna",
        seriesField: ["Crônicas de Duna #1"],
      }),
      { seriesName: "Crônicas de Duna", seriesVolume: 1 }
    );

    // Não deve confundir títulos numéricos ou "No. 8" com volume
    assert.deepEqual(extractSeriesInfo({ title: "1984" }), {
      seriesName: "",
      seriesVolume: null,
    });
    assert.deepEqual(extractSeriesInfo({ title: "Kaiju No. 8" }), {
      seriesName: "",
      seriesVolume: null,
    });
  });

  it("cruza série detectada com coleções existentes na estante e sugere próximo volume", () => {
    const existingSeries = [
      {
        name: "Trono de Vidro",
        totalVolumes: 8,
        books: [{ seriesVolume: 1 }, { seriesVolume: 2 }],
      },
    ];

    const matched = resolveSeriesAgainstLibrary({
      title: "Herdeira do Fogo",
      seriesName: "trono de vidro",
      seriesVolume: null,
      existingSeries,
    });

    assert.equal(matched.matchedExisting, true);
    assert.equal(matched.seriesName, "Trono de Vidro");
    assert.equal(matched.seriesVolume, 3);
    assert.equal(matched.seriesTotalVolumes, 8);
  });

  it("prioriza BrasilAPI (CBL) e mescla capa/páginas das demais bases em paralelo", async () => {
    const fakeFetch = async (url) => {
      const target = String(url);
      if (target.includes("brasilapi.com.br")) {
        return createJsonResponse({
          isbn: "9786555871234",
          title: "Trono de Vidro",
          subtitle: "Livro 1",
          authors: ["Sarah J. Maas"],
          year: 2021,
          page_count: 392,
          cover_url: "",
          provider: "cbl",
        });
      }
      if (target.includes("googleapis.com")) {
        return createJsonResponse({
          items: [
            {
              volumeInfo: {
                title: "Throne of Glass",
                authors: ["Sarah J. Maas"],
                publishedDate: "2012",
                pageCount: 404,
                industryIdentifiers: [{ type: "ISBN_13", identifier: "9786555871234" }],
                imageLinks: {
                  thumbnail: "http://books.google.com/cover.jpg&edge=curl",
                },
              },
            },
          ],
        });
      }
      return createJsonResponse({}, 404);
    };

    const service = new BookLookupService(fakeFetch);
    const result = await service.lookupByIsbn("978-65-5587-123-4");

    assert.ok(result);
    assert.equal(result.title, "Trono de Vidro: Livro 1");
    assert.equal(result.author, "Sarah J. Maas");
    assert.equal(result.pages, 392);
    assert.equal(result.seriesName, "Trono de Vidro");
    assert.equal(result.seriesVolume, 1);
    assert.equal(result.coverUrl, "https://books.google.com/cover.jpg");
    assert.equal(result.source, "BrasilAPI (CBL)");
  });

  it("usa fallback com conversão ISBN-13 -> ISBN-10 quando a fase 1 não retorna resultado", async () => {
    const fakeFetch = async (url) => {
      const target = String(url);
      if (target.includes("openlibrary.org/isbn/8576082675.json")) {
        return createJsonResponse({
          title: "Código Limpo",
          by_statement: "by Robert C. Martin.",
          publish_date: "2009",
          number_of_pages: 425,
          isbn_10: ["8576082675"],
          series: ["Série Robert C. Martin, Vol. 1"],
        });
      }
      return createJsonResponse({}, 404);
    };

    const service = new BookLookupService(fakeFetch);
    const result = await service.lookupByIsbn("9788576082675");

    assert.ok(result);
    assert.equal(result.title, "Código Limpo");
    assert.equal(result.author, "Robert C. Martin");
    assert.equal(result.seriesName, "Série Robert C. Martin");
    assert.equal(result.seriesVolume, 1);
  });
});
