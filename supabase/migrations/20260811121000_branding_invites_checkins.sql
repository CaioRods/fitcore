-- =============================================================================
-- 0011 — MARCA POR ACADEMIA, CONVITES DE ACESSO E SCORE
--
-- Três conceitos que o app introduziu e que precisam existir no banco com as
-- mesmas garantias do resto: isolamento por tenant, RLS e auditoria.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Marca (§8.5 — o tier de marca branca, entregue desde o começo)
--
-- Fica em colunas próprias e não em `settings jsonb` porque isto é consultado
-- em toda abertura de app: o aluno precisa da marca antes de qualquer outra
-- coisa, e jsonb não indexa nem valida o que aqui é um domínio fechado.
-- -----------------------------------------------------------------------------
alter table tenants
  add column brand_logo text not null default '💪',
  add column brand_logo_url text,
  add column brand_palette text not null default 'lime'
    check (brand_palette in ('lime','amber','ice','crimson','violet','mint'));

comment on column tenants.brand_palette is
  'Paleta do app. Todas são sobre fundo escuro: academia é escura e neon sobre '
  'claro fica ilegível. A liberdade é na cor de marca, não no contraste.';

-- -----------------------------------------------------------------------------
-- Perfil do aluno — o que a própria pessoa edita
-- -----------------------------------------------------------------------------
alter table profiles
  add column bio text,
  -- Pode ser anterior à matrícula: o tempo de treino é da pessoa, não do
  -- vínculo com esta academia.
  add column training_since date,
  -- Ranking é opt-in (§8.2). Ninguém entra numa competição sem escolher.
  add column ranking_opt_in boolean not null default false;

-- -----------------------------------------------------------------------------
-- Convites de acesso
--
-- O aluno não cria conta: o vínculo já existe, criado pela academia. O convite
-- é o que ele reivindica — por QR, por código digitado ou por login e senha.
-- -----------------------------------------------------------------------------
create table member_invites (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  unit_id       uuid not null,
  membership_id uuid not null,
  -- Curto, legível em voz alta, sem caracteres ambíguos (0/O, 1/I).
  code          text not null,
  login         citext,
  -- Nunca a senha em claro. O hash é gerado pela Edge Function no cadastro.
  password_hash text,
  expires_at    timestamptz,
  used_at       timestamptz,
  created_by    uuid references profiles(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint invites_membership_fk
    foreign key (membership_id, unit_id) references memberships(id, unit_id) on delete cascade,
  constraint invites_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade
);

-- O código é global: é ele que resolve QUAL academia antes de qualquer sessão
-- existir, então não pode colidir entre tenants.
create unique index member_invites_code_key on member_invites (upper(code));
create unique index member_invites_login_key on member_invites (tenant_id, login)
  where login is not null;
create index member_invites_membership_idx on member_invites (membership_id);

-- -----------------------------------------------------------------------------
-- Check-ins e pontuação
--
-- `attendance_sessions` (migration 0005) continua sendo a permanência derivada
-- da catraca. Esta tabela é a camada de jogo em cima dela: quantos pontos
-- aquele giro valeu e por quê. Separadas porque a regra de pontuação muda com
-- campanha e a permanência não pode ser reescrita por causa disso.
-- -----------------------------------------------------------------------------
create table checkin_points (
  id                    uuid primary key default gen_random_uuid(),
  tenant_id             uuid not null,
  unit_id               uuid not null,
  membership_id         uuid not null,
  attendance_session_id uuid,
  -- Ordem do check-in no dia: o primeiro vale cheio, os seguintes valem menos.
  nth_of_day            int not null check (nth_of_day >= 1),
  points                int not null check (points >= 0),
  awarded_at            timestamptz not null default now(),

  constraint points_membership_fk
    foreign key (membership_id, unit_id) references memberships(id, unit_id) on delete cascade,
  constraint points_unit_fk
    foreign key (unit_id, tenant_id) references units(id, tenant_id) on delete cascade,
  constraint points_session_fk
    foreign key (attendance_session_id, tenant_id)
      references attendance_sessions(id, tenant_id) on delete cascade
);
create index checkin_points_member_time_idx on checkin_points (membership_id, awarded_at desc);
create index checkin_points_unit_time_idx on checkin_points (unit_id, awarded_at desc);

-- Um lançamento de pontos por sessão de permanência: reprocessar não duplica.
create unique index checkin_points_session_key on checkin_points (attendance_session_id)
  where attendance_session_id is not null;

-- -----------------------------------------------------------------------------
-- Ranking dos últimos 30 dias
--
-- Janela móvel de propósito: score acumulado desde sempre premia antiguidade e
-- desanima quem entrou este mês. E mede só COMPORTAMENTO — nunca peso, medida
-- ou composição corporal (§7.2).
-- -----------------------------------------------------------------------------
create or replace view unit_ranking as
select
  m.unit_id,
  m.id as membership_id,
  p.full_name,
  p.avatar_url,
  coalesce(sum(cp.points), 0) as total_points,
  count(cp.id) as checkins_30d,
  max(cp.awarded_at) as last_checkin_at
from memberships m
  join profiles p on p.id = m.profile_id
  left join checkin_points cp
    on cp.membership_id = m.id
   and cp.awarded_at >= now() - interval '30 days'
where m.role = 'member'
  and m.status = 'active'
  and m.deleted_at is null
  and p.ranking_opt_in
group by m.unit_id, m.id, p.full_name, p.avatar_url;

-- =============================================================================
-- RLS
-- =============================================================================

-- Convites: só quem cadastra aluno enxerga. O código é credencial — vazá-lo
-- entrega a matrícula de outra pessoa.
select app.apply_member_scoped_rls('member_invites', 'member.read', 'member.write');

-- Pontos: staff lê o da unidade; o aluno lê os próprios.
select app.apply_unit_rls('checkin_points', 'access.read', 'access.override');
select app.apply_member_self_read('checkin_points');

-- O ranking é público DENTRO da unidade — é o ponto do recurso. A view já
-- filtra quem não optou por participar.
grant select on unit_ranking to authenticated;

-- updated_at e auditoria nas tabelas novas.
create trigger member_invites_set_updated_at
  before update on member_invites
  for each row execute function app.set_updated_at();

create trigger member_invites_audit
  after insert or update or delete on member_invites
  for each row execute function app.audit_trigger();
