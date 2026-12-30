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
    this.financialPeriod = "monthly";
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

    if (stats.financial) {
      this.container.appendChild(this.#createFinancialPanel(stats.financial));
    }

    if (stats.diary) {
      this.container.appendChild(this.#createReadingDiaryPanel(stats.diary));
    }

    if (stats.categoryDistribution.length > 0) {
      this.container.appendChild(this.#createCategoryDistribution(stats.categoryDistribution));
    }
  }

  #createFinancialPanel(fin) {
    const hasAnyData =
      fin.totalInvested > 0 ||
      fin.totalCoverValue > 0 ||
      fin.seriesMissingEstimatedCost > 0;
    if (!hasAnyData) {
      return document.createDocumentFragment();
    }

    const section = document.createElement("div");
    section.className = "stats-distribution";
    section.style.marginBottom = "var(--space-4)";

    const header = document.createElement("div");
    header.className = "stat-card__top";
    const title = document.createElement("div");
    title.className = "stat-card__label";
    title.textContent = "Painel Financeiro do Acervo & Coleções";

    const summary = document.createElement("span");
    summary.className = "stat-card__hint";
    summary.textContent =
      fin.comparedCount > 0 && fin.totalSavings > 0
        ? `Economia vs. preço de capa: ${formatCurrencyBrl(fin.totalSavings)} (-${fin.savingsPercentage}%)`
        : fin.globalAvgPrice > 0
          ? `Preço médio por livro: ${formatCurrencyBrl(fin.globalAvgPrice)}`
          : "";
    header.append(title, summary);
    section.appendChild(header);

    const kpiRow = document.createElement("div");
    kpiRow.className = "financial-kpi-row";

    const addKpi = (lbl, val, sub) => {
      const box = document.createElement("div");
      box.className = "financial-kpi";
      const l = document.createElement("span");
      l.className = "details-item__label";
      l.textContent = lbl;
      const v = document.createElement("strong");
      v.textContent = val;
      const s = document.createElement("span");
      s.className = "book-card__meta";
      s.textContent = sub;
      box.append(l, v, s);
      kpiRow.appendChild(box);
    };

    addKpi(
      "Total Investido",
      formatCurrencyBrl(fin.totalInvested),
      fin.totalCoverValue > fin.totalInvested
        ? `Preço de capa: ${formatCurrencyBrl(fin.totalCoverValue)}`
        : "Valor pago no acervo"
    );

    addKpi(
      "Economia Acumulada",
      fin.comparedCount > 0 ? formatCurrencyBrl(Math.max(0, fin.totalSavings)) : "—",
      fin.comparedCount > 0
        ? `${fin.savingsPercentage}% abaixo do preço de capa (${fin.comparedCount} livros)`
        : "Preencha o preço de capa para comparar"
    );

    addKpi(
      "Para Completar Séries",
      formatCurrencyBrl(fin.seriesMissingEstimatedCost),
      fin.seriesCostBreakdown.length > 0
        ? `${fin.seriesCostBreakdown.length} coleção(ões) com volumes faltantes`
        : "Nenhuma coleção incompleta estimada"
    );

    section.appendChild(kpiRow);

    const hasMonthly = Array.isArray(fin.monthlySpending) && fin.monthlySpending.length > 0;
    const hasYearly = Array.isArray(fin.yearlySpending) && fin.yearlySpending.length > 0;
    if (hasMonthly || hasYearly) {
      const mWrap = document.createElement("div");
      mWrap.className = "financial-bars";

      const mHeader = document.createElement("div");
      mHeader.className = "stat-card__top";

      const mTitle = document.createElement("div");
      mTitle.className = "details-item__label";

      const toggleGroup = document.createElement("div");
      toggleGroup.className = "view-toggle";
      toggleGroup.setAttribute("role", "group");
      toggleGroup.setAttribute("aria-label", "Período de gastos");

      const btnMonthly = document.createElement("button");
      btnMonthly.type = "button";
      btnMonthly.className = "view-toggle__btn";
      btnMonthly.textContent = "Mensal";

      const btnYearly = document.createElement("button");
      btnYearly.type = "button";
      btnYearly.className = "view-toggle__btn";
      btnYearly.textContent = "Anual";

      const rowsContainer = document.createElement("div");
      rowsContainer.className = "financial-bars";

      const renderPeriod = (period) => {
        this.financialPeriod = period === "yearly" && hasYearly ? "yearly" : "monthly";
        const isYearly = this.financialPeriod === "yearly";

        mTitle.textContent = isYearly ? "Gastos consolidados por ano" : "Gastos recentes por mês";
        btnMonthly.classList.toggle("is-active", !isYearly);
        btnMonthly.setAttribute("aria-pressed", String(!isYearly));
        btnYearly.classList.toggle("is-active", isYearly);
        btnYearly.setAttribute("aria-pressed", String(isYearly));

        rowsContainer.replaceChildren();
        const entries = isYearly ? fin.yearlySpending : fin.monthlySpending;
        const maxVal = Math.max(...entries.map((entry) => entry.total), 1);

        for (const entry of entries) {
          const row = document.createElement("div");
          row.className = "financial-bar-row";
          const lbl = document.createElement("span");
          lbl.textContent = isYearly ? entry.year : entry.month;
          const track = document.createElement("div");
          track.className = "reading-progress__track";
          const fill = document.createElement("div");
          fill.className = "reading-progress__fill";
          fill.style.width = `${Math.max(6, Math.round((entry.total / maxVal) * 100))}%`;
          track.appendChild(fill);
          const amt = document.createElement("strong");
          amt.textContent = formatCurrencyBrl(entry.total);
          row.append(lbl, track, amt);
          rowsContainer.appendChild(row);
        }
      };

      btnMonthly.addEventListener("click", () => renderPeriod("monthly"));
      btnYearly.addEventListener("click", () => renderPeriod("yearly"));
      toggleGroup.append(btnMonthly, btnYearly);
      mHeader.append(mTitle, toggleGroup);
      mWrap.append(mHeader, rowsContainer);
      renderPeriod(this.financialPeriod);
      section.appendChild(mWrap);
    }

    if (fin.seriesCostBreakdown.length > 0) {
      const sWrap = document.createElement("div");
      sWrap.className = "book-card__meta";
      sWrap.style.marginTop = "0.5rem";
      const parts = fin.seriesCostBreakdown.map(
        (s) => `${s.name} (${s.missingCount} falt.): ~${formatCurrencyBrl(s.estimatedCost)}`
      );
      sWrap.textContent = `Estimativa por coleção: ${parts.join(" • ")}`;
      section.appendChild(sWrap);
    }

    return section;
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

    const rightWrap = document.createElement("div");
    rightWrap.className = "sync-action-bar";
    rightWrap.appendChild(metrics);

    if (typeof this.handlers.onLogReadingSession === "function") {
      const logBtn = document.createElement("button");
      logBtn.type = "button";
      logBtn.className = "btn btn--secondary btn--sm";
      logBtn.textContent = "+ Registrar sessão";
      logBtn.addEventListener("click", () => this.handlers.onLogReadingSession());
      rightWrap.appendChild(logBtn);
    }

    header.append(title, rightWrap);
    section.appendChild(header);

    const heatmapDays = Array.isArray(diary.heatmapDays) ? diary.heatmapDays : [];
    const activeDays = heatmapDays.filter((d) => d.pages > 0);
    const totalPeriodPages = activeDays.reduce((acc, d) => acc + (d.pages || 0), 0);

    const heatmap = document.createElement("div");
    heatmap.className = "reading-heatmap";
    heatmap.setAttribute("role", "img");
    heatmap.setAttribute(
      "aria-label",
      `Mapa de calor dos últimos ${heatmapDays.length || 84} dias: ${activeDays.length} ${
        activeDays.length === 1 ? "dia ativo" : "dias ativos"
      }, ${totalPeriodPages.toLocaleString("pt-BR")} páginas lidas, sequência atual de ${
        diary.currentStreak
      } dias.`
    );

    for (const day of heatmapDays) {
      const cell = document.createElement("span");
      let level = 0;
      if (day.pages >= 60) level = 4;
      else if (day.pages >= 30) level = 3;
      else if (day.pages >= 15) level = 2;
      else if (day.pages > 0) level = 1;
      cell.className = `reading-heatmap__cell reading-heatmap__cell--l${level}`;
      cell.setAttribute("aria-hidden", "true");
      cell.title = `${formatDatePtBr(day.date)}: ${day.pages} ${
        day.pages === 1 ? "página" : "páginas"
      }`;
      heatmap.appendChild(cell);
    }
    section.appendChild(heatmap);

    if (activeDays.length > 0) {
      const details = document.createElement("details");
      details.className = "diary-details";
      const summary = document.createElement("summary");
      summary.textContent = `Ver detalhes dos ${activeDays.length} ${
        activeDays.length === 1 ? "dia lido" : "dias lidos"
      } no período`;
      const list = document.createElement("ul");
      list.className = "diary-details__list";
      for (const day of [...activeDays].reverse()) {
        const li = document.createElement("li");
        li.textContent = `${formatDatePtBr(day.date)}: ${day.pages} ${
          day.pages === 1 ? "página" : "páginas"
        }`;
        list.appendChild(li);
      }
      details.append(summary, list);
      section.appendChild(details);
    }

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
