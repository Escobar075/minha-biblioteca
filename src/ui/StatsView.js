import { formatCurrencyBrl, formatDatePtBr } from "../utils/validators.js";

/**
 * Componente dedicado ao painel de estatísticas do acervo, meta anual de leitura,
 * retrospectiva anual em PNG e distribuição visual de livros por categoria.
 */
export class StatsView {
  /**
   * @param {HTMLElement} container
   * @param {{
   *   onEditGoal: () => void,
   *   onSelectCategory: (categoryId: string) => void,
   *   onDownloadRecap?: () => void
   * }} handlers
   */
  constructor(container, handlers) {
    this.container = container;
    this.handlers = handlers;
  }

  render(stats) {
    this.container.replaceChildren();

    const grid = document.createElement("div");
    grid.className = "stats-grid";

    grid.append(
      this.#createGoalCard(stats),
      this.#createMetricCard(
        "Páginas lidas",
        stats.pagesRead.toLocaleString("pt-BR"),
        stats.readingNow > 0
          ? `${stats.readingNow} ${stats.readingNow === 1 ? "leitura ativa" : "leituras ativas"}`
          : "Soma de livros lidos, releituras e em andamento"
      ),
      this.#createMetricCard(
        "Acervo pessoal",
        String(stats.totalOwned),
        `${stats.totalReadAllTime} ${stats.totalReadAllTime === 1 ? "leitura" : "leituras"} • ${stats.wishlistCount} na lista de desejos`
      ),
      this.#createMetricCard(
        "Avaliação média",
        stats.averageRating !== null ? `★ ${stats.averageRating.toFixed(1)}` : "—",
        stats.ratedCount > 0
          ? `Baseado em ${stats.ratedCount} ${stats.ratedCount === 1 ? "livro avaliado" : "livros avaliados"}`
          : "Avalie seus livros de 1 a 5 estrelas"
      ),
      this.#createMetricCard(
        "Coleção & Orçamento",
        formatCurrencyBrl(stats.totalInvested || 0),
        stats.wishlistEstimatedCost > 0
          ? `Desejos: ${formatCurrencyBrl(stats.wishlistEstimatedCost)} • ${stats.pricedOwnedCount || 0} com preço`
          : stats.pricedOwnedCount > 0
            ? `Baseado em ${stats.pricedOwnedCount} ${stats.pricedOwnedCount === 1 ? "livro com valor" : "livros com valor"}`
            : "Informe o valor pago ao editar livros"
      )
    );

    this.container.appendChild(grid);

    if (stats.diary) {
      this.container.appendChild(this.#createReadingDiaryPanel(stats.diary));
    }

    if (stats.categoryDistribution.length > 0) {
      this.container.appendChild(this.#createCategoryDistribution(stats.categoryDistribution));
    }
  }

  #createReadingDiaryPanel(diary) {
    const section = document.createElement("div");
    section.className = "stats-distribution";
    section.style.marginBottom = "var(--space-4)";

    const header = document.createElement("div");
    header.className = "stat-card__top";

    const title = document.createElement("div");
    title.className = "stat-card__label";
    title.textContent = "Diário de Leitura (últimas 12 semanas)";

    const metrics = document.createElement("span");
    metrics.className = "stat-card__hint";
    metrics.textContent = `Streak: ${diary.currentStreak}d (recorde ${diary.longestStreak}d) • Ritmo: ${
      diary.avgPagesPerDay > 0 ? `${diary.avgPagesPerDay} págs./dia` : "atualize páginas para calcular"
    }`;

    header.append(title, metrics);
    section.appendChild(header);

    const heatmap = document.createElement("div");
    heatmap.className = "reading-heatmap";
    heatmap.setAttribute("role", "img");
    heatmap.setAttribute("aria-label", "Mapa de calor de leitura dos últimos 84 dias");

    for (const day of diary.heatmapDays || []) {
      const cell = document.createElement("span");
      let level = 0;
      if (day.pages >= 60) level = 4;
      else if (day.pages >= 30) level = 3;
      else if (day.pages >= 15) level = 2;
      else if (day.pages > 0) level = 1;
      cell.className = `reading-heatmap__cell reading-heatmap__cell--l${level}`;
      cell.title = `${formatDatePtBr(day.date)}: ${day.pages} ${
        day.pages === 1 ? "página" : "páginas"
      }`;
      heatmap.appendChild(cell);
    }
    section.appendChild(heatmap);

    if (Array.isArray(diary.activeBookEstimates) && diary.activeBookEstimates.length > 0) {
      const etaWrap = document.createElement("div");
      etaWrap.className = "book-card__meta";
      const parts = diary.activeBookEstimates.slice(0, 3).map(
        (est) =>
          `${est.title}: faltam ${est.remainingPages} págs. (~${est.estimatedDays} ${
            est.estimatedDays === 1 ? "dia" : "dias"
          })`
      );
      etaWrap.textContent = `Previsão de término: ${parts.join(" • ")}`;
      section.appendChild(etaWrap);
    }

    return section;
  }

  #createGoalCard(stats) {
    const card = document.createElement("article");
    card.className = "stat-card stat-card--goal";

    const top = document.createElement("div");
    top.className = "stat-card__top";

    const label = document.createElement("span");
    label.className = "stat-card__label";
    label.textContent = `Meta de leitura ${stats.year}`;

    const topBtns = document.createElement("div");
    topBtns.className = "sync-action-bar";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn--ghost btn--sm";
    editBtn.textContent = "Editar";
    editBtn.addEventListener("click", () => this.handlers.onEditGoal());
    topBtns.appendChild(editBtn);

    if (typeof this.handlers.onDownloadRecap === "function") {
      const recapBtn = document.createElement("button");
      recapBtn.type = "button";
      recapBtn.className = "btn btn--secondary btn--sm";
      recapBtn.textContent = "Card PNG";
      recapBtn.title = `Baixar Retrospectiva ${stats.year} como imagem PNG`;
      recapBtn.addEventListener("click", () => this.handlers.onDownloadRecap());
      topBtns.appendChild(recapBtn);
    }

    top.append(label, topBtns);

    const valueRow = document.createElement("div");
    valueRow.className = "stat-card__value-row";

    const value = document.createElement("strong");
    value.className = "stat-card__value";
    value.textContent = `${stats.readThisYear} / ${stats.annualGoal}`;

    const pct = document.createElement("span");
    pct.className = "stat-card__pct";
    pct.textContent = `${stats.goalPercentage}%`;

    valueRow.append(value, pct);

    const track = document.createElement("div");
    track.className = "reading-progress__track";
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-label", `Progresso da meta anual de leitura ${stats.year}`);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", String(stats.goalPercentage));

    const fill = document.createElement("div");
    fill.className = `reading-progress__fill${
      stats.goalPercentage >= 100 ? " reading-progress__fill--done" : ""
    }`;
    fill.style.width = `${stats.goalPercentage}%`;
    track.appendChild(fill);

    const hint = document.createElement("span");
    hint.className = "stat-card__hint";
    const remaining = Math.max(0, stats.annualGoal - stats.readThisYear);
    hint.textContent =
      remaining === 0
        ? "Meta anual atingida!"
        : `Faltam ${remaining} ${remaining === 1 ? "livro" : "livros"} para concluir a meta`;

    card.append(top, valueRow, track, hint);
    return card;
  }

  #createMetricCard(labelText, valueText, hintText) {
    const card = document.createElement("article");
    card.className = "stat-card";

    const label = document.createElement("span");
    label.className = "stat-card__label";
    label.textContent = labelText;

    const value = document.createElement("strong");
    value.className = "stat-card__value";
    value.textContent = valueText;

    const hint = document.createElement("span");
    hint.className = "stat-card__hint";
    hint.textContent = hintText;

    card.append(label, value, hint);
    return card;
  }

  #createCategoryDistribution(distribution) {
    const section = document.createElement("div");
    section.className = "stats-distribution";

    const title = document.createElement("div");
    title.className = "stat-card__label";
    title.textContent = "Distribuição por categoria";

    const bar = document.createElement("div");
    bar.className = "distribution-bar";
    bar.setAttribute("aria-hidden", "true");

    const legend = document.createElement("div");
    legend.className = "distribution-legend";

    for (const item of distribution) {
      const segment = document.createElement("div");
      segment.className = "distribution-bar__segment";
      segment.style.width = `${Math.max(item.percentage, 3)}%`;
      segment.style.backgroundColor = item.color;
      segment.title = `${item.name}: ${item.count} (${item.percentage}%)`;
      bar.appendChild(segment);

      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "distribution-legend__item";
      chip.addEventListener("click", () => this.handlers.onSelectCategory(item.id));

      const dot = document.createElement("span");
      dot.className = "category-item__dot";
      dot.style.backgroundColor = item.color;
      dot.setAttribute("aria-hidden", "true");

      const text = document.createElement("span");
      text.textContent = `${item.name} (${item.count})`;

      chip.append(dot, text);
      legend.appendChild(chip);
    }

    section.append(title, bar, legend);
    return section;
  }
}
