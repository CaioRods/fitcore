-- =============================================================================
-- 0012 — INGESTÃO DE EVENTOS DO AGENTE
--
-- O outro lado do agente da catraca. Ele decide o acesso na academia e envia a
-- fila; aqui os eventos viram histórico, permanência e pontuação.
--
-- Por que a lógica mora no banco e não na Edge Function:
--
--   • Idempotência. A fila é at-least-once por desenho — o mesmo evento CHEGA
--     duas vezes, e é normal. A garantia de não duplicar precisa estar onde
--     existe o índice único, não na aplicação que pode ter duas instâncias.
--   • Atomicidade. Um giro escreve em três tabelas (evento, permanência,
--     pontos). Metade escrita é pior que nada: gera lotação errada e ranking
--     injusto, e ninguém descobre a causa depois.
--   • Testabilidade. Isto roda no psql do CI, sem subir Deno.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Ingestão de um giro
-- -----------------------------------------------------------------------------
create or replace function app.ingest_access_event(
  p_event_uuid      uuid,
  p_tenant_id       uuid,
  p_unit_id         uuid,
  p_device_id       uuid,
  p_membership_id   uuid,
  p_direction       text,
  p_result          text,
  p_occurred_at     timestamptz,
  p_decided_offline boolean default false,
  p_raw             jsonb default null
)
returns table (
  inserted     boolean,
  session_id   uuid,
  points       int,
  nth_of_day   int
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
  v_nth        int := 0;
  v_points     int := 0;
  v_inserted   boolean;
begin
  -- Deduplicação. O `on conflict do nothing` é a única defesa que sobrevive a
  -- duas instâncias da Edge Function processando o mesmo lote em paralelo.
  insert into public.access_events (
    event_uuid, tenant_id, unit_id, device_id, membership_id,
    direction, result, occurred_at, decided_offline, raw_payload
  )
  values (
    p_event_uuid, p_tenant_id, p_unit_id, p_device_id, p_membership_id,
    p_direction, p_result, p_occurred_at, p_decided_offline, p_raw
  )
  on conflict (event_uuid) do nothing;

  get diagnostics v_inserted = row_count;
  v_inserted := v_inserted::int > 0;

  -- Reenvio: devolve o que já existe, sem tocar em permanência nem pontos.
  -- Dobrar a pontuação de quem tem internet ruim seria injusto de um jeito
  -- impossível de explicar.
  if not v_inserted then
    select a.id into v_session_id
      from public.attendance_sessions a
     where a.membership_id = p_membership_id
       and a.checked_out_at is null;
    return query select false, v_session_id, 0, 0;
    return;
  end if;

  -- Só entrada liberada abre permanência. Negada é histórico e nada mais.
  if p_result = 'granted' and p_direction = 'in' and p_membership_id is not null then
    -- Já está dentro? Acontece quando o giro de saída se perdeu. Reaproveitar
    -- a sessão aberta é melhor que abrir a segunda: duas sessões abertas para
    -- a mesma pessoa quebram o contador de lotação.
    select a.id into v_session_id
      from public.attendance_sessions a
     where a.membership_id = p_membership_id
       and a.checked_out_at is null;

    if v_session_id is null then
      insert into public.attendance_sessions
        (tenant_id, unit_id, membership_id, checked_in_at)
      values (p_tenant_id, p_unit_id, p_membership_id, p_occurred_at)
      returning id into v_session_id;

      -- Ordem do check-in NO DIA da unidade, não em UTC: quem entra às 22h de
      -- Brasília já é o dia seguinte em UTC, e o primeiro treino da noite
      -- contaria como segundo.
      select count(*) + 1 into v_nth
        from public.checkin_points cp
       where cp.membership_id = p_membership_id
         and (cp.awarded_at at time zone app.unit_timezone(p_unit_id))::date
           = (p_occurred_at at time zone app.unit_timezone(p_unit_id))::date;

      v_points := case when v_nth = 1 then 10 else 5 end;

      insert into public.checkin_points
        (tenant_id, unit_id, membership_id, attendance_session_id, nth_of_day, points, awarded_at)
      values
        (p_tenant_id, p_unit_id, p_membership_id, v_session_id, v_nth, v_points, p_occurred_at);
    end if;
  end if;

  -- Saída fecha a permanência aberta. Nunca é barrada e nunca pontua.
  if p_direction = 'out' and p_membership_id is not null then
    update public.attendance_sessions a
       set checked_out_at = p_occurred_at
     where a.membership_id = p_membership_id
       and a.checked_out_at is null
    returning a.id into v_session_id;
  end if;

  return query select true, v_session_id, v_points, v_nth;
end;
$$;

-- Timezone da unidade, herdado do tenant. Cache barato: a função é STABLE e o
-- planejador chama uma vez por statement.
create or replace function app.unit_timezone(p_unit_id uuid)
returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(t.timezone, 'America/Sao_Paulo')
    from public.units u
    join public.tenants t on t.id = u.tenant_id
   where u.id = p_unit_id;
$$;

-- -----------------------------------------------------------------------------
-- Delta de autorizados
--
-- O que o agente baixa a cada 30 segundos. Devolve só o que mudou desde a marca
-- d'água — numa academia de 4.000 alunos, mandar a lista inteira satura o link
-- da recepção.
-- -----------------------------------------------------------------------------
create or replace function app.agent_sync_delta(p_unit_id uuid, p_since timestamptz)
returns table (
  membership_id             uuid,
  external_ref              text,
  full_name                 text,
  status                    text,
  valid_until               date,
  has_active_credential     boolean,
  block_after_days_overdue  int,
  days_overdue              int,
  updated_at                timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    m.id,
    coalesce(cr.external_ref, m.member_code, m.id::text),
    p.full_name,
    m.status,
    -- A catraca lê a data final do contrato ATIVO, não a da matrícula.
    coalesce(
      (select max(ct.end_date) from public.contracts ct
        where ct.membership_id = m.id and ct.status = 'active'),
      current_date - 1
    ),
    exists (
      select 1 from public.credentials c2
       where c2.membership_id = m.id and c2.active
    ),
    -- Régua de bloqueio da unidade; null significa "nunca barra por dívida".
    (u.settings ->> 'block_after_days_overdue')::int,
    coalesce(
      (select max(current_date - i.due_date)::int
         from public.invoices i
        where i.membership_id = m.id
          and i.status in ('open', 'overdue')
          and i.due_date < current_date),
      0
    ),
    greatest(m.updated_at, coalesce(cr.updated_at, m.updated_at))
  from public.memberships m
    join public.units u on u.id = m.unit_id
    join public.profiles p on p.id = m.profile_id
    left join lateral (
      select c.external_ref, c.updated_at
        from public.credentials c
       where c.membership_id = m.id and c.active
       order by c.enrolled_at desc
       limit 1
    ) cr on true
  where m.unit_id = p_unit_id
    and m.role = 'member'
    and m.deleted_at is null
    -- Sem marca d'água, é a carga inicial: manda tudo.
    and (p_since is null or greatest(m.updated_at, coalesce(cr.updated_at, m.updated_at)) > p_since);
$$;

-- -----------------------------------------------------------------------------
-- Autenticação do agente
--
-- Token rotacionado, comparado por hash. O agente vive num mini-PC sem senha na
-- recepção; qualquer pessoa com um pendrive copia o binário, e por isso não
-- pode haver chave estática dentro dele (§2.3).
-- -----------------------------------------------------------------------------
create or replace function app.authenticate_agent(p_token_hash text)
returns table (agent_id uuid, tenant_id uuid, unit_id uuid)
language sql
security definer
set search_path = ''
as $$
  select a.id, a.tenant_id, a.unit_id
    from public.agents a
   where a.token_hash = p_token_hash
     and a.deleted_at is null;
$$;

-- Heartbeat: marca o agente vivo e reporta o estado dos equipamentos.
create or replace function app.agent_heartbeat(
  p_agent_id uuid,
  p_version  text,
  p_devices  jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.agents
     set last_seen_at = now(), status = 'online', version = p_version
   where id = p_agent_id;

  -- O painel mostra catraca offline em vermelho e dispara alerta. Sem esta
  -- atualização, um equipamento morto continuaria verde até alguém reclamar.
  update public.devices d
     set status = case when (dev ->> 'online')::boolean then 'online' else 'offline' end,
         last_heartbeat_at = now()
    from jsonb_array_elements(p_devices) dev
   where d.id = (dev ->> 'id')::uuid;
end;
$$;

grant execute on function
  app.ingest_access_event(uuid, uuid, uuid, uuid, uuid, text, text, timestamptz, boolean, jsonb),
  app.agent_sync_delta(uuid, timestamptz),
  app.authenticate_agent(text),
  app.agent_heartbeat(uuid, text, jsonb),
  app.unit_timezone(uuid)
to service_role;
