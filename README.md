# Minha Biblioteca (v4.3)

Aplicação web **PWA offline-first** para gerenciamento de acervo pessoal de livros, mangás e HQs, construída com **HTML5, CSS3 e JavaScript modular (ES Modules nativos)** seguindo **Clean Code**, **SOLID** e **Arquitetura em Camadas** — 100% compatível com **GitHub Pages** sem etapa de *build*.

---

## Principais Funcionalidades

* **Visualização Flexível (Grade, Lista e Modo Tabela / Planilha):** alternância instantânea entre grade de cards, lista detalhada e **Modo Tabela compacto** (Título, Série/Vol., Autor, ISBN/ISSN, Status, Local, Valor e Ações) para conferência rápida de acervos com dezenas de volumes.
* **Busca em Cascata (ISBN, ISSN / EAN-977 e Mangás/HQs):**
  * Livros via **BrasilAPI (CBL / Mercado Editorial)** + **Google Books API** + **Open Library API** com conversão automática ISBN-13/ISBN-10 e detecção de série/volume.
  * Periódicos e mangás com **ISSN / código EAN-977 + add-on de volume** (ex.: `9771519413001 00002`), com autopreenchimento a partir de volumes já cadastrados na estante.
  * Fallback dedicado para mangás e HQs via **Jikan API (MyAnimeList)** e **AniList GraphQL API**, trazendo capa em alta resolução, autor formatado, sinopse e total exato de volumes.
  * Scanner de código de barras pela câmera (`BarcodeDetector` + `html5-qrcode`) e **Cadastro em Lote (Modo Rajada)** (`BatchScanView.js`).
* **Catálogo Próprio de Tags (Ilimitadas, com Cores e Mesclagem):** gerenciador dedicado em **Configurações & Backup → Catálogo de Tags** para criar tags avulsas sincronizadas, definir cores exibidas na barra de filtros e nos cards, renomear/mesclar duplicadas em massa (ex.: `manga` → `mangá`) e remover com opção de preservar ou limpar dos livros.
* **Edição em Massa Expandida (`MultiEditModal.js`):** seleção por **livros específicos**, **por coleção/série** ou **por categoria**, alterando em lote categoria, status, formato, localização física, série, total de volumes, editora e tags sem limite artificial.
* **Painel Financeiro do Acervo e Coleções:** acompanhamento de total investido, economia acumulada (preço de capa vs. valor pago), custo estimado para completar volumes faltantes por coleção e gráfico de gastos com alternância **Mensal / Anual**.
* **Diário de Leitura, Releituras e Cards PNG (Citações & Retrospectiva):**
  * Mapa de calor das últimas 12 semanas, *streak* atual/recorde, ritmo médio em páginas/dia, previsão de término e registro rápido de sessões.
  * Histórico independente de releituras, **Retrospectiva Anual em PNG** (`AnnualRecapRenderer.js`) e exportação de **Citações Favoritas em Card PNG (1080×1350)** (`QuoteCardRenderer.js`).
* **Séries, Estantes Inteligentes e Lista de Desejos:** agrupamento por coleção com barra de conclusão, rastreador de volumes faltantes com adição em 1 clique à Lista de Desejos e filtros dinâmicos salvos na barra lateral.
* **Autenticação Multiusuário, Segurança e Sincronização Offline-First:**
  * **Supabase Auth** (E-mail/Senha, Magic Link, Google OAuth2, Turnstile/hCaptcha), **Modo Convidado**, políticas **RLS**, **CSP** estrita, proteção anti-SSRF IPv4/IPv6 e Prototype Pollution, upload de capas para o Supabase Storage e Painel Admin (`AdminView.js`).
  * Merge granular por registro com `updatedAt` e *tombstones* `deletedAt` (`SyncMerger.js`), persistência local em **IndexedDB** (`IndexedDbRepository.js`), cache offline de capas, **Estante Pública Compartilhável** e backup **JSON**, **AES-256-GCM (`.mbenc.json`)**, **CSV** (Excel, Skoob, Goodreads) e **PDF**.
* **PWA com Atualização Automática Controlada:** o workflow de deploy injeta o hash do commit (`GITHUB_SHA`) no `CACHE_NAME` do `sw.js`, e o `PwaManager.js` exibe o toast **"Nova versão disponível! — Atualizar agora"** quando há um novo Service Worker pronto.

---

## Arquitetura do Projeto

```text
minha-biblioteca/
├── index.html                      # HTML5 semântico com CSP estrita e zero JS/CSS inline
├── manifest.json                   # Manifesto PWA com caminhos relativos
├── sw.js                           # Service Worker offline-first (versionado automaticamente no CI)
├── package.json                    # Scripts de servidor local, lint, testes unitários e E2E
├── playwright.config.mjs           # Configuração Playwright (Desktop Chrome + Mobile Pixel 5)
├── .github/workflows/ci-deploy.yml # Pipeline CI (lint + unit + E2E + versionamento SW + Pages)
├── scripts/lint.mjs                # Verificação estática de sintaxe, imports, DOM IDs e SW
├── tests/                          # Testes unitários nativos (node:test)
├── e2e/                            # Testes E2E + acessibilidade WCAG 2A/2AA (Playwright + axe-core)
├── docs/                           # Documentação técnica e de arquitetura
└── src/
    ├── config.js                   # Configuração pública Supabase e chave opcional CAPTCHA
    ├── theme-init.js               # Aplica tema e agendamento antes da 1ª pintura (zero FOUC)
    ├── main.js                     # Composition Root (injeção de dependências)
    ├── domain/                     # Entidades puras (Book, Category) e constantes
    ├── repositories/               # IndexedDB, Storage, CloudSync, Supabase (RLS), Firebase, Drive
    ├── services/                   # LibraryService, BookLookupService, AuthService, SiteConfig, PDF, Share
    ├── ui/                         # BookView, ModalManager (orquestrador) + BookFormModal, BookDetailsModal,
    │                               # MultiEditModal, StatsView, SettingsView, SeriesView, BatchScanView, PwaManager...
    ├── styles/                     # Design tokens (light/dark + temas sazonais), base e componentes
    └── utils/                      # validators, CryptoBackup, CsvSerializer, SyncMerger, AnnualRecapRenderer, QuoteCardRenderer
```

---

## Como Executar Localmente

> Como o projeto utiliza ES Modules (`type="module"`), execute-o via servidor HTTP local:

```bash
# Opção 1: Node.js
npm start

# Opção 2: Python 3
python -m http.server 8000
```

### Rodar Lint, Testes Unitários e E2E

Requer **Node.js 18+**:

```bash
npm run lint       # Valida sintaxe, imports, XSS, DOM IDs e Service Worker
npm test           # Executa toda a suíte de testes unitários (node:test)
npm run check      # Executa lint + testes unitários
npm run test:e2e   # Executa os 13 cenários E2E (Desktop + Mobile) e auditoria axe-core
```

---

## Configurar Autenticação, RLS e Storage no Supabase

1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. Abra o **SQL Editor** do projeto e execute o script exibido em **Configuração Admin → Banco SQL & RLS → Copiar SQL completo** (também disponível em `SupabaseRepository.SQL_SETUP`).
3. Em **Authentication → URL Configuration**, cadastre a URL do seu site (ex.: `https://escobar075.github.io/minha-biblioteca/`) em **Site URL** e **Redirect URLs**.
4. Preencha `projectUrl` e `anonKey` em `src/config.js`, faça *push* para o GitHub, crie sua conta no site e promova seu usuário via SQL Editor (`update public.library_profiles set is_admin = true where user_id = '...'`).
