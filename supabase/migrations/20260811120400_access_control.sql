-- =============================================================================
-- 0005 — CONTROLE DE ACESSO
--
-- Prioridade nº 2: se a catraca trava, a academia para. O agente local decide
-- sozinho e reconcilia depois (§2.3) — este schema existe para receber essa
-- reconciliação sem perder nem duplicar evento.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- agents — o mini-PC na recepção
-- -----------------------------------------------------------------------------
create table agents (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null,
  unit_id           uuid not null,
  name              text not null,
  version           text,
  -- Só o hash. O token em claro existe uma vez, na tela de provisionamento.
  token_hash        text not null,
  token_rotated_at  timestamptz not null default now(),
  last_seen_at      timestamptz,
  status            text not null default 'offline'
                      check (status in ('online','offline','error')),
  -- Contingência (§2.3): o que fazer se a nuvem sumir por muito tempo.
  offline_grace_hours   int not null default 72 check (offline_grace_hours >= 0),
  offline_fallback_mode text not null default 'keep_last_list'
                      check (offline_fallback_mode in ('keep_last_list','allow_all','deny_all')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,

  constraint agents_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  constraint agents_id_tenant_key unique (id, tenant_id)
);
create index agents_unit_idx on agents (unit_id);
create unique index agents_token_hash_key on agents (token_hash);

comment on column agents.offline_fallback_mode is
  'Escolha do dono, com aviso explícito no painel. allow_all abre a porta; deny_all fecha a academia.';

-- -----------------------------------------------------------------------------
-- devices — catracas e leitores
-- -----------------------------------------------------------------------------
create table devices (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null,
  unit_id            uuid not null,
  name               text not null,              -- "Catraca Entrada Principal"
  vendor             text not null check (vendor in ('control_id','topdata','henry','virtual')),
  model              text,
  local_ip           inet,
  direction          text not null default 'bidirectional'
                       check (direction in ('in','out','bidirectional')),
  agent_id           uuid,
  status             text not null default 'unknown'
                       check (status in ('online','offline','error','maintenance','unknown')),
  last_heartbeat_at  timestamptz,
  firmware_version   text,
  config             jsonb not null default '{}',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,

  constraint devices_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  constraint devices_agent_fk
    foreign key (agent_id, tenant_id) references agents(id, tenant_id) on delete set null,
  constraint devices_id_tenant_key unique (id, tenant_id)
);
create index devices_unit_status_idx on devices (unit_id, status) where deleted_at is null;

-- -----------------------------------------------------------------------------
-- credentials — como a pessoa se identifica na catraca
--
-- LGPD art. 5º, II: biometria é dado sensível. NUNCA a imagem bruta — só o
-- template do fabricante, cifrado em repouso com chave do KMS (§9). Template
-- não reverte para imagem; foto reverte para identidade.
-- -----------------------------------------------------------------------------
create table credentials (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null,
  unit_id             uuid not null,
  membership_id       uuid not null,
  type                text not null check (type in
                        ('facial','fingerprint','rfid_card','qr_code','pin','app_bluetooth')),
  template_encrypted  bytea,
  encryption_key_id   text,                  -- referência à chave no KMS
  external_ref        text,                  -- id do usuário dentro do device
  active              boolean not null default true,
  -- Consentimento específico e destacado, separado do contrato (§9). Sem ele
  -- não se coleta biometria — e a ausência precisa ser auditável.
  consent_granted_at  timestamptz,
  consent_revoked_at  timestamptz,
  enrolled_at         timestamptz not null default now(),
  revoked_at          timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint credentials_membership_fk
    foreign key (membership_id, unit_id) references memberships(id, unit_id) on delete cascade,
  constraint credentials_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  -- Biometria ativa exige consentimento registrado. O banco recusa o contrário.
  constraint credentials_biometric_consent_ck check (
    type not in ('facial','fingerprint')
    or not active
    or consent_granted_at is not null
  )
);
create index credentials_membership_idx on credentials (membership_id) where active;
create unique index credentials_external_ref_key
  on credentials (unit_id, type, external_ref) where external_ref is not null;

-- -----------------------------------------------------------------------------
-- access_events — toda tentativa, autorizada ou não
-- -----------------------------------------------------------------------------
create table access_events (
  id               uuid primary key default gen_random_uuid(),
  -- Gerado no agente. A fila é at-least-once; a deduplicação é aqui.
  event_uuid       uuid not null unique,
  tenant_id        uuid not null,
  unit_id          uuid not null,
  device_id        uuid,
  membership_id    uuid,
  direction        text not null check (direction in ('in','out','unknown')),
  result           text not null check (result in
                     ('granted','denied_overdue','denied_expired','denied_no_credential',
                      'denied_outside_hours','denied_capacity','denied_suspended',
                      'denied_unknown_user','manual_override','tailgating_suspected')),
  occurred_at      timestamptz not null,
  synced_at        timestamptz not null default now(),
  decided_offline  boolean not null default false,
  override_by      uuid references profiles(id),
  override_reason  text,
  raw_payload      jsonb,

  constraint access_events_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  constraint access_events_device_fk
    foreign key (device_id, tenant_id) references devices(id, tenant_id) on delete set null,
  constraint access_events_membership_fk
    foreign key (membership_id, unit_id) references memberships(id, unit_id) on delete set null,
  -- Liberação manual sem motivo registrado é o buraco por onde some o controle.
  constraint access_events_override_ck check (
    result <> 'manual_override' or (override_by is not null and override_reason is not null)
  )
);
create index access_events_unit_time_idx on access_events (unit_id, occurred_at desc);
create index access_events_membership_time_idx on access_events (membership_id, occurred_at desc);
create index access_events_denied_idx on access_events (unit_id, occurred_at desc)
  where result <> 'granted';

-- -----------------------------------------------------------------------------
-- attendance_sessions — permanência, derivada dos eventos
-- -----------------------------------------------------------------------------
create table attendance_sessions (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  unit_id          uuid not null,
  membership_id    uuid not null,
  checked_in_at    timestamptz not null,
  checked_out_at   timestamptz,
  duration_minutes int generated always as
                     ((extract(epoch from (checked_out_at - checked_in_at)) / 60)::int) stored,
  -- A regra dos 5% (§3.3): sempre haverá quem entre e não registre saída. Um
  -- job noturno fecha as sessões penduradas. Sem isso o contador de lotação
  -- sobe para sempre e o recurso perde credibilidade em duas semanas.
  auto_closed      boolean not null default false,
  workout_log_id   uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint attendance_membership_fk
    foreign key (membership_id, unit_id) references memberships(id, unit_id) on delete cascade,
  constraint attendance_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  constraint attendance_id_tenant_key unique (id, tenant_id),
  constraint attendance_order_ck check (checked_out_at is null or checked_out_at >= checked_in_at)
);
-- "quem está na academia AGORA" — o cartão principal do dashboard.
create index attendance_open_idx on attendance_sessions (unit_id, checked_in_at desc)
  where checked_out_at is null;
create index attendance_membership_idx on attendance_sessions (membership_id, checked_in_at desc);
-- Uma pessoa não pode ter duas sessões abertas na mesma unidade.
create unique index attendance_one_open_per_member
  on attendance_sessions (membership_id) where checked_out_at is null;
