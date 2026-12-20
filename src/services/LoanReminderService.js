import { READING_STATUS } from "../domain/constants.js";
import { formatDatePtBr, getTodayIsoDate } from "../utils/validators.js";

const PREF_KEY = "minha_biblioteca_loan_reminders_v1";
const LAST_NOTIFIED_KEY = "minha_biblioteca_loan_reminders_last_date_v1";

/**
 * Serviço de lembretes locais de devolução via Notification API.
 * Alerta (mediante permissão explícita do usuário) sobre livros emprestados
 * com prazo vencido ou vencendo nos próximos dias ao abrir o app.
 */
export class LoanReminderService {
  constructor({ storageEngine = null, notificationApi = null } = {}) {
    this.storage =
      storageEngine ||
      (typeof window !== "undefined" && window.localStorage ? window.localStorage : null);
    this.notificationApi =
      notificationApi ||
      (typeof window !== "undefined" && "Notification" in window ? window.Notification : null);
  }

  isSupported() {
    return Boolean(this.notificationApi);
  }

  getPermission() {
    if (!this.isSupported()) return "unsupported";
    return this.notificationApi.permission || "default";
  }

  isEnabled() {
    if (!this.storage) return false;
    return this.storage.getItem(PREF_KEY) === "1";
  }

  setEnabled(enabled) {
    if (!this.storage) return;
    this.storage.setItem(PREF_KEY, enabled ? "1" : "0");
  }

  async requestPermissionAndEnable() {
    if (!this.isSupported()) {
      throw new Error("Seu navegador não suporta notificações locais.");
    }
    let permission = this.getPermission();
    if (permission === "default" && typeof this.notificationApi.requestPermission === "function") {
      permission = await this.notificationApi.requestPermission();
    }
    if (permission !== "granted") {
      this.setEnabled(false);
      throw new Error(
        permission === "denied"
          ? "As notificações estão bloqueadas nas configurações do navegador."
          : "Permissão de notificação não concedida."
      );
    }
    this.setEnabled(true);
    return permission;
  }

  /**
   * Identifica livros emprestados atrasados ou com devolução prevista em até `daysAhead` dias.
   */
  getAlertableLoans(books = [], { todayIso = getTodayIsoDate(), daysAhead = 2 } = {}) {
    const [y, m, d] = todayIso.split("-").map(Number);
    const limitDate = new Date(Date.UTC(y, m - 1, d + daysAhead)).toISOString().slice(0, 10);

    const overdue = [];
    const dueSoon = [];

    for (const book of books) {
      if (!book || book.isWishlist || book.status !== READING_STATUS.LENT) continue;
      const dueDate = book.loan?.dueDate;
      if (!dueDate) continue;

      if (dueDate < todayIso) {
        overdue.push(book);
      } else if (dueDate <= limitDate) {
        dueSoon.push(book);
      }
    }

    return { overdue, dueSoon };
  }

  /**
   * Dispara uma notificação local resumida se houver empréstimos vencidos ou próximos do prazo.
   * Evita repetir o alerta no mesmo dia, exceto quando `force: true`.
   */
  checkAndNotify(books = [], { force = false, todayIso = getTodayIsoDate(), daysAhead = 2 } = {}) {
    if (!this.isSupported() || this.getPermission() !== "granted") {
      return { notified: false, reason: "permission-not-granted", overdueCount: 0, dueSoonCount: 0 };
    }
    if (!force && !this.isEnabled()) {
      return { notified: false, reason: "disabled", overdueCount: 0, dueSoonCount: 0 };
    }
    if (!force && this.storage && this.storage.getItem(LAST_NOTIFIED_KEY) === todayIso) {
      return { notified: false, reason: "already-notified-today", overdueCount: 0, dueSoonCount: 0 };
    }

    const { overdue, dueSoon } = this.getAlertableLoans(books, { todayIso, daysAhead });
    if (overdue.length === 0 && dueSoon.length === 0) {
      return { notified: false, reason: "no-alerts", overdueCount: 0, dueSoonCount: 0 };
    }

    const lines = [];
    if (overdue.length > 0) {
      const sample = overdue
        .slice(0, 2)
        .map((b) => `"${b.title}" (${b.loan?.lentTo || "sem nome"})`)
        .join(", ");
      lines.push(
        overdue.length === 1
          ? `1 empréstimo atrasado: ${sample}.`
          : `${overdue.length} empréstimos atrasados (ex.: ${sample}).`
      );
    }
    if (dueSoon.length > 0) {
      const first = dueSoon[0];
      lines.push(
        dueSoon.length === 1
          ? `1 devolução próxima: "${first.title}" em ${formatDatePtBr(first.loan?.dueDate)}.`
          : `${dueSoon.length} devoluções previstas nos próximos ${daysAhead} dias.`
      );
    }

    const title =
      overdue.length > 0
        ? "Minha Biblioteca — Devolução atrasada"
        : "Minha Biblioteca — Lembrete de devolução";

    const NotificationCtor = this.notificationApi;
    new NotificationCtor(title, {
      body: lines.join(" "),
      icon: "./assets/icons/icon-192.png",
      tag: "minha-biblioteca-loan-reminder",
    });

    if (this.storage) {
      this.storage.setItem(LAST_NOTIFIED_KEY, todayIso);
    }

    return {
      notified: true,
      reason: "sent",
      overdueCount: overdue.length,
      dueSoonCount: dueSoon.length,
    };
  }
}
