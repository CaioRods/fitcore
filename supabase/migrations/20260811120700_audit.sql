-- =============================================================================
-- 0008 — AUDITORIA
--
-- Toda ação destrutiva ou financeira é gravada por TRIGGER DE BANCO. A camada
-- de aplicação não é confiável para isso: ela tem bug, tem caminho novo, tem
-- script de manutenção rodando por fora. O banco vê tudo.
-- =============================================================================

create table audit_log (
  id              bigserial primary key,
  tenant_id       uuid,
  actor_id        uuid references profiles(id),
  -- Impersonation de suporte (§2.2): sempre rastreada, sem exceção.
  impersonated_by uuid references profiles(id),
  action          text not null,            -- 'invoice.cancel','member.delete'
  entity_type     text not null,
  entity_id       uuid,
  before          jsonb,
  after           jsonb,
  ip              inet,
  user_agent      text,
  occurred_at     timestamptz not null default now()
);
create index audit_tenant_time_idx on audit_log (tenant_id, occurred_at desc);
create index audit_entity_idx on audit_log (entity_type, entity_id);
create index audit_actor_idx on audit_log (actor_id, occurred_at desc);

-- O log de auditoria também é append-only.
create trigger audit_log_no_update
  before update or delete on audit_log
  for each row execute function app.ledger_is_append_only();

-- -----------------------------------------------------------------------------
-- Trigger genérico. Aplicado por nome de tabela na migration 0010.
-- -----------------------------------------------------------------------------
create or replace function app.audit_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row       jsonb;
  v_tenant    uuid;
  v_entity    uuid;
  v_action    text;
  v_before    jsonb;
  v_after     jsonb;
  v_imperson  uuid;
  -- TG_OP é read-only em plpgsql; o rótulo da ação mora numa variável nossa.
  v_op        text := tg_op;
begin
  if tg_op = 'DELETE' then
    v_before := to_jsonb(old); v_after := null; v_row := to_jsonb(old);
  elsif tg_op = 'UPDATE' then
    v_before := to_jsonb(old); v_after := to_jsonb(new); v_row := to_jsonb(new);
    -- Soft delete é semanticamente um delete, e é assim que precisa aparecer
    -- para quem lê a auditoria depois.
    if v_before ? 'deleted_at'
       and v_before->>'deleted_at' is null
       and v_after->>'deleted_at' is not null then
      v_op := 'SOFT_DELETE';
    end if;
  else
    v_before := null; v_after := to_jsonb(new); v_row := to_jsonb(new);
  end if;

  v_tenant := nullif(v_row->>'tenant_id','')::uuid;
  v_entity := nullif(v_row->>'id','')::uuid;
  v_action := tg_table_name || '.' || lower(v_op);

  -- Definido pela Edge Function quando um platform_admin está impersonando.
  v_imperson := nullif(current_setting('app.impersonated_by', true), '')::uuid;

  insert into public.audit_log (
    tenant_id, actor_id, impersonated_by, action, entity_type, entity_id,
    before, after, ip, user_agent
  ) values (
    v_tenant,
    app.current_profile_id(),
    v_imperson,
    v_action,
    tg_table_name,
    v_entity,
    v_before,
    v_after,
    nullif(current_setting('request.headers', true)::jsonb->>'x-forwarded-for','')::inet,
    current_setting('request.headers', true)::jsonb->>'user-agent'
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
exception
  -- Auditoria nunca pode derrubar a operação de negócio. Se o header vier
  -- malformado, registramos o essencial e seguimos.
  when others then
    insert into public.audit_log (tenant_id, actor_id, action, entity_type, entity_id, before, after)
    values (v_tenant, app.current_profile_id(), v_action, tg_table_name, v_entity, v_before, v_after);
    if tg_op = 'DELETE' then return old; end if;
    return new;
end;
$$;

alter table audit_log enable row level security;

-- Auditoria é leitura de gestão, e só nos planos que a incluem (min_plan_tier).
create policy audit_log_read on audit_log
  for select to authenticated
  using (
    app.is_platform_admin()
    or exists (
      select 1 from units u
       where u.tenant_id = audit_log.tenant_id
         and app.has_permission(u.id, 'audit.read')
    )
  );
