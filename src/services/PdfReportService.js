import { READING_STATUS_LABELS } from "../domain/constants.js";
import { formatDatePtBr } from "../utils/validators.js";

/**
 * Gera um relatório formatado em PDF (via impressão nativa do navegador em iframe oculto)
 * para backup físico, controle de inventário/seguro ou Lista de Desejos.
 * 100% client-side, sem bibliotecas externas e sem bloquear popups.
 */
export class PdfReportService {
  /**
   * @param {{
   *   title: string,
   *   subtitle?: string,
   *   books: Array<any>,
   *   categoriesById: Map<string, { name: string }>,
   *   onlyWishlist?: boolean
   * }} params
   */
  exportCatalogPdf({ title, subtitle = "", books = [], categoriesById = new Map(), onlyWishlist = false }) {
    const filtered = books.filter((b) => Boolean(b.isWishlist) === Boolean(onlyWishlist));
    if (filtered.length === 0) {
      throw new Error(
        onlyWishlist
          ? "Não há livros na Lista de Desejos para gerar o PDF."
          : "Não há livros no acervo para gerar o PDF."
      );
    }

    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.setAttribute("aria-hidden", "true");
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      throw new Error("Não foi possível inicializar a visualização de impressão PDF.");
    }

    doc.open();
    doc.write("<!DOCTYPE html><html lang='pt-BR'><head><meta charset='UTF-8'/><title></title><style></style></head><body></body></html>");
    doc.close();

    doc.title = title;

    const styleEl = doc.querySelector("style");
    styleEl.textContent = `
      @page { size: A4; margin: 14mm; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        color: #1f2421;
        margin: 0;
        font-size: 10.5pt;
        line-height: 1.4;
      }
      .report-header {
        border-bottom: 2px solid #2f5249;
        padding-bottom: 10px;
        margin-bottom: 14px;
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
      }
      .report-title { font-size: 18pt; margin: 0; color: #2f5249; }
      .report-sub { font-size: 9.5pt; color: #555; margin: 4px 0 0; }
      .report-meta { font-size: 9pt; color: #555; text-align: right; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; }
      th, td {
        border: 1px solid #d9d4cc;
        padding: 6px 8px;
        text-align: left;
        vertical-align: top;
        font-size: 9pt;
      }
      th {
        background-color: #f3ede3;
        font-weight: 700;
        color: #2f5249;
      }
      tr:nth-child(even) td { background-color: #faf7f2; }
      .col-num { width: 28px; text-align: center; }
      .muted { color: #666; font-size: 8.2pt; }
    `;

    const header = doc.createElement("header");
    header.className = "report-header";

    const left = doc.createElement("div");
    const h1 = doc.createElement("h1");
    h1.className = "report-title";
    h1.textContent = title;
    const sub = doc.createElement("p");
    sub.className = "report-sub";
    sub.textContent = subtitle || `Catálogo gerado pelo Minha Biblioteca`;
    left.append(h1, sub);

    const right = doc.createElement("div");
    right.className = "report-meta";
    const totalPages = filtered.reduce((acc, b) => acc + (Number(b.pages) || 0), 0);
    const metaLine1 = doc.createElement("div");
    metaLine1.textContent = `Emitido em ${new Date().toLocaleDateString("pt-BR")}`;
    const metaLine2 = doc.createElement("div");
    metaLine2.textContent = `${filtered.length} ${filtered.length === 1 ? "livro" : "livros"}${
      totalPages > 0 ? ` • ${totalPages.toLocaleString("pt-BR")} páginas` : ""
    }`;
    right.append(metaLine1, metaLine2);

    header.append(left, right);
    doc.body.appendChild(header);

    const table = doc.createElement("table");
    const thead = doc.createElement("thead");
    const headRow = doc.createElement("tr");
    const columns = onlyWishlist
      ? ["#", "Título / Série", "Autor", "Categoria", "ISBN", "Págs."]
      : ["#", "Título / Série", "Autor", "Categoria / Estante", "Status / Nota", "ISBN"];

    for (const col of columns) {
      const th = doc.createElement("th");
      th.textContent = col;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = doc.createElement("tbody");
    filtered.forEach((book, idx) => {
      const tr = doc.createElement("tr");

      const tdIdx = doc.createElement("td");
      tdIdx.className = "col-num";
      tdIdx.textContent = String(idx + 1);

      const tdTitle = doc.createElement("td");
      const strong = doc.createElement("strong");
      strong.textContent = book.title;
      tdTitle.appendChild(strong);
      if (book.seriesName) {
        const seriesDiv = doc.createElement("div");
        seriesDiv.className = "muted";
        seriesDiv.textContent = book.getSeriesBadgeText
          ? book.getSeriesBadgeText()
          : `${book.seriesName}${book.seriesVolume ? ` #${book.seriesVolume}` : ""}`;
        tdTitle.appendChild(seriesDiv);
      }

      const tdAuthor = doc.createElement("td");
      tdAuthor.textContent = book.author;

      const catName =
        book.categoryId && categoriesById.has(book.categoryId)
          ? categoriesById.get(book.categoryId).name
          : "Sem categoria";

      const tdCat = doc.createElement("td");
      tdCat.textContent = catName;
      if (!onlyWishlist && book.shelfLocation) {
        const locDiv = doc.createElement("div");
        locDiv.className = "muted";
        locDiv.textContent = book.shelfLocation;
        tdCat.appendChild(locDiv);
      }

      if (onlyWishlist) {
        const tdIsbn = doc.createElement("td");
        tdIsbn.textContent = book.isbn || "—";
        const tdPages = doc.createElement("td");
        tdPages.textContent = book.pages ? String(book.pages) : "—";
        tr.append(tdIdx, tdTitle, tdAuthor, tdCat, tdIsbn, tdPages);
      } else {
        const tdStatus = doc.createElement("td");
        const statusText = READING_STATUS_LABELS[book.status] || book.status;
        tdStatus.textContent = book.rating ? `${statusText} • ${"★".repeat(book.rating)}` : statusText;
        if (book.finishedAt) {
          const dt = doc.createElement("div");
          dt.className = "muted";
          dt.textContent = `Concluído: ${formatDatePtBr(book.finishedAt)}`;
          tdStatus.appendChild(dt);
        }
        const tdIsbn = doc.createElement("td");
        tdIsbn.textContent = book.isbn || "—";
        tr.append(tdIdx, tdTitle, tdAuthor, tdCat, tdStatus, tdIsbn);
      }

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    doc.body.appendChild(table);

    const cleanup = () => {
      window.setTimeout(() => iframe.remove(), 1500);
    };

    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  }
}
