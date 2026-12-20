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
      )
    );

    this.container.appendChild(grid);

    if (stats.categoryDistribution.length > 0) {
      this.container.appendChild(this.#createCategoryDistribution(stats.categoryDistribution));
    }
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
