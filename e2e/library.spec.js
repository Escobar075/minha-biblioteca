import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";
import { expect, test } from "@playwright/test";

async function openFormDetailsSection(page) {
  for (const key of ["details", "reading"]) {
    const sec = page.locator(`details.form-section[data-section="${key}"]`);
    if ((await sec.count()) > 0 && (await sec.getAttribute("open")) === null) {
      await sec.locator("summary").click();
    }
  }
}

async function openSidebarIfMobile(page) {
  const menuBtn = page.locator("#btn-menu-toggle");
  if (await menuBtn.isVisible()) {
    await menuBtn.click();
    await expect(page.locator("#app-sidebar")).toHaveClass(/is-open/);
  }
}

async function mockIsbnApis(page) {
  await page.route("https://brasilapi.com.br/api/isbn/v1/**", async (route) => {
    const url = route.request().url();
    if (url.endsWith("/9786555871234")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          isbn: "9786555871234",
          title: "Trono de Vidro",
          subtitle: "Livro 1",
          authors: ["Sarah J. Maas"],
          year: 2021,
          page_count: 392,
          cover_url: "",
          provider: "cbl",
        }),
      });
      return;
    }
    await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });

  await page.route("https://www.googleapis.com/books/v1/volumes**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [] }),
    });
  });

  await page.route("https://openlibrary.org/**", async (route) => {
    await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
}

test.describe("Minha Biblioteca — Fluxos E2E Principais", () => {
  test("1. Cadastra livro manualmente, filtra na busca e persiste após reload (IndexedDB)", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("#brand-title-text")).toHaveText("Minha Biblioteca");

    await page.click("#btn-new-book");
    await expect(page.locator("#field-title")).toBeVisible();

    await page.fill("#field-title", "Código Limpo");
    await page.fill("#field-author", "Robert C. Martin");
    await openFormDetailsSection(page);
    await page.fill("#field-year", "2009");
    await openFormDetailsSection(page);
    await page.fill("#field-pages", "425");
    await openFormDetailsSection(page);
    await page.fill("#field-tags", "engenharia, clean code");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');

    await expect(page.locator("#modal-backdrop")).toBeHidden();
    await expect(page.locator("#books-container")).toContainText("Código Limpo");
    await expect(page.locator("#books-container")).toContainText("Robert C. Martin");
    await expect(page.locator("#library-stats")).toContainText("1 livro");

    await page.reload();
    await expect(page.locator("#books-container")).toContainText("Código Limpo");

    await page.fill("#search-input", "inexistente-xyz");
    await expect(page.locator("#books-container")).not.toContainText("Código Limpo");

    await page.fill("#search-input", "Código");
    await expect(page.locator("#books-container")).toContainText("Código Limpo");
  });

  test("2. Busca livro por ISBN com detecção automática de série e volume", async ({ page }) => {
    await mockIsbnApis(page);
    await page.goto("/");

    await page.click("#btn-new-book");
    const lookupInput = page.locator('.lookup-panel input[type="search"]');
    await lookupInput.fill("978-65-5587-123-4");
    await page.locator('.lookup-panel button:has-text("Buscar")').click();

    await expect(page.locator("#field-title")).toHaveValue("Trono de Vidro: Livro 1");
    await expect(page.locator("#field-author")).toHaveValue("Sarah J. Maas");
    await expect(page.locator("#field-pages")).toHaveValue("392");
    await expect(page.locator("#field-seriesName")).toHaveValue("Trono de Vidro");
    await expect(page.locator("#field-seriesVolume")).toHaveValue("1");

    await page.click('button[type="submit"]:has-text("Cadastrar livro")');
    await expect(page.locator("#books-container")).toContainText("Trono de Vidro: Livro 1");
    await expect(page.locator("#books-container .series-pill")).toContainText("Trono de Vidro");
  });

  test("3. Fluxo offline completo: carrega via Service Worker e salva livros sem internet", async ({
    page,
    context,
  }) => {
    await page.goto("/");

    await page.evaluate(async () => {
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker.ready;
      }
    });
    await page.reload();

    await page.click("#btn-new-book");
    await page.fill("#field-title", "Duna");
    await page.fill("#field-author", "Frank Herbert");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');
    await expect(page.locator("#modal-backdrop")).toBeHidden();
    await expect(page.locator("#books-container")).toContainText("Duna");
    await page.waitForTimeout(400);

    await context.setOffline(true);

    await page.reload();
    await expect(page.locator("#brand-title-text")).toHaveText("Minha Biblioteca");
    await expect(page.locator("#books-container")).toContainText("Duna");

    await page.click("#btn-new-book");
    await page.fill("#field-title", "O Messias de Duna");
    await page.fill("#field-author", "Frank Herbert");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');
    await expect(page.locator("#modal-backdrop")).toBeHidden();
    await expect(page.locator("#books-container")).toContainText("O Messias de Duna");
    await page.waitForTimeout(400);

    await page.reload();
    await expect(page.locator("#books-container")).toContainText("Duna");
    await expect(page.locator("#books-container")).toContainText("O Messias de Duna");

    await context.setOffline(false);
  });

  test("4. Exporta backup em JSON, CSV e formato criptografado AES-256-GCM (.mbenc.json)", async ({
    page,
  }) => {
    await page.goto("/");

    await page.click("#btn-new-book");
    await page.fill("#field-title", "Arquitetura Limpa");
    await page.fill("#field-author", "Robert C. Martin");
    await openFormDetailsSection(page);
    await page.fill("#field-pages", "432");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');
    await expect(page.locator("#books-container")).toContainText("Arquitetura Limpa");

    await openSidebarIfMobile(page);
    await page.click("#btn-user-settings");
    await expect(page.locator("#modal-title")).toHaveText("Configurações & Backup");

    const [jsonDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('button:has-text("Exportar JSON")').click(),
    ]);
    expect(jsonDownload.suggestedFilename()).toMatch(/^minha-biblioteca-backup-.*\.json$/);
    const jsonContent = await fs.readFile(await jsonDownload.path(), "utf-8");
    const parsedJson = JSON.parse(jsonContent);
    expect(Array.isArray(parsedJson.books)).toBe(true);
    expect(parsedJson.books.some((b) => b.title === "Arquitetura Limpa")).toBe(true);

    const [csvDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('button:has-text("Exportar CSV")').click(),
    ]);
    expect(csvDownload.suggestedFilename()).toMatch(/^minha-biblioteca-.*\.csv$/);
    const csvContent = await fs.readFile(await csvDownload.path(), "utf-8");
    expect(csvContent).toContain("Arquitetura Limpa");
    expect(csvContent).toContain("Robert C. Martin");

    await page.locator('button:has-text("Exportar protegido (.mbenc.json)")').click();
    await page.fill("#enc-export-pass", "SenhaSuperForte123!");
    await page.fill("#enc-export-confirm", "SenhaSuperForte123!");

    const [encDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('button[type="submit"]:has-text("Gerar e baixar backup criptografado")').click(),
    ]);
    expect(encDownload.suggestedFilename()).toMatch(/\.mbenc\.json$/);
    const encContent = await fs.readFile(await encDownload.path(), "utf-8");
    const encJson = JSON.parse(encContent);
    expect(encJson.cipher).toBe("AES-256-GCM");
    expect(encContent).not.toContain("Arquitetura Limpa");
  });

  test("5. Rastreador de volumes faltantes em séries e histórico de releituras", async ({ page }) => {
    await page.goto("/");

    await page.click("#btn-new-book");
    await page.fill("#field-title", "Code Geass Vol. 2");
    await page.fill("#field-author", "Ichiro Okouchi");
    await openFormDetailsSection(page);
    await page.fill("#field-seriesName", "Code Geass");
    await page.fill("#field-seriesVolume", "2");
    await page.fill("#field-seriesTotalVolumes", "4");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');

    await expect(page.locator("#modal-backdrop")).toBeHidden();

    await openSidebarIfMobile(page);
    await page.locator('#category-list button:has-text("Séries e Coleções")').click();
    await expect(page.locator("#series-container")).toContainText("3 volumes faltantes na coleção");

    await page.locator('.series-missing-chip:has-text("+ Vol. #1")').click();
    await expect(page.locator("#series-container")).toContainText("2 volumes faltantes na coleção");

    await page.locator('.series-volume-item:has-text("Code Geass Vol. 2")').click();
    const rereadSection = page.locator("#modal-body details.details-collapsible", {
      has: page.locator('textarea[placeholder*="releitura"]'),
    });
    if ((await rereadSection.count()) > 0 && (await rereadSection.getAttribute("open")) === null) {
      await rereadSection.locator("summary").click();
    }
    await page.fill('.modal textarea[placeholder*="releitura"]', "Excelente releitura!");
    await page.click('button[type="submit"]:has-text("+ Registrar releitura")');
    await expect(page.locator("#modal-body")).toContainText("Histórico de releituras (1)");
    await expect(page.locator("#modal-body")).toContainText("Excelente releitura!");
  });

  test("6. Restaura backup criptografado AES-256-GCM (.mbenc.json) com senha", async ({ page }) => {
    await page.goto("/");

    await page.click("#btn-new-book");
    await page.fill("#field-title", "O Nome do Vento");
    await page.fill("#field-author", "Patrick Rothfuss");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');
    await expect(page.locator("#books-container")).toContainText("O Nome do Vento");

    await openSidebarIfMobile(page);
    await page.click("#btn-user-settings");
    await page.locator('button:has-text("Exportar protegido (.mbenc.json)")').click();
    await page.fill("#enc-export-pass", "MinhaSenhaForte2026!");
    await page.fill("#enc-export-confirm", "MinhaSenhaForte2026!");

    const [encDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('button[type="submit"]:has-text("Gerar e baixar backup criptografado")').click(),
    ]);
    const encPath = await encDownload.path();

    await page.locator('.book-card button:has-text("Remover")').click();
    await page.locator('.modal button:has-text("Remover")').click();
    await expect(page.locator("#books-container")).not.toContainText("O Nome do Vento");

    await openSidebarIfMobile(page);
    await page.click("#btn-user-settings");
    const restoreInput = page.locator(
      'label:has-text("Restaurar criptografado") input[type="file"]'
    );
    await restoreInput.setInputFiles(encPath);

    await expect(page.locator("#modal-title")).toHaveText("Importar Backup Criptografado");
    await page.fill("#enc-import-pass", "MinhaSenhaForte2026!");
    await page.locator('button[type="submit"]:has-text("Descriptografar e importar")').click();

    await expect(page.locator("#modal-backdrop")).toBeHidden();
    await expect(page.locator("#books-container")).toContainText("O Nome do Vento");
  });

  test("7. Menu retrátil mobile e fluxo de cadastro em lote por ISBN", async ({ page }) => {
    await mockIsbnApis(page);
    await page.goto("/");

    const menuBtn = page.locator("#btn-menu-toggle");
    if (await menuBtn.isVisible()) {
      await menuBtn.click();
      await expect(page.locator("#app-sidebar")).toHaveClass(/is-open/);
      await page.click("#btn-drawer-close");
      await expect(page.locator("#app-sidebar")).not.toHaveClass(/is-open/);
    }

    await page.click("#btn-batch-scan");
    await expect(page.locator("#modal-backdrop")).toBeVisible();
    const isbnInput = page.locator('.modal input[placeholder*="ISBN"]');
    await isbnInput.fill("9786555871234");
    await page.locator('.modal button:has-text("+ Enfileirar")').click();

    await expect(page.locator(".batch-queue")).toContainText("Trono de Vidro");
    await page.locator('.modal button:has-text("Salvar")').click();
    await expect(page.locator("#modal-backdrop")).toBeHidden();
    await expect(page.locator("#books-container")).toContainText("Trono de Vidro");
  });

  test("8. Auditoria automática de acessibilidade WCAG 2A/2AA (axe-core)", async ({ page }) => {
    await page.goto("/");

    await page.locator('#books-container button:has-text("Carregar livros de exemplo")').click();
    await expect(page.locator("#books-container .book-card").first()).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();

    const blockingViolations = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious"
    );

    expect(
      blockingViolations,
      blockingViolations.map((v) => `${v.id} (${v.impact}): ${v.help}`).join("\n")
    ).toEqual([]);
  });

  test("9. Edição em massa por coleção e tags sem limite", async ({ page }) => {
    await page.goto("/");

    for (const vol of [1, 2]) {
      await page.click("#btn-new-book");
      await page.fill("#field-title", `Kaiju No. 8 Vol. ${vol}`);
      await page.fill("#field-author", "Naoya Matsumoto");
      await openFormDetailsSection(page);
      await page.fill("#field-seriesName", "Kaiju No. 8");
      await page.fill("#field-seriesVolume", String(vol));
      await page.click('button[type="submit"]:has-text("Cadastrar livro")');
      await expect(page.locator("#modal-backdrop")).toBeHidden();
    }

    await page.click("#btn-multi-edit");
    await expect(page.locator("#modal-title")).toHaveText("Edição em massa");
    await page.locator('.multi-edit__mode-btn:has-text("Por coleção")').click();
    await page.locator(".multi-edit__panel:not([hidden]) select").selectOption("Kaiju No. 8");
    await expect(page.locator(".multi-edit__summary")).toContainText("2 livros serão atualizados.");

    await page.fill('#modal-body input[name="seriesTotalVolumes"]', "14");
    await page.fill(
      '#modal-body input[name="addTags"]',
      "t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11, t12"
    );
    await page.click('button[type="submit"]:has-text("Aplicar alterações")');

    await expect(page.locator("#modal-backdrop")).toBeHidden();
    await expect(page.locator("#books-container")).toContainText("#t12");
  });

  test("10. Catálogo de Tags: cria tag com cor e renomeia/mescla via modal", async ({ page }) => {
    await page.goto("/");

    await page.click("#btn-new-book");
    await page.fill("#field-title", "Vagabond Vol. 1");
    await page.fill("#field-author", "Takehiko Inoue");
    await openFormDetailsSection(page);
    await page.fill("#field-tags", "manga");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');

    await openSidebarIfMobile(page);
    await page.click("#btn-user-settings");
    await page.locator('button[role="tab"]:has-text("Catálogo de Tags")').click();

    await page.fill('#modal-body input[placeholder*="mangá"]', "favorito-vip");
    await page.click('#modal-body button[type="submit"]:has-text("+ Adicionar")');
    await expect(page.locator(".tag-catalog-list")).toContainText("#favorito-vip");

    const mangaRow = page.locator(".tag-catalog-row", { hasText: "#manga" });
    await mangaRow.locator('button:has-text("Renomear / Mesclar")').click();
    await expect(page.locator("#tag-rename-input")).toBeVisible();
    await page.fill("#tag-rename-input", "mangá");
    await page.click('button[type="submit"]:has-text("Salvar alteração")');

    await page.click("#modal-close");
    await expect(page.locator("#books-container")).toContainText("#mangá");
  });

  test("11. Busca de mangá via Jikan API (botão Mangá MAL)", async ({ page }) => {
    await page.route("https://api.jikan.moe/v4/manga**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: [
            {
              title: "Rurouni Kenshin",
              authors: [{ name: "Watsuki, Nobuhiro" }],
              volumes: 28,
              published: { prop: { from: { year: 1994 } } },
              images: { jpg: { large_image_url: "https://cdn.myanimelist.net/rk.jpg" } },
              synopsis: "Samurai errante na era Meiji.",
            },
          ],
        }),
      });
    });

    await page.goto("/");
    await page.click("#btn-new-book");
    await page.locator('.lookup-panel input[type="search"]').fill("Rurouni Kenshin");
    await page.locator('.lookup-panel button:has-text("Mangá (MAL)")').click();

    await expect(page.locator("#field-title")).toHaveValue("Rurouni Kenshin");
    await expect(page.locator("#field-author")).toHaveValue("Nobuhiro Watsuki");
    await expect(page.locator("#field-seriesTotalVolumes")).toHaveValue("28");
  });

  test("12. Painel Financeiro (Mensal/Anual) e Diário de Leitura", async ({ page }) => {
    await page.goto("/");

    await page.click("#btn-new-book");
    await page.fill("#field-title", "O Hobbit");
    await page.fill("#field-author", "J. R. R. Tolkien");
    await openFormDetailsSection(page);
    await page.fill("#field-pages", "320");
    await openFormDetailsSection(page);
    await page.fill("#field-price", "39,90");
    await page.fill("#field-coverPrice", "59,90");
    await page.fill("#field-purchasedAt", "2026-12-10");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');

    await page.click("#btn-toggle-stats");
    await expect(page.locator("#stats-container")).toContainText("Painel Financeiro");
    await page.locator('#stats-container button:has-text("Anual")').click();
    await expect(page.locator("#stats-container")).toContainText("Gastos consolidados por ano");

    await page.locator('#stats-container button:has-text("+ Registrar sessão")').click();
    await expect(page.locator("#modal-title")).toHaveText("Registrar sessão de leitura");
    await page.fill("#field-pagesDelta", "45");
    await page.click('button[type="submit"]:has-text("Salvar sessão")');

    await expect(page.locator("#modal-backdrop")).toBeHidden();
    await expect(page.locator("#stats-container")).toContainText("45 págs./dia");
  });

  test("13. Modo Tabela / Planilha compacta exibe colunas e abre detalhes", async ({ page }) => {
    await page.goto("/");

    await page.click("#btn-new-book");
    await page.fill("#field-title", "Rurouni Kenshin Vol. 1");
    await page.fill("#field-author", "Nobuhiro Watsuki");
    await openFormDetailsSection(page);
    await page.fill("#field-shelfLocation", "Estante Mangás");
    await openFormDetailsSection(page);
    await page.fill("#field-seriesName", "Rurouni Kenshin");
    await page.fill("#field-seriesVolume", "1");
    await page.fill("#field-isbn", "1519-4132");
    await openFormDetailsSection(page);
    await page.fill("#field-price", "29,90");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');
    await expect(page.locator("#modal-backdrop")).toBeHidden();

    await page.click("#btn-view-table");
    const table = page.locator("#books-container table.books-table");
    await expect(table).toBeVisible();
    await expect(table).toContainText("Rurouni Kenshin Vol. 1");
    await expect(table).toContainText("Nobuhiro Watsuki");
    await expect(table).toContainText("ISSN 1519-4132");
    await expect(table).toContainText("Estante Mangás");
    await expect(table).toContainText("29,90");

    await table.locator(".books-table__title-btn", { hasText: "Rurouni Kenshin Vol. 1" }).click();
    await expect(page.locator("#modal-title")).toHaveText("Rurouni Kenshin Vol. 1");
  });

  test("14. Correções de UX: sem faixas vazias, câmera oculta, limpar busca e persistência da visualização", async ({ page }) => {
    await page.route("**/rest/v1/site_config*", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });
    await page.goto("/");

    // #2 e #5: faixas vazias e estatísticas ocultas em estante vazia
    await expect(page.locator("#overdue-banner")).toBeHidden();
    await expect(page.locator("#tag-filter-bar")).toBeHidden();
    await expect(page.locator("#stats-panel")).toBeHidden();

    // #3: abrir formulário não exibe câmera nem botão "Fechar câmera"
    await page.click("#btn-new-book");
    await expect(page.locator(".scanner-box")).toBeHidden();
    await page.click("#modal-close");

    // #4: carregar livros de exemplo preenche Séries e Lista de Desejos
    await page.locator('#books-container button:has-text("Carregar livros de exemplo")').click();
    await expect(page.locator("#books-container")).toContainText("Duna");

    // #6: busca sem resultado oferece "Limpar busca e filtros" e restaura lista
    await page.fill("#search-input", "livro-inexistente-xyz");
    await expect(page.locator('#books-container button:has-text("Limpar busca e filtros")')).toBeVisible();
    await page.locator('#books-container button:has-text("Limpar busca e filtros")').click();
    await expect(page.locator("#books-container")).toContainText("Duna");

    // #18: modo Tabela persiste após recarregar a página
    await page.click("#btn-view-table");
    await expect(page.locator("#books-container table.books-table")).toBeVisible();
    await page.reload();
    await expect(page.locator("#books-container table.books-table")).toBeVisible();
  });

  test("15. Lote 2 UX: filtros desabilitados visíveis, formulário colapsável, detalhes leitura e 360px sem overflow", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");

    // #7: filtros continuam visíveis, porém desabilitados quando não há locais
    await expect(page.locator("#location-filter")).toBeVisible();
    await expect(page.locator("#location-filter")).toBeDisabled();

    // #13: zero rolagem horizontal da página em 360px
    const overflowEmpty = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflowEmpty).toBeLessThanOrEqual(2);

    // #11: formulário agrupa campos com "Essencial" aberto e "Detalhes" fechado por padrão
    await page.click("#btn-new-book");
    await expect(page.locator('details.form-section[data-section="essential"]')).toHaveAttribute("open", "");
    await expect(page.locator('details.form-section[data-section="details"]')).not.toHaveAttribute("open", "");
    await page.fill("#field-title", "Clean Architecture");
    await page.fill("#field-author", "Robert C. Martin");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');
    await expect(page.locator("#modal-backdrop")).toBeHidden();

    // #12: detalhes abrem em modo leitura (formulários recolhidos em details-collapsible)
    await page.locator('#books-container button:has-text("Detalhes")').first().click();
    const collapsibles = page.locator("#modal-body details.details-collapsible");
    expect(await collapsibles.count()).toBeGreaterThan(0);
    await expect(collapsibles.first()).not.toHaveAttribute("open", "");
    await page.click("#modal-close");

    // #15: mapa de calor tem resumo acessível e células ocultas do leitor de tela
    await page.click("#btn-toggle-stats");
    const heatmap = page.locator(".reading-heatmap");
    await expect(heatmap).toHaveAttribute("aria-label", /dias ativos/);
    await expect(heatmap.locator(".reading-heatmap__cell").first()).toHaveAttribute("aria-hidden", "true");
  });

  test("16. Box de livros: capa interna, títulos por volume, checklist nos detalhes e contagem por volume", async ({ page }) => {
    await page.goto("/");

    await page.click("#btn-new-book");
    await page.fill("#field-title", "Box Sherlock Holmes");
    await page.fill("#field-author", "Arthur Conan Doyle");
    await page.selectOption("#field-format", "box");
    await page.selectOption("#field-boxCoverType", "hardcover");
    await page.fill("#field-boxVolumeCount", "4");

    const volInputs = page.locator('#box-volumes-editor input[type="text"]');
    await expect(volInputs).toHaveCount(4);
    await volInputs.nth(0).fill("Um Estudo em Vermelho");
    await volInputs.nth(1).fill("O Signo dos Quatro");
    await volInputs.nth(2).fill("O Cão dos Baskerville");
    await volInputs.nth(3).fill("O Vale do Medo");

    const volChecks = page.locator('#box-volumes-editor input[type="checkbox"]');
    await volChecks.nth(0).check();
    await volChecks.nth(1).check();

    await page.click('button[type="submit"]:has-text("Cadastrar livro")');
    await expect(page.locator("#modal-backdrop")).toBeHidden();

    const cards = page.locator("#books-container");
    await expect(cards).toContainText("Box • Capa dura");
    await expect(cards).toContainText("2 de 4 volumes");

    await page.fill("#search-input", "Baskerville");
    await expect(cards).toContainText("Box Sherlock Holmes");
    await page.fill("#search-input", "");

    await page.locator('#books-container button:has-text("Detalhes")').first().click();
    const detailChecks = page.locator('.box-checklist input[type="checkbox"]');
    await expect(detailChecks).toHaveCount(4);
    await detailChecks.nth(2).click();
    await expect(page.locator("#modal-body")).toContainText("3 de 4 lidos");
    await page.click("#modal-close");

    await page.click("#btn-toggle-stats");
    await expect(page.locator("#stats-container")).toContainText("3 / 12");
  });
});
