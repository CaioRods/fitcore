-- =============================================================================
-- TESTE FUNCIONAL DE ISOLAMENTO — o que a cobertura de RLS não prova
--
-- rls_coverage.sql prova que as políticas EXISTEM. Este prova que elas FAZEM a
-- coisa certa. Monta duas academias concorrentes e tenta, de dentro de uma, ler
-- o dinheiro da outra.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/tenant_isolation.sql
--
-- Cenário:
--   Academia A — dona Ana, recepcionista Rita, treinador Teo, alunos Bia e Caio.
--                Teo é o treinador da Bia. Ninguém é treinador do Caio.
--   Academia B — aluno Dan. Concorrente, tenant separado.
--
-- Roda em transação e faz rollback: não suja o banco.
-- =============================================================================

begin;

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-00000000e001','ana@a.com'),
  ('a0000000-0000-0000-0000-00000000e002','rita@a.com'),
  ('a0000000-0000-0000-0000-00000000e003','teo@a.com'),
  ('a0000000-0000-0000-0000-00000000e004','bia@a.com'),
  ('a0000000-0000-0000-0000-00000000e005','caio@a.com'),
  ('b0000000-0000-0000-0000-00000000e006','dan@b.com');

insert into tenants (id, name, plan_tier, status) values
  ('a0000000-0000-0000-0000-000000000001','Academia A','pro','active'),
  ('b0000000-0000-0000-0000-000000000001','Academia B','pro','active');

insert into units (id, tenant_id, name, opening_hours, capacity_max) values
  ('a0000000-0000-0000-0000-0000000000a1','a0000000-0000-0000-0000-000000000001','A Matriz','{}',80),
  ('b0000000-0000-0000-0000-0000000000b1','b0000000-0000-0000-0000-000000000001','B Matriz','{}',80);

insert into profiles (id, auth_user_id, full_name) values
  ('a0000000-0000-0000-0000-0000000000f1','a0000000-0000-0000-0000-00000000e001','Ana'),
  ('a0000000-0000-0000-0000-0000000000f2','a0000000-0000-0000-0000-00000000e002','Rita'),
  ('a0000000-0000-0000-0000-0000000000f3','a0000000-0000-0000-0000-00000000e003','Teo'),
  ('a0000000-0000-0000-0000-0000000000f4','a0000000-0000-0000-0000-00000000e004','Bia'),
  ('a0000000-0000-0000-0000-0000000000f5','a0000000-0000-0000-0000-00000000e005','Caio'),
  ('b0000000-0000-0000-0000-0000000000f6','b0000000-0000-0000-0000-00000000e006','Dan');

insert into memberships (id, tenant_id, unit_id, profile_id, role) values
  ('a0000000-0000-0000-0000-0000000000c1','a0000000-0000-0000-0000-000000000001',
   'a0000000-0000-0000-0000-0000000000a1','a0000000-0000-0000-0000-0000000000f1','owner'),
  ('a0000000-0000-0000-0000-0000000000c2','a0000000-0000-0000-0000-000000000001',
   'a0000000-0000-0000-0000-0000000000a1','a0000000-0000-0000-0000-0000000000f2','receptionist'),
  ('a0000000-0000-0000-0000-0000000000c3','a0000000-0000-0000-0000-000000000001',
   'a0000000-0000-0000-0000-0000000000a1','a0000000-0000-0000-0000-0000000000f3','trainer'),
  ('a0000000-0000-0000-0000-0000000000c4','a0000000-0000-0000-0000-000000000001',
   'a0000000-0000-0000-0000-0000000000a1','a0000000-0000-0000-0000-0000000000f4','member'),
  ('a0000000-0000-0000-0000-0000000000c5','a0000000-0000-0000-0000-000000000001',
   'a0000000-0000-0000-0000-0000000000a1','a0000000-0000-0000-0000-0000000000f5','member'),
  ('b0000000-0000-0000-0000-0000000000c6','b0000000-0000-0000-0000-000000000001',
   'b0000000-0000-0000-0000-0000000000b1','b0000000-0000-0000-0000-0000000000f6','member');

-- Bia é aluna do Teo; Caio não é de ninguém.
update memberships set assigned_trainer_id = 'a0000000-0000-0000-0000-0000000000c3'
 where id = 'a0000000-0000-0000-0000-0000000000c4';

insert into invoices (id, tenant_id, unit_id, membership_id, description, amount_cents, due_date) values
  ('a0000000-0000-0000-0000-0000000000d1','a0000000-0000-0000-0000-000000000001',
   'a0000000-0000-0000-0000-0000000000a1','a0000000-0000-0000-0000-0000000000c4',
   'Mensalidade Bia', 15000, current_date),
  ('a0000000-0000-0000-0000-0000000000d2','a0000000-0000-0000-0000-000000000001',
   'a0000000-0000-0000-0000-0000000000a1','a0000000-0000-0000-0000-0000000000c5',
   'Mensalidade Caio', 15000, current_date),
  ('b0000000-0000-0000-0000-0000000000d3','b0000000-0000-0000-0000-000000000001',
   'b0000000-0000-0000-0000-0000000000b1','b0000000-0000-0000-0000-0000000000c6',
   'Mensalidade Dan', 22000, current_date);

-- Competência: existe para que o teste da recepcionista não passe por vacuidade.
insert into revenue_recognitions (tenant_id, unit_id, invoice_id, competence_month, amount_cents)
values ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-0000000000a1',
        'a0000000-0000-0000-0000-0000000000d1', date_trunc('month', current_date)::date, 15000);

-- Helper de asserção: mensagem clara quando quebra, silêncio quando passa.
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
-- 1. A dona da Academia A
-- =============================================================================
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-00000000e001', true);

do $$
begin
  perform pg_temp.expect((select count(*) from invoices), 2,
    'owner de A ve as 2 faturas da propria unidade');
  perform pg_temp.expect((select count(*) from invoices where total_cents = 22000), 0,
    'owner de A NAO ve a fatura da Academia B');
  perform pg_temp.expect((select count(*) from memberships), 5,
    'owner de A ve os 5 vinculos da unidade e nenhum de B');
  perform pg_temp.expect((select count(*) from revenue_recognitions), 1,
    'owner tem finance.report e ve o consolidado de competencia');
end $$;

-- =============================================================================
-- 2. O treinador — o recorte mais fácil de errar
-- =============================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-00000000e003', true);

do $$
begin
  -- Teo tem member.read na unidade, mas só enxerga quem é aluno dele.
  perform pg_temp.expect(
    (select count(*) from memberships where role = 'member'), 1,
    'treinador ve APENAS o aluno atribuido a ele (Bia), nao o Caio');
  perform pg_temp.expect(
    (select count(*) from memberships
      where id = 'a0000000-0000-0000-0000-0000000000c5'), 0,
    'treinador nao alcanca o aluno de outro treinador');
  -- Treinador não tem finance.read em papel nenhum.
  perform pg_temp.expect((select count(*) from invoices), 0,
    'treinador nao ve faturas');
end $$;

-- =============================================================================
-- 3. A recepcionista — vê a fatura do aluno, não o consolidado
-- =============================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-00000000e002', true);

do $$
begin
  perform pg_temp.expect((select count(*) from invoices), 2,
    'recepcionista ve as faturas da unidade (precisa cobrar no balcao)');
  perform pg_temp.expect((select count(*) from revenue_recognitions), 0,
    'recepcionista NAO alcanca o consolidado de competencia (finance.report)');
end $$;

-- =============================================================================
-- 4. A aluna — só os próprios dados
-- =============================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-00000000e004', true);

do $$
begin
  perform pg_temp.expect((select count(*) from invoices), 1,
    'aluna ve apenas a propria fatura');
  perform pg_temp.expect(
    (select count(*) from invoices where membership_id = 'a0000000-0000-0000-0000-0000000000c4'), 1,
    'e a fatura que ela ve e a dela');
  perform pg_temp.expect((select count(*) from memberships), 1,
    'aluna nao enxerga a lista de alunos da academia');
end $$;

-- =============================================================================
-- 5. O concorrente — a pergunta que decide o negócio
-- =============================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-0000-0000-00000000e006', true);

do $$
begin
  perform pg_temp.expect((select count(*) from invoices), 1,
    'aluno de B ve apenas a propria fatura');
  perform pg_temp.expect((select count(*) from tenants), 1,
    'aluno de B nao enxerga a existencia da Academia A');
  perform pg_temp.expect((select count(*) from units), 1,
    'aluno de B nao enxerga a unidade da Academia A');
end $$;

-- =============================================================================
-- 6. Sem sessão — o caso do token expirado ou ausente
-- =============================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','', true);

do $$
begin
  perform pg_temp.expect((select count(*) from invoices), 0, 'sem sessao, nada de faturas');
  perform pg_temp.expect((select count(*) from memberships), 0, 'sem sessao, nada de vinculos');
end $$;

reset role;

-- =============================================================================
-- 7. O ledger é append-only de verdade
-- =============================================================================
insert into payment_ledger (tenant_id, unit_id, membership_id, entry_type, amount_cents)
values ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-0000000000a1',
        'a0000000-0000-0000-0000-0000000000c4','payment', 15000);

do $$
begin
  begin
    update payment_ledger set amount_cents = 1 where amount_cents = 15000;
    raise exception 'FALHOU — o ledger aceitou um UPDATE';
  exception
    when restrict_violation then
      raise notice 'ok — ledger recusou UPDATE';
  end;
end $$;

-- =============================================================================
-- 8. Guardrails de saúde (§7.3)
-- =============================================================================

-- Menor de 18: meta de perda de peso bloqueada.
update profiles set birth_date = current_date - interval '15 years'
 where id = 'a0000000-0000-0000-0000-0000000000f5';

insert into health_goals (tenant_id, unit_id, membership_id, goal_type, target_value)
values ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-0000000000a1',
        'a0000000-0000-0000-0000-0000000000c5','weight_loss', 60);

do $$
begin
  perform pg_temp.expect(
    (select count(*) from health_goals
      where membership_id = 'a0000000-0000-0000-0000-0000000000c5'
        and status = 'blocked' and blocked_reason = 'minor_no_weight_goal'), 1,
    'menor de 18 tem meta de perda de peso bloqueada');
end $$;

-- Menor de 18: composição corporal e fotos de progresso são descartadas.
insert into body_measurements
  (tenant_id, unit_id, membership_id, source, weight_kg, height_cm, body_fat_pct, photo_urls)
values ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-0000000000a1',
        'a0000000-0000-0000-0000-0000000000c5','trainer', 70, 170, 28.5, array['foto.jpg']);

do $$
begin
  perform pg_temp.expect(
    (select count(*) from body_measurements
      where membership_id = 'a0000000-0000-0000-0000-0000000000c5'
        and body_fat_pct is null and cardinality(photo_urls) = 0), 1,
    'menor de 18 nao tem composicao corporal nem foto de progresso gravadas');
end $$;

-- Adulta: meta que levaria a IMC abaixo de 18,5 é bloqueada.
update profiles set birth_date = current_date - interval '30 years'
 where id = 'a0000000-0000-0000-0000-0000000000f4';

insert into body_measurements (tenant_id, unit_id, membership_id, source, weight_kg, height_cm)
values ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-0000000000a1',
        'a0000000-0000-0000-0000-0000000000c4','trainer', 75, 170);

insert into health_goals (tenant_id, unit_id, membership_id, goal_type, target_value)
values ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-0000000000a1',
        'a0000000-0000-0000-0000-0000000000c4','weight_loss', 50);   -- IMC 17,3

do $$
begin
  perform pg_temp.expect(
    (select count(*) from health_goals
      where membership_id = 'a0000000-0000-0000-0000-0000000000c4'
        and status = 'blocked' and blocked_reason = 'target_below_healthy_bmi'), 1,
    'meta abaixo de IMC 18,5 e bloqueada');
end $$;

-- Biometria sem consentimento registrado não entra.
do $$
begin
  begin
    insert into credentials (tenant_id, unit_id, membership_id, type, active)
    values ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-0000000000a1',
            'a0000000-0000-0000-0000-0000000000c4','facial', true);
    raise exception 'FALHOU — aceitou biometria sem consentimento';
  exception
    when check_violation then
      raise notice 'ok — biometria exige consentimento registrado (LGPD)';
  end;
end $$;

-- Cartão RFID não exige consentimento biométrico: a alternativa não-biométrica
-- precisa existir, senão o consentimento não é livre (§9).
insert into credentials (tenant_id, unit_id, membership_id, type, active)
values ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-0000000000a1',
        'a0000000-0000-0000-0000-0000000000c4','rfid_card', true);

-- =============================================================================
-- 9. Cross-tenant é impossível no nível físico, antes da RLS
-- =============================================================================
do $$
begin
  begin
    -- Fatura do tenant A apontando para a unidade do tenant B.
    insert into invoices (tenant_id, unit_id, membership_id, description, amount_cents, due_date)
    values ('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-0000000000b1',
            'a0000000-0000-0000-0000-0000000000c4','Cross-tenant', 100, current_date);
    raise exception 'FALHOU — aceitou fatura cruzando tenants';
  exception
    when foreign_key_violation then
      raise notice 'ok — FK composta recusa mistura entre tenants';
  end;
end $$;

do $$ begin raise notice '=== ISOLAMENTO OK ==='; end $$;

rollback;
