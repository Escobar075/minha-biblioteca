import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Book } from "../src/domain/Book.js";
import { READING_STATUS } from "../src/domain/constants.js";
import { LoanReminderService } from "../src/services/LoanReminderService.js";
import { ShareService } from "../src/services/ShareService.js";

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

describe("Minha Biblioteca v4.2 — Lembretes de Devolução & Web Share API", () => {
  it("identifica empréstimos vencidos e próximos do prazo e dispara notificação 1x ao dia", () => {
    const dispatched = [];
    class FakeNotification {
      static permission = "granted";
      static async requestPermission() {
        return "granted";
      }
      constructor(title, options) {
        dispatched.push({ title, options });
      }
    }

    const storage = createMemoryStorage();
    const service = new LoanReminderService({
      storageEngine: storage,
      notificationApi: FakeNotification,
    });
    service.setEnabled(true);

    const books = [
      new Book({
        title: "Dom Casmurro",
        author: "Machado de Assis",
        status: READING_STATUS.LENT,
        loan: { lentTo: "Ana", lentAt: "2026-12-01", dueDate: "2026-12-18" },
      }),
      new Book({
        title: "Duna",
        author: "Frank Herbert",
        status: READING_STATUS.LENT,
        loan: { lentTo: "Bruno", lentAt: "2026-12-10", dueDate: "2026-12-21" },
      }),
    ];

    const first = service.checkAndNotify(books, { todayIso: "2026-12-20" });
    assert.equal(first.notified, true);
    assert.equal(first.overdueCount, 1);
    assert.equal(first.dueSoonCount, 1);
    assert.equal(dispatched.length, 1);
    assert.match(dispatched[0].options.body, /Dom Casmurro/);

    // Segunda chamada no mesmo dia não repete sem force: true
    const second = service.checkAndNotify(books, { todayIso: "2026-12-20" });
    assert.equal(second.notified, false);
    assert.equal(second.reason, "already-notified-today");
    assert.equal(dispatched.length, 1);
  });

  it("usa navigator.share() quando disponível e faz fallback para clipboard no desktop", async () => {
    const sharedPayloads = [];
    const mobileShare = new ShareService({
      cloudRepository: null,
      navigatorApi: {
        share: async (payload) => {
          sharedPayloads.push(payload);
        },
        canShare: () => true,
      },
    });

    const nativeRes = await mobileShare.shareLink({
      title: "Estante Pública",
      text: "Veja minha lista:",
      url: "https://escobar075.github.io/minha-biblioteca/?perfil=miguel",
    });
    assert.equal(nativeRes.method, "native");
    assert.equal(sharedPayloads.length, 1);

    let copiedUrl = "";
    const desktopShare = new ShareService({
      cloudRepository: null,
      navigatorApi: {
        clipboard: {
          writeText: async (u) => {
            copiedUrl = u;
          },
        },
      },
    });

    const clipRes = await desktopShare.shareLink({
      title: "Estante Pública",
      url: "https://escobar075.github.io/minha-biblioteca/?perfil=miguel",
    });
    assert.equal(clipRes.method, "clipboard");
    assert.equal(copiedUrl, "https://escobar075.github.io/minha-biblioteca/?perfil=miguel");
  });
});
