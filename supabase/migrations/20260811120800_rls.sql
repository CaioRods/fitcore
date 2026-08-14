-- =============================================================================
-- 0009 — ROW LEVEL SECURITY
--
-- Duas famílias de política, aplicadas por geradores para que a revisão seja
-- sobre a REGRA e não sobre 300 linhas repetidas:
--
--   unit-scoped     → "tenho a permissão X nesta unidade?"
--   member-scoped   → "tenho a permissão X nesta unidade E posso ver ESTE
--                      aluno?" (o treinador só enxerga os atribuídos a ele)
--
-- Sobre elas, políticas explícitas de "self" para o aluno. O aluno não tem
-- finance.read; ele lê a própria fatura por ser dono dela.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Geradores
-- -----------------------------------------------------------------------------
create or replace function app.apply_unit_rls(
  p_table text, p_read_perm text, p_write_perm text
) returns void language plpgsql as $gen$
begin
  execute format('alter table public.%I enable row level security', p_table);

  execute format(
    'create policy %I on public.%I for select to authenticated using (app.has_permission(unit_id, %L))',
    p_table || '_staff_select', p_table, p_read_perm);

  execute format(
    'create policy %I on public.%I for insert to authenticated with check (app.has_permission(unit_id, %L))',
    p_table || '_staff_insert', p_table, p_write_perm);

  execute format(
    'create policy %I on public.%I for update to authenticated using (app.has_permission(unit_id, %L)) with check (app.has_permission(unit_id, %L))',
    p_table || '_staff_update', p_table, p_write_perm, p_write_perm);

  execute format(
    'create policy %I on public.%I for delete to authenticated using (app.has_permission(unit_id, %L))',
    p_table || '_staff_delete', p_table, p_write_perm);
end;
$gen$;

create or replace function app.apply_member_scoped_rls(
  p_table text, p_read_perm text, p_write_perm text
) returns void language plpgsql as $gen$
begin
  execute format('alter table public.%I enable row level security', p_table);

  execute format(
    'create policy %I on public.%I for select to authenticated using (app.has_permission(unit_id, %L) and app.can_access_membership(membership_id))',
    p_table || '_staff_select', p_table, p_read_perm);

  execute format(
    'create policy %I on public.%I for insert to authenticated with check (app.can_write_membership(membership_id, %L))',
    p_table || '_staff_insert', p_table, p_write_perm);

  execute format(
    'create policy %I on public.%I for update to authenticated using (app.can_write_membership(membership_id, %L)) with check (app.can_write_membership(membership_id, %L))',
    p_table || '_staff_update', p_table, p_write_perm, p_write_perm);

  execute format(
    'create policy %I on public.%I for delete to authenticated using (app.can_write_membership(membership_id, %L))',
    p_table || '_staff_delete', p_table, p_write_perm);
end;
$gen$;

-- Leitura do próprio dado, para tabelas que têm membership_id.
create or replace function app.apply_member_self_read(p_table text)
returns void language plpgsql as $gen$
begin
  execute format(
    'create policy %I on public.%I for select to authenticated using (membership_id in (select app.my_membership_ids()))',
    p_table || '_self_select', p_table);
end;
$gen$;

-- =============================================================================
-- Núcleo
-- =============================================================================

alter table tenants enable row level security;
create policy tenants_read on tenants for select to authenticated
  using (
    app.is_platform_admin()
    or exists (select 1 from units u where u.tenant_id = tenants.id
                 and u.id in (select app.my_unit_ids()))
  );
create policy tenants_write on tenants for update to authenticated
  using (exists (select 1 from units u where u.tenant_id = tenants.id
                   and app.has_permission(u.id, 'tenant.write')))
  with check (exists (select 1 from units u where u.tenant_id = tenants.id
                        and app.has_permission(u.id, 'tenant.write')));

alter table units enable row level security;
-- Todo mundo com vínculo enxerga a unidade: o aluno precisa do horário de
-- funcionamento e da lotação máxima.
create policy units_read on units for select to authenticated
  using (id in (select app.my_unit_ids()) or app.is_platform_admin());
create policy units_insert on units for insert to authenticated
  with check (app.is_platform_admin()
              or exists (select 1 from units u2 where u2.tenant_id = units.tenant_id
                           and app.has_permission(u2.id, 'unit.write')));
create policy units_update on units for update to authenticated
  using (app.has_permission(id, 'unit.write'))
  with check (app.has_permission(id, 'unit.write'));

alter table profiles enable row level security;
-- Uma pessoa lê o próprio profile; o staff lê o de quem tem vínculo na sua
-- unidade (respeitando o recorte do treinador).
create policy profiles_read on profiles for select to authenticated
  using (
    auth_user_id = auth.uid()
    or exists (select 1 from memberships m
                where m.profile_id = profiles.id
                  and app.can_access_membership(m.id))
  );
create policy profiles_update_self on profiles for update to authenticated
  using (auth_user_id = auth.uid()) with check (auth_user_id = auth.uid());
create policy profiles_update_staff on profiles for update to authenticated
  using (exists (select 1 from memberships m
                  where m.profile_id = profiles.id
                    and app.can_write_membership(m.id, 'member.write')))
  with check (exists (select 1 from memberships m
                       where m.profile_id = profiles.id
                         and app.can_write_membership(m.id, 'member.write')));

alter table platform_admins enable row level security;
create policy platform_admins_read on platform_admins for select to authenticated
  using (app.is_platform_admin());

alter table memberships enable row level security;
create policy memberships_read on memberships for select to authenticated
  using (app.can_access_membership(id));
-- Criar um aluno exige member.write; criar um colega de equipe exige
-- staff.write. A recepcionista cadastra alunos, não promove gerentes.
create policy memberships_insert on memberships for insert to authenticated
  with check (app.has_permission(
    memberships.unit_id,
    case when memberships.role = 'member' then 'member.write' else 'staff.write' end));
create policy memberships_update on memberships for update to authenticated
  using (app.has_permission(
    memberships.unit_id,
    case when memberships.role = 'member' then 'member.write' else 'staff.write' end))
  with check (app.has_permission(
    memberships.unit_id,
    case when memberships.role = 'member' then 'member.write' else 'staff.write' end));
create policy memberships_delete on memberships for delete to authenticated
  using (app.has_permission(unit_id, 'member.delete'));

-- =============================================================================
-- Financeiro
-- =============================================================================

alter table plans enable row level security;
-- plans.unit_id é nulo quando o plano vale para a rede toda, então a política
-- resolve por tenant e não por unidade.
create policy plans_read on plans for select to authenticated
  using (
    exists (
      select 1 from units u
       where u.tenant_id = plans.tenant_id
         and u.id in (select app.my_unit_ids())
         and (plans.unit_id is null or plans.unit_id = u.id)
    )
  );
create policy plans_write on plans for all to authenticated
  using (exists (select 1 from units u where u.tenant_id = plans.tenant_id
                   and app.has_permission(u.id, 'contract.write')))
  with check (exists (select 1 from units u where u.tenant_id = plans.tenant_id
                        and app.has_permission(u.id, 'contract.write')));

select app.apply_member_scoped_rls('contracts', 'finance.read', 'contract.write');
select app.apply_member_self_read('contracts');

select app.apply_member_scoped_rls('invoices', 'finance.read', 'finance.write');
select app.apply_member_self_read('invoices');

-- Ledger: leitura para quem tem finance.read. Escrita SÓ via service role
-- (Edge Functions) — nenhuma política de insert por design.
alter table payment_ledger enable row level security;
create policy payment_ledger_staff_select on payment_ledger for select to authenticated
  using (app.has_permission(unit_id, 'finance.read'));
create policy payment_ledger_self_select on payment_ledger for select to authenticated
  using (membership_id in (select app.my_membership_ids()));

-- Competência é relatório consolidado: fora do alcance da recepção.
select app.apply_unit_rls('revenue_recognitions', 'finance.report', 'finance.report');

-- =============================================================================
-- Controle de acesso
-- =============================================================================

select app.apply_unit_rls('agents', 'device.read', 'device.write');
select app.apply_unit_rls('devices', 'device.read', 'device.write');

select app.apply_member_scoped_rls('credentials', 'member.read', 'member.write');
-- O aluno vê QUE tem uma credencial (para gerenciar consentimento), nunca o
-- template. A coluna template_encrypted é filtrada na camada de serviço.
select app.apply_member_self_read('credentials');

alter table access_events enable row level security;
create policy access_events_staff_select on access_events for select to authenticated
  using (app.has_permission(unit_id, 'access.read'));
create policy access_events_self_select on access_events for select to authenticated
  using (membership_id in (select app.my_membership_ids()));
create policy access_events_override on access_events for insert to authenticated
  with check (app.has_permission(unit_id, 'access.override'));

select app.apply_unit_rls('attendance_sessions', 'access.read', 'access.override');
select app.apply_member_self_read('attendance_sessions');

-- =============================================================================
-- Equipamentos e treino
-- =============================================================================

select app.apply_unit_rls('equipment', 'equipment.read', 'equipment.write');
-- O aluno precisa ver a máquina: foto, localização e status de manutenção
-- aparecem na tela de treino.
create policy equipment_member_read on equipment for select to authenticated
  using (unit_id in (select app.my_unit_ids()));

alter table exercises enable row level security;
create policy exercises_read on exercises for select to authenticated
  using (
    tenant_id is null                                    -- biblioteca global
    or exists (select 1 from units u where u.tenant_id = exercises.tenant_id
                 and u.id in (select app.my_unit_ids()))
  );
create policy exercises_write on exercises for all to authenticated
  using (tenant_id is not null and exists (
           select 1 from units u where u.tenant_id = exercises.tenant_id
             and app.has_permission(u.id, 'workout.write')))
  with check (tenant_id is not null and exists (
           select 1 from units u where u.tenant_id = exercises.tenant_id
             and app.has_permission(u.id, 'workout.write')));

select app.apply_member_scoped_rls('workout_programs', 'workout.read', 'workout.write');
select app.apply_member_self_read('workout_programs');

-- days e exercises herdam a política do programa.
alter table workout_days enable row level security;
create policy workout_days_read on workout_days for select to authenticated
  using (exists (select 1 from workout_programs p where p.id = workout_days.program_id));
create policy workout_days_write on workout_days for all to authenticated
  using (exists (select 1 from workout_programs p where p.id = workout_days.program_id
                   and app.can_write_membership(p.membership_id, 'workout.write')))
  with check (exists (select 1 from workout_programs p where p.id = workout_days.program_id
                        and app.can_write_membership(p.membership_id, 'workout.write')));

alter table workout_exercises enable row level security;
create policy workout_exercises_read on workout_exercises for select to authenticated
  using (exists (select 1 from workout_days d where d.id = workout_exercises.workout_day_id));
create policy workout_exercises_write on workout_exercises for all to authenticated
  using (exists (select 1 from workout_days d
                   join workout_programs p on p.id = d.program_id
                  where d.id = workout_exercises.workout_day_id
                    and app.can_write_membership(p.membership_id, 'workout.write')))
  with check (exists (select 1 from workout_days d
                        join workout_programs p on p.id = d.program_id
                       where d.id = workout_exercises.workout_day_id
                         and app.can_write_membership(p.membership_id, 'workout.write')));

select app.apply_member_scoped_rls('workout_logs', 'workout.read', 'workout.write');
select app.apply_member_self_read('workout_logs');
-- O log de treino é do aluno: ele registra e corrige a própria execução.
create policy workout_logs_self_insert on workout_logs for insert to authenticated
  with check (membership_id in (select app.my_membership_ids()));
create policy workout_logs_self_update on workout_logs for update to authenticated
  using (membership_id in (select app.my_membership_ids()))
  with check (membership_id in (select app.my_membership_ids()));

alter table workout_log_sets enable row level security;
create policy workout_log_sets_read on workout_log_sets for select to authenticated
  using (exists (select 1 from workout_logs l where l.id = workout_log_sets.workout_log_id));
create policy workout_log_sets_write on workout_log_sets for all to authenticated
  using (exists (select 1 from workout_logs l where l.id = workout_log_sets.workout_log_id
                   and (l.membership_id in (select app.my_membership_ids())
                        or app.can_write_membership(l.membership_id, 'workout.write'))))
  with check (exists (select 1 from workout_logs l where l.id = workout_log_sets.workout_log_id
                        and (l.membership_id in (select app.my_membership_ids())
                             or app.can_write_membership(l.membership_id, 'workout.write'))));

-- =============================================================================
-- Saúde — o dado mais sensível do sistema depois da biometria
-- =============================================================================

select app.apply_member_scoped_rls('body_measurements', 'health.read', 'health.write');
select app.apply_member_self_read('body_measurements');
create policy body_measurements_self_insert on body_measurements for insert to authenticated
  with check (membership_id in (select app.my_membership_ids()));

select app.apply_member_scoped_rls('health_screenings', 'health.read', 'health.write');
select app.apply_member_self_read('health_screenings');
create policy health_screenings_self_insert on health_screenings for insert to authenticated
  with check (membership_id in (select app.my_membership_ids()));

select app.apply_member_scoped_rls('health_goals', 'health.read', 'health.write');
select app.apply_member_self_read('health_goals');
create policy health_goals_self_write on health_goals for all to authenticated
  using (membership_id in (select app.my_membership_ids()))
  with check (membership_id in (select app.my_membership_ids()));
