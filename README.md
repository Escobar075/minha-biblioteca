# Minha Biblioteca

Aplicação web **PWA offline-first** para gerenciamento de acervo pessoal de livros, construída com **HTML5, CSS3 e JavaScript modular (ES Modules nativos)** seguindo **Clean Code**, **SOLID** e **Arquitetura em Camadas** — 100% compatível com **GitHub Pages** sem etapa de *build*.

---

## Principais Funcionalidades

* **Autenticação Multiusuário e Hardening de Segurança (v3.1):**
  * Login com e-mail e senha (`emailRedirectTo` explícito), **Magic Link**, **Google OAuth2** e recuperação de senha via **Supabase Auth**, com **Modo Convidado** e migração transparente do acervo local.
  * **Painel Administrativo Exclusivo (`AdminView.js`):** visível apenas para o administrador definido em `src/config.js` (`miguelpmescobar@gmail.com`) com validação server-side do JWT (`GET /auth/v1/user`), gerador de `src/config.js`, mascaramento de chaves, diagnóstico de armazenamento IndexedDB/PWA, opção de sessão volátil (`sessionStorage`), expiração automática por inatividade (30 min) e **Logout Global** em todos os dispositivos.
  * **Blindagem RLS, CSP e Criptografia:** políticas Postgres com limite de tamanho por registro (`pg_column_size`), bucket `book-covers` limitado a 2 MB (`JPEG/PNG/WebP`), função RPC `SECURITY DEFINER` (`get_public_shelf`) para perfis públicos sem expor `user_id`, **Content Security Policy (CSP)** estrita no `index.html`, proteção anti-SSRF/Prototype Pollution e **Backup Criptografado AES-256-GCM** nativo (`CryptoBackup.js`).
* **Sincronização Granular Offline-First:** merge inteligente por registro (`book.id` e `category.id`) usando timestamps `updatedAt` e *tombstones* `deletedAt` (`SyncMerger.js`), preservando alterações paralelas feitas offline em dispositivos diferentes. Suporta também Firebase Realtime Database e Google Drive (`appDataFolder`).
* **Capas, Busca ISBN, Scanner de Câmera e Upload no Storage:** preenchimento automático via **Google Books API** + fallback **Open Library API**, leitor de código de barras pela câmera (`BarcodeDetector` + `html5-qrcode`) e envio de fotos de capa comprimidas direto para o **Supabase Storage**.
* **Séries e Coleções:** agrupamento automático por saga/trilogia com numeração de volume (`#1/6`), ordenação por série e barra de conclusão da coleção.
* **Estante e Lista de Desejos Compartilhável:** geração de URL pública somente leitura (`/?perfil=seu-usuario&aba=desejos` via função RPC segura no Supabase ou link instantâneo autossuficiente), omitindo notas privadas e dados de empréstimos.
* **Leitura, Empréstimos, Avaliações e Citações:** barra de progresso por página atual com automação de status/datas, controle de empréstimos com alerta de atraso, avaliação de 1 a 5 estrelas, múltiplas tags clicáveis, painel de estatísticas com meta anual e busca global.
* **Acervo em Escala (v3.0):** persistência local de alta capacidade via **IndexedDB** (`IndexedDbRepository.js`) com migração automática do `localStorage`, **Cadastro em Lote por Câmera (Modo Rajada)** (`BatchScanView.js`) com detecção de duplicatas e bipe sonoro, e **Localização Física na Estante** (`Estante / Prateleira`) com filtro dedicado e busca integrada.
* **Experiência Mobile e Produtividade:** PWA instalável offline (`manifest.json` + `sw.js` `v11`), tema escuro sem flash claro (`src/theme-init.js`), menu lateral retrátil (*drawer*), paginação em lotes de 24 itens com *debounce* na busca, importação/exportação JSON, JSON criptografado (`.mbenc.json`) e CSV (Excel, Skoob, Goodreads), botão **Desfazer (Undo)** em toasts e atalhos (`/` e `N`).

---

## Arquitetura do Projeto

```text
minha-biblioteca/
├── index.html                      # HTML5 semântico com CSP estrita e zero JS/CSS inline
├── manifest.json                   # Manifesto PWA com caminhos relativos
├── sw.js                           # Service Worker offline-first (minha-biblioteca-v11)
├── package.json                    # Scripts de servidor local, lint e testes
├── .github/workflows/ci-deploy.yml # Pipeline CI (lint + testes) e deploy no GitHub Pages
├── scripts/lint.mjs                # Verificação estática de sintaxe, imports, DOM IDs e SW
├── tests/                          # Testes unitários nativos com node:test
└── src/
    ├── config.js                   # Configuração pública Supabase e ADMIN_EMAIL
    ├── theme-init.js               # Aplica tema antes da primeira pintura (zero FOUC)
    ├── main.js                     # Composition Root (injeção de dependências)
    ├── domain/                     # Entidades puras (Book, Category) e enums (constants)
    ├── repositories/               # IndexedDB, Storage, CloudSync, Supabase (RLS), Firebase, Drive
    ├── services/                   # LibraryService, AuthService, BookLookup, CoverUpload, Share
    ├── ui/                         # AdminView, AuthView, BatchScanView, Modais, Drawer, Scanner, Séries
    ├── styles/                     # Design tokens (light/dark), base e componentes
    └── utils/                      # validators, CryptoBackup (AES-256), CsvSerializer e SyncMerger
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

### Rodar Lint e Testes Automatizados

Requer **Node.js 18+** (sem necessidade de instalar pacotes externos):

```bash
npm run lint   # Valida sintaxe, imports, segurança XSS, DOM IDs e Service Worker
npm test       # Executa toda a suíte de testes unitários (node:test)
npm run check  # Executa lint + testes
```

---

## Configurar Autenticação, RLS e Storage no Supabase

1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. Abra o **SQL Editor** do projeto e execute o script exibido em **Configuração Admin → Banco SQL & RLS → Copiar SQL completo** (também disponível em `SupabaseRepository.SQL_SETUP`). Ele configura:
   * `library_books`, `library_categories` e `library_profiles` com políticas RLS `auth.uid() = user_id` e limites de tamanho (`pg_column_size`);
   * Função RPC `get_public_shelf(p_slug)` (`SECURITY DEFINER`) para leitura pública segura sem expor `user_id`;
   * Bucket público `book-covers` limitado a **2 MB** e imagens `image/jpeg`, `image/png` e `image/webp`.
3. Em **Authentication → URL Configuration**, cadastre a URL do seu site (ex.: `https://escobar075.github.io/minha-biblioteca/`) em **Site URL** e **Redirect URLs**.
4. Preencha `projectUrl` e `anonKey` em `src/config.js` e faça *push* para o GitHub.
