-- =============================================================================
-- TESTE DE INGESTÃO DO AGENTE
--
-- A fila do agente é at-least-once por desenho: o mesmo giro CHEGA duas vezes,
-- e isso é normal. O que não pode acontecer é a segunda chegada abrir outra
-- permanência ou pagar pontos de novo.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/agent_ingestion.sql
--
-- Roda em transação e faz rollback: não suja o banco.
-- =============================================================================

begin;

insert into auth.users (id, email) values
  ('c0000000-0000-0000-0000-00000000e001','ana@volt.com'),
  ('c0000000-0000-0000-0000-00000000e002','bia@volt.com');

insert into tenants (id, name, plan_tier, status, timezone) values
  ('c0000000-0000-0000-0000-000000000001','Volt','pro','active','America/Sao_Paulo');

insert into units (id, tenant_id, name, opening_hours, capacity_max, settings) values
  ('c0000000-0000-0000-0000-0000000000a1','c0000000-0000-0000-0000-000000000001',
   'Volt Matriz','{}',90,'{"block_after_days_overdue": 7}');

insert into profiles (id, auth_user_id, full_name) values
  ('c0000000-0000-0000-0000-0000000000f1','c0000000-0000-0000-0000-00000000e001','Ana'),
  ('c0000000-0000-0000-0000-0000000000f2','c0000000-0000-0000-0000-00000000e002','Bia');

insert into memberships (id, tenant_id, unit_id, profile_id, role, member_code) values
  ('c0000000-0000-0000-0000-0000000000c1','c0000000-0000-0000-0000-000000000001',
   'c0000000-0000-0000-0000-0000000000a1','c0000000-0000-0000-0000-0000000000f1','owner','D01'),
  ('c0000000-0000-0000-0000-0000000000c2','c0000000-0000-0000-0000-000000000001',
   'c0000000-0000-0000-0000-0000000000a1','c0000000-0000-0000-0000-0000000000f2','member','1042');

insert into agents (id, tenant_id, unit_id, name, token_hash) values
  ('c0000000-0000-0000-0000-00000000ae01','c0000000-0000-0000-0000-000000000001',
   'c0000000-0000-0000-0000-0000000000a1','Recepção','hash-do-token');

insert into devices (id, tenant_id, unit_id, name, vendor, agent_id) values
  ('c0000000-0000-0000-0000-0000000000d1','c0000000-0000-0000-0000-000000000001',
   'c0000000-0000-0000-0000-0000000000a1','Catraca Entrada','control_id',
   'c0000000-0000-0000-0000-00000000ae01');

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
-- 1. Primeira entrada do dia
-- =============================================================================
do $$
declare r record;
begin
  select * into r from app.ingest_access_event(
    '11111111-1111-1111-1111-111111111111',
    'c0000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-0000000000a1',
    'c0000000-0000-0000-0000-0000000000d1',
    'c0000000-0000-0000-0000-0000000000c2',
    'in', 'granted', now(), false, null
  );

  perform pg_temp.expect(r.inserted::int, 1, 'primeiro giro e registrado');
  perform pg_temp.expect(r.points, 10, 'primeiro check-in do dia vale 10 pontos');
  perform pg_temp.expect(r.nth_of_day, 1, 'e conta como o primeiro do dia');
  perform pg_temp.expect(
    (select count(*) from attendance_sessions
      where membership_id = 'c0000000-0000-0000-0000-0000000000c2' and checked_out_at is null),
    1, 'abriu uma sessao de permanencia');
end $$;

-- =============================================================================
-- 2. O MESMO evento chegando de novo — o caso que a fila garante que acontece
-- =============================================================================
do $$
declare r record;
begin
  select * into r from app.ingest_access_event(
    '11111111-1111-1111-1111-111111111111',  -- mesmo uuid
    'c0000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-0000000000a1',
    'c0000000-0000-0000-0000-0000000000d1',
    'c0000000-0000-0000-0000-0000000000c2',
    'in', 'granted', now(), false, null
  );

  perform pg_temp.expect(r.inserted::int, 0, 'reenvio nao cria evento duplicado');
  perform pg_temp.expect(r.points, 0, 'e nao paga pontos de novo');
  perform pg_temp.expect(
    (select count(*) from access_events
      where membership_id = 'c0000000-0000-0000-0000-0000000000c2'),
    1, 'segue existindo um unico evento');
  perform pg_temp.expect(
    (select count(*) from checkin_points
      where membership_id = 'c0000000-0000-0000-0000-0000000000c2'),
    1, 'e um unico lancamento de pontos');
  perform pg_temp.expect(
    (select count(*) from attendance_sessions
      where membership_id = 'c0000000-0000-0000-0000-0000000000c2'),
    1, 'sem abrir segunda permanencia');
end $$;

-- =============================================================================
-- 3. Saída
-- =============================================================================
do $$
declare r record;
begin
  select * into r from app.ingest_access_event(
    '22222222-2222-2222-2222-222222222222',
    'c0000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-0000000000a1',
    'c0000000-0000-0000-0000-0000000000d1',
    'c0000000-0000-0000-0000-0000000000c2',
    'out', 'granted', now(), false, null
  );

  perform pg_temp.expect(r.points, 0, 'saida nao pontua');
  perform pg_temp.expect(
    (select count(*) from attendance_sessions
      where membership_id = 'c0000000-0000-0000-0000-0000000000c2' and checked_out_at is null),
    0, 'saida fecha a permanencia');
end $$;

-- =============================================================================
-- 4. Segunda entrada no mesmo dia — voltar à tarde é normal e conta menos
-- =============================================================================
do $$
declare r record;
begin
  select * into r from app.ingest_access_event(
    '33333333-3333-3333-3333-333333333333',
    'c0000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-0000000000a1',
    'c0000000-0000-0000-0000-0000000000d1',
    'c0000000-0000-0000-0000-0000000000c2',
    'in', 'granted', now(), false, null
  );

  perform pg_temp.expect(r.nth_of_day, 2, 'segunda entrada do dia e reconhecida');
  perform pg_temp.expect(r.points, 5, 'e vale metade dos pontos');
end $$;

-- =============================================================================
-- 5. Entrada negada
-- =============================================================================
do $$
declare r record;
begin
  select * into r from app.ingest_access_event(
    '44444444-4444-4444-4444-444444444444',
    'c0000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-0000000000a1',
    'c0000000-0000-0000-0000-0000000000d1',
    'c0000000-0000-0000-0000-0000000000c2',
    'in', 'denied_overdue', now(), false, null
  );

  perform pg_temp.expect(r.inserted::int, 1, 'negativa e registrada para auditoria');
  perform pg_temp.expect(r.points, 0, 'mas nao pontua');
  perform pg_temp.expect(
    (select count(*) from checkin_points
      where membership_id = 'c0000000-0000-0000-0000-0000000000c2'),
    2, 'seguem apenas os dois lancamentos das entradas liberadas');
end $$;

-- =============================================================================
-- 6. Entrada com sessão já aberta — o giro de saída que se perdeu
-- =============================================================================
do $$
declare r record;
begin
  -- A sessão da 4 continua aberta. Uma nova entrada não pode abrir a segunda:
  -- duas permanências simultâneas quebram o contador de lotação.
  select * into r from app.ingest_access_event(
    '55555555-5555-5555-5555-555555555555',
    'c0000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-0000000000a1',
    'c0000000-0000-0000-0000-0000000000d1',
    'c0000000-0000-0000-0000-0000000000c2',
    'in', 'granted', now(), false, null
  );

  perform pg_temp.expect(
    (select count(*) from attendance_sessions
      where membership_id = 'c0000000-0000-0000-0000-0000000000c2' and checked_out_at is null),
    1, 'segue com uma unica permanencia aberta');
  perform pg_temp.expect(r.points, 0, 'e nao paga pontos por estar dentro');
end $$;

-- =============================================================================
-- 7. Evento decidido offline
-- =============================================================================
do $$
begin
  perform app.ingest_access_event(
    '66666666-6666-6666-6666-666666666666',
    'c0000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-0000000000a1',
    'c0000000-0000-0000-0000-0000000000d1',
    'c0000000-0000-0000-0000-0000000000c2',
    'in', 'granted', now(), true, '{"origem": "fila offline"}'::jsonb
  );

  perform pg_temp.expect(
    (select count(*) from access_events where decided_offline),
    1, 'marca de decisao offline preservada — sem ela a auditoria mente');
end $$;

-- =============================================================================
-- 8. Delta de autorizados
-- =============================================================================
insert into plans (id, tenant_id, unit_id, name, price_cents, billing_period, duration_months)
values ('c0000000-0000-0000-0000-00000000be01','c0000000-0000-0000-0000-000000000001',
        'c0000000-0000-0000-0000-0000000000a1','Mensal',15900,'monthly',1);

insert into contracts (tenant_id, unit_id, membership_id, plan_id, start_date, end_date, price_cents, status)
values ('c0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-0000000000a1',
        'c0000000-0000-0000-0000-0000000000c2','c0000000-0000-0000-0000-00000000be01',
        current_date - 10, current_date + 20, 15900, 'active');

do $$
declare r record;
begin
  select * into r from app.agent_sync_delta('c0000000-0000-0000-0000-0000000000a1', null);

  perform pg_temp.expect(
    (select count(*) from app.agent_sync_delta('c0000000-0000-0000-0000-0000000000a1', null)),
    1, 'delta traz o aluno da unidade (e nao o dono)');
  perform pg_temp.expect(
    (r.valid_until = current_date + 20)::int, 1,
    'catraca le a data final do CONTRATO ativo, nao da matricula');
  perform pg_temp.expect(r.block_after_days_overdue, 7, 'regua de bloqueio vem da unidade');
  perform pg_temp.expect(r.days_overdue, 0, 'sem fatura vencida, zero dias de atraso');
end $$;

-- Fatura vencida há 12 dias: o delta precisa refletir para a catraca barrar.
insert into invoices (tenant_id, unit_id, membership_id, description, amount_cents, due_date, status)
values ('c0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-0000000000a1',
        'c0000000-0000-0000-0000-0000000000c2','Mensalidade', 15900, current_date - 12, 'overdue');

do $$
declare r record;
begin
  select * into r from app.agent_sync_delta('c0000000-0000-0000-0000-0000000000a1', null);
  perform pg_temp.expect(r.days_overdue, 12, 'dias de atraso calculados da fatura em aberto');
end $$;

-- Marca d'água no futuro: nada mudou, delta vazio. É o que evita baixar 4.000
-- alunos a cada 30 segundos.
do $$
begin
  perform pg_temp.expect(
    (select count(*) from app.agent_sync_delta(
      'c0000000-0000-0000-0000-0000000000a1', now() + interval '1 hour')),
    0, 'marca d''agua futura devolve delta vazio');
end $$;

-- =============================================================================
-- 9. Autenticação e heartbeat do agente
-- =============================================================================
do $$
declare r record;
begin
  select * into r from app.authenticate_agent('hash-do-token');
  perform pg_temp.expect(
    (r.unit_id = 'c0000000-0000-0000-0000-0000000000a1')::int, 1,
    'token valido resolve a unidade do agente');

  perform pg_temp.expect(
    (select count(*) from app.authenticate_agent('hash-errado')),
    0, 'token invalido nao autentica');
end $$;

do $$
begin
  perform app.agent_heartbeat(
    'c0000000-0000-0000-0000-00000000ae01',
    '0.1.0',
    '[{"id": "c0000000-0000-0000-0000-0000000000d1", "online": false}]'::jsonb
  );

  perform pg_temp.expect(
    (select count(*) from agents where id = 'c0000000-0000-0000-0000-00000000ae01'
       and status = 'online' and version = '0.1.0'),
    1, 'heartbeat marca o agente vivo');
  perform pg_temp.expect(
    (select count(*) from devices where id = 'c0000000-0000-0000-0000-0000000000d1'
       and status = 'offline'),
    1, 'e propaga catraca offline para o painel alertar');
end $$;

do $$ begin raise notice '=== INGESTAO OK ==='; end $$;

rollback;
