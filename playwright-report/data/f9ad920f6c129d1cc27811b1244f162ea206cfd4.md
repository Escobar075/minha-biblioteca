# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: library.spec.js >> Minha Biblioteca — Fluxos E2E Principais >> 3. Fluxo offline completo: carrega via Service Worker e salva livros sem internet
- Location: e2e\library.spec.js:101:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: page.goto: Test timeout of 30000ms exceeded.
Call log:
  - navigating to "http://127.0.0.1:4173/", waiting until "load"

```

# Test source

```ts
  5   | async function openSidebarIfMobile(page) {
  6   |   const menuBtn = page.locator("#btn-menu-toggle");
  7   |   if (await menuBtn.isVisible()) {
  8   |     await menuBtn.click();
  9   |     await expect(page.locator("#app-sidebar")).toHaveClass(/is-open/);
  10  |   }
  11  | }
  12  | 
  13  | async function mockIsbnApis(page) {
  14  |   await page.route("https://brasilapi.com.br/api/isbn/v1/**", async (route) => {
  15  |     const url = route.request().url();
  16  |     if (url.endsWith("/9786555871234")) {
  17  |       await route.fulfill({
  18  |         status: 200,
  19  |         contentType: "application/json",
  20  |         body: JSON.stringify({
  21  |           isbn: "9786555871234",
  22  |           title: "Trono de Vidro",
  23  |           subtitle: "Livro 1",
  24  |           authors: ["Sarah J. Maas"],
  25  |           year: 2021,
  26  |           page_count: 392,
  27  |           cover_url: "",
  28  |           provider: "cbl",
  29  |         }),
  30  |       });
  31  |       return;
  32  |     }
  33  |     await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  34  |   });
  35  | 
  36  |   await page.route("https://www.googleapis.com/books/v1/volumes**", async (route) => {
  37  |     await route.fulfill({
  38  |       status: 200,
  39  |       contentType: "application/json",
  40  |       body: JSON.stringify({ items: [] }),
  41  |     });
  42  |   });
  43  | 
  44  |   await page.route("https://openlibrary.org/**", async (route) => {
  45  |     await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  46  |   });
  47  | }
  48  | 
  49  | test.describe("Minha Biblioteca — Fluxos E2E Principais", () => {
  50  |   test("1. Cadastra livro manualmente, filtra na busca e persiste após reload (IndexedDB)", async ({
  51  |     page,
  52  |   }) => {
  53  |     await page.goto("/");
  54  |     await expect(page.locator("#brand-title-text")).toHaveText("Minha Biblioteca");
  55  | 
  56  |     await page.click("#btn-new-book");
  57  |     await expect(page.locator("#field-title")).toBeVisible();
  58  | 
  59  |     await page.fill("#field-title", "Código Limpo");
  60  |     await page.fill("#field-author", "Robert C. Martin");
  61  |     await page.fill("#field-year", "2009");
  62  |     await page.fill("#field-pages", "425");
  63  |     await page.fill("#field-tags", "engenharia, clean code");
  64  |     await page.click('button[type="submit"]:has-text("Cadastrar livro")');
  65  | 
  66  |     await expect(page.locator("#modal-backdrop")).toBeHidden();
  67  |     await expect(page.locator("#books-container")).toContainText("Código Limpo");
  68  |     await expect(page.locator("#books-container")).toContainText("Robert C. Martin");
  69  |     await expect(page.locator("#library-stats")).toContainText("1 livro");
  70  | 
  71  |     await page.reload();
  72  |     await expect(page.locator("#books-container")).toContainText("Código Limpo");
  73  | 
  74  |     await page.fill("#search-input", "inexistente-xyz");
  75  |     await expect(page.locator("#books-container")).not.toContainText("Código Limpo");
  76  | 
  77  |     await page.fill("#search-input", "Código");
  78  |     await expect(page.locator("#books-container")).toContainText("Código Limpo");
  79  |   });
  80  | 
  81  |   test("2. Busca livro por ISBN com detecção automática de série e volume", async ({ page }) => {
  82  |     await mockIsbnApis(page);
  83  |     await page.goto("/");
  84  | 
  85  |     await page.click("#btn-new-book");
  86  |     const lookupInput = page.locator('.lookup-panel input[type="search"]');
  87  |     await lookupInput.fill("978-65-5587-123-4");
  88  |     await page.locator('.lookup-panel button:has-text("Buscar")').click();
  89  | 
  90  |     await expect(page.locator("#field-title")).toHaveValue("Trono de Vidro: Livro 1");
  91  |     await expect(page.locator("#field-author")).toHaveValue("Sarah J. Maas");
  92  |     await expect(page.locator("#field-pages")).toHaveValue("392");
  93  |     await expect(page.locator("#field-seriesName")).toHaveValue("Trono de Vidro");
  94  |     await expect(page.locator("#field-seriesVolume")).toHaveValue("1");
  95  | 
  96  |     await page.click('button[type="submit"]:has-text("Cadastrar livro")');
  97  |     await expect(page.locator("#books-container")).toContainText("Trono de Vidro: Livro 1");
  98  |     await expect(page.locator("#books-container .series-pill")).toContainText("Trono de Vidro");
  99  |   });
  100 | 
  101 |   test("3. Fluxo offline completo: carrega via Service Worker e salva livros sem internet", async ({
  102 |     page,
  103 |     context,
  104 |   }) => {
> 105 |     await page.goto("/");
      |                ^ Error: page.goto: Test timeout of 30000ms exceeded.
  106 | 
  107 |     await page.evaluate(async () => {
  108 |       if ("serviceWorker" in navigator) {
  109 |         await navigator.serviceWorker.ready;
  110 |       }
  111 |     });
  112 |     await page.reload();
  113 | 
  114 |     await page.click("#btn-new-book");
  115 |     await page.fill("#field-title", "Duna");
  116 |     await page.fill("#field-author", "Frank Herbert");
  117 |     await page.click('button[type="submit"]:has-text("Cadastrar livro")');
  118 |     await expect(page.locator("#books-container")).toContainText("Duna");
  119 | 
  120 |     await context.setOffline(true);
  121 | 
  122 |     await page.reload();
  123 |     await expect(page.locator("#brand-title-text")).toHaveText("Minha Biblioteca");
  124 |     await expect(page.locator("#books-container")).toContainText("Duna");
  125 | 
  126 |     await page.click("#btn-new-book");
  127 |     await page.fill("#field-title", "O Messias de Duna");
  128 |     await page.fill("#field-author", "Frank Herbert");
  129 |     await page.click('button[type="submit"]:has-text("Cadastrar livro")');
  130 |     await expect(page.locator("#books-container")).toContainText("O Messias de Duna");
  131 | 
  132 |     await page.reload();
  133 |     await expect(page.locator("#books-container")).toContainText("Duna");
  134 |     await expect(page.locator("#books-container")).toContainText("O Messias de Duna");
  135 | 
  136 |     await context.setOffline(false);
  137 |   });
  138 | 
  139 |   test("4. Exporta backup em JSON, CSV e formato criptografado AES-256-GCM (.mbenc.json)", async ({
  140 |     page,
  141 |   }) => {
  142 |     await page.goto("/");
  143 | 
  144 |     await page.click("#btn-new-book");
  145 |     await page.fill("#field-title", "Arquitetura Limpa");
  146 |     await page.fill("#field-author", "Robert C. Martin");
  147 |     await page.fill("#field-pages", "432");
  148 |     await page.click('button[type="submit"]:has-text("Cadastrar livro")');
  149 |     await expect(page.locator("#books-container")).toContainText("Arquitetura Limpa");
  150 | 
  151 |     await openSidebarIfMobile(page);
  152 |     await page.click("#btn-user-settings");
  153 |     await expect(page.locator("#modal-title")).toHaveText("Configurações & Backup");
  154 | 
  155 |     const [jsonDownload] = await Promise.all([
  156 |       page.waitForEvent("download"),
  157 |       page.locator('button:has-text("Exportar JSON")').click(),
  158 |     ]);
  159 |     expect(jsonDownload.suggestedFilename()).toMatch(/^minha-biblioteca-backup-.*\.json$/);
  160 |     const jsonContent = await fs.readFile(await jsonDownload.path(), "utf-8");
  161 |     const parsedJson = JSON.parse(jsonContent);
  162 |     expect(Array.isArray(parsedJson.books)).toBe(true);
  163 |     expect(parsedJson.books.some((b) => b.title === "Arquitetura Limpa")).toBe(true);
  164 | 
  165 |     const [csvDownload] = await Promise.all([
  166 |       page.waitForEvent("download"),
  167 |       page.locator('button:has-text("Exportar CSV")').click(),
  168 |     ]);
  169 |     expect(csvDownload.suggestedFilename()).toMatch(/^minha-biblioteca-.*\.csv$/);
  170 |     const csvContent = await fs.readFile(await csvDownload.path(), "utf-8");
  171 |     expect(csvContent).toContain("Arquitetura Limpa");
  172 |     expect(csvContent).toContain("Robert C. Martin");
  173 | 
  174 |     await page.locator('button:has-text("Exportar protegido (.mbenc.json)")').click();
  175 |     await page.fill("#enc-export-pass", "SenhaSuperForte123!");
  176 |     await page.fill("#enc-export-confirm", "SenhaSuperForte123!");
  177 | 
  178 |     const [encDownload] = await Promise.all([
  179 |       page.waitForEvent("download"),
  180 |       page.locator('button[type="submit"]:has-text("Gerar e baixar backup criptografado")').click(),
  181 |     ]);
  182 |     expect(encDownload.suggestedFilename()).toMatch(/\.mbenc\.json$/);
  183 |     const encContent = await fs.readFile(await encDownload.path(), "utf-8");
  184 |     const encJson = JSON.parse(encContent);
  185 |     expect(encJson.cipher).toBe("AES-256-GCM");
  186 |     expect(encContent).not.toContain("Arquitetura Limpa");
  187 |   });
  188 | 
  189 |   test("5. Rastreador de volumes faltantes em séries e histórico de releituras", async ({ page }) => {
  190 |     await page.goto("/");
  191 | 
  192 |     await page.click("#btn-new-book");
  193 |     await page.fill("#field-title", "Code Geass Vol. 2");
  194 |     await page.fill("#field-author", "Ichiro Okouchi");
  195 |     await page.fill("#field-seriesName", "Code Geass");
  196 |     await page.fill("#field-seriesVolume", "2");
  197 |     await page.fill("#field-seriesTotalVolumes", "4");
  198 |     await page.click('button[type="submit"]:has-text("Cadastrar livro")');
  199 | 
  200 |     await openSidebarIfMobile(page);
  201 |     await page.locator('#category-list button:has-text("Séries e Coleções")').click();
  202 |     await expect(page.locator("#series-container")).toContainText("3 volumes faltantes na coleção");
  203 | 
  204 |     await page.locator('.series-missing-chip:has-text("+ Vol. #1")').click();
  205 |     await expect(page.locator("#series-container")).toContainText("2 volumes faltantes na coleção");
```