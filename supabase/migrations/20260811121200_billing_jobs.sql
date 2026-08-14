-- =============================================================================
-- 0013 — MOTOR DE COBRANÇA
--
-- Fecha o ciclo do dinheiro: contrato → fatura → vencimento → multa → bloqueio
-- na catraca. Até aqui o schema sabia representar tudo isso, mas nada
-- ACONTECIA sozinho.
--
-- As mesmas regras já vivem testadas em `packages/core` (TypeScript). A
-- duplicação aqui é deliberada e tem uma razão só: quem gera fatura é um job
-- noturno, e job noturno não deve depender de a aplicação estar de pé. O core
-- serve a UI — que precisa mostrar o valor ANTES de salvar; estas funções
-- servem o relógio.
--
-- As duas implementações são cobertas por testes que usam os mesmos números,
-- então divergência aparece no CI, não na fatura do cliente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Vencimento respeitando o dia escolhido
--
-- Quem escolheu dia 31 vence dia 28 em fevereiro. `make_date` com dia 31 em
-- fevereiro simplesmente estoura, então o mínimo é obrigatório.
-- -----------------------------------------------------------------------------
create or replace function app.due_date_for(p_reference date, p_due_day int)
returns date
language sql immutable as $$
  select make_date(
    extract(year from p_reference)::int,
    extract(month from p_reference)::int,
    least(p_due_day, extract(day from (date_trunc('month', p_reference) + interval '1 month - 1 day'))::int)
  );
$$;

-- -----------------------------------------------------------------------------
-- Multa e juros
--
-- Multa incide UMA vez; juros correm por dia (1% a.m. ÷ 30). É o que o CDC
-- admite e o que os gateways calculam — divergir disso gera contestação.
-- -----------------------------------------------------------------------------
create or replace function app.late_charges(
  p_amount_cents bigint,
  p_due_date     date,
  p_on_date      date,
  p_fine_percent numeric default 2,
  p_monthly_interest_percent numeric default 1,
  p_grace_days   int default 0
)
returns table (days_late int, fine_cents bigint, interest_cents bigint)
language sql immutable as $$
  select
    greatest(0, p_on_date - p_due_date)::int,
    case when (p_on_date - p_due_date) <= p_grace_days then 0::bigint
         else round(p_amount_cents * p_fine_percent / 100)::bigint end,
    case when (p_on_date - p_due_date) <= p_grace_days then 0::bigint
         else round(p_amount_cents * (p_monthly_interest_percent / 100 / 30) * (p_on_date - p_due_date))::bigint end;
$$;

-- -----------------------------------------------------------------------------
-- Geração de faturas
--
-- Roda todo dia. Para cada contrato ativo cujo vencimento cai na janela, cria a
-- fatura se ela ainda não existir.
--
-- A idempotência é o requisito central: o job pode rodar duas vezes (retry,
-- servidor reiniciado no meio, alguém apertando "gerar agora" no painel). Duas
-- faturas do mesmo mês para o mesmo aluno é o erro que mais rápido destrói a
-- confiança — e o que mais dá trabalho para desfazer, porque uma delas pode já
-- ter sido paga.
-- -----------------------------------------------------------------------------
create or replace function app.generate_due_invoices(
  p_unit_id   uuid,
  p_reference date default current_date,
  p_days_ahead int default 5
)
returns table (invoice_id uuid, membership_id uuid, amount_cents bigint, due_date date)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contract record;
  v_due      date;
  v_key      text;
  v_invoice  uuid;
  v_tenant   uuid;
begin
  select u.tenant_id into v_tenant from public.units u where u.id = p_unit_id;

  for v_contract in
    select c.id, c.membership_id, c.plan_id, c.price_cents, c.discount_cents,
           c.end_date, m.member_code, pl.billing_period, pl.name as plan_name,
           coalesce((u.settings ->> 'default_due_day')::int, 10) as due_day
      from public.contracts c
      join public.memberships m on m.id = c.membership_id
      join public.plans pl on pl.id = c.plan_id
      join public.units u on u.id = c.unit_id
     where c.unit_id = p_unit_id
       and c.status = 'active'
       and c.deleted_at is null
       -- Contrato encerrado não gera cobrança. Parece óbvio; é o erro que faz
       -- ex-aluno receber boleto e ligar irritado.
       and c.end_date >= p_reference
  loop
    v_due := app.due_date_for(p_reference, v_contract.due_day);

    -- Fora da janela: nem hoje nem nos próximos dias.
    if v_due < p_reference or v_due > p_reference + p_days_ahead then
      continue;
    end if;

    -- Chave de idempotência por competência. É ela que impede a segunda
    -- fatura do mesmo mês, mesmo com o job rodando duas vezes.
    v_key := 'auto:' || v_contract.id || ':' || to_char(v_due, 'YYYY-MM');

    insert into public.invoices (
      tenant_id, unit_id, membership_id, contract_id, description,
      amount_cents, discount_cents, due_date, status, idempotency_key
    )
    values (
      v_tenant, p_unit_id, v_contract.membership_id, v_contract.id,
      v_contract.plan_name || ' — ' || to_char(v_due, 'MM/YYYY'),
      v_contract.price_cents, v_contract.discount_cents, v_due, 'open', v_key
    )
    on conflict (tenant_id, idempotency_key) where idempotency_key is not null
    do nothing
    returning id into v_invoice;

    if v_invoice is not null then
      -- Competência: uma linha por mês de vigência. Sem isso o DRE mostra um
      -- mês milionário e onze mortos (§4.4).
      insert into public.revenue_recognitions
        (tenant_id, unit_id, invoice_id, contract_id, competence_month, amount_cents)
      select
        v_tenant, p_unit_id, v_invoice, v_contract.id,
        (date_trunc('month', v_due) + (n || ' month')::interval)::date,
        -- Rateio que preserva o total: a sobra de centavos vai nas primeiras
        -- linhas, nunca some. Se cada uma arredondasse sozinha, o razão não
        -- fecharia com a fatura.
        (v_contract.price_cents - v_contract.discount_cents) / months.total
          + case when n < ((v_contract.price_cents - v_contract.discount_cents) % months.total) then 1 else 0 end
      from (
        select case v_contract.billing_period
                 when 'monthly' then 1 when 'quarterly' then 3
                 when 'semiannual' then 6 when 'annual' then 12
                 else 1 end as total
      ) months,
      generate_series(0, months.total - 1) as n;

      return query select v_invoice, v_contract.membership_id,
                          v_contract.price_cents - v_contract.discount_cents, v_due;
    end if;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Aplicação de multa e juros
--
-- Recalcula todo dia, em vez de acumular. Juros que somam a cada execução
-- explodem quando o job roda duas vezes — e job noturno roda duas vezes.
-- -----------------------------------------------------------------------------
create or replace function app.apply_late_charges(
  p_unit_id uuid,
  p_on_date date default current_date
)
returns table (invoice_id uuid, days_late int, fine_cents bigint, interest_cents bigint)
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- O cálculo vem numa CTE, não num LATERAL: no Postgres a tabela alvo de um
  -- UPDATE não pode ser referenciada por um LATERAL do próprio FROM.
  --
  -- E as colunas da CTE têm prefixo `calc_`: os nomes de retorno da função
  -- (`fine_cents`, `interest_cents`) viram variáveis, e qualquer referência
  -- não qualificada com o mesmo nome fica ambígua.
  return query
  with calculated as (
    select i.id                as calc_id,
           lc.days_late        as calc_days,
           lc.fine_cents       as calc_fine,
           lc.interest_cents   as calc_interest,
           i.status            as calc_status,
           i.fine_cents        as calc_current_fine,
           i.interest_cents    as calc_current_interest
      from public.invoices i
      cross join lateral app.late_charges(
        i.amount_cents - i.discount_cents, i.due_date, p_on_date
      ) lc
     where i.unit_id = p_unit_id
       and i.status in ('open', 'overdue')
       and i.due_date < p_on_date
       and i.deleted_at is null
  ),
  changed as (
    select * from calculated
     -- Só escreve o que mudou: um UPDATE que não altera nada ainda dispara o
     -- trigger de auditoria, e o log viraria ruído diário inútil.
     where calc_status <> 'overdue'
        or calc_current_fine is distinct from calc_fine
        or calc_current_interest is distinct from calc_interest
  ),
  updated as (
    update public.invoices i
       set status = 'overdue',
           fine_cents = c.calc_fine,
           interest_cents = c.calc_interest
      from changed c
     where i.id = c.calc_id
    returning i.id as updated_id
  )
  select c.calc_id, c.calc_days, c.calc_fine, c.calc_interest
    from changed c
    join updated u on u.updated_id = c.calc_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Fila de cobrança (a régua da §4.4)
--
-- D-5 lembrete · D0 vence hoje · D+1 aviso · D+3 segunda tentativa
-- D+7 bloqueio da catraca · D+15 escalonamento para o gestor
--
-- A função devolve QUEM está em cada etapa hoje. Quem dispara a mensagem é
-- outra camada: misturar a decisão com o envio impede testar a régua sem
-- mandar WhatsApp para cliente real.
-- -----------------------------------------------------------------------------
create or replace function app.dunning_queue(
  p_unit_id uuid,
  p_on_date date default current_date
)
returns table (
  membership_id uuid,
  full_name     text,
  invoice_id    uuid,
  total_cents   bigint,
  due_date      date,
  days_late     int,
  stage         text,
  channel       text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    i.membership_id,
    p.full_name,
    i.id,
    i.total_cents,
    i.due_date,
    (p_on_date - i.due_date)::int,
    case (p_on_date - i.due_date)
      when -5 then 'lembrete'
      when  0 then 'vence_hoje'
      when  1 then 'aviso_atraso'
      when  3 then 'segunda_tentativa'
      when  7 then 'bloqueio_catraca'
      when 15 then 'escalonamento'
    end,
    case (p_on_date - i.due_date)
      when -5 then 'push'
      when  0 then 'whatsapp'
      when  1 then 'whatsapp'
      when  3 then 'email'
      when  7 then 'catraca'
      when 15 then 'gestor'
    end
  from public.invoices i
  join public.memberships m on m.id = i.membership_id
  join public.profiles p on p.id = m.profile_id
 where i.unit_id = p_unit_id
   and i.status in ('open', 'overdue')
   and i.deleted_at is null
   and (p_on_date - i.due_date) in (-5, 0, 1, 3, 7, 15);
$$;

-- -----------------------------------------------------------------------------
-- A regra dos 5% (§3.3)
--
-- Sempre haverá quem entre e saia pela porta de emergência. Sem este
-- fechamento, o contador de lotação sobe eternamente e o recurso perde
-- credibilidade em duas semanas.
-- -----------------------------------------------------------------------------
create or replace function app.close_stale_sessions(
  p_unit_id   uuid,
  p_max_hours int default 4
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare v_closed int;
begin
  update public.attendance_sessions a
     set checked_out_at = a.checked_in_at + (p_max_hours || ' hours')::interval,
         auto_closed = true
   where a.unit_id = p_unit_id
     and a.checked_out_at is null
     and a.checked_in_at < now() - (p_max_hours || ' hours')::interval;

  get diagnostics v_closed = row_count;
  return v_closed;
end;
$$;

-- -----------------------------------------------------------------------------
-- Baixa de pagamento
--
-- Escreve no razão SEMPRE. Quando o dono ligar dizendo "esse aluno pagou e o
-- sistema comeu", é o razão que responde em segundos — a fatura só conta o
-- estado atual, não a história.
-- -----------------------------------------------------------------------------
create or replace function app.settle_invoice(
  p_invoice_id  uuid,
  p_amount_cents bigint,
  p_method      text,
  p_actor_id    uuid default null,
  p_paid_at     timestamptz default now()
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice record;
  v_status  text;
begin
  select * into v_invoice from public.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Fatura não encontrada: %', p_invoice_id using errcode = 'no_data_found';
  end if;

  if v_invoice.status = 'paid' then
    -- Baixa repetida (webhook do gateway reentregue) não vira pagamento em
    -- dobro nem estorno. Devolve o estado e sai.
    return 'already_paid';
  end if;

  -- Pagamento parcial existe: aluno renegocia e paga metade no balcão. Marcar
  -- como quitado aqui esconderia o saldo devedor.
  v_status := case when p_amount_cents >= v_invoice.total_cents then 'paid' else 'partial' end;

  update public.invoices
     set status = v_status,
         paid_at = case when v_status = 'paid' then p_paid_at else null end,
         paid_amount_cents = coalesce(paid_amount_cents, 0) + p_amount_cents,
         payment_method = p_method
   where id = p_invoice_id;

  insert into public.payment_ledger
    (tenant_id, unit_id, invoice_id, membership_id, entry_type, amount_cents, actor_id, reason)
  values
    (v_invoice.tenant_id, v_invoice.unit_id, p_invoice_id, v_invoice.membership_id,
     'payment', p_amount_cents, p_actor_id, 'Baixa de pagamento via ' || p_method);

  return v_status;
end;
$$;

grant execute on function
  app.generate_due_invoices(uuid, date, int),
  app.apply_late_charges(uuid, date),
  app.dunning_queue(uuid, date),
  app.close_stale_sessions(uuid, int),
  app.settle_invoice(uuid, bigint, text, uuid, timestamptz),
  app.late_charges(bigint, date, date, numeric, numeric, int),
  app.due_date_for(date, int)
to service_role;
