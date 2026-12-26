# Minha Biblioteca — Documentação de Arquitetura (v4.3)

## 1. Visão Geral

Aplicação web **PWA offline-first** em ES Modules nativos (sem bundler), estruturada em camadas desacopladas (`domain`, `repositories`, `services`, `ui`, `utils`) com composição centralizada em `src/main.js`.

## 2. Camadas e Responsabilidades

* **Domínio (`src/domain/`):** entidades imutáveis `Book` e `Category` e constantes (`constants.js`), incluindo endpoints de lookup (`BrasilAPI`, `Google Books`, `Open Library`, `Jikan` e `AniList`).
* **Repositórios (`src/repositories/`):** persistência local em `IndexedDbRepository.js` (com fallback `StorageRepository.js`) e sincronização granular via `CloudSyncRepository.js` (`SupabaseRepository.js`, `FirebaseRepository.js`, `GoogleDriveRepository.js`).
* **Serviços (`src/services/`):**
  * `LibraryService.js`: CRUD, edição em massa expandida, séries e volumes faltantes, catálogo próprio de tags (cores, renomeação/mesclagem), painel financeiro (mensal/anual e custo para completar séries), diário de leitura (*streak*, heatmap e previsão), estantes inteligentes e backups.
  * `BookLookupService.js`: cascata ISBN-13/ISBN-10, suporte a ISSN/EAN-977 + add-on de volume e busca de mangás via Jikan (MyAnimeList) com fallback AniList GraphQL.
* **Interface (`src/ui/`):**
  * `BookView.js`: renderização em **Grade**, **Lista** e **Modo Tabela compacto**, com chips coloridos do catálogo de tags e barra de seleção em massa.
  * `ModalManager.js`: orquestrador de modais e toasts (incluindo toasts persistentes com `durationMs: 0`), delegando os fluxos complexos para `BookFormModal.js`, `BookDetailsModal.js` e `MultiEditModal.js`.
  * `StatsView.js`: meta anual, painel financeiro com alternância Mensal/Anual e diário de leitura com heatmap de 12 semanas.
  * `SettingsView.js`: backups (AES-256-GCM, JSON, CSV, PDF), aba **Catálogo de Tags** com modais acessíveis (sem `window.prompt`/`confirm`), preferências e atalhos.
  * `PwaManager.js`: instalação PWA e detecção de novo Service Worker (`updatefound`/`waiting`) com atualização controlada via mensagem `SKIP_WAITING`.
* **Utilitários (`src/utils/`):** `validators.js`, `SyncMerger.js`, `CryptoBackup.js`, `CsvSerializer.js`, `AnnualRecapRenderer.js` e `QuoteCardRenderer.js` (PNG 1080×1350 em Canvas 2D).

## 3. Pipeline de Qualidade e Deploy (`.github/workflows/ci-deploy.yml`)

1. **Quality:** `npm run lint` (`scripts/lint.mjs`) + `npm test` (testes unitários nativos `node:test`).
2. **E2E & Acessibilidade:** Playwright em Desktop Chrome e Mobile Pixel 5 cobrindo 13 fluxos principais e auditoria WCAG 2A/2AA via `@axe-core/playwright`.
3. **Deploy GitHub Pages:** injeta automaticamente o hash curto do commit (`GITHUB_SHA`) no `CACHE_NAME` do `sw.js` antes do empacotamento, garantindo invalidação automática do cache PWA a cada release.
