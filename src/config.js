/**
 * Configuração pública do projeto Supabase para deploy multiusuário (GitHub Pages).
 *
 * Como funciona:
 * - Preencha `projectUrl` e `anonKey` com os dados do seu projeto Supabase e faça push para o GitHub.
 * - Com esses valores preenchidos, qualquer visitante do site já vê diretamente as abas
 *   "Entrar" e "Criar conta", sem precisar configurar chaves de API manualmente.
 * - Privilégio de Administrador: controlado 100% no banco de dados pela coluna `is_admin`
 *   em `public.library_profiles` (protegida por trigger no Postgres), sem expor seu e-mail aqui.
 * - Proteção contra bots (opcional): se ativar Cloudflare Turnstile ou hCaptcha em
 *   Authentication -> Attack Protection no Supabase, informe a Site Key pública abaixo.
 * - Segurança: a `anonKey` é uma chave pública feita para o navegador; o isolamento de dados
 *   de cada usuário é garantido no banco pelas regras Row Level Security (`auth.uid() = user_id`).
 *   NUNCA coloque a chave secreta `service_role` aqui.
 */
export const SUPABASE_PUBLIC_CONFIG = Object.freeze({
  projectUrl: "https://mheglelyeelwvqowkiar.supabase.co",
  anonKey: "sb_publishable_5dSgwWdd9Ww_uFcBN5yy8g_PAyscYOE",
  captchaSiteKey: "0x4AAAAAAGoGAi-_PhmomYAl",
  captchaProvider: "turnstile",
});
