import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BookLookupService } from "../src/services/BookLookupService.js";
import { LibraryService } from "../src/services/LibraryService.js";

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

describe("Evoluções v4.3: Catálogo de Tags, Jikan Mangás, Financeiro e Diário", () => {
  it("gerencia tags avulsas no catálogo, define cores e mescla duplicadas em todos os livros", () => {
    const service = new LibraryService(createMemoryRepo());
    service.upsertCatalogTag({ name: "favorito-futuro", color: "#b85d3b" });
    assert.ok(service.getTagSuggestions().includes("favorito-futuro"));

    service.addBook({
      title: "Rurouni Kenshin Vol. 1",
      author: "Nobuhiro Watsuki",
      tags: ["manga", "mangá", "jbc"],
    });

    const mergeResult = service.renameOrMergeTag("manga", "mangá", "#2f5249");
    assert.equal(mergeResult.affectedBooks, 1);
    const updatedBook = service.getAllBooks()[0];
    assert.deepEqual(updatedBook.tags, ["mangá", "jbc"]);
    assert.equal(service.getTagColorMap().get("mangá"), "#2f5249");
  });

  it("busca mangás na Jikan API (MyAnimeList) com capa HD, autor formatado e total de volumes", async () => {
    const mockFetch = async (url) => {
      if (String(url).includes("api.jikan.moe")) {
        return {
          ok: true,
          json: async () => ({
            data: [
              {
                title: "Rurouni Kenshin",
                authors: [{ name: "Watsuki, Nobuhiro" }],
                volumes: 28,
                published: { prop: { from: { year: 1994 } } },
                images: { jpg: { large_image_url: "https://cdn.myanimelist.net/rk.jpg" } },
                synopsis: "Samurai errante na era Meiji. [Written by MAL Rewrite]",
              },
            ],
          }),
        };
      }
      return { ok: false };
    };

    const lookup = new BookLookupService(mockFetch);
    const results = await lookup.search("Rurouni Kenshin");
    assert.equal(results.length, 1);
    assert.equal(results[0].author, "Nobuhiro Watsuki");
    assert.equal(results[0].seriesTotalVolumes, 28);
    assert.equal(results[0].format, "manga");
    assert.equal(results[0].source, "Jikan (MyAnimeList)");
  });

  it("calcula economia vs preço de capa, gastos mensais e custo para completar séries", () => {
    const service = new LibraryService(createMemoryRepo());
    service.addBook({
      title: "Rurouni Kenshin — Vol. 1",
      author: "Nobuhiro Watsuki",
      seriesName: "Rurouni Kenshin",
      seriesVolume: 1,
      seriesTotalVolumes: 4,
      price: 25,
      coverPrice: 35,
      purchasedAt: "2026-12-10",
    });

    const fin = service.getFinancialSummary(2026);
    assert.equal(fin.totalInvested, 25);
    assert.equal(fin.totalCoverValue, 35);
    assert.equal(fin.totalSavings, 10);
    assert.equal(fin.savingsPercentage, 29);
    assert.equal(fin.seriesMissingEstimatedCost, 75);
    assert.equal(fin.monthlySpending[0].month, "2026-12");
    assert.equal(fin.monthlySpending[0].total, 25);
  });

  it("registra sessões no diário de leitura e calcula streak e ritmo", () => {
    const service = new LibraryService(createMemoryRepo());
    const book = service.addBook({
      title: "Duna",
      author: "Frank Herbert",
      pages: 680,
    });
    service.addReadingSession(book.id, { date: "2026-12-24", pagesDelta: 30 });
    service.addReadingSession(book.id, { date: "2026-12-25", pagesDelta: 50 });

    const diary = service.getReadingDiaryStats(2026, "2026-12-25");
    assert.equal(diary.currentStreak, 2);
    assert.equal(diary.avgPagesPerDay, 40);
  });

  it("usa fallback da AniList API quando a Jikan falha ou retorna vazio", async () => {
    const mockFetch = async (url) => {
      if (String(url).includes("graphql.anilist.co")) {
        return {
          ok: true,
          json: async () => ({
            data: {
              Page: {
                media: [
                  {
                    title: { english: "Vagabond", romaji: "Vagabond" },
                    volumes: 37,
                    startDate: { year: 1998 },
                    coverImage: { extraLarge: "https://s4.anilist.co/vagabond.jpg" },
                    description: "<b>Miyamoto Musashi</b> em busca do caminho da espada.",
                    staff: {
                      edges: [{ role: "Story & Art", node: { name: { full: "Takehiko Inoue" } } }],
                    },
                  },
                ],
              },
            },
          }),
        };
      }
      return { ok: false };
    };

    const lookup = new BookLookupService(mockFetch);
    const results = await lookup.searchManga("Vagabond");
    assert.equal(results.length, 1);
    assert.equal(results[0].title, "Vagabond");
    assert.equal(results[0].author, "Takehiko Inoue");
    assert.equal(results[0].seriesTotalVolumes, 37);
    assert.equal(results[0].source, "AniList");
    assert.equal(results[0].notes.includes("<b>"), false);
  });

  it("consolida gastos anuais (yearlySpending) no painel financeiro", () => {
    const service = new LibraryService(createMemoryRepo());
    service.addBook({
      title: "Livro 2025",
      author: "Autor",
      price: 40,
      purchasedAt: "2025-11-10",
    });
    service.addBook({
      title: "Livro 2026",
      author: "Autor",
      price: 60,
      purchasedAt: "2026-03-15",
    });

    const fin = service.getFinancialSummary(2026);
    assert.equal(fin.yearlySpending.length, 2);
    assert.equal(fin.yearlySpending[0].year, "2026");
    assert.equal(fin.yearlySpending[0].total, 60);
    assert.equal(fin.yearlySpending[1].year, "2025");
    assert.equal(fin.yearlySpending[1].total, 40);
  });
});
