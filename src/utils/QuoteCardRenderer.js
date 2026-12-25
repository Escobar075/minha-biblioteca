/**
 * Renderizador de Card de Citação em PNG (1080x1350) usando Canvas 2D nativo.
 * Mesmo padrão editorial da Retrospectiva Anual — zero dependências e 100% offline.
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

function wrapTextLines(ctx, text, maxWidth, maxLines = 12) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[.,;!?]*$/, "")}…`;
  }
  return lines;
}

/**
 * Gera um Blob PNG para uma citação favorita de um livro.
 * @param {{
 *   text: string,
 *   page?: number | null,
 *   bookTitle: string,
 *   bookAuthor: string,
 *   brandTitle?: string,
 *   accentPrimary?: string,
 *   accentWarm?: string
 * }} quoteData
 * @returns {Promise<Blob>}
 */
export async function renderQuoteCardPng(quoteData) {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Seu navegador não suporta renderização Canvas 2D.");
  }

  const primary = quoteData.accentPrimary || "#2f5249";
  const warm = quoteData.accentWarm || "#b85d3b";

  // Fundo editorial gradiente
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, "#121715");
  bgGrad.addColorStop(0.55, primary);
  bgGrad.addColorStop(1, "#1c1512");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Detalhes geométricos sutis
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(width - 90, 160, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(110, height - 150, 230, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Cabeçalho da marca
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = "600 26px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText(String(quoteData.brandTitle || "MINHA BIBLIOTECA").toUpperCase(), 80, 108);

  // Cartão central da citação
  drawRoundedRect(ctx, 72, 168, 936, 940, 32);
  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Aspas decorativas
  ctx.fillStyle = warm;
  ctx.font = "700 148px Georgia, 'Fraunces', serif";
  ctx.fillText("“", 118, 312);

  // Texto da citação com tamanho adaptativo
  const cleanText = String(quoteData.text || "").trim();
  const fontSize = cleanText.length > 260 ? 36 : cleanText.length > 140 ? 44 : 52;
  const lineHeight = Math.round(fontSize * 1.42);
  ctx.fillStyle = "#ffffff";
  ctx.font = `500 ${fontSize}px Georgia, 'Fraunces', serif`;

  const lines = wrapTextLines(ctx, cleanText, 820, 11);
  const textBlockHeight = lines.length * lineHeight;
  let currentY = Math.max(365, 585 - Math.round(textBlockHeight / 2));

  for (const line of lines) {
    ctx.fillText(line, 128, currentY);
    currentY += lineHeight;
  }

  // Linha divisória
  ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(128, 935);
  ctx.lineTo(360, 935);
  ctx.stroke();

  // Metadados do livro
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 34px Georgia, 'Fraunces', serif";
  ctx.fillText(String(quoteData.bookTitle || "").slice(0, 48), 128, 998);

  const authorMeta = [
    quoteData.bookAuthor || "Autor desconhecido",
    quoteData.page ? `Página ${quoteData.page}` : "",
  ]
    .filter(Boolean)
    .join(" • ");

  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.font = "500 26px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText(authorMeta.slice(0, 62), 128, 1046);

  // Rodapé
  ctx.fillStyle = "rgba(255,255,255,0.62)";
  ctx.font = "500 22px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText(`Citação salva em ${new Date().toLocaleDateString("pt-BR")}`, 80, height - 64);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Não foi possível gerar o card PNG da citação."));
      },
      "image/png",
      1
    );
  });
}
