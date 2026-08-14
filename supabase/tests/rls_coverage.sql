-- =============================================================================
-- TESTE DE COBERTURA DE RLS — roda no CI, falha o build
--
-- Exigência da §3.7 do briefing. A falha que este teste pega é a mais barata de
-- cometer e a mais cara de descobrir: alguém adiciona uma tabela nova com
-- tenant_id, esquece o `enable row level security`, e a partir daí qualquer
-- academia lê os dados de qualquer outra via PostgREST.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_coverage.sql
-- =============================================================================

do $$
declare
  v_missing_rls      text[];
  v_missing_policies text[];
  v_insecure_fn      text[];
begin
  -- 1. Toda tabela com tenant_id precisa de RLS habilitada.
  select coalesce(array_agg(c.relname order by c.relname), '{}')
    into v_missing_rls
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind = 'r'
     and not c.relrowsecurity
     and exists (
       select 1 from pg_attribute a
        where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped
     );

  if array_length(v_missing_rls, 1) > 0 then
    raise exception 'RLS desabilitada em tabelas com tenant_id: %',
      array_to_string(v_missing_rls, ', ');
  end if;

  -- 2. RLS habilitada e zero políticas nega tudo silenciosamente — bug tão
  --    ruim quanto o contrário, só que descoberto em produção pelo cliente.
  select coalesce(array_agg(c.relname order by c.relname), '{}')
    into v_missing_policies
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind = 'r'
     and c.relrowsecurity
     and not exists (select 1 from pg_policy p where p.polrelid = c.oid);

  if array_length(v_missing_policies, 1) > 0 then
    raise exception 'RLS habilitada sem nenhuma política (nega tudo): %',
      array_to_string(v_missing_policies, ', ');
  end if;

  -- 3. Toda função SECURITY DEFINER precisa de search_path fixo. Sem isso, um
  --    schema plantado no search_path do chamador sequestra a checagem de
  --    permissão e a RLS inteira vira decoração.
  select coalesce(array_agg(n.nspname || '.' || p.proname order by p.proname), '{}')
    into v_insecure_fn
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public','app')
     and p.prosecdef
     and not exists (
       select 1 from unnest(coalesce(p.proconfig, '{}')) cfg
        where cfg like 'search_path=%'
     );

  if array_length(v_insecure_fn, 1) > 0 then
    raise exception 'Funções SECURITY DEFINER sem search_path fixo: %',
      array_to_string(v_insecure_fn, ', ');
  end if;

  raise notice 'OK: cobertura de RLS validada.';
end
$$;

-- 4. O ledger é append-only de verdade? Verifica o mecanismo, não a intenção.
do $$
begin
  if not exists (
    select 1 from pg_trigger
     where tgrelid = 'public.payment_ledger'::regclass
       and tgname = 'payment_ledger_no_update'
  ) then
    raise exception 'payment_ledger perdeu a proteção de append-only';
  end if;

  raise notice 'OK: payment_ledger append-only.';
end
$$;
