-- =============================================================================
-- 0001 — BOOTSTRAP
-- Extensões, schema de helpers e o gatilho universal de updated_at.
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists citext;

-- Todas as funções internas vivem em `app`, fora do schema exposto pelo
-- PostgREST. Nada aqui deve ser chamável direto pelo cliente.
create schema if not exists app;
revoke all on schema app from public;

-- -----------------------------------------------------------------------------
-- Shim de auth: no Supabase os papéis e o schema `auth` já existem e este bloco
-- é no-op. Em Postgres puro (CI, testes locais) ele cria o mínimo para as
-- migrations rodarem — é o que permite testar RLS sem subir a stack inteira.
-- -----------------------------------------------------------------------------
do $bootstrap$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;

  if not exists (select 1 from pg_namespace where nspname = 'auth') then
    create schema auth;

    create table auth.users (
      id    uuid primary key default gen_random_uuid(),
      email text
    );

    create function auth.uid() returns uuid
      language sql stable
      as $shim$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $shim$;
  end if;
end
$bootstrap$;

grant usage on schema app to authenticated, anon, service_role;

-- -----------------------------------------------------------------------------
-- updated_at: aplicado automaticamente em toda tabela que tiver a coluna.
-- Ver a migration 0010, que varre o catálogo e cria os triggers.
-- -----------------------------------------------------------------------------
create or replace function app.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Ordena os tiers do SaaS para comparações do tipo "este plano libera o módulo?".
create or replace function app.tier_rank(p_tier text) returns int
language sql immutable as $$
  select case p_tier
    when 'starter'    then 1
    when 'pro'        then 2
    when 'enterprise' then 3
    else 0
  end;
$$;
