-- =============================================================================
-- 0003 — RBAC POR MEMBERSHIP + HELPERS DE RLS
--
-- Permissão nunca é um `if` no código da aplicação. É uma linha em
-- role_permissions. Criar um plano SaaS que libera um módulo = mexer em dados,
-- nunca em código (§2.2).
-- =============================================================================

create table role_permissions (
  role          text not null check (role in
                  ('owner','manager','receptionist','trainer','member')),
  permission    text not null,
  min_plan_tier text not null default 'starter'
                  check (min_plan_tier in ('starter','pro','enterprise')),
  primary key (role, permission)
);

comment on table role_permissions is
  'Matriz papel × permissão. min_plan_tier gateia módulos por tier do SaaS.';

-- -----------------------------------------------------------------------------
-- Seed da matriz da §2.2.
--
-- A distinção que importa: o recepcionista TEM finance.read (precisa ver a
-- fatura do aluno na frente dele para cobrar) mas NÃO tem finance.report — o
-- faturamento consolidado da unidade não é assunto dele.
-- -----------------------------------------------------------------------------
insert into role_permissions (role, permission, min_plan_tier) values
  -- owner: dono do tenant, vê tudo
  ('owner','tenant.write','starter'),
  ('owner','unit.write','starter'),
  ('owner','staff.write','starter'),
  ('owner','member.read','starter'),
  ('owner','member.write','starter'),
  ('owner','member.delete','starter'),
  ('owner','finance.read','starter'),
  ('owner','finance.write','starter'),
  ('owner','finance.report','starter'),
  ('owner','contract.write','starter'),
  ('owner','access.read','starter'),
  ('owner','access.override','starter'),
  ('owner','device.read','starter'),
  ('owner','device.write','starter'),
  ('owner','equipment.read','starter'),
  ('owner','equipment.write','starter'),
  ('owner','workout.read','starter'),
  ('owner','workout.write','starter'),
  ('owner','health.read','starter'),
  ('owner','report.read','starter'),
  ('owner','audit.read','pro'),

  -- manager: tudo operacional na unidade, exceto configurar o tenant
  ('manager','unit.write','starter'),
  ('manager','staff.write','starter'),
  ('manager','member.read','starter'),
  ('manager','member.write','starter'),
  ('manager','member.delete','starter'),
  ('manager','finance.read','starter'),
  ('manager','finance.write','starter'),
  ('manager','finance.report','starter'),
  ('manager','contract.write','starter'),
  ('manager','access.read','starter'),
  ('manager','access.override','starter'),
  ('manager','device.read','starter'),
  ('manager','device.write','starter'),
  ('manager','equipment.read','starter'),
  ('manager','equipment.write','starter'),
  ('manager','workout.read','starter'),
  ('manager','workout.write','starter'),
  ('manager','health.read','starter'),
  ('manager','report.read','starter'),
  ('manager','audit.read','pro'),

  -- receptionist: balcão. Cobra, cadastra, libera — não vê o consolidado.
  ('receptionist','member.read','starter'),
  ('receptionist','member.write','starter'),
  ('receptionist','finance.read','starter'),
  ('receptionist','finance.write','starter'),
  ('receptionist','contract.write','starter'),
  ('receptionist','access.read','starter'),
  ('receptionist','access.override','starter'),
  ('receptionist','device.read','starter'),
  ('receptionist','equipment.read','starter'),

  -- trainer: só os alunos atribuídos a ele (ver app.can_access_membership)
  ('trainer','member.read','starter'),
  ('trainer','access.read','starter'),
  ('trainer','equipment.read','starter'),
  ('trainer','workout.read','starter'),
  ('trainer','workout.write','starter'),
  ('trainer','health.read','starter'),
  ('trainer','health.write','starter'),

  -- member: apenas os próprios dados, via políticas dedicadas de "self".
  ('member','equipment.read','starter'),
  ('member','workout.read','starter');

-- =============================================================================
-- HELPERS DE RLS
--
-- Todos SECURITY DEFINER com `search_path = ''` e nomes totalmente
-- qualificados: sem isso um schema malicioso no search_path do chamador
-- sequestra a função e a checagem de permissão vira teatro.
-- =============================================================================

create or replace function app.current_profile_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p
   where p.auth_user_id = auth.uid() and p.deleted_at is null;
$$;

create or replace function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_admins pa
     where pa.profile_id = app.current_profile_id()
  );
$$;

-- Unidades em que o usuário atual tem vínculo ativo.
create or replace function app.my_unit_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.unit_id from public.memberships m
   where m.profile_id = app.current_profile_id()
     and m.status = 'active' and m.deleted_at is null;
$$;

-- Os próprios vínculos do usuário — base das políticas de "self".
create or replace function app.my_membership_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.memberships m
   where m.profile_id = app.current_profile_id()
     and m.deleted_at is null;
$$;

-- A pergunta central de toda política: "este usuário pode fazer X nesta unidade?"
-- Cruza papel × permissão × tier do plano do tenant.
create or replace function app.has_permission(p_unit uuid, p_perm text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.memberships m
      join public.units u    on u.id = m.unit_id
      join public.tenants t  on t.id = u.tenant_id
      join public.role_permissions rp on rp.role = m.role
     where m.profile_id = app.current_profile_id()
       and m.unit_id = p_unit
       and m.status = 'active'
       and m.deleted_at is null
       and rp.permission = p_perm
       and app.tier_rank(t.plan_tier) >= app.tier_rank(rp.min_plan_tier)
       and t.status <> 'churned'
  ) or app.is_platform_admin();
$$;

-- Acesso a um aluno específico.
--
-- O detalhe que o `has_permission` sozinho não cobre: o treinador tem
-- member.read na unidade, mas só pode enxergar os alunos ATRIBUÍDOS a ele
-- (§2.2). Recepção e gestão veem a unidade toda.
create or replace function app.can_access_membership(p_membership uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.memberships target
     where target.id = p_membership
       and (
         -- é o próprio vínculo do usuário
         target.profile_id = app.current_profile_id()
         or exists (
           select 1
             from public.memberships me
             join public.role_permissions rp on rp.role = me.role
            where me.profile_id = app.current_profile_id()
              and me.unit_id = target.unit_id
              and me.status = 'active'
              and me.deleted_at is null
              and rp.permission = 'member.read'
              and (me.role <> 'trainer' or target.assigned_trainer_id = me.id)
         )
       )
  ) or app.is_platform_admin();
$$;

-- Escrita sobre o aluno: mesma lógica de escopo, permissão diferente.
create or replace function app.can_write_membership(p_membership uuid, p_perm text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.memberships target
      join public.memberships me on me.unit_id = target.unit_id
      join public.role_permissions rp on rp.role = me.role
     where target.id = p_membership
       and me.profile_id = app.current_profile_id()
       and me.status = 'active'
       and me.deleted_at is null
       and rp.permission = p_perm
       and (me.role <> 'trainer' or target.assigned_trainer_id = me.id)
  ) or app.is_platform_admin();
$$;

grant execute on function
  app.current_profile_id(), app.is_platform_admin(), app.my_unit_ids(),
  app.my_membership_ids(), app.has_permission(uuid, text),
  app.can_access_membership(uuid), app.can_write_membership(uuid, text),
  app.tier_rank(text)
to authenticated;

-- role_permissions é leitura pública para usuários autenticados: a UI precisa
-- saber quais botões renderizar. Não há segredo aqui — a matriz é a política.
alter table role_permissions enable row level security;
create policy role_permissions_read on role_permissions
  for select to authenticated using (true);
