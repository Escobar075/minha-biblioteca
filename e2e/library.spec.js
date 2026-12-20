import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";
import { expect, test } from "@playwright/test";

/**
 * Helper: intercepta APIs externas de ISBN para garantir testes 100% determinísticos no CI.
 */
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

    // Abre modal de novo livro
    await page.click("#btn-new-book");
    await expect(page.locator("#modal-backdrop")).toBeVisible();

    await page.fill("#field-title", "Código Limpo");
    await page.fill("#field-author", "Robert C. Martin");
    await page.fill("#field-year", "2009");
    await page.fill("#field-pages", "425");
    await page.fill("#field-tags", "engenharia, clean code");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');

    // Confirma renderização na estante
    await expect(page.locator("#modal-backdrop")).toBeHidden();
    await expect(page.locator("#books-container")).toContainText("Código Limpo");
    await expect(page.locator("#books-container")).toContainText("Robert C. Martin");
    await expect(page.locator("#library-stats")).toContainText("1 livro");

    // Recarrega a página e valida persistência em IndexedDB
    await page.reload();
    await expect(page.locator("#books-container")).toContainText("Código Limpo");

    // Testa filtro de busca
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

    // Verifica preenchimento automático via BrasilAPI + detecção de coleção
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

    // Aguarda o Service Worker ficar ativo e controlar a página
    await page.evaluate(async () => {
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker.ready;
      }
    });
    // Recarrega uma vez online para garantir controle do SW na origem
    await page.reload();

    // Cadastra livro online
    await page.click("#btn-new-book");
    await page.fill("#field-title", "Duna");
    await page.fill("#field-author", "Frank Herbert");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');
    await expect(page.locator("#books-container")).toContainText("Duna");

    // Simula perda total de conexão
    await context.setOffline(true);

    // Recarrega offline e confirma funcionamento do PWA + IndexedDB
    await page.reload();
    await expect(page.locator("#brand-title-text")).toHaveText("Minha Biblioteca");
    await expect(page.locator("#books-container")).toContainText("Duna");

    // Cadastra novo livro enquanto está offline
    await page.click("#btn-new-book");
    await page.fill("#field-title", "O Messias de Duna");
    await page.fill("#field-author", "Frank Herbert");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');
    await expect(page.locator("#books-container")).toContainText("O Messias de Duna");

    // Recarrega novamente offline para confirmar persistência offline
    await page.reload();
    await expect(page.locator("#books-container")).toContainText("Duna");
    await expect(page.locator("#books-container")).toContainText("O Messias de Duna");

    await context.setOffline(false);
  });

  test("4. Exporta backup em JSON, CSV e formato criptografado AES-256-GCM (.mbenc.json)", async ({
    page,
  }) => {
    await page.goto("/");

    // Cadastra um livro para exportar
    await page.click("#btn-new-book");
    await page.fill("#field-title", "Arquitetura Limpa");
    await page.fill("#field-author", "Robert C. Martin");
    await page.fill("#field-pages", "432");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');
    await expect(page.locator("#books-container")).toContainText("Arquitetura Limpa");

    // Abre Configurações & Backup (abre menu retrátil no mobile)
    await openSidebarIfMobile(page);
    await page.click("#btn-user-settings");
    await expect(page.locator("#modal-title")).toHaveText("Configurações & Backup");

    // 4A. Exportar JSON
    const [jsonDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('button:has-text("Exportar JSON")').click(),
    ]);
    expect(jsonDownload.suggestedFilename()).toMatch(/^minha-biblioteca-backup-.*\.json$/);
    const jsonContent = await fs.readFile(await jsonDownload.path(), "utf-8");
    const parsedJson = JSON.parse(jsonContent);
    expect(Array.isArray(parsedJson.books)).toBe(true);
    expect(parsedJson.books.some((b) => b.title === "Arquitetura Limpa")).toBe(true);

    // 4B. Exportar CSV
    const [csvDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('button:has-text("Exportar CSV")').click(),
    ]);
    expect(csvDownload.suggestedFilename()).toMatch(/^minha-biblioteca-.*\.csv$/);
    const csvContent = await fs.readFile(await csvDownload.path(), "utf-8");
    expect(csvContent).toContain("Arquitetura Limpa");
    expect(csvContent).toContain("Robert C. Martin");

    // 4C. Exportar Backup Criptografado AES-256-GCM (.mbenc.json)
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

    // Cadastra volume #2 de 4 de uma série
    await page.click("#btn-new-book");
    await page.fill("#field-title", "Code Geass Vol. 2");
    await page.fill("#field-author", "Ichiro Okouchi");
    await page.fill("#field-seriesName", "Code Geass");
    await page.fill("#field-seriesVolume", "2");
    await page.fill("#field-seriesTotalVolumes", "4");
    await page.click('button[type="submit"]:has-text("Cadastrar livro")');

    // Abre a aba Séries e Coleções e valida volumes faltantes (#1, #3, #4)
    await openSidebarIfMobile(page);
    await page.locator('#category-list button:has-text("Séries e Coleções")').click();
    await expect(page.locator("#series-container")).toContainText("3 volumes faltantes na coleção");

    // Adiciona volume #1 aos Desejos em 1 clique
    await page.locator('.series-missing-chip:has-text("+ Vol. #1")').click();
    await expect(page.locator("#series-container")).toContainText("2 volumes faltantes na coleção");

    // Abre detalhes do livro e registra uma releitura
    await page.locator('.series-volume-item:has-text("Code Geass Vol. 2")').click();
    await page.fill('.modal textarea[placeholder*="releitura"]', "Excelente releitura!");
    await page.click('button[type="submit"]:has-text("+ Registrar releitura")');
    await expect(page.locator("#modal-body")).toContainText("Histórico de releituras (1)");
    await expect(page.locator("#modal-body")).toContainText("Excelente releitura!");
  });

  test("6. Restaura backup criptografado AES-256-GCM (.mbenc.json) com senha", async ({ page }) => {
    await page.goto("/");

    // Cadastra livro e exporta backup criptografado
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

    // Remove o livro da estante local antes de restaurar
    await page.locator('.book-card button:has-text("Remover")').click();
    await page.locator('.modal button:has-text("Remover")').click();
    await expect(page.locator("#books-container")).not.toContainText("O Nome do Vento");

    // Restaura o arquivo .mbenc.json informando a senha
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

    // Se estiver em viewport mobile, testa abertura e fechamento do menu retrátil
    const menuBtn = page.locator("#btn-menu-toggle");
    if (await menuBtn.isVisible()) {
      await menuBtn.click();
      await expect(page.locator("#app-sidebar")).toHaveClass(/is-open/);
      await page.click("#btn-drawer-close");
      await expect(page.locator("#app-sidebar")).not.toHaveClass(/is-open/);
    }

    // Abre o modo de cadastro em lote (Modo Rajada) e adiciona ISBN manualmente
    await page.click("#btn-batch-scan");
    await expect(page.locator("#modal-backdrop")).toBeVisible();
    const isbnInput = page.locator('.modal input[placeholder*="ISBN"]');
    await isbnInput.fill("9786555871234");
    await page.locator('.modal button:has-text("Adicionar à fila")').click();

    await expect(page.locator(".batch-queue")).toContainText("Trono de Vidro");
    await page.locator('.modal button:has-text("Salvar")').click();
    await expect(page.locator("#modal-backdrop")).toBeHidden();
    await expect(page.locator("#books-container")).toContainText("Trono de Vidro");
  });

  test("8. Auditoria automática de acessibilidade WCAG 2A/2AA (axe-core)", async ({ page }) => {
    await page.goto("/");

    // Carrega livros de exemplo para auditar a interface populada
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
});
