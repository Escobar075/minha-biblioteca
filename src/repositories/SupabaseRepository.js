/**
 * Adaptador remoto seguro para Supabase (PostgREST + Storage + RPC)
 * protegido por RLS (`auth.uid() = user_id`), limites de tamanho por coluna,
 * validação MIME no bucket `book-covers`, coluna `is_admin` protegida por trigger
 * e função SECURITY DEFINER para estantes públicas.
 */
export class SupabaseRepository {
  static SQL_SETUP = `-- ==========================================================================
-- Minha Biblioteca v4.2 — Schema Hardened (RLS + Estante Pública Sem Limite 1 MB + Admin RPCs)
-- Execute no SQL Editor do seu projeto Supabase
-- ==========================================================================

-- 1. Categorias por usuário (sincronização granular + limite de 16 KB por linha)
create table if not exists public.library_categories (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

alter table public.library_categories enable row level security;

drop policy if exists "Usuario gerencia proprias categorias" on public.library_categories;
create policy "Usuario gerencia proprias categorias"
on public.library_categories
for all
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and pg_column_size(data) < 16384
);

-- 2. Livros por usuário (sincronização granular + limite de 64 KB por linha)
create table if not exists public.library_books (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

alter table public.library_books enable row level security;

drop policy if exists "Usuario gerencia proprios livros" on public.library_books;
create policy "Usuario gerencia proprios livros"
on public.library_books
for all
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and pg_column_size(data) < 65536
);

-- 3. Perfil, preferências, flag administrativa e Estante Pública compartilhável
create table if not exists public.library_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  slug text unique,
  display_name text,
  is_admin boolean not null default false,
  is_public boolean not null default false,
  share_wishlist boolean not null default true,
  share_favorites boolean not null default true,
  share_library boolean not null default false,
  public_snapshot jsonb,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.library_profiles
  add column if not exists is_admin boolean not null default false;

alter table public.library_profiles enable row level security;

drop policy if exists "Usuario gerencia proprio perfil" on public.library_profiles;
create policy "Usuario gerencia proprio perfil"
on public.library_profiles
for all
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and coalesce(pg_column_size(public_snapshot), 0) < 1048576
  and pg_column_size(settings) < 16384
);

-- Trigger que impede qualquer escalada de privilégio de \`is_admin\` via API pública
create or replace function public.protect_library_profile_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() in ('anon', 'authenticated') and not public.check_is_admin() then
    if tg_op = 'INSERT' then
      new.is_admin := false;
    elsif tg_op = 'UPDATE' then
      new.is_admin := coalesce(old.is_admin, false);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_library_profile_admin on public.library_profiles;
create trigger trg_protect_library_profile_admin
before insert or update on public.library_profiles
for each row
execute function public.protect_library_profile_admin();

-- Função RPC segura para verificar se o usuário autenticado é administrador
create or replace function public.check_is_admin()
returns boolean
language sql
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select p.is_admin
      from public.library_profiles p
      where p.user_id = auth.uid()
      limit 1
    ),
    false
  );
$$;

revoke all on function public.check_is_admin() from public;
grant execute on function public.check_is_admin() to authenticated;

-- Remove leitura direta anônima da tabela (evita exposição de user_id e settings)
drop policy if exists "Leitura publica de estantes compartilhadas" on public.library_profiles;

-- Índices parciais para acelerar a consulta dinâmica da Estante Pública em acervos grandes
create index if not exists idx_library_books_user_active
  on public.library_books (user_id)
  where deleted_at is null;

create index if not exists idx_library_categories_user_active
  on public.library_categories (user_id)
  where deleted_at is null;

-- Função RPC segura v4.2: monta a estante pública diretamente de library_books e library_categories
-- (sem depender do JSON único public_snapshot e sem teto de 1 MB), omitindo notas, empréstimos,
-- valores pagos e sessões privadas.
create or replace function public.get_public_shelf(p_slug text)
returns table (
  slug text,
  display_name text,
  share_wishlist boolean,
  share_favorites boolean,
  share_library boolean,
  public_snapshot jsonb,
  updated_at timestamptz
)
language sql
security definer
set search_path = ''
as $$
  select
    p.slug,
    p.display_name,
    p.share_wishlist,
    p.share_favorites,
    p.share_library,
    jsonb_build_object(
      'categories',
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', c.id,
              'name', c.data->>'name',
              'color', c.data->>'color'
            )
            order by lower(coalesce(c.data->>'name', ''))
          )
          from public.library_categories c
          where c.user_id = p.user_id
            and c.deleted_at is null
        ),
        '[]'::jsonb
      ),
      'books',
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', b.id,
              'title', b.data->>'title',
              'author', b.data->>'author',
              'categoryId', b.data->>'categoryId',
              'seriesName', coalesce(b.data->>'seriesName', ''),
              'seriesVolume', b.data->'seriesVolume',
              'seriesTotalVolumes', b.data->'seriesTotalVolumes',
              'format', coalesce(b.data->>'format', ''),
              'publisher', coalesce(b.data->>'publisher', ''),
              'status', coalesce(b.data->>'status', 'shelf'),
              'isWishlist', coalesce((b.data->>'isWishlist')::boolean, false),
              'rating', b.data->'rating',
              'year', b.data->'year',
              'pages', b.data->'pages',
              'tags', coalesce(b.data->'tags', '[]'::jsonb),
              'coverUrl', coalesce(b.data->>'coverUrl', '')
            )
            order by b.updated_at desc
          )
          from public.library_books b
          where b.user_id = p.user_id
            and b.deleted_at is null
            and (
              (p.share_wishlist and coalesce((b.data->>'isWishlist')::boolean, false) = true)
              or (
                p.share_favorites
                and coalesce((b.data->>'isWishlist')::boolean, false) = false
                and coalesce((b.data->>'rating')::int, 0) >= 4
              )
              or (
                p.share_library
                and coalesce((b.data->>'isWishlist')::boolean, false) = false
              )
            )
        ),
        '[]'::jsonb
      )
    ) as public_snapshot,
    p.updated_at
  from public.library_profiles p
  where p.slug = lower(trim(p_slug))
    and p.is_public = true
  limit 1;
$$;

revoke all on function public.get_public_shelf(text) from public;
grant execute on function public.get_public_shelf(text) to anon, authenticated;

-- 4. Bucket de Storage com limite rígido de 2 MB e apenas imagens JPEG/PNG/WebP
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'book-covers',
  'book-covers',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  file_size_limit = 2097152,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Capas publicas para leitura" on storage.objects;
create policy "Capas publicas para leitura"
on storage.objects
for select
using (bucket_id = 'book-covers');

drop policy if exists "Usuario envia proprias capas" on storage.objects;
create policy "Usuario envia proprias capas"
on storage.objects
for insert
with check (
  bucket_id = 'book-covers'
  and auth.uid()::text = (storage.foldername(name))[1]
  and lower(storage.extension(name)) in ('jpg', 'jpeg', 'png', 'webp')
);

drop policy if exists "Usuario atualiza proprias capas" on storage.objects;
create policy "Usuario atualiza proprias capas"
on storage.objects
for update
using (
  bucket_id = 'book-covers'
  and auth.uid()::text = (storage.foldername(name))[1]
);

drop policy if exists "Usuario remove proprias capas" on storage.objects;
create policy "Usuario remove proprias capas"
on storage.objects
for delete
using (
  bucket_id = 'book-covers'
  and auth.uid()::text = (storage.foldername(name))[1]
);

-- 5. Configuração Visual e Global do Site (leitura pública, edição apenas Admin)
create table if not exists public.site_settings (
  id text primary key default 'global',
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.site_settings enable row level security;

drop policy if exists "Leitura publica das configuracoes do site" on public.site_settings;
create policy "Leitura publica das configuracoes do site"
on public.site_settings
for select
using (true);

drop policy if exists "Apenas admin edita configuracoes do site" on public.site_settings;
create policy "Apenas admin edita configuracoes do site"
on public.site_settings
for all
using (public.check_is_admin() = true)
with check (
  public.check_is_admin() = true
  and pg_column_size(config) < 32768
);


-- 6. RPCs Administrativas Seguras (Métricas Globais, Moderação de Estantes e Gestão de Admins)
create or replace function public.get_admin_platform_stats()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total_users bigint;
  v_active_7d bigint;
  v_active_30d bigint;
  v_total_books bigint;
  v_public_shelves bigint;
begin
  if not public.check_is_admin() then
    raise exception 'Acesso restrito ao administrador.';
  end if;

  select count(*) into v_total_users from auth.users;
  select count(*) into v_active_7d from auth.users where last_sign_in_at >= now() - interval '7 days';
  select count(*) into v_active_30d from auth.users where last_sign_in_at >= now() - interval '30 days';
  select count(*) into v_total_books from public.library_books where deleted_at is null;
  select count(*) into v_public_shelves from public.library_profiles where is_public = true;

  return jsonb_build_object(
    'total_users', coalesce(v_total_users, 0),
    'active_7d', coalesce(v_active_7d, 0),
    'active_30d', coalesce(v_active_30d, 0),
    'total_books', coalesce(v_total_books, 0),
    'public_shelves', coalesce(v_public_shelves, 0)
  );
end;
$$;

revoke all on function public.get_admin_platform_stats() from public;
grant execute on function public.get_admin_platform_stats() to authenticated;

create or replace function public.admin_list_public_shelves()
returns table (
  user_id uuid,
  slug text,
  display_name text,
  updated_at timestamptz,
  book_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.check_is_admin() then
    raise exception 'Acesso restrito ao administrador.';
  end if;

  return query
  select
    p.user_id,
    p.slug,
    p.display_name,
    p.updated_at,
    coalesce(jsonb_array_length(p.public_snapshot -> 'books'), 0)::integer as book_count
  from public.library_profiles p
  where p.is_public = true
  order by p.updated_at desc
  limit 100;
end;
$$;

revoke all on function public.admin_list_public_shelves() from public;
grant execute on function public.admin_list_public_shelves() to authenticated;

create or replace function public.admin_unpublish_shelf(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.check_is_admin() then
    raise exception 'Acesso restrito ao administrador.';
  end if;

  update public.library_profiles
  set is_public = false, updated_at = now()
  where user_id = p_user_id;

  return found;
end;
$$;

revoke all on function public.admin_unpublish_shelf(uuid) from public;
grant execute on function public.admin_unpublish_shelf(uuid) to authenticated;

create or replace function public.admin_list_users()
returns table (
  user_id uuid,
  email text,
  display_name text,
  is_admin boolean,
  last_sign_in_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.check_is_admin() then
    raise exception 'Acesso restrito ao administrador.';
  end if;

  return query
  select
    u.id as user_id,
    u.email::text,
    coalesce(p.display_name, u.raw_user_meta_data ->> 'display_name', split_part(u.email::text, '@', 1)) as display_name,
    coalesce(p.is_admin, false) as is_admin,
    u.last_sign_in_at
  from auth.users u
  left join public.library_profiles p on p.user_id = u.id
  order by coalesce(p.is_admin, false) desc, u.last_sign_in_at desc nulls last
  limit 100;
end;
$$;

revoke all on function public.admin_list_users() from public;
grant execute on function public.admin_list_users() to authenticated;

create or replace function public.admin_set_user_admin(p_user_id uuid, p_is_admin boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.check_is_admin() then
    raise exception 'Acesso restrito ao administrador.';
  end if;

  if p_user_id = auth.uid() and p_is_admin = false then
    raise exception 'Você não pode remover seu próprio acesso de administrador.';
  end if;

  insert into public.library_profiles (user_id, is_admin, updated_at)
  values (p_user_id, p_is_admin, now())
  on conflict (user_id) do update
  set is_admin = excluded.is_admin, updated_at = now();

  return true;
end;
$$;

revoke all on function public.admin_set_user_admin(uuid, boolean) from public;
grant execute on function public.admin_set_user_admin(uuid, boolean) to authenticated;

-- ==========================================================================
-- PASSO ÚNICO PARA PROMOVER SUA CONTA A ADMINISTRADOR (rode após criar conta):
-- insert into public.library_profiles (user_id, is_admin)
-- select id, true from auth.users where email = 'seu-email@exemplo.com'
-- on conflict (user_id) do update set is_admin = true;
-- ==========================================================================`;

  constructor(config, fetchImpl = window.fetch.bind(window)) {
    this.projectUrl = String(config?.projectUrl || "").trim().replace(/\/+$/, "");
    this.anonKey = String(config?.anonKey || "").trim();
    this.authService = config?.authService || null;
    this.fetch = fetchImpl;
  }

  getProviderName() {
    return "Supabase Auth (RLS)";
  }

  #assertBaseConfig() {
    if (!this.projectUrl || !/^https:\/\//i.test(this.projectUrl)) {
      throw new Error("URL do projeto Supabase inválida.");
    }
    if (!this.anonKey) {
      throw new Error("Chave pública (anon key) do Supabase ausente.");
    }
  }

  async #requireAuthContext() {
    this.#assertBaseConfig();
    if (!this.authService || !this.authService.isAuthenticated()) {
      throw new Error("Faça login na sua conta para sincronizar com segurança.");
    }

    const token = await this.authService.getValidAccessToken();
    const user = this.authService.getUser();
    if (!token || !user?.id) {
      throw new Error("Sessão expirada. Faça login novamente.");
    }

    return { token, user };
  }

  #authHeaders(token, extra = {}) {
    return {
      apikey: this.anonKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...extra,
    };
  }

  async testConnection() {
    const { token, user } = await this.#requireAuthContext();
    const url = `${this.projectUrl}/rest/v1/library_books?user_id=eq.${encodeURIComponent(
      user.id
    )}&select=id&limit=1`;
    const response = await this.fetch(url, {
      method: "GET",
      headers: this.#authHeaders(token),
    });

    if (!response.ok) {
      const detail = await this.#extractError(response);
      throw new Error(`Falha ao validar tabelas no Supabase (${response.status}): ${detail}`);
    }
    return true;
  }

  async pullSnapshot() {
    const { token, user } = await this.#requireAuthContext();
    const userFilter = `user_id=eq.${encodeURIComponent(user.id)}`;

    const [booksRes, catsRes, profileRes] = await Promise.all([
      this.fetch(
        `${this.projectUrl}/rest/v1/library_books?${userFilter}&select=id,data,updated_at,deleted_at`,
        { method: "GET", headers: this.#authHeaders(token) }
      ),
      this.fetch(
        `${this.projectUrl}/rest/v1/library_categories?${userFilter}&select=id,data,updated_at,deleted_at`,
        { method: "GET", headers: this.#authHeaders(token) }
      ),
      this.fetch(
        `${this.projectUrl}/rest/v1/library_profiles?${userFilter}&select=slug,display_name,is_admin,is_public,share_wishlist,share_favorites,share_library,settings,updated_at&limit=1`,
        { method: "GET", headers: this.#authHeaders(token) }
      ),
    ]);

    for (const [label, res] of [
      ["library_books", booksRes],
      ["library_categories", catsRes],
      ["library_profiles", profileRes],
    ]) {
      if (!res.ok) {
        const detail = await this.#extractError(res);
        throw new Error(`Erro ao ler ${label} no Supabase (${res.status}): ${detail}`);
      }
    }

    const [bookRows, catRows, profileRows] = await Promise.all([
      booksRes.json(),
      catsRes.json(),
      profileRes.json(),
    ]);

    const books = [];
    const bookTombstones = [];
    for (const row of Array.isArray(bookRows) ? bookRows : []) {
      if (row.deleted_at) {
        bookTombstones.push({
          id: row.id,
          updatedAt: row.updated_at || row.deleted_at,
          deletedAt: row.deleted_at,
        });
      } else if (row.data) {
        books.push({
          ...row.data,
          id: row.id,
          updatedAt: row.updated_at || row.data.updatedAt,
        });
      }
    }

    const categories = [];
    const categoryTombstones = [];
    for (const row of Array.isArray(catRows) ? catRows : []) {
      if (row.deleted_at) {
        categoryTombstones.push({
          id: row.id,
          updatedAt: row.updated_at || row.deleted_at,
          deletedAt: row.deleted_at,
        });
      } else if (row.data) {
        categories.push({
          ...row.data,
          id: row.id,
          updatedAt: row.updated_at || row.data.updatedAt,
        });
      }
    }

    const profile = Array.isArray(profileRows) && profileRows[0] ? profileRows[0] : null;

    if (books.length === 0 && categories.length === 0 && bookTombstones.length === 0 && !profile) {
      return null;
    }

    return {
      updatedAt: profile?.updated_at || new Date().toISOString(),
      books,
      bookTombstones,
      categories,
      categoryTombstones,
      settings: profile?.settings || null,
      profile,
    };
  }

  async pushSnapshot(snapshot) {
    const { token, user } = await this.#requireAuthContext();

    const categoryRows = [
      ...(snapshot.categories || []).map((cat) => ({
        user_id: user.id,
        id: cat.id,
        data: cat,
        updated_at: cat.updatedAt || cat.createdAt || new Date().toISOString(),
        deleted_at: null,
      })),
      ...(snapshot.categoryTombstones || []).map((tomb) => ({
        user_id: user.id,
        id: tomb.id,
        data: {},
        updated_at: tomb.updatedAt || tomb.deletedAt,
        deleted_at: tomb.deletedAt,
      })),
    ];

    const bookRows = [
      ...(snapshot.books || []).map((book) => ({
        user_id: user.id,
        id: book.id,
        data: book,
        updated_at: book.updatedAt || book.createdAt || new Date().toISOString(),
        deleted_at: null,
      })),
      ...(snapshot.bookTombstones || []).map((tomb) => ({
        user_id: user.id,
        id: tomb.id,
        data: {},
        updated_at: tomb.updatedAt || tomb.deletedAt,
        deleted_at: tomb.deletedAt,
      })),
    ];

    if (categoryRows.length > 0) {
      await this.#upsertRows(token, "library_categories", categoryRows, "user_id,id");
    }
    if (bookRows.length > 0) {
      await this.#upsertRows(token, "library_books", bookRows, "user_id,id");
    }

    const profileRow = {
      user_id: user.id,
      display_name: user.displayName || user.email,
      settings: snapshot.settings || {},
      updated_at: snapshot.updatedAt || new Date().toISOString(),
    };

    if (snapshot.publicSnapshot) {
      const serializedSize = new TextEncoder().encode(
        JSON.stringify(snapshot.publicSnapshot)
      ).length;
      if (serializedSize < 950_000) {
        profileRow.public_snapshot = snapshot.publicSnapshot;
      }
    }

    await this.#upsertRows(token, "library_profiles", [profileRow], "user_id");
  }

  async savePublicProfile({
    slug,
    displayName,
    isPublic,
    shareWishlist,
    shareFavorites,
    shareLibrary,
    publicSnapshot,
  }) {
    const { token, user } = await this.#requireAuthContext();

    const row = {
      user_id: user.id,
      slug: slug || null,
      display_name: displayName || user.displayName || user.email,
      is_public: Boolean(isPublic),
      share_wishlist: Boolean(shareWishlist),
      share_favorites: Boolean(shareFavorites),
      share_library: Boolean(shareLibrary),
      public_snapshot: publicSnapshot || null,
      updated_at: new Date().toISOString(),
    };

    await this.#upsertRows(token, "library_profiles", [row], "user_id");
    return row;
  }

  async fetchOwnProfile() {
    const { token, user } = await this.#requireAuthContext();
    const url = `${this.projectUrl}/rest/v1/library_profiles?user_id=eq.${encodeURIComponent(
      user.id
    )}&select=slug,display_name,is_admin,is_public,share_wishlist,share_favorites,share_library,updated_at&limit=1`;

    const response = await this.fetch(url, {
      method: "GET",
      headers: this.#authHeaders(token),
    });

    if (!response.ok) {
      return null;
    }

    const rows = await response.json();
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  }

  async fetchPublicProfileBySlug(slug) {
    this.#assertBaseConfig();
    const anonHeaders = {
      apikey: this.anonKey,
      Authorization: `Bearer ${this.anonKey}`,
      "Content-Type": "application/json",
    };

    const rpcResponse = await this.fetch(`${this.projectUrl}/rest/v1/rpc/get_public_shelf`, {
      method: "POST",
      headers: anonHeaders,
      body: JSON.stringify({ p_slug: slug }),
    });

    if (rpcResponse.ok) {
      const rows = await rpcResponse.json();
      return Array.isArray(rows) && rows[0] ? rows[0] : null;
    }

    if (rpcResponse.status === 404) {
      const url = `${this.projectUrl}/rest/v1/library_profiles?slug=eq.${encodeURIComponent(
        slug
      )}&is_public=eq.true&select=slug,display_name,share_wishlist,share_favorites,share_library,public_snapshot,updated_at&limit=1`;
      const fallbackRes = await this.fetch(url, { method: "GET", headers: anonHeaders });
      if (fallbackRes.ok) {
        const rows = await fallbackRes.json();
        return Array.isArray(rows) && rows[0] ? rows[0] : null;
      }
    }

    throw new Error("Não foi possível carregar a estante compartilhada.");
  }

  async fetchGlobalSiteSettings() {
    this.#assertBaseConfig();
    const url = `${this.projectUrl}/rest/v1/site_settings?id=eq.global&select=config,updated_at&limit=1`;
    const response = await this.fetch(url, {
      method: "GET",
      headers: {
        apikey: this.anonKey,
        Authorization: `Bearer ${this.anonKey}`,
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      return null;
    }

    const rows = await response.json();
    if (!Array.isArray(rows) || !rows[0]?.config) {
      return null;
    }

    return {
      ...rows[0].config,
      updatedAt: rows[0].updated_at || rows[0].config.updatedAt || null,
    };
  }

  async saveGlobalSiteSettings(configPayload) {
    const { token } = await this.#requireAuthContext();
    const row = {
      id: "global",
      config: configPayload || {},
      updated_at: new Date().toISOString(),
    };
    await this.#upsertRows(token, "site_settings", [row], "id");
    return row.config;
  }

  async uploadCoverImage(blob, { bookId = "cover", extension = "jpg" } = {}) {
    const { token, user } = await this.#requireAuthContext();
    const safeBookId = String(bookId).replace(/[^a-zA-Z0-9_-]/g, "");
    const safeExt = ["jpg", "jpeg", "png", "webp"].includes(String(extension).toLowerCase())
      ? String(extension).toLowerCase()
      : "jpg";
    const objectPath = `${user.id}/${safeBookId}-${Date.now()}.${safeExt}`;

    const uploadUrl = `${this.projectUrl}/storage/v1/object/book-covers/${objectPath}`;
    const response = await this.fetch(uploadUrl, {
      method: "POST",
      headers: {
        apikey: this.anonKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": blob.type || "image/jpeg",
        "x-upsert": "true",
      },
      body: blob,
    });

    if (!response.ok) {
      const detail = await this.#extractError(response);
      throw new Error(`Falha ao enviar capa para o Storage (${response.status}): ${detail}`);
    }

    return `${this.projectUrl}/storage/v1/object/public/book-covers/${objectPath}`;
  }

  async fetchAdminPlatformStats() {
    const { token } = await this.#requireAuthContext();
    const res = await this.fetch(`${this.projectUrl}/rest/v1/rpc/get_admin_platform_stats`, {
      method: "POST",
      headers: this.#authHeaders(token),
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      const detail = await this.#extractError(res);
      throw new Error(`Métricas indisponíveis (${res.status}): ${detail}`);
    }
    return res.json();
  }

  async fetchAdminPublicShelves() {
    const { token } = await this.#requireAuthContext();
    const res = await this.fetch(`${this.projectUrl}/rest/v1/rpc/admin_list_public_shelves`, {
      method: "POST",
      headers: this.#authHeaders(token),
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      const detail = await this.#extractError(res);
      throw new Error(`Erro ao listar estantes públicas (${res.status}): ${detail}`);
    }
    const rows = await res.json();
    return Array.isArray(rows) ? rows : [];
  }

  async adminUnpublishShelf(userId) {
    const { token } = await this.#requireAuthContext();
    const res = await this.fetch(`${this.projectUrl}/rest/v1/rpc/admin_unpublish_shelf`, {
      method: "POST",
      headers: this.#authHeaders(token),
      body: JSON.stringify({ p_user_id: userId }),
    });
    if (!res.ok) {
      const detail = await this.#extractError(res);
      throw new Error(`Erro ao despublicar estante (${res.status}): ${detail}`);
    }
    return true;
  }

  async fetchAdminUsers() {
    const { token } = await this.#requireAuthContext();
    const res = await this.fetch(`${this.projectUrl}/rest/v1/rpc/admin_list_users`, {
      method: "POST",
      headers: this.#authHeaders(token),
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      const detail = await this.#extractError(res);
      throw new Error(`Erro ao listar usuários (${res.status}): ${detail}`);
    }
    const rows = await res.json();
    return Array.isArray(rows) ? rows : [];
  }

  async adminSetUserAdmin(userId, isAdmin) {
    const { token } = await this.#requireAuthContext();
    const res = await this.fetch(`${this.projectUrl}/rest/v1/rpc/admin_set_user_admin`, {
      method: "POST",
      headers: this.#authHeaders(token),
      body: JSON.stringify({ p_user_id: userId, p_is_admin: Boolean(isAdmin) }),
    });
    if (!res.ok) {
      const detail = await this.#extractError(res);
      throw new Error(`Erro ao atualizar permissão (${res.status}): ${detail}`);
    }
    return true;
  }

  async #upsertRows(token, table, rows, onConflict) {
    const url = `${this.projectUrl}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`;
    const response = await this.fetch(url, {
      method: "POST",
      headers: this.#authHeaders(token, {
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify(rows),
    });

    if (!response.ok) {
      const detail = await this.#extractError(response);
      throw new Error(`Erro ao gravar em ${table} (${response.status}): ${detail}`);
    }
  }

  async #extractError(response) {
    try {
      const data = await response.json();
      return data?.message || data?.error || response.statusText || "Erro desconhecido";
    } catch {
      return response.statusText || "Erro desconhecido";
    }
  }
}
