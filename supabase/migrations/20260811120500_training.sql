-- =============================================================================
-- 0006 — EQUIPAMENTOS E TREINO
--
-- Separação que sustenta o app inteiro:
--   workout_programs/days/exercises = o que foi PRESCRITO
--   workout_logs/log_sets           = o que REALMENTE aconteceu
-- A diferença entre os dois é a aderência, e aderência é o dado que o
-- treinador e o score de churn consomem.
-- =============================================================================

create table equipment (
  id                    uuid primary key default gen_random_uuid(),
  tenant_id             uuid not null,
  unit_id               uuid not null,
  name                  text not null,               -- "Leg Press 45°"
  category              text not null check (category in
                          ('machine','free_weight','cardio','functional','accessory')),
  muscle_groups         text[] not null default '{}',
  brand                 text,
  quantity              int not null default 1 check (quantity > 0),
  status                text not null default 'available' check (status in
                          ('available','maintenance','broken','retired')),
  maintenance_note      text,
  maintenance_until     date,
  photo_url             text,
  instruction_video_url text,
  qr_code               text,                        -- colado na máquina
  location_tag          text,                        -- "Sala 2, fila B"
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  deleted_at            timestamptz,

  constraint equipment_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  constraint equipment_id_tenant_key unique (id, tenant_id)
);
create index equipment_unit_status_idx on equipment (unit_id, status) where deleted_at is null;
create unique index equipment_qr_key on equipment (qr_code) where qr_code is not null;
create index equipment_muscle_idx on equipment using gin (muscle_groups);

-- -----------------------------------------------------------------------------
-- exercises — biblioteca. tenant_id null = exercício global da plataforma.
--
-- Não construa os 800 exercícios do zero (§11.1): semeie de uma base aberta
-- (wger, Free Exercise DB) como linhas globais e deixe o tenant customizar.
-- -----------------------------------------------------------------------------
create table exercises (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid references tenants(id) on delete cascade,
  name               text not null,
  equipment_id       uuid,
  equipment_category text,                 -- fallback quando não amarrado a máquina
  primary_muscle     text not null,
  secondary_muscles  text[] not null default '{}',
  difficulty         text check (difficulty in ('beginner','intermediate','advanced')),
  instructions       text,
  video_url          text,
  -- Cruzado com health_screenings.injuries para o alerta da §6.2 item 5.
  contraindications  text[] not null default '{}',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,

  constraint exercises_equipment_fk
    foreign key (equipment_id, tenant_id) references equipment(id, tenant_id) on delete set null,
  -- Exercício global não pode apontar para a máquina de uma academia específica.
  constraint exercises_global_no_equipment_ck
    check (tenant_id is not null or equipment_id is null)
);
create index exercises_tenant_idx on exercises (tenant_id) where deleted_at is null;
create index exercises_muscle_idx on exercises (primary_muscle);
create index exercises_contraindications_idx on exercises using gin (contraindications);

-- -----------------------------------------------------------------------------
-- Prescrição
-- -----------------------------------------------------------------------------
create table workout_programs (
  id                     uuid primary key default gen_random_uuid(),
  tenant_id              uuid not null,
  unit_id                uuid not null,
  membership_id          uuid not null,
  created_by_trainer_id  uuid,
  name                   text not null,              -- "Hipertrofia ABC — Fase 1"
  goal                   text check (goal in
                           ('fat_loss','hypertrophy','strength','endurance',
                            'mobility','rehab','general_health')),
  split_type             text,                       -- 'ABC','full_body','push_pull_legs'
  start_date             date not null,
  end_date               date,
  status                 text not null default 'draft'
                           check (status in ('draft','active','completed','archived')),
  trainer_notes          text,                       -- privado do staff
  member_visible_notes   text,                       -- o aluno lê
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  deleted_at             timestamptz,

  constraint programs_membership_fk
    foreign key (membership_id, unit_id) references memberships(id, unit_id) on delete cascade,
  constraint programs_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  constraint programs_trainer_fk
    foreign key (created_by_trainer_id, unit_id) references memberships(id, unit_id) on delete set null,
  constraint programs_id_tenant_key unique (id, tenant_id),
  constraint programs_period_ck check (end_date is null or end_date >= start_date)
);
create index programs_membership_status_idx on workout_programs (membership_id, status);
create index programs_trainer_idx on workout_programs (created_by_trainer_id);
-- Um programa ativo por aluno de cada vez — evita o app não saber qual mostrar.
create unique index programs_one_active_per_member
  on workout_programs (membership_id) where status = 'active' and deleted_at is null;

comment on column workout_programs.trainer_notes is
  'Nunca exposto ao aluno. As políticas de RLS do member selecionam colunas via view/serviço.';

create table workout_days (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null,
  program_id        uuid not null,
  label             text not null,               -- 'A','B','C'
  name              text,                        -- "Peito e Tríceps"
  weekday           int check (weekday between 1 and 7),  -- null = o aluno escolhe
  order_index       int not null,
  estimated_minutes int,

  constraint workout_days_program_fk
    foreign key (program_id, tenant_id) references workout_programs(id, tenant_id) on delete cascade,
  constraint workout_days_id_tenant_key unique (id, tenant_id),
  constraint workout_days_order_key unique (program_id, order_index)
);
create index workout_days_program_idx on workout_days (program_id, order_index);

create table workout_exercises (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  workout_day_id  uuid not null,
  exercise_id     uuid not null references exercises(id),
  order_index     int not null,
  sets            int not null check (sets > 0),
  reps_target     text not null,                 -- "12", "8-12", "até a falha"
  load_kg         numeric(6,2) check (load_kg is null or load_kg >= 0),
  rest_seconds    int check (rest_seconds is null or rest_seconds >= 0),
  tempo           text,                          -- "3-1-2-0"
  technique       text check (technique in
                    ('straight','drop_set','superset','rest_pause','pyramid','cluster')),
  superset_group  int,                           -- mesmo número = bi-set
  trainer_note    text,

  constraint workout_exercises_day_fk
    foreign key (workout_day_id, tenant_id) references workout_days(id, tenant_id) on delete cascade,
  constraint workout_exercises_id_tenant_key unique (id, tenant_id),
  constraint workout_exercises_order_key unique (workout_day_id, order_index)
);
create index workout_exercises_day_idx on workout_exercises (workout_day_id, order_index);

-- -----------------------------------------------------------------------------
-- Execução
-- -----------------------------------------------------------------------------
create table workout_logs (
  id                     uuid primary key default gen_random_uuid(),
  tenant_id              uuid not null,
  unit_id                uuid not null,
  membership_id          uuid not null,
  workout_day_id         uuid,
  attendance_session_id  uuid,
  performed_at           timestamptz not null default now(),
  completed              boolean not null default false,
  completion_pct         numeric(5,2) check (completion_pct between 0 and 100),
  perceived_effort       int check (perceived_effort between 1 and 10),   -- RPE
  mood                   text,
  notes                  text,
  -- Offline-first (§2.4): o app gera o id no device e reenvia até confirmar.
  client_uuid            uuid,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),

  constraint logs_membership_fk
    foreign key (membership_id, unit_id) references memberships(id, unit_id) on delete cascade,
  constraint logs_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  constraint logs_day_fk
    foreign key (workout_day_id, tenant_id) references workout_days(id, tenant_id) on delete set null,
  constraint logs_session_fk
    foreign key (attendance_session_id, tenant_id) references attendance_sessions(id, tenant_id) on delete set null,
  constraint logs_id_tenant_key unique (id, tenant_id)
);
create index logs_membership_time_idx on workout_logs (membership_id, performed_at desc);
create index logs_unit_time_idx on workout_logs (unit_id, performed_at desc);
-- Deduplicação da fila offline: reenvio não vira treino duplicado.
create unique index logs_client_uuid_key on workout_logs (membership_id, client_uuid)
  where client_uuid is not null;

create table workout_log_sets (
  id                   uuid primary key default gen_random_uuid(),
  tenant_id            uuid not null,
  workout_log_id       uuid not null,
  workout_exercise_id  uuid,
  exercise_id          uuid not null references exercises(id),
  set_number           int not null check (set_number > 0),
  reps_done            int check (reps_done is null or reps_done >= 0),
  load_kg              numeric(6,2) check (load_kg is null or load_kg >= 0),
  skipped              boolean not null default false,
  -- Ouro para o treinador e quase nenhum app coleta (§5.2).
  skip_reason          text check (skip_reason in
                         ('machine_busy','pain','no_time','too_heavy','too_light','other')),
  failed_at_rep        int,

  constraint log_sets_log_fk
    foreign key (workout_log_id, tenant_id) references workout_logs(id, tenant_id) on delete cascade,
  constraint log_sets_exercise_fk
    foreign key (workout_exercise_id, tenant_id) references workout_exercises(id, tenant_id) on delete set null,
  constraint log_sets_order_key unique (workout_log_id, workout_exercise_id, set_number),
  constraint log_sets_skip_ck check (not skipped or skip_reason is not null)
);
create index log_sets_log_idx on workout_log_sets (workout_log_id, set_number);
-- "evolução de carga no supino" — a consulta que mais motiva o aluno (§5.3).
create index log_sets_exercise_idx on workout_log_sets (exercise_id, workout_log_id);

-- Fecha o ciclo: a sessão de permanência aponta para o treino executado.
alter table attendance_sessions
  add constraint attendance_workout_log_fk
  foreign key (workout_log_id, tenant_id) references workout_logs(id, tenant_id) on delete set null;
