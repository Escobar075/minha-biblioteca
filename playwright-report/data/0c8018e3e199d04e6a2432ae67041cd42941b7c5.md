# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: library.spec.js >> Minha Biblioteca — Fluxos E2E Principais >> 6. Restaura backup criptografado AES-256-GCM (.mbenc.json) com senha
- Location: e2e\library.spec.js:214:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: page.fill: Test timeout of 30000ms exceeded.
Call log:
  - waiting for locator('#field-author')
    - locator resolved to <input type="text" required="" name="author" class="input" id="field-author"/>
    - fill("Patrick Rothfuss")
  - attempting fill action
    - waiting for element to be visible, enabled and editable

```

# Page snapshot

```yaml
- generic [ref=e1]:
  - generic [ref=e2]:
    - complementary "Navegação de categorias e conta" [ref=e3]:
      - generic [ref=e5]:
        - generic [aria-hidden] [ref=e6]: MB
        - generic [ref=e7]:
          - heading "Minha Biblioteca" [level=1] [ref=e8]
          - paragraph [ref=e9]: Acervo Pessoal
      - button "Abrir configurações de conta e autenticação" [ref=e10] [cursor=pointer]:
        - generic [aria-hidden] [ref=e11]: CV
        - generic [ref=e12]:
          - strong [ref=e13]: Modo Convidado
          - generic [ref=e14]: Entrar ou criar conta na nuvem
      - region "Estantes" [ref=e15]:
        - generic [ref=e16]:
          - heading "Estantes" [level=2] [ref=e17]
          - button "Criar nova categoria" [ref=e18] [cursor=pointer]: + Nova
        - navigation [ref=e19]:
          - generic [ref=e20]:
            - button "Todos os livros" [ref=e21] [cursor=pointer]
            - generic [ref=e24]: "0"
          - generic [ref=e26]:
            - button "Séries e Coleções" [ref=e27] [cursor=pointer]
            - generic [ref=e30]: "0"
          - generic [ref=e32]:
            - button "Sem categoria" [ref=e33] [cursor=pointer]
            - generic [ref=e36]: "0"
          - generic [ref=e38]:
            - button "Lista de Desejos" [ref=e39] [cursor=pointer]
            - generic [ref=e42]: "0"
          - separator [ref=e44]
          - generic [ref=e45]:
            - generic [ref=e46]: Estantes Inteligentes
            - button "+ Filtro" [ref=e47] [cursor=pointer]
      - generic [ref=e48]:
        - button "Modo Convidado (somente local)" [ref=e49] [cursor=pointer]
        - generic [ref=e52]:
          - button "Compartilhar" [ref=e53] [cursor=pointer]
          - button "Mudar para tema escuro" [ref=e54] [cursor=pointer]: ☾ Tema escuro
        - button "⚙ Configurações & Backup" [ref=e55] [cursor=pointer]
        - button "Instalar aplicativo" [ref=e56] [cursor=pointer]
    - main [ref=e57]:
      - region "Aviso comemorativo" [ref=e58]:
        - generic [ref=e59]:
          - generic [aria-hidden] [ref=e60]: 🎄
          - generic [ref=e61]: Feliz Natal! Que suas festas sejam repletas de ótimas histórias.
        - text: ❄ ❄
      - generic [ref=e62]:
        - generic [ref=e63]:
          - generic [ref=e65]:
            - heading "Todos os livros" [level=2] [ref=e66]
            - paragraph [ref=e67]: 0 livros no acervo
          - generic [ref=e68]:
            - button "Ocultar estatísticas" [expanded] [ref=e69] [cursor=pointer]
            - button "Cadastro em lote" [ref=e70] [cursor=pointer]
            - button "+ Adicionar livro" [ref=e71] [cursor=pointer]
        - alert [ref=e72]
        - region "Painel de estatísticas e meta anual" [ref=e73]:
          - generic [ref=e74]:
            - generic [ref=e75]:
              - article [ref=e76]:
                - generic [ref=e77]:
                  - generic [ref=e78]: Meta de leitura 2026
                  - generic [ref=e79]:
                    - button "Editar" [ref=e80] [cursor=pointer]
                    - button "Card PNG" [ref=e81] [cursor=pointer]
                - generic [ref=e82]:
                  - strong [ref=e83]: 0 / 12
                  - generic [ref=e84]: 0%
                - progressbar "Progresso da meta anual de leitura 2026" [ref=e85]
                - generic [ref=e86]: Faltam 12 livros para concluir a meta
              - article [ref=e87]:
                - generic [ref=e88]: Páginas lidas
                - strong [ref=e89]: "0"
                - generic [ref=e90]: Soma de livros lidos, releituras e em andamento
              - article [ref=e91]:
                - generic [ref=e92]: Acervo pessoal
                - strong [ref=e93]: "0"
                - generic [ref=e94]: 0 leituras • 0 na lista de desejos
              - article [ref=e95]:
                - generic [ref=e96]: Avaliação média
                - strong [ref=e97]: —
                - generic [ref=e98]: Avalie seus livros de 1 a 5 estrelas
              - article [ref=e99]:
                - generic [ref=e100]: Coleção & Orçamento
                - strong [ref=e101]: R$ 0,00
                - generic [ref=e102]: Informe o valor pago ao editar livros
            - generic [ref=e103]:
              - generic [ref=e104]:
                - generic [ref=e105]: Diário de Leitura (últimas 12 semanas)
                - generic [ref=e106]: "Streak: 0d (recorde 0d) • Ritmo: atualize páginas para calcular"
              - img "Mapa de calor de leitura dos últimos 84 dias" [ref=e107]:
                - 'generic "28/09/2026: 0 páginas" [ref=e108]'
                - 'generic "29/09/2026: 0 páginas" [ref=e109]'
                - 'generic "30/09/2026: 0 páginas" [ref=e110]'
                - 'generic "01/10/2026: 0 páginas" [ref=e111]'
                - 'generic "02/10/2026: 0 páginas" [ref=e112]'
                - 'generic "03/10/2026: 0 páginas" [ref=e113]'
                - 'generic "04/10/2026: 0 páginas" [ref=e114]'
                - 'generic "05/10/2026: 0 páginas" [ref=e115]'
                - 'generic "06/10/2026: 0 páginas" [ref=e116]'
                - 'generic "07/10/2026: 0 páginas" [ref=e117]'
                - 'generic "08/10/2026: 0 páginas" [ref=e118]'
                - 'generic "09/10/2026: 0 páginas" [ref=e119]'
                - 'generic "10/10/2026: 0 páginas" [ref=e120]'
                - 'generic "11/10/2026: 0 páginas" [ref=e121]'
                - 'generic "12/10/2026: 0 páginas" [ref=e122]'
                - 'generic "13/10/2026: 0 páginas" [ref=e123]'
                - 'generic "14/10/2026: 0 páginas" [ref=e124]'
                - 'generic "15/10/2026: 0 páginas" [ref=e125]'
                - 'generic "16/10/2026: 0 páginas" [ref=e126]'
                - 'generic "17/10/2026: 0 páginas" [ref=e127]'
                - 'generic "18/10/2026: 0 páginas" [ref=e128]'
                - 'generic "19/10/2026: 0 páginas" [ref=e129]'
                - 'generic "20/10/2026: 0 páginas" [ref=e130]'
                - 'generic "21/10/2026: 0 páginas" [ref=e131]'
                - 'generic "22/10/2026: 0 páginas" [ref=e132]'
                - 'generic "23/10/2026: 0 páginas" [ref=e133]'
                - 'generic "24/10/2026: 0 páginas" [ref=e134]'
                - 'generic "25/10/2026: 0 páginas" [ref=e135]'
                - 'generic "26/10/2026: 0 páginas" [ref=e136]'
                - 'generic "27/10/2026: 0 páginas" [ref=e137]'
                - 'generic "28/10/2026: 0 páginas" [ref=e138]'
                - 'generic "29/10/2026: 0 páginas" [ref=e139]'
                - 'generic "30/10/2026: 0 páginas" [ref=e140]'
                - 'generic "31/10/2026: 0 páginas" [ref=e141]'
                - 'generic "01/11/2026: 0 páginas" [ref=e142]'
                - 'generic "02/11/2026: 0 páginas" [ref=e143]'
                - 'generic "03/11/2026: 0 páginas" [ref=e144]'
                - 'generic "04/11/2026: 0 páginas" [ref=e145]'
                - 'generic "05/11/2026: 0 páginas" [ref=e146]'
                - 'generic "06/11/2026: 0 páginas" [ref=e147]'
                - 'generic "07/11/2026: 0 páginas" [ref=e148]'
                - 'generic "08/11/2026: 0 páginas" [ref=e149]'
                - 'generic "09/11/2026: 0 páginas" [ref=e150]'
                - 'generic "10/11/2026: 0 páginas" [ref=e151]'
                - 'generic "11/11/2026: 0 páginas" [ref=e152]'
                - 'generic "12/11/2026: 0 páginas" [ref=e153]'
                - 'generic "13/11/2026: 0 páginas" [ref=e154]'
                - 'generic "14/11/2026: 0 páginas" [ref=e155]'
                - 'generic "15/11/2026: 0 páginas" [ref=e156]'
                - 'generic "16/11/2026: 0 páginas" [ref=e157]'
                - 'generic "17/11/2026: 0 páginas" [ref=e158]'
                - 'generic "18/11/2026: 0 páginas" [ref=e159]'
                - 'generic "19/11/2026: 0 páginas" [ref=e160]'
                - 'generic "20/11/2026: 0 páginas" [ref=e161]'
                - 'generic "21/11/2026: 0 páginas" [ref=e162]'
                - 'generic "22/11/2026: 0 páginas" [ref=e163]'
                - 'generic "23/11/2026: 0 páginas" [ref=e164]'
                - 'generic "24/11/2026: 0 páginas" [ref=e165]'
                - 'generic "25/11/2026: 0 páginas" [ref=e166]'
                - 'generic "26/11/2026: 0 páginas" [ref=e167]'
                - 'generic "27/11/2026: 0 páginas" [ref=e168]'
                - 'generic "28/11/2026: 0 páginas" [ref=e169]'
                - 'generic "29/11/2026: 0 páginas" [ref=e170]'
                - 'generic "30/11/2026: 0 páginas" [ref=e171]'
                - 'generic "01/12/2026: 0 páginas" [ref=e172]'
                - 'generic "02/12/2026: 0 páginas" [ref=e173]'
                - 'generic "03/12/2026: 0 páginas" [ref=e174]'
                - 'generic "04/12/2026: 0 páginas" [ref=e175]'
                - 'generic "05/12/2026: 0 páginas" [ref=e176]'
                - 'generic "06/12/2026: 0 páginas" [ref=e177]'
                - 'generic "07/12/2026: 0 páginas" [ref=e178]'
                - 'generic "08/12/2026: 0 páginas" [ref=e179]'
                - 'generic "09/12/2026: 0 páginas" [ref=e180]'
                - 'generic "10/12/2026: 0 páginas" [ref=e181]'
                - 'generic "11/12/2026: 0 páginas" [ref=e182]'
                - 'generic "12/12/2026: 0 páginas" [ref=e183]'
                - 'generic "13/12/2026: 0 páginas" [ref=e184]'
                - 'generic "14/12/2026: 0 páginas" [ref=e185]'
                - 'generic "15/12/2026: 0 páginas" [ref=e186]'
                - 'generic "16/12/2026: 0 páginas" [ref=e187]'
                - 'generic "17/12/2026: 0 páginas" [ref=e188]'
                - 'generic "18/12/2026: 0 páginas" [ref=e189]'
                - 'generic "19/12/2026: 0 páginas" [ref=e190]'
                - 'generic "20/12/2026: 0 páginas" [ref=e191]'
        - region "Filtros e visualização" [ref=e192]:
          - generic [ref=e193]:
            - generic [ref=e194]: Buscar livros
            - searchbox "Buscar livros" [ref=e195]
          - generic [ref=e196]:
            - generic [ref=e197]: Filtrar por localização física
            - generic [ref=e198]: Filtrar por status
            - combobox "Filtrar por status" [ref=e199]:
              - option "Todos os status" [selected]
              - option "Na estante"
              - option "Lendo"
              - option "Lido"
              - option "Emprestado"
              - option "Empréstimos atrasados"
            - generic [ref=e200]: Ordenar livros
            - combobox "Ordenar livros" [ref=e201]:
              - option "Mais recentes" [selected]
              - option "Melhor avaliação"
              - option "Série e volume"
              - option "Título (A–Z)"
              - option "Título (Z–A)"
              - option "Autor (A–Z)"
              - option "Ano (mais novo)"
            - group "Modo de visualização" [ref=e202]:
              - button "Grade" [pressed] [ref=e203] [cursor=pointer]
              - button "Lista" [ref=e204] [cursor=pointer]
        - generic "Filtrar por tags"
        - generic [ref=e207]:
          - heading "Sua estante ainda está vazia" [level=3] [ref=e208]
          - paragraph [ref=e209]: Comece cadastrando seus livros favoritos ou carregue alguns exemplos para explorar o sistema.
          - generic [ref=e210]:
            - button "+ Adicionar livro" [ref=e211] [cursor=pointer]
            - button "Carregar livros de exemplo" [ref=e212] [cursor=pointer]
  - dialog "Adicionar novo livro" [ref=e214]:
    - banner [ref=e215]:
      - heading "Adicionar novo livro" [level=3] [ref=e216]
      - button "Fechar janela" [ref=e217] [cursor=pointer]: ×
    - generic [ref=e219]:
      - generic [ref=e220]:
        - generic [ref=e221]:
          - generic [ref=e222]: Preenchimento automático (ISBN ou título)
          - button "Escanear código de barras" [ref=e223] [cursor=pointer]
        - generic [ref=e224]:
          - 'searchbox "Ex.: 9788576082675 ou Código Limpo" [ref=e225]'
          - button "Buscar" [ref=e226] [cursor=pointer]
        - generic [ref=e229]:
          - generic [ref=e230]: Aponte a câmera para o código de barras ISBN na contracapa.
          - button "Fechar câmera" [ref=e231] [cursor=pointer]
      - generic [ref=e232]:
        - generic [ref=e233]:
          - generic [ref=e234]: "ON"
          - generic [ref=e237]:
            - generic [ref=e238]:
              - generic [ref=e239]: Título *
              - textbox "Título *" [active] [required] [ref=e240]: O Nome do Vento
            - generic [ref=e241]:
              - generic [ref=e242]: Autor *
              - textbox "Autor *" [required] [ref=e243]
        - generic [ref=e244] [cursor=pointer]:
          - checkbox "Salvar na Lista de Desejos (ainda quero comprar)" [ref=e245]
          - generic [ref=e246]: Salvar na Lista de Desejos (ainda quero comprar)
        - generic [ref=e247]:
          - generic [ref=e248]:
            - generic [ref=e249]: Categoria
            - combobox "Categoria" [ref=e250]:
              - option "Sem categoria" [selected]
          - generic [ref=e251]:
            - generic [ref=e252]: Status de leitura
            - combobox "Status de leitura" [ref=e253]:
              - option "Na estante" [selected]
              - option "Lendo"
              - option "Lido"
              - option "Emprestado"
        - generic [ref=e254]:
          - generic [ref=e255]: Localização física na estante (opcional)
          - textbox "Localização física na estante (opcional)" [ref=e256]:
            - /placeholder: "Ex.: Sala • Estante A (Prateleira 2)"
        - generic [ref=e257]:
          - generic [ref=e258]: Série ou Coleção (opcional)
          - generic [ref=e259]:
            - generic [ref=e260]:
              - generic [ref=e261]: Nome da série
              - textbox "Nome da série" [ref=e262]:
                - /placeholder: "Ex.: Crônicas de Duna"
            - generic [ref=e263]:
              - generic [ref=e264]: Volume (#)
              - spinbutton "Volume (#)" [ref=e265]
            - generic [ref=e266]:
              - generic [ref=e267]: Total vols.
              - spinbutton "Total vols." [ref=e268]
        - generic [ref=e269]:
          - generic [ref=e270]:
            - generic [ref=e271]: Ano
            - spinbutton "Ano" [ref=e272]
          - generic [ref=e273]:
            - generic [ref=e274]: Total de págs.
            - spinbutton "Total de págs." [ref=e275]
          - generic [ref=e276]:
            - generic [ref=e277]: Página atual
            - spinbutton "Página atual" [ref=e278]
        - generic [ref=e279]:
          - generic [ref=e280]:
            - generic [ref=e281]: Avaliação (1 a 5 estrelas)
            - generic [ref=e282]:
              - button "1 estrela" [ref=e283] [cursor=pointer]: ☆
              - button "2 estrelas" [ref=e284] [cursor=pointer]: ☆
              - button "3 estrelas" [ref=e285] [cursor=pointer]: ☆
              - button "4 estrelas" [ref=e286] [cursor=pointer]: ☆
              - button "5 estrelas" [ref=e287] [cursor=pointer]: ☆
              - button "Sem nota" [ref=e288] [cursor=pointer]
          - generic [ref=e289]:
            - generic [ref=e290]:
              - generic [ref=e291]: Início da leitura
              - textbox "Início da leitura" [ref=e292]
            - generic [ref=e293]:
              - generic [ref=e294]: Término da leitura
              - textbox "Término da leitura" [ref=e295]
        - generic [ref=e296]:
          - generic [ref=e297]: Tags (separadas por vírgula)
          - textbox "Tags (separadas por vírgula)" [ref=e298]:
            - /placeholder: "Ex.: favorito, capa dura, autografado"
        - generic [ref=e299]:
          - generic [ref=e300]:
            - generic [ref=e301]: ISBN
            - textbox "ISBN" [ref=e302]
          - generic [ref=e303]:
            - generic [ref=e304]: URL da capa (HTTPS)
            - textbox "URL da capa (HTTPS)" [ref=e305]
        - generic [ref=e306]:
          - generic [ref=e307] [cursor=pointer]: Enviar capa própria (requer login)
          - generic [ref=e308]: Entre na sua conta Supabase para hospedar fotos da câmera na nuvem.
        - generic [ref=e309]:
          - generic [ref=e310]: Coleção & Orçamento (opcional)
          - generic [ref=e311]:
            - generic [ref=e312]:
              - generic [ref=e313]: Formato
              - combobox "Formato" [ref=e314]:
                - option "Não informado" [selected]
                - option "Brochura"
                - option "Capa dura"
                - option "Mangá / HQ"
                - option "Box / Coleção"
                - option "E-book"
                - option "Audiolivro"
            - generic [ref=e315]:
              - generic [ref=e316]: Editora
              - textbox "Editora" [ref=e317]:
                - /placeholder: "Ex.: Galera Record, JBC, Companhia"
          - generic [ref=e318]:
            - generic [ref=e319]:
              - generic [ref=e320]: Valor pago / estimado (R$)
              - textbox "Valor pago / estimado (R$)" [ref=e321]:
                - /placeholder: "Ex.: 49,90"
            - generic [ref=e322]:
              - generic [ref=e323]: Data de compra
              - textbox "Data de compra" [ref=e324]
        - generic [ref=e325]:
          - generic [ref=e326]: Notas pessoais
          - textbox "Notas pessoais" [ref=e327]
        - generic [ref=e328]:
          - button "Cancelar" [ref=e329] [cursor=pointer]
          - button "Cadastrar livro" [ref=e330] [cursor=pointer]
```

# Test source

```ts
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
> 219 |     await page.fill("#field-author", "Patrick Rothfuss");
      |                ^ Error: page.fill: Test timeout of 30000ms exceeded.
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
  293 |       blockingViolations,
  294 |       blockingViolations.map((v) => `${v.id} (${v.impact}): ${v.help}`).join("\n")
  295 |     ).toEqual([]);
  296 |   });
  297 | });
  298 | 
```