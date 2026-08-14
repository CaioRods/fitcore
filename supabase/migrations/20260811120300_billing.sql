-- =============================================================================
-- 0004 — FINANCEIRO
--
-- Prioridade nº 1 do briefing: dinheiro errado destrói a confiança na hora.
-- Regras que valem para o arquivo inteiro:
--   • Nenhum valor em float. BIGINT de centavos, sempre.
--   • invoices reflete o ESTADO atual; payment_ledger conta a HISTÓRIA.
--   • O ledger é append-only, garantido por trigger — não por disciplina.
--   • Competência ≠ caixa desde o dia 1 (§11.1): retrofit disso é brutal.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- plans — tabela de preços da rede
-- -----------------------------------------------------------------------------
create table plans (
  id                     uuid primary key default gen_random_uuid(),
  tenant_id              uuid not null references tenants(id) on delete cascade,
  unit_id                uuid,                    -- null = vale para toda a rede
  name                   text not null,
  description            text,
  price_cents            bigint not null check (price_cents >= 0),
  billing_period         text not null check (billing_period in
                           ('monthly','quarterly','semiannual','annual',
                            'daily_pass','session_pack')),
  duration_months        int check (duration_months is null or duration_months > 0),
  session_count          int check (session_count is null or session_count > 0),
  -- {"days":["mon",...],"time_windows":[{"start":"06:00","end":"12:00"}],
  --  "units":["uuid"],"guest_passes_per_month":2}
  access_rules           jsonb not null default '{}',
  loyalty_months         int,
  cancellation_fee_cents bigint check (cancellation_fee_cents is null or cancellation_fee_cents >= 0),
  active                 boolean not null default true,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  deleted_at             timestamptz,

  constraint plans_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  -- Pacote de sessões precisa saber quantas sessões; plano por período precisa
  -- saber a duração. Deixar isso solto gera contrato sem data final.
  constraint plans_shape_ck check (
    (billing_period = 'session_pack' and session_count is not null)
    or (billing_period = 'daily_pass')
    or (billing_period in ('monthly','quarterly','semiannual','annual') and duration_months is not null)
  )
);
create index plans_tenant_active_idx on plans (tenant_id, active) where deleted_at is null;

-- -----------------------------------------------------------------------------
-- contracts — a venda. O preço aqui é CONGELADO.
-- -----------------------------------------------------------------------------
create table contracts (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null,
  unit_id             uuid not null,
  membership_id       uuid not null,
  plan_id             uuid not null references plans(id),
  start_date          date not null,
  end_date            date not null,          -- é o que a catraca lê
  price_cents         bigint not null check (price_cents >= 0),
  discount_cents      bigint not null default 0 check (discount_cents >= 0),
  discount_reason     text,
  payment_method      text check (payment_method in
                        ('pix','boleto','credit_card','debit','cash','transfer','recurring_card')),
  installments        int not null default 1 check (installments >= 1),
  status              text not null default 'active' check (status in
                        ('pending','active','expired','cancelled','frozen')),
  auto_renew          boolean not null default false,
  signed_contract_url text,
  -- Congelamento (§4.4): dias acumulados já usados, para aplicar o limite anual.
  frozen_days_used    int not null default 0 check (frozen_days_used >= 0),
  cancelled_at        timestamptz,
  cancellation_reason text,
  created_by          uuid references profiles(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  deleted_at          timestamptz,

  constraint contracts_membership_fk
    foreign key (membership_id, unit_id) references memberships(id, unit_id) on delete cascade,
  constraint contracts_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  constraint contracts_id_tenant_key unique (id, tenant_id),
  constraint contracts_period_ck check (end_date >= start_date),
  constraint contracts_discount_ck check (discount_cents <= price_cents)
);
create index contracts_membership_status_idx on contracts (membership_id, status);
create index contracts_tenant_end_idx on contracts (tenant_id, end_date)
  where status = 'active';
-- "quem vence nos próximos 7 dias" — consulta do dashboard e da régua de cobrança.
create index contracts_unit_end_idx on contracts (unit_id, end_date) where deleted_at is null;

comment on column contracts.price_cents is
  'Congelado no ato da venda. A tabela de preços pode mudar; o contrato assinado não.';

-- -----------------------------------------------------------------------------
-- invoices — uma linha por cobrança
-- -----------------------------------------------------------------------------
create table invoices (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null,
  unit_id            uuid not null,
  membership_id      uuid not null,
  contract_id        uuid references contracts(id),
  description        text not null,
  amount_cents       bigint not null check (amount_cents >= 0),
  discount_cents     bigint not null default 0 check (discount_cents >= 0),
  fine_cents         bigint not null default 0 check (fine_cents >= 0),
  interest_cents     bigint not null default 0 check (interest_cents >= 0),
  total_cents        bigint generated always as
                       (amount_cents - discount_cents + fine_cents + interest_cents) stored,
  due_date           date not null,
  paid_at            timestamptz,
  paid_amount_cents  bigint check (paid_amount_cents is null or paid_amount_cents >= 0),
  payment_method     text,
  status             text not null default 'open' check (status in
                       ('open','paid','overdue','cancelled','refunded','partial')),
  -- Chave de idempotência da operação que criou a cobrança. Sem isso, um
  -- retry de rede vira cobrança duplicada (§11.2).
  idempotency_key    text,
  gateway_provider   text,
  gateway_charge_id  text,
  gateway_payload    jsonb,
  pix_qr_code        text,
  boleto_url         text,
  nfse_number        text,
  nfse_url           text,
  created_by         uuid references profiles(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,

  constraint invoices_membership_fk
    foreign key (membership_id, unit_id) references memberships(id, unit_id),
  constraint invoices_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id),
  constraint invoices_contract_fk
    foreign key (contract_id, tenant_id) references contracts(id, tenant_id),
  constraint invoices_id_tenant_key unique (id, tenant_id),
  -- Fatura paga sem data de pagamento é bug esperando para virar suporte.
  constraint invoices_paid_ck check (status <> 'paid' or paid_at is not null)
);
create index invoices_membership_idx on invoices (membership_id, status, due_date);
create index invoices_tenant_status_idx on invoices (tenant_id, status, due_date);
-- Inadimplência da unidade: a consulta mais rodada do painel.
create index invoices_unit_open_idx on invoices (unit_id, due_date)
  where status in ('open','overdue','partial');
create unique index invoices_gateway_charge_key
  on invoices (gateway_provider, gateway_charge_id)
  where gateway_charge_id is not null;
create unique index invoices_idempotency_key
  on invoices (tenant_id, idempotency_key) where idempotency_key is not null;

-- -----------------------------------------------------------------------------
-- payment_ledger — livro-razão imutável
--
-- Quando o dono ligar dizendo "esse aluno pagou e o sistema comeu", é esta
-- tabela que responde em segundos.
-- -----------------------------------------------------------------------------
create table payment_ledger (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references tenants(id) on delete cascade,
  unit_id             uuid not null,
  invoice_id          uuid,
  membership_id       uuid,
  entry_type          text not null check (entry_type in
                        ('charge','payment','refund','chargeback','adjustment','fee')),
  amount_cents        bigint not null,          -- negativo = saída
  balance_after_cents bigint,
  occurred_at         timestamptz not null default now(),
  actor_id            uuid references profiles(id),
  reason              text,
  metadata            jsonb,

  constraint payment_ledger_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  constraint payment_ledger_invoice_fk
    foreign key (invoice_id, tenant_id) references invoices(id, tenant_id),
  -- Estorno e chargeback são saída de dinheiro; cobrança e pagamento, entrada.
  constraint payment_ledger_sign_ck check (
    (entry_type in ('refund','chargeback') and amount_cents <= 0)
    or (entry_type in ('charge','payment') and amount_cents >= 0)
    or entry_type in ('adjustment','fee')
  )
);
create index payment_ledger_invoice_idx on payment_ledger (invoice_id, occurred_at);
create index payment_ledger_membership_idx on payment_ledger (membership_id, occurred_at desc);
create index payment_ledger_tenant_idx on payment_ledger (tenant_id, occurred_at desc);

-- Append-only no banco, não na convenção. Uma migration futura que precise
-- corrigir o ledger deve inserir um 'adjustment', jamais editar a história.
create or replace function app.ledger_is_append_only() returns trigger
language plpgsql as $$
begin
  raise exception
    'payment_ledger é append-only: use um lançamento de ajuste (entry_type=adjustment) em vez de % ',
    tg_op
    using errcode = 'restrict_violation';
end;
$$;

create trigger payment_ledger_no_update
  before update or delete on payment_ledger
  for each row execute function app.ledger_is_append_only();

-- -----------------------------------------------------------------------------
-- revenue_recognitions — competência
--
-- Aluno paga R$ 1.200 de plano anual em janeiro: uma entrada de caixa em
-- janeiro, doze linhas de R$ 100 de competência. O DRE só faz sentido com as
-- duas visões (§4.4).
-- -----------------------------------------------------------------------------
create table revenue_recognitions (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  unit_id          uuid not null,
  invoice_id       uuid not null,
  contract_id      uuid,
  competence_month date not null,       -- sempre o dia 1 do mês
  amount_cents     bigint not null check (amount_cents >= 0),
  created_at       timestamptz not null default now(),

  constraint revenue_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  constraint revenue_invoice_fk
    foreign key (invoice_id, tenant_id) references invoices(id, tenant_id) on delete cascade,
  constraint revenue_month_ck check (competence_month = date_trunc('month', competence_month)::date),
  constraint revenue_unique_month unique (invoice_id, competence_month)
);
create index revenue_unit_month_idx on revenue_recognitions (unit_id, competence_month);
