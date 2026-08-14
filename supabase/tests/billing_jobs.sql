-- =============================================================================
-- TESTE DO MOTOR DE COBRANÇA
--
-- Dinheiro errado destrói a confiança do cliente na hora (§1 do briefing). Os
-- casos aqui são os que aparecem no balcão, não o caminho feliz: job rodando
-- duas vezes, ex-aluno recebendo boleto, juros acumulando sozinhos, webhook do
-- gateway reentregue, pagamento parcial.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/billing_jobs.sql
--
-- Roda em transação e faz rollback: não suja o banco.
-- =============================================================================

begin;

insert into auth.users (id, email) values
  ('d0000000-0000-0000-0000-00000000e001','bia@volt.com'),
  ('d0000000-0000-0000-0000-00000000e002','caio@volt.com');

insert into tenants (id, name, plan_tier, status) values
  ('d0000000-0000-0000-0000-000000000001','Volt','pro','active');

-- Vencimento padrão dia 10 nesta unidade.
insert into units (id, tenant_id, name, opening_hours, capacity_max, settings) values
  ('d0000000-0000-0000-0000-0000000000a1','d0000000-0000-0000-0000-000000000001',
   'Volt Matriz','{}',90,'{"default_due_day": 10}');

insert into profiles (id, auth_user_id, full_name) values
  ('d0000000-0000-0000-0000-0000000000f1','d0000000-0000-0000-0000-00000000e001','Beatriz Almeida'),
  ('d0000000-0000-0000-0000-0000000000f2','d0000000-0000-0000-0000-00000000e002','Caio Ribeiro');

insert into memberships (id, tenant_id, unit_id, profile_id, role, member_code) values
  ('d0000000-0000-0000-0000-0000000000c1','d0000000-0000-0000-0000-000000000001',
   'd0000000-0000-0000-0000-0000000000a1','d0000000-0000-0000-0000-0000000000f1','member','1042'),
  ('d0000000-0000-0000-0000-0000000000c2','d0000000-0000-0000-0000-000000000001',
   'd0000000-0000-0000-0000-0000000000a1','d0000000-0000-0000-0000-0000000000f2','member','1108');

insert into plans (id, tenant_id, unit_id, name, price_cents, billing_period, duration_months) values
  ('d0000000-0000-0000-0000-00000000be01','d0000000-0000-0000-0000-000000000001',
   'd0000000-0000-0000-0000-0000000000a1','Mensal Full',15900,'monthly',1),
  ('d0000000-0000-0000-0000-00000000be02','d0000000-0000-0000-0000-000000000001',
   'd0000000-0000-0000-0000-0000000000a1','Anual',149000,'annual',12);

create or replace function pg_temp.expect(p_actual bigint, p_expected bigint, p_what text)
returns void language plpgsql as $$
begin
  if p_actual is distinct from p_expected then
    raise exception 'FALHOU — %: esperado %, obtido %', p_what, p_expected, p_actual;
  end if;
  raise notice 'ok — %', p_what;
end;
$$;

-- =============================================================================
-- 1. Vencimento respeitando o dia escolhido
-- =============================================================================
do $$
begin
  perform pg_temp.expect(
    (app.due_date_for('2026-03-05', 10) = '2026-03-10')::int, 1,
    'vencimento dia 10 cai no dia 10');

  -- Quem escolheu dia 31 vence dia 28 em fevereiro. `make_date` com 31/02
  -- estouraria — o mínimo é obrigatório.
  perform pg_temp.expect(
    (app.due_date_for('2026-02-01', 31) = '2026-02-28')::int, 1,
    'dia 31 encurta em fevereiro');
  perform pg_temp.expect(
    (app.due_date_for('2024-02-01', 31) = '2024-02-29')::int, 1,
    'e respeita o ano bissexto');
  perform pg_temp.expect(
    (app.due_date_for('2026-04-01', 31) = '2026-04-30')::int, 1,
    'e o mês de 30 dias');
end $$;

-- =============================================================================
-- 2. Multa e juros — os mesmos números do núcleo em TypeScript
-- =============================================================================
do $$
declare r record;
begin
  select * into r from app.late_charges(10000, '2026-03-10', '2026-03-10');
  perform pg_temp.expect(r.fine_cents, 0, 'no dia do vencimento nao cobra multa');
  perform pg_temp.expect(r.interest_cents, 0, 'nem juros');

  -- R$ 100, 15 dias de atraso: multa 2% = R$ 2,00; juros 1% a.m. ÷ 30 × 15 =
  -- 0,5% = R$ 0,50. Exatamente o que packages/core calcula.
  select * into r from app.late_charges(10000, '2026-03-10', '2026-03-25');
  perform pg_temp.expect(r.days_late, 15, 'conta os dias de atraso');
  perform pg_temp.expect(r.fine_cents, 200, 'multa de 2% aplicada uma vez');
  perform pg_temp.expect(r.interest_cents, 50, 'juros de 1% a.m. pro rata die');

  select * into r from app.late_charges(10000, '2026-03-10', '2026-03-14', 2, 1, 5);
  perform pg_temp.expect(r.fine_cents, 0, 'tolerancia configurada e respeitada');
end $$;

-- =============================================================================
-- 3. Geração de faturas
-- =============================================================================
insert into contracts (id, tenant_id, unit_id, membership_id, plan_id, start_date, end_date, price_cents, status)
values
  ('d0000000-0000-0000-0000-0000000000e1','d0000000-0000-0000-0000-000000000001',
   'd0000000-0000-0000-0000-0000000000a1','d0000000-0000-0000-0000-0000000000c1',
   'd0000000-0000-0000-0000-00000000be01', current_date - 40, current_date + 60, 15900, 'active');

do $$
declare v_count int;
begin
  -- Referência no dia 8: o vencimento dia 10 cai dentro da janela de 5 dias.
  select count(*) into v_count
    from app.generate_due_invoices(
      'd0000000-0000-0000-0000-0000000000a1',
      app.due_date_for(current_date, 10) - 2,
      5);

  perform pg_temp.expect(v_count, 1, 'gera a fatura do contrato ativo');
end $$;

-- =============================================================================
-- 4. Idempotência — o job noturno roda duas vezes
-- =============================================================================
do $$
begin
  perform app.generate_due_invoices(
    'd0000000-0000-0000-0000-0000000000a1',
    app.due_date_for(current_date, 10) - 2, 5);

  perform pg_temp.expect(
    (select count(*) from invoices where membership_id = 'd0000000-0000-0000-0000-0000000000c1'),
    1, 'segunda execucao NAO duplica a fatura do mes');
end $$;

-- =============================================================================
-- 5. Contrato encerrado não gera cobrança
-- =============================================================================
insert into contracts (tenant_id, unit_id, membership_id, plan_id, start_date, end_date, price_cents, status)
values ('d0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-0000000000a1',
        'd0000000-0000-0000-0000-0000000000c2','d0000000-0000-0000-0000-00000000be01',
        current_date - 120, current_date - 30, 15900, 'active');

do $$
begin
  perform app.generate_due_invoices(
    'd0000000-0000-0000-0000-0000000000a1',
    app.due_date_for(current_date, 10) - 2, 5);

  perform pg_temp.expect(
    (select count(*) from invoices where membership_id = 'd0000000-0000-0000-0000-0000000000c2'),
    0, 'ex-aluno com contrato vencido NAO recebe boleto');
end $$;

-- =============================================================================
-- 6. Competência do plano anual
-- =============================================================================
insert into contracts (id, tenant_id, unit_id, membership_id, plan_id, start_date, end_date, price_cents, status)
values ('d0000000-0000-0000-0000-0000000000e3','d0000000-0000-0000-0000-000000000001',
        'd0000000-0000-0000-0000-0000000000a1','d0000000-0000-0000-0000-0000000000c2',
        'd0000000-0000-0000-0000-00000000be02', current_date, current_date + 364, 149000, 'active');

do $$
declare v_invoice uuid;
begin
  select invoice_id into v_invoice
    from app.generate_due_invoices(
      'd0000000-0000-0000-0000-0000000000a1',
      app.due_date_for(current_date, 10) - 2, 5)
   limit 1;

  perform pg_temp.expect(
    (select count(*) from revenue_recognitions where invoice_id = v_invoice),
    12, 'plano anual reconhece receita em doze meses');

  -- A soma das linhas tem que bater com a fatura. Se cada uma arredondasse
  -- sozinha, o razão não fecharia e o contador cobraria explicação.
  perform pg_temp.expect(
    (select sum(amount_cents)::bigint from revenue_recognitions where invoice_id = v_invoice),
    149000, 'e a soma das competencias bate com o total, sem perder centavo');
end $$;

-- =============================================================================
-- 7. Multa aplicada sobre fatura vencida
-- =============================================================================
insert into invoices (id, tenant_id, unit_id, membership_id, description, amount_cents, due_date, status)
values ('d0000000-0000-0000-0000-0000000000f9','d0000000-0000-0000-0000-000000000001',
        'd0000000-0000-0000-0000-0000000000a1','d0000000-0000-0000-0000-0000000000c1',
        'Mensalidade atrasada', 10000, current_date - 15, 'open');

do $$
declare v_count int;
begin
  select count(*) into v_count
    from app.apply_late_charges('d0000000-0000-0000-0000-0000000000a1', current_date);

  perform pg_temp.expect(
    (select fine_cents from invoices where id = 'd0000000-0000-0000-0000-0000000000f9'),
    200, 'multa de 2% gravada na fatura');
  perform pg_temp.expect(
    (select interest_cents from invoices where id = 'd0000000-0000-0000-0000-0000000000f9'),
    50, 'juros de 15 dias gravados');
  perform pg_temp.expect(
    (select total_cents from invoices where id = 'd0000000-0000-0000-0000-0000000000f9'),
    10250, 'total recalculado pela coluna gerada');
  perform pg_temp.expect(
    (select (status = 'overdue')::int from invoices where id = 'd0000000-0000-0000-0000-0000000000f9'),
    1, 'e a fatura vira vencida');
end $$;

-- =============================================================================
-- 8. Juros NÃO acumulam quando o job roda de novo
-- =============================================================================
do $$
declare v_changed int;
begin
  select count(*) into v_changed
    from app.apply_late_charges('d0000000-0000-0000-0000-0000000000a1', current_date);

  perform pg_temp.expect(v_changed, 0, 'segunda execucao no mesmo dia nao altera nada');
  perform pg_temp.expect(
    (select interest_cents from invoices where id = 'd0000000-0000-0000-0000-0000000000f9'),
    50, 'juros seguem 50, nao 100 — recalculo, nao acumulo');
end $$;

-- =============================================================================
-- 9. Régua de cobrança
-- =============================================================================
insert into invoices (tenant_id, unit_id, membership_id, description, amount_cents, due_date, status)
values
  ('d0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-0000000000a1',
   'd0000000-0000-0000-0000-0000000000c2','Vence em 5 dias', 15900, current_date + 5, 'open'),
  ('d0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-0000000000a1',
   'd0000000-0000-0000-0000-0000000000c2','Atrasada 7 dias', 15900, current_date - 7, 'overdue');

do $$
begin
  perform pg_temp.expect(
    (select count(*) from app.dunning_queue('d0000000-0000-0000-0000-0000000000a1', current_date)
      where stage = 'lembrete'),
    1, 'D-5 entra como lembrete amigavel');

  perform pg_temp.expect(
    (select count(*) from app.dunning_queue('d0000000-0000-0000-0000-0000000000a1', current_date)
      where stage = 'bloqueio_catraca' and channel = 'catraca'),
    1, 'D+7 entra como bloqueio da catraca');

  -- A fatura criada no teste 7 está atrasada há 15 dias: D+15 é o
  -- escalonamento para o gestor, a última etapa da régua.
  perform pg_temp.expect(
    (select count(*) from app.dunning_queue('d0000000-0000-0000-0000-0000000000a1', current_date)
      where stage = 'escalonamento' and channel = 'gestor'),
    1, 'D+15 escala para o gestor');

  -- Cada fatura aparece em UMA etapa só. Se caísse em várias, a recepção
  -- ligaria para a mesma pessoa três vezes no mesmo dia.
  perform pg_temp.expect(
    (select count(distinct invoice_id) from app.dunning_queue(
       'd0000000-0000-0000-0000-0000000000a1', current_date)),
    (select count(*) from app.dunning_queue(
       'd0000000-0000-0000-0000-0000000000a1', current_date)),
    'nenhuma fatura aparece em duas etapas no mesmo dia');

  -- Faturas fora das etapas exatas não entram: D+2, D+4, D+8 ficam quietos.
  perform pg_temp.expect(
    (select count(*) from app.dunning_queue('d0000000-0000-0000-0000-0000000000a1', current_date)
      where days_late not in (-5, 0, 1, 3, 7, 15)),
    0, 'so os dias exatos da regua disparam contato');
end $$;

-- =============================================================================
-- 10. Baixa de pagamento
-- =============================================================================
do $$
declare v_status text;
begin
  select app.settle_invoice('d0000000-0000-0000-0000-0000000000f9', 10250, 'pix') into v_status;

  perform pg_temp.expect((v_status = 'paid')::int, 1, 'pagamento integral quita a fatura');
  perform pg_temp.expect(
    (select count(*) from payment_ledger where invoice_id = 'd0000000-0000-0000-0000-0000000000f9'
       and entry_type = 'payment'),
    1, 'e escreve no razao imutavel');
end $$;

-- =============================================================================
-- 11. Webhook do gateway reentregue
-- =============================================================================
do $$
declare v_status text;
begin
  select app.settle_invoice('d0000000-0000-0000-0000-0000000000f9', 10250, 'pix') into v_status;

  perform pg_temp.expect((v_status = 'already_paid')::int, 1,
    'baixa repetida e reconhecida, nao vira pagamento em dobro');
  perform pg_temp.expect(
    (select count(*) from payment_ledger where invoice_id = 'd0000000-0000-0000-0000-0000000000f9'),
    1, 'e o razao segue com um unico lancamento');
end $$;

-- =============================================================================
-- 12. Pagamento parcial
-- =============================================================================
insert into invoices (id, tenant_id, unit_id, membership_id, description, amount_cents, due_date, status)
values ('d0000000-0000-0000-0000-0000000000fa','d0000000-0000-0000-0000-000000000001',
        'd0000000-0000-0000-0000-0000000000a1','d0000000-0000-0000-0000-0000000000c1',
        'Renegociacao', 20000, current_date, 'open');

do $$
declare v_status text;
begin
  select app.settle_invoice('d0000000-0000-0000-0000-0000000000fa', 8000, 'cash') into v_status;

  -- Marcar como quitado aqui esconderia o saldo devedor — e o aluno passaria
  -- na catraca devendo R$ 120.
  perform pg_temp.expect((v_status = 'partial')::int, 1, 'pagamento parcial nao quita');
  perform pg_temp.expect(
    (select paid_amount_cents from invoices where id = 'd0000000-0000-0000-0000-0000000000fa'),
    8000, 'mas registra o quanto entrou');
end $$;

-- =============================================================================
-- 13. A regra dos 5% — sessões penduradas
-- =============================================================================
insert into attendance_sessions (tenant_id, unit_id, membership_id, checked_in_at)
values ('d0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-0000000000a1',
        'd0000000-0000-0000-0000-0000000000c1', now() - interval '9 hours');

do $$
begin
  perform pg_temp.expect(
    app.close_stale_sessions('d0000000-0000-0000-0000-0000000000a1', 4),
    1, 'sessao pendurada ha 9h e fechada automaticamente');
  perform pg_temp.expect(
    (select count(*) from attendance_sessions
      where unit_id = 'd0000000-0000-0000-0000-0000000000a1' and auto_closed),
    1, 'e marcada como fechamento automatico, nao como saida real');
end $$;

insert into attendance_sessions (tenant_id, unit_id, membership_id, checked_in_at)
values ('d0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-0000000000a1',
        'd0000000-0000-0000-0000-0000000000c2', now() - interval '30 minutes');

do $$
begin
  perform pg_temp.expect(
    app.close_stale_sessions('d0000000-0000-0000-0000-0000000000a1', 4),
    0, 'quem entrou ha 30 minutos continua treinando');
end $$;

do $$ begin raise notice '=== COBRANCA OK ==='; end $$;

rollback;
