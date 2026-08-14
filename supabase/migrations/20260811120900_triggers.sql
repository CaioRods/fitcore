-- =============================================================================
-- 0010 — TRIGGERS AUTOMÁTICOS
--
-- Roda por último e varre o catálogo: qualquer tabela criada daqui em diante
-- com coluna `updated_at` ganha o trigger sozinha na próxima execução deste
-- bloco. Menos uma coisa para lembrar em code review.
-- =============================================================================

do $$
declare
  r record;
begin
  for r in
    select c.relname as table_name
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid
     where n.nspname = 'public'
       and c.relkind = 'r'
       and a.attname = 'updated_at'
       and not a.attisdropped
       and not exists (
         select 1 from pg_trigger t
          where t.tgrelid = c.oid and t.tgname = c.relname || '_set_updated_at'
       )
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function app.set_updated_at()',
      r.table_name || '_set_updated_at', r.table_name);
  end loop;
end
$$;

-- -----------------------------------------------------------------------------
-- Auditoria: dinheiro, acesso e vínculo. As três coisas que geram ligação de
-- cliente às 22h de sexta.
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
  audited text[] := array[
    'memberships', 'plans', 'contracts', 'invoices',
    'credentials', 'devices', 'agents',
    'health_screenings', 'equipment'
  ];
begin
  foreach t in array audited loop
    execute format(
      'create or replace trigger %I after insert or update or delete on public.%I
         for each row execute function app.audit_trigger()',
      t || '_audit', t);
  end loop;
end
$$;

-- -----------------------------------------------------------------------------
-- Grants
--
-- O Supabase concede isso por default privileges; declarar explicitamente
-- garante o mesmo comportamento em Postgres puro (CI) e deixa a superfície
-- visível em code review. Quem filtra linha é a RLS, não o GRANT.
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public
  to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;

-- Os geradores de política só fazem sentido durante a migration.
revoke all on function
  app.apply_unit_rls(text, text, text),
  app.apply_member_scoped_rls(text, text, text),
  app.apply_member_self_read(text)
from public;
