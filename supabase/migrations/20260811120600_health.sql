-- =============================================================================
-- 0007 — SAÚDE E COMPOSIÇÃO CORPORAL
--
-- §7 do briefing é obrigatória, e a parte que mais importa dela não é copy: são
-- os guardrails. Regra de negócio de saúde implementada só na UI é regra que
-- some no primeiro cliente de API, no primeiro app desatualizado, no primeiro
-- script de importação. Os guardrails da §7.3 estão no banco, como trigger.
-- =============================================================================

create table body_measurements (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null,
  unit_id            uuid not null,
  membership_id      uuid not null,
  measured_at        timestamptz not null default now(),
  source             text not null check (source in
                       ('self_reported','trainer','bioimpedance','smart_scale','health_app')),
  weight_kg          numeric(5,2) check (weight_kg is null or weight_kg between 20 and 400),
  height_cm          numeric(5,2) check (height_cm is null or height_cm between 80 and 260),
  body_fat_pct       numeric(4,2) check (body_fat_pct is null or body_fat_pct between 1 and 75),
  muscle_mass_kg     numeric(5,2),
  visceral_fat_level int,
  waist_cm           numeric(5,2),
  hip_cm             numeric(5,2),
  chest_cm           numeric(5,2),
  arm_r_cm           numeric(5,2),
  thigh_r_cm         numeric(5,2),
  resting_hr         int check (resting_hr is null or resting_hr between 25 and 220),
  blood_pressure_sys int,
  blood_pressure_dia int,
  -- Bucket privado, URL assinada de curta duração (§9). Nunca público.
  photo_urls         text[] not null default '{}',
  notes              text,
  recorded_by        uuid references profiles(id),
  created_at         timestamptz not null default now(),

  constraint measurements_membership_fk
    foreign key (membership_id, unit_id) references memberships(id, unit_id) on delete cascade,
  constraint measurements_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade
);
create index measurements_membership_time_idx
  on body_measurements (membership_id, measured_at desc);

-- -----------------------------------------------------------------------------
-- health_screenings — PAR-Q+
-- -----------------------------------------------------------------------------
create table health_screenings (
  id                         uuid primary key default gen_random_uuid(),
  tenant_id                  uuid not null,
  unit_id                    uuid not null,
  membership_id              uuid not null,
  completed_at               timestamptz not null default now(),
  answers                    jsonb not null,
  risk_level                 text not null check (risk_level in ('low','moderate','high')),
  medical_clearance_required boolean not null default false,
  medical_clearance_url      text,
  medical_clearance_at       date,
  conditions                 text[] not null default '{}',
  medications                text[] not null default '{}',
  -- [{"region":"ombro_direito","since":"2024-03","restriction":"sem_supra"}]
  injuries                   jsonb not null default '[]',
  -- Desativa metas de perda de peso e exige acompanhamento obstétrico (§7.3).
  pregnant                   boolean not null default false,
  expires_at                 date,                    -- revalidar anualmente
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),

  constraint screenings_membership_fk
    foreign key (membership_id, unit_id) references memberships(id, unit_id) on delete cascade,
  constraint screenings_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade
);
create index screenings_membership_idx on health_screenings (membership_id, completed_at desc);

create table health_goals (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  unit_id         uuid not null,
  membership_id   uuid not null,
  goal_type       text not null check (goal_type in
                    ('weight_loss','weight_gain','body_fat','waist','strength',
                     'attendance_frequency','endurance','custom')),
  target_value    numeric,
  target_date     date,
  baseline_value  numeric,
  status          text not null default 'active'
                    check (status in ('active','achieved','abandoned','blocked')),
  -- Preenchido pelo guardrail quando a meta é recusada. A UI mostra o porquê
  -- em vez de um erro genérico.
  blocked_reason  text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint goals_membership_fk
    foreign key (membership_id, unit_id) references memberships(id, unit_id) on delete cascade,
  constraint goals_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade
);
create index goals_membership_idx on health_goals (membership_id, status);

-- =============================================================================
-- GUARDRAILS (§7.3) — no banco, não na tela
-- =============================================================================

-- IMC como função, para que painel, app e relatórios usem exatamente a mesma
-- conta. Sempre exibido com contexto: é medida populacional, classifica atleta
-- musculoso como obeso e não distingue gordura visceral de subcutânea (§7.1).
create or replace function app.bmi(p_weight_kg numeric, p_height_cm numeric)
returns numeric
language sql immutable as $$
  select case
    when p_weight_kg is null or p_height_cm is null or p_height_cm <= 0 then null
    else round(p_weight_kg / ((p_height_cm / 100.0) ^ 2), 2)
  end;
$$;

create or replace function app.enforce_health_goal_guardrails() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_age          int;
  v_pregnant     boolean;
  v_height_cm    numeric;
  v_weight_kg    numeric;
  v_target_bmi   numeric;
  v_weekly_pct   numeric;
begin
  if new.goal_type <> 'weight_loss' then
    return new;
  end if;

  select date_part('year', age(p.birth_date))::int
    into v_age
    from public.memberships m
    join public.profiles p on p.id = m.profile_id
   where m.id = new.membership_id;

  -- Menor de 18: sem meta de perda de peso, ponto (§7.3).
  if v_age is not null and v_age < 18 then
    new.status := 'blocked';
    new.blocked_reason := 'minor_no_weight_goal';
    return new;
  end if;

  select hs.pregnant into v_pregnant
    from public.health_screenings hs
   where hs.membership_id = new.membership_id
   order by hs.completed_at desc
   limit 1;

  if coalesce(v_pregnant, false) then
    new.status := 'blocked';
    new.blocked_reason := 'pregnancy_obstetric_followup';
    return new;
  end if;

  select bm.height_cm, bm.weight_kg
    into v_height_cm, v_weight_kg
    from public.body_measurements bm
   where bm.membership_id = new.membership_id
     and bm.height_cm is not null
   order by bm.measured_at desc
   limit 1;

  -- Meta que leva a IMC < 18,5 é bloqueada, não avisada.
  v_target_bmi := app.bmi(new.target_value, v_height_cm);
  if v_target_bmi is not null and v_target_bmi < 18.5 then
    new.status := 'blocked';
    new.blocked_reason := 'target_below_healthy_bmi';
    return new;
  end if;

  -- Ritmo acima de 1% do peso corporal por semana: a meta passa, mas marcada,
  -- para a UI comunicar que é agressiva e sugerir um prazo sustentável.
  if new.target_date is not null and v_weight_kg is not null
     and new.target_value is not null and new.target_date > current_date then
    v_weekly_pct := ((v_weight_kg - new.target_value) / nullif(v_weight_kg, 0) * 100.0)
                    / greatest((new.target_date - current_date) / 7.0, 1);
    if v_weekly_pct > 1.0 then
      new.blocked_reason := 'aggressive_rate_warning';
    end if;
  end if;

  return new;
end;
$$;

create trigger health_goals_guardrails
  before insert or update on health_goals
  for each row execute function app.enforce_health_goal_guardrails();

-- Menor de 18 não tem composição corporal nem foto de progresso registradas.
create or replace function app.enforce_minor_measurement_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_age int;
begin
  select date_part('year', age(p.birth_date))::int
    into v_age
    from public.memberships m
    join public.profiles p on p.id = m.profile_id
   where m.id = new.membership_id;

  if v_age is not null and v_age < 18 then
    new.body_fat_pct       := null;
    new.muscle_mass_kg     := null;
    new.visceral_fat_level := null;
    new.photo_urls         := '{}';
  end if;

  return new;
end;
$$;

create trigger body_measurements_minor_limits
  before insert or update on body_measurements
  for each row execute function app.enforce_minor_measurement_limits();

grant execute on function app.bmi(numeric, numeric) to authenticated;
