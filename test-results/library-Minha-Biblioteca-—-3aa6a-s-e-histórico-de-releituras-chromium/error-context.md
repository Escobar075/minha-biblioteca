# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: library.spec.js >> Minha Biblioteca — Fluxos E2E Principais >> 5. Rastreador de volumes faltantes em séries e histórico de releituras
- Location: e2e\library.spec.js:189:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: page.click: Test timeout of 30000ms exceeded.
Call log:
  - waiting for locator('#btn-new-book')
    - locator resolved to <button type="button" id="btn-new-book" title="Atalho: tecla N" class="btn btn--primary">↵            + Adicionar livro↵          </button>
  - attempting click action
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed

```

# Test source

```ts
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
  105 |     await page.goto("/");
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
> 192 |     await page.click("#btn-new-book");
      |                ^ Error: page.click: Test timeout of 30000ms exceeded.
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
  206 | 
  207 |     await page.locator('.series-volume-item:has-text("Code Geass Vol. 2")').click();
  208 |     await page.fill('.modal textarea[placeholder*="releitura"]', "Excelente releitura!");
  209 |     await page.click('button[type="submit"]:has-text("+ Registrar releitura")');
  210 |     await expect(page.locator("#modal-body")).toContainText("Histórico de releituras (1)");
  211 |     await expect(page.locator("#modal-body")).toContainText("Excelente releitura!");
  212 |   });
  213 | 
  214 |   test("6. Restaura backup criptografado AES-256-GCM (.mbenc.json) com senha", async ({ page }) => {
  215 |     await page.goto("/");
  216 | 
  217 |     await page.click("#btn-new-book");
  218 |     await page.fill("#field-title", "O Nome do Vento");
  219 |     await page.fill("#field-author", "Patrick Rothfuss");
  220 |     await page.click('button[type="submit"]:has-text("Cadastrar livro")');
  221 |     await expect(page.locator("#books-container")).toContainText("O Nome do Vento");
  222 | 
  223 |     await openSidebarIfMobile(page);
  224 |     await page.click("#btn-user-settings");
  225 |     await page.locator('button:has-text("Exportar protegido (.mbenc.json)")').click();
  226 |     await page.fill("#enc-export-pass", "MinhaSenhaForte2026!");
  227 |     await page.fill("#enc-export-confirm", "MinhaSenhaForte2026!");
  228 | 
  229 |     const [encDownload] = await Promise.all([
  230 |       page.waitForEvent("download"),
  231 |       page.locator('button[type="submit"]:has-text("Gerar e baixar backup criptografado")').click(),
  232 |     ]);
  233 |     const encPath = await encDownload.path();
  234 | 
  235 |     await page.locator('.book-card button:has-text("Remover")').click();
  236 |     await page.locator('.modal button:has-text("Remover")').click();
  237 |     await expect(page.locator("#books-container")).not.toContainText("O Nome do Vento");
  238 | 
  239 |     await openSidebarIfMobile(page);
  240 |     await page.click("#btn-user-settings");
  241 |     const restoreInput = page.locator(
  242 |       'label:has-text("Restaurar criptografado") input[type="file"]'
  243 |     );
  244 |     await restoreInput.setInputFiles(encPath);
  245 | 
  246 |     await expect(page.locator("#modal-title")).toHaveText("Importar Backup Criptografado");
  247 |     await page.fill("#enc-import-pass", "MinhaSenhaForte2026!");
  248 |     await page.locator('button[type="submit"]:has-text("Descriptografar e importar")').click();
  249 | 
  250 |     await expect(page.locator("#modal-backdrop")).toBeHidden();
  251 |     await expect(page.locator("#books-container")).toContainText("O Nome do Vento");
  252 |   });
  253 | 
  254 |   test("7. Menu retrátil mobile e fluxo de cadastro em lote por ISBN", async ({ page }) => {
  255 |     await mockIsbnApis(page);
  256 |     await page.goto("/");
  257 | 
  258 |     const menuBtn = page.locator("#btn-menu-toggle");
  259 |     if (await menuBtn.isVisible()) {
  260 |       await menuBtn.click();
  261 |       await expect(page.locator("#app-sidebar")).toHaveClass(/is-open/);
  262 |       await page.click("#btn-drawer-close");
  263 |       await expect(page.locator("#app-sidebar")).not.toHaveClass(/is-open/);
  264 |     }
  265 | 
  266 |     await page.click("#btn-batch-scan");
  267 |     await expect(page.locator("#modal-backdrop")).toBeVisible();
  268 |     const isbnInput = page.locator('.modal input[placeholder*="ISBN"]');
  269 |     await isbnInput.fill("9786555871234");
  270 |     await page.locator('.modal button:has-text("+ Enfileirar")').click();
  271 | 
  272 |     await expect(page.locator(".batch-queue")).toContainText("Trono de Vidro");
  273 |     await page.locator('.modal button:has-text("Salvar")').click();
  274 |     await expect(page.locator("#modal-backdrop")).toBeHidden();
  275 |     await expect(page.locator("#books-container")).toContainText("Trono de Vidro");
  276 |   });
  277 | 
  278 |   test("8. Auditoria automática de acessibilidade WCAG 2A/2AA (axe-core)", async ({ page }) => {
  279 |     await page.goto("/");
  280 | 
  281 |     await page.locator('#books-container button:has-text("Carregar livros de exemplo")').click();
  282 |     await expect(page.locator("#books-container .book-card").first()).toBeVisible();
  283 | 
  284 |     const results = await new AxeBuilder({ page })
  285 |       .withTags(["wcag2a", "wcag2aa"])
  286 |       .analyze();
  287 | 
  288 |     const blockingViolations = results.violations.filter(
  289 |       (v) => v.impact === "critical" || v.impact === "serious"
  290 |     );
  291 | 
  292 |     expect(
```