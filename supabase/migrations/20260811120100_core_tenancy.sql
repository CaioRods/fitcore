-- =============================================================================
-- 0002 — NÚCLEO MULTI-TENANT
-- tenant → unit → membership, com a PESSOA (profile) global à plataforma.
--
-- Duas decisões de integridade que sustentam todo o resto:
--   1. Toda tabela filha referencia (id, tenant_id) do pai por FK composta.
--      Isso torna FISICAMENTE IMPOSSÍVEL misturar dados de tenants — o banco
--      recusa antes de qualquer RLS. RLS é a segunda linha de defesa, não a
--      primeira (§1 do briefing).
--   2. deleted_at em tudo. Soft delete universal (§11.1).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- tenants — a empresa/rede cliente do SaaS
-- -----------------------------------------------------------------------------
create table tenants (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  legal_name    text,
  cnpj          text unique,
  plan_tier     text not null default 'starter'
                  check (plan_tier in ('starter','pro','enterprise')),
  status        text not null default 'trial'
                  check (status in ('trial','active','past_due','suspended','churned')),
  trial_ends_at timestamptz,
  timezone      text not null default 'America/Sao_Paulo',
  settings      jsonb not null default '{}',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

comment on column tenants.timezone is
  'Timezone de exibição. Tudo é gravado em UTC; a conversão é de apresentação.';

-- -----------------------------------------------------------------------------
-- units — a unidade física
-- -----------------------------------------------------------------------------
create table units (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants(id) on delete cascade,
  name          text not null,
  address       jsonb,
  phone         text,
  capacity_max  int check (capacity_max is null or capacity_max > 0),
  -- {"mon":[{"open":"06:00","close":"22:00"}], ...}
  opening_hours jsonb not null default '{}',
  settings      jsonb not null default '{}',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,

  -- Alvo das FKs compostas das tabelas filhas.
  constraint units_id_tenant_key unique (id, tenant_id)
);
create index units_tenant_idx on units (tenant_id) where deleted_at is null;

-- -----------------------------------------------------------------------------
-- profiles — a PESSOA. Global na plataforma, uma por CPF.
--
-- Divergência deliberada do briefing (§3.1): lá `profiles.id` referencia
-- `auth.users(id)`. Isso quebra o fluxo de cadastro de 90 segundos (§4.3), em
-- que a recepcionista cria o aluno no balcão — essa pessoa ainda não tem conta
-- de login, e talvez nunca tenha. Aqui o profile tem id próprio e `auth_user_id`
-- opcional, preenchido quando (e se) a pessoa ativar o app.
-- -----------------------------------------------------------------------------
create table profiles (
  id                uuid primary key default gen_random_uuid(),
  auth_user_id      uuid unique references auth.users(id) on delete set null,
  full_name         text not null,
  cpf               text unique,
  birth_date        date,
  sex_at_birth      text check (sex_at_birth in ('male','female','intersex','undisclosed')),
  phone             text,
  email             citext,
  avatar_url        text,
  emergency_contact jsonb,
  -- Preferências de privacidade que atravessam o produto inteiro (§7.3).
  hide_body_numbers boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);
create index profiles_auth_user_idx on profiles (auth_user_id);
create index profiles_name_idx on profiles (lower(full_name));

comment on column profiles.hide_body_numbers is
  'Modo "ocultar números" (§7.3): o app mostra tendência e conquistas, nunca o peso absoluto.';

-- Admins da plataforma (nós). Escopo global — por isso não é um membership.
create table platform_admins (
  profile_id uuid primary key references profiles(id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid references profiles(id)
);

-- -----------------------------------------------------------------------------
-- memberships — o VÍNCULO pessoa × unidade. Carrega o papel.
-- -----------------------------------------------------------------------------
create table memberships (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null,
  unit_id             uuid not null,
  profile_id          uuid not null references profiles(id) on delete cascade,
  role                text not null check (role in
                        ('owner','manager','receptionist','trainer','member')),
  status              text not null default 'active' check (status in
                        ('active','suspended','frozen','cancelled')),
  member_code         text,
  assigned_trainer_id uuid references memberships(id) on delete set null,
  joined_at           date not null default current_date,
  cancelled_at        date,
  cancellation_reason text,
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  deleted_at          timestamptz,

  constraint memberships_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  -- Alvos das FKs compostas usadas pelas tabelas filhas.
  constraint memberships_id_tenant_key unique (id, tenant_id),
  constraint memberships_id_unit_key   unique (id, unit_id),

  constraint memberships_cancelled_ck
    check (status <> 'cancelled' or cancelled_at is not null)
);

-- Um papel por pessoa por unidade — ignorando os soft-deletados.
create unique index memberships_unit_profile_role_key
  on memberships (unit_id, profile_id, role) where deleted_at is null;
create unique index memberships_unit_code_key
  on memberships (unit_id, member_code) where member_code is not null and deleted_at is null;
create index memberships_tenant_unit_status_idx
  on memberships (tenant_id, unit_id, status) where deleted_at is null;
create index memberships_trainer_idx on memberships (assigned_trainer_id);
create index memberships_profile_idx on memberships (profile_id);
