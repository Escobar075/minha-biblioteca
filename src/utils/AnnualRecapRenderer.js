/**
 * Renderizador de Retrospectiva Anual de Leitura em PNG (1080x1350) usando Canvas 2D nativo.
 * Zero dependências externas e 100% offline.
 */

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || "");
  if (ctx.measureText(str).width <= maxWidth) return str;
  let clipped = str;
  while (clipped.length > 3 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}…`;
}

/**
 * Gera um Blob PNG da retrospectiva anual de leitura.
 * @param {{
 *   year: number,
 *   brandTitle?: string,
 *   ownerName?: string,
 *   readThisYear: number,
 *   rereadsThisYear: number,
 *   annualGoal: number,
 *   goalPercentage: number,
 *   pagesReadThisYear: number,
 *   averageRating: number | null,
 *   topAuthors: Array<{ name: string, count: number }>,
 *   topRatedBooks: Array<{ title: string, author: string, rating: number }>,
 *   accentPrimary?: string,
 *   accentWarm?: string
 * }} recap
 * @returns {Promise<Blob>}
 */
export async function renderAnnualRecapPng(recap) {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Seu navegador não suporta renderização Canvas 2D.");
  }

  const primary = recap.accentPrimary || "#2f5249";
  const warm = recap.accentWarm || "#b85d3b";

  // Fundo editorial gradiente sofisticado
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, "#141a18");
  bgGrad.addColorStop(0.55, primary);
  bgGrad.addColorStop(1, "#1a1412");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Detalhe geométrico sutil no fundo
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(width - 110, 140, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(120, height - 120, 220, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Cabeçalho
  ctx.fillStyle = "rgba(255,255,255,0.78)";
  ctx.font = "600 28px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText(String(recap.brandTitle || "MINHA BIBLIOTECA").toUpperCase(), 72, 98);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 66px Georgia, 'Fraunces', serif";
  ctx.fillText(`Retrospectiva ${recap.year}`, 72, 178);

  if (recap.ownerName) {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "500 30px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(`Acervo de ${truncateText(ctx, recap.ownerName, 900)}`, 72, 228);
  }

  // 4 Cards de métricas principais (2x2)
  const metrics = [
    {
      label: "LIVROS LIDOS NO ANO",
      value: String(recap.readThisYear),
      sub:
        recap.rereadsThisYear > 0
          ? `Inclui ${recap.rereadsThisYear} ${recap.rereadsThisYear === 1 ? "releitura" : "releituras"}`
          : `Meta anual: ${recap.annualGoal} (${recap.goalPercentage}%)`,
    },
    {
      label: "PÁGINAS LIDAS",
      value: Number(recap.pagesReadThisYear || 0).toLocaleString("pt-BR"),
      sub: "Total estimado no ano",
    },
    {
      label: "AVALIAÇÃO MÉDIA",
      value: recap.averageRating !== null ? `★ ${recap.averageRating.toFixed(1)}` : "—",
      sub: "De 1 a 5 estrelas",
    },
    {
      label: "META DE LEITURA",
      value: `${recap.goalPercentage}%`,
      sub: `${recap.readThisYear} de ${recap.annualGoal} livros`,
    },
  ];

  const cardW = 452;
  const cardH = 190;
  const gap = 32;
  const startY = 278;

  metrics.forEach((m, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 72 + col * (cardW + gap);
    const y = startY + row * (cardH + gap);

    drawRoundedRect(ctx, x, y, cardW, cardH, 24);
    ctx.fillStyle = "rgba(255, 255, 255, 0.11)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
    ctx.font = "700 20px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(m.label, x + 32, y + 48);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 58px Georgia, 'Fraunces', serif";
    ctx.fillText(m.value, x + 32, y + 118);

    ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
    ctx.font = "500 22px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText(truncateText(ctx, m.sub, cardW - 64), x + 32, y + 160);
  });

  // Seção: Autores Mais Lidos
  const authorsY = 724;
  drawRoundedRect(ctx, 72, authorsY, 936, 226, 24);
  ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
  ctx.fill();

  ctx.fillStyle = warm;
  ctx.font = "700 22px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText("AUTORES MAIS LIDOS", 104, authorsY + 48);

  const topAuthors = Array.isArray(recap.topAuthors) ? recap.topAuthors.slice(0, 3) : [];
  if (topAuthors.length === 0) {
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = "500 26px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText("Conclua leituras neste ano para destacar seus autores favoritos.", 104, authorsY + 110);
  } else {
    topAuthors.forEach((author, idx) => {
      const y = authorsY + 98 + idx * 46;
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 28px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.fillText(`${idx + 1}. ${truncateText(ctx, author.name, 620)}`, 104, y);

      ctx.fillStyle = "rgba(255,255,255,0.78)";
      ctx.font = "600 24px 'Plus Jakarta Sans', system-ui, sans-serif";
      const label = `${author.count} ${author.count === 1 ? "livro" : "livros"}`;
      const tw = ctx.measureText(label).width;
      ctx.fillText(label, 976 - tw, y);
    });
  }

  // Seção: Melhores Avaliações do Ano
  const topBooksY = 982;
  drawRoundedRect(ctx, 72, topBooksY, 936, 252, 24);
  ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
  ctx.fill();

  ctx.fillStyle = "#f4c44e";
  ctx.font = "700 22px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText("DESTAQUES & MELHORES AVALIAÇÕES", 104, topBooksY + 48);

  const topBooks = Array.isArray(recap.topRatedBooks) ? recap.topRatedBooks.slice(0, 3) : [];
  if (topBooks.length === 0) {
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = "500 26px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.fillText("Avalie seus livros lidos com estrelas para destacá-los aqui.", 104, topBooksY + 110);
  } else {
    topBooks.forEach((book, idx) => {
      const y = topBooksY + 98 + idx * 54;
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 26px Georgia, 'Fraunces', serif";
      ctx.fillText(truncateText(ctx, `${book.title} — ${book.author}`, 690), 104, y);

      ctx.fillStyle = "#f4c44e";
      ctx.font = "700 26px 'Plus Jakarta Sans', system-ui, sans-serif";
      const stars = `${"★".repeat(book.rating || 5)}`;
      const sw = ctx.measureText(stars).width;
      ctx.fillText(stars, 976 - sw, y);
    });
  }

  // Rodapé
  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.font = "500 22px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText(`Gerado offline em ${new Date().toLocaleDateString("pt-BR")}`, 72, height - 48);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Não foi possível gerar a imagem PNG da retrospectiva."));
      },
      "image/png",
      1
    );
  });
}
