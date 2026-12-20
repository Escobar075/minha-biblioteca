# Minha Biblioteca

Aplicação web **PWA offline-first** para gerenciamento de acervo pessoal de livros, construída com **HTML5, CSS3 e JavaScript modular (ES Modules nativos)** seguindo **Clean Code**, **SOLID** e **Arquitetura em Camadas** — 100% compatível com **GitHub Pages** sem etapa de *build*.

---

## Principais Funcionalidades

* **Autenticação Multiusuário e Hardening de Segurança (v4.0):**
  * Login com e-mail e senha (`emailRedirectTo` explícito), **Magic Link**, **Google OAuth2**, recuperação de senha e proteção anti-bot (**Cloudflare Turnstile / hCaptcha**) via **Supabase Auth**, com **Modo Convidado** e migração transparente do acervo local.
  * **Controle Administrativo via Banco de Dados (`AdminView.js`):** privilégio verificado pela coluna `is_admin` em `public.library_profiles` (protegida por *trigger* no Postgres e validada via RPC `check_is_admin()`), sem expor nenhum e-mail pessoal no código-fonte público.
  * **Página de Configuração Global do Site:** galeria de temas sazonais e comemorativos (Natal, Halloween, Dia das Mães, Dia dos Pais, Dia do Livro, Ano Novo, Páscoa, Outubro Rosa, Novembro Azul, Festas Juninas e Personalizado), **fila de agendamentos por prioridade** com calendário anual, presets visuais salvos/exportáveis, regras globais para visitantes, **Health Check de integrações/APIs de ISBN** e **Histórico de Alterações (Audit Log)** com reversão em 1 clique.
  * **Blindagem RLS, CSP e Criptografia:** políticas Postgres com limite de tamanho por registro (`pg_column_size`), bucket `book-covers` limitado a 2 MB (`JPEG/PNG/WebP`), função RPC `SECURITY DEFINER` (`get_public_shelf`) para perfis públicos sem expor `user_id`, **Content Security Policy (CSP)** estrita no `index.html`, proteção anti-SSRF IPv4/IPv6 e Prototype Pollution, expiração por inatividade (3 dias) e **Logout Global**.
* **Sincronização Granular Offline-First:** merge inteligente por registro (`book.id` e `category.id`) usando timestamps `updatedAt` e *tombstones* `deletedAt` (`SyncMerger.js`), preservando alterações paralelas feitas offline em dispositivos diferentes. Suporta também Firebase Realtime Database e Google Drive (`appDataFolder`).
* **Capas, Busca ISBN, Scanner de Câmera e Upload no Storage:** preenchimento automático em cascata via **BrasilAPI (CBL / Mercado Editorial)** + **Google Books API** + **Open Library API** com conversão automática ISBN-13/ISBN-10 e detecção automática de série e volume, leitor de código de barras pela câmera (`BarcodeDetector` + `html5-qrcode`) e envio de fotos de capa comprimidas direto para o **Supabase Storage**.
* **Séries e Coleções:** agrupamento automático por saga/trilogia com numeração de volume (`#1/6`), barra de conclusão e **rastreador de volumes faltantes** com adição em 1 clique à Lista de Desejos.
* **Estante e Lista de Desejos Compartilhável:** geração de URL pública somente leitura (`/?perfil=seu-usuario&aba=desejos` via função RPC segura no Supabase ou link instantâneo autossuficiente), omitindo notas privadas e dados de empréstimos.
* **Leitura, Releituras, Retrospectiva PNG e PDF:** barra de progresso por página atual, **histórico de releituras** independente da primeira leitura, **retrospectiva anual compartilhável em PNG**, **relatório imprimível em PDF** (Acervo e Lista de Desejos), controle de empréstimos com alerta de atraso, avaliação de 1 a 5 estrelas, tags clicáveis e **cache offline de capas no IndexedDB**.
* **Acervo em Escala e Central de Backup (`SettingsView.js`):** persistência local de alta capacidade via **IndexedDB** (`IndexedDbRepository.js`), **Cadastro em Lote por Câmera (Modo Rajada)** (`BatchScanView.js`), **Localização Física na Estante** (`Estante / Prateleira`) e central unificada de **Configurações & Backup** com exportação/importação **JSON**, **JSON Criptografado AES-256-GCM (`.mbenc.json`)** e **CSV** (Excel, Skoob, Goodreads).
* **Experiência Mobile e Produtividade:** PWA instalável offline (`manifest.json` + `sw.js` `v27`), tema escuro sem flash claro (`src/theme-init.js`), menu lateral retrátil (*drawer*), paginação em lotes de 24 itens com *debounce* na busca, botão **Desfazer (Undo)** em toasts e atalhos (`/` e `N`).

---

## Arquitetura do Projeto

```text
minha-biblioteca/
├── index.html                      # HTML5 semântico com CSP estrita e zero JS/CSS inline
├── manifest.json                   # Manifesto PWA com caminhos relativos
├── sw.js                           # Service Worker offline-first (minha-biblioteca-v27)
├── package.json                    # Scripts de servidor local, lint e testes
├── .github/workflows/ci-deploy.yml # Pipeline CI (lint + testes) e deploy no GitHub Pages
├── scripts/lint.mjs               # Verificação estática de sintaxe, imports, DOM IDs e SW
├── tests/                          # Testes unitários nativos com node:test
└── src/
    ├── config.js                   # Configuração pública Supabase e chave opcional CAPTCHA
    ├── theme-init.js               # Aplica tema e agendamento antes da 1ª pintura (zero FOUC)
    ├── main.js                     # Composition Root (injeção de dependências)
    ├── domain/                     # Entidades puras (Book, Category) e enums (constants)
    ├── repositories/               # IndexedDB, Storage, CloudSync, Supabase (RLS), Firebase, Drive
    ├── services/                   # LibraryService, AuthService, SiteConfigService, BookLookup, CoverUpload, Share
    ├── ui/                         # AdminView, AuthView, SettingsView, BatchScanView, Modais, Drawer, Scanner, Séries
    ├── styles/                     # Design tokens (light/dark + temas sazonais), base e componentes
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
   * `library_books`, `library_categories` e `library_profiles` com políticas RLS `auth.uid() = user_id`, coluna `is_admin` protegida por *trigger* e função RPC `check_is_admin()`;
   * Tabela `site_settings` com leitura pública e escrita restrita ao administrador;
   * Função RPC `get_public_shelf(p_slug)` (`SECURITY DEFINER`) para leitura pública segura sem expor `user_id`;
   * Bucket público `book-covers` limitado a **2 MB** e imagens `image/jpeg`, `image/png` e `image/webp`.
3. Em **Authentication → URL Configuration**, cadastre a URL do seu site (ex.: `https://escobar075.github.io/minha-biblioteca/`) em **Site URL** e **Redirect URLs**.
4. Preencha `projectUrl` e `anonKey` em `src/config.js`, faça *push* para o GitHub, crie sua conta no site e promova seu usuário via SQL Editor (`update public.library_profiles set is_admin = true where user_id = '...'`).
