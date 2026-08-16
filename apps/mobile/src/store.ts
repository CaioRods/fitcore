/**
 * Estado do app + regras de acesso.
 *
 * Espelho cliente do que o banco garante em RLS (supabase/migrations/*_rls.sql).
 * A duplicação é intencional e tem limite claro: aqui ela existe para a UI não
 * *pedir* o que não pode ver e para explicar bloqueios antes de o usuário bater
 * neles. O que IMPEDE continua sendo a política no banco.
 */
import { useSyncExternalStore } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  decideAccess,
  pointsForCheckIn,
  streakDays as coreStreakDays,
  type AccessDecision,
  type AuthorizedMember,
  type Weekday,
} from '@fitcore/core'
import { bmi } from './format'
import * as cloud from './cloud'
import { applyPalette, type PaletteId } from './theme'

export type Role = 'member' | 'trainer' | 'owner'

export interface Session {
  membershipId: string
  profileName: string
  role: Role
  gymId: string
}

/** A academia. É o tenant — tudo abaixo dela é isolado por gymId. */
export interface Gym {
  id: string
  name: string
  /** Logo como emoji ou URI de imagem escolhida pelo dono. */
  logo: string
  logoUri: string | null
  paletteId: PaletteId
  capacityMax: number
  createdAt: string
}

export interface Member {
  id: string
  gymId: string
  name: string
  code: string
  role: Role
  phone: string
  birthDate: string
  joinedAt: string
  planName: string
  planPriceCents: number
  dueDay: number
  contractEndDate: string
  status: 'active' | 'frozen' | 'cancelled'
  assignedTrainerId: string | null
  heightCm: number | null
  hideBodyNumbers: boolean
  conditions: string[]
  injuries: { region: string; restriction: string }[]
  medicalClearanceRequired: boolean
  visitsLast30: number
  weeklyBaseline: number
  daysSinceLastVisit: number | null
  streakWeeks: number
  // Perfil editável pelo próprio aluno
  avatarUri: string | null
  bio: string
  /** Desde quando treina — pode ser anterior à matrícula nesta academia. */
  trainingSince: string | null
  /** Ranking é opt-in (§8.2). Ninguém entra numa competição sem querer. */
  rankingOptIn: boolean
}

/**
 * Convite de acesso.
 *
 * Gerado quando o dono ou o treinador cadastra alguém. O aluno entra pelo
 * código (digitado ou lido em QR) ou por login e senha — os dois caminhos
 * levam ao mesmo vínculo.
 */
export interface Invite {
  code: string
  gymId: string
  memberId: string
  login: string
  password: string
  createdAt: string
  usedAt: string | null
}

/**
 * Check-in.
 *
 * A fonte da verdade é a catraca: girou, entrou, contabilizou. Mais de um por
 * dia é normal e cada um conta. A saída vem do giro de saída, do botão
 * "finalizar treino" ou do job noturno — a regra dos 5% (§3.3): sempre haverá
 * quem entre e não registre saída, e sem esse fechamento o contador de lotação
 * sobe para sempre.
 */
export interface CheckIn {
  id: string
  gymId: string
  memberId: string
  at: string
  exitAt: string | null
  source: 'turnstile' | 'manual' | 'qr'
  closedBy: 'turnstile' | 'button' | 'auto' | null
  pointsAwarded: number
}

export interface Equipment {
  id: string
  gymId: string
  name: string
  category: 'machine' | 'free_weight' | 'cardio' | 'functional'
  muscleGroups: string[]
  status: 'available' | 'maintenance' | 'broken' | 'retired'
  locationTag: string
  maintenanceNote: string | null
}

export interface ExercisePrescription {
  id: string
  name: string
  equipmentId: string | null
  muscle: string
  sets: number
  repsTarget: string
  loadKg: number | null
  restSeconds: number
  note: string | null
}

export interface WorkoutDay {
  id: string
  label: string
  name: string
  exercises: ExercisePrescription[]
}

export interface Program {
  id: string
  memberId: string
  name: string
  goal: string
  splitType: string
  perWeek: number
  days: WorkoutDay[]
}

export interface LoggedSet {
  exerciseId: string
  setNumber: number
  reps: number | null
  loadKg: number | null
  skipped: boolean
  skipReason: 'machine_busy' | 'pain' | 'no_time' | 'too_heavy' | null
}

export interface WorkoutLog {
  id: string
  memberId: string
  dayId: string
  performedAt: string
  sets: LoggedSet[]
  perceivedEffort: number | null
  finished: boolean
}

export interface Invoice {
  id: string
  memberId: string
  description: string
  totalCents: number
  dueDate: string
  status: 'open' | 'paid' | 'overdue'
  pixCode: string | null
}

export interface Measurement {
  memberId: string
  date: string
  weightKg: number
}

export interface Goal {
  id: string
  memberId: string
  type: 'weight_loss' | 'attendance_frequency' | 'strength'
  targetValue: number
  targetDate: string | null
  status: 'active' | 'blocked' | 'achieved'
  blockedReason: string | null
}

interface State {
  gyms: Gym[]
  members: Member[]
  invites: Invite[]
  checkins: CheckIn[]
  equipment: Equipment[]
  programs: Program[]
  logs: WorkoutLog[]
  invoices: Invoice[]
  measurements: Measurement[]
  goals: Goal[]
  /** Ocupação média por hora, 7 dias × 17 horas (05h–21h). */
  heatmap: number[][]
}

// -----------------------------------------------------------------------------
// Seed
// -----------------------------------------------------------------------------
function isoDate(offsetDays: number): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return d.toISOString().slice(0, 10)
}

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3_600_000).toISOString()
}

function daysAgoIso(d: number): string {
  return new Date(Date.now() - d * 86_400_000).toISOString()
}

function buildHeatmap(): number[][] {
  const weekday = [0.15, 0.55, 0.82, 0.61, 0.34, 0.28, 0.3, 0.36, 0.33, 0.18, 0.14, 0.16, 0.29, 0.58, 0.88, 0.95, 0.72]
  const sat = [0.05, 0.2, 0.45, 0.58, 0.5, 0.36, 0.22, 0.12, 0.08, 0.05, 0.04, 0.03, 0.03, 0.02, 0.02, 0.01, 0]
  return [weekday, weekday, weekday, weekday, weekday.map((v) => v * 0.9), sat, sat.map((v) => v * 0.55)]
}

function buildMeasurements(memberId: string, start: number, drift: number, n = 20): Measurement[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (n - 1 - i) * 7)
    const noise = Math.sin(i * 2.1) * 0.8 + Math.cos(i * 0.7) * 0.4
    return { memberId, date: d.toISOString().slice(0, 10), weightKg: Number((start + drift * i + noise).toFixed(1)) }
  })
}

const GYM_ID = 'g-1'

const state: State = {
  gyms: [
    {
      id: GYM_ID,
      name: 'Volt — Vila Madalena',
      logo: '⚡',
      logoUri: null,
      paletteId: 'lime',
      capacityMax: 90,
      createdAt: '2020-01-01',
    },
  ],

  members: [
    {
      id: 'm-001', gymId: GYM_ID, name: 'Beatriz Almeida', code: '1042', role: 'member',
      phone: '(11) 98812-4477', birthDate: '1994-03-18', joinedAt: '2023-08-14',
      planName: 'Mensal Full', planPriceCents: 15900, dueDay: 15,
      contractEndDate: isoDate(4), status: 'active', assignedTrainerId: 't-001',
      heightCm: 168, hideBodyNumbers: false, conditions: [], injuries: [],
      medicalClearanceRequired: false,
      visitsLast30: 18, weeklyBaseline: 4.2, daysSinceLastVisit: 0, streakWeeks: 7,
      avatarUri: null, bio: 'Foco em hipertrofia. Treino cedo antes do trabalho.',
      trainingSince: '2019-03-01', rankingOptIn: true,
    },
    {
      id: 'm-002', gymId: GYM_ID, name: 'Caio Ribeiro', code: '1108', role: 'member',
      phone: '(11) 99640-1122', birthDate: '1988-11-02', joinedAt: '2024-01-09',
      planName: 'Trimestral', planPriceCents: 41900, dueDay: 5,
      contractEndDate: isoDate(52), status: 'active', assignedTrainerId: 't-001',
      heightCm: 179, hideBodyNumbers: false, conditions: [], injuries: [],
      medicalClearanceRequired: false,
      visitsLast30: 3, weeklyBaseline: 3.8, daysSinceLastVisit: 14, streakWeeks: 0,
      avatarUri: null, bio: '', trainingSince: '2023-06-01', rankingOptIn: true,
    },
    {
      id: 'm-003', gymId: GYM_ID, name: 'Daniela Prado', code: '0977', role: 'member',
      phone: '(11) 97733-9091', birthDate: '1979-06-27', joinedAt: '2022-02-01',
      planName: 'Anual', planPriceCents: 149000, dueDay: 10,
      contractEndDate: isoDate(203), status: 'active', assignedTrainerId: 't-001',
      heightCm: 165, hideBodyNumbers: true, conditions: [],
      injuries: [{ region: 'lombar', restriction: 'sem levantamento terra' }],
      medicalClearanceRequired: false,
      visitsLast30: 21, weeklyBaseline: 5.1, daysSinceLastVisit: 1, streakWeeks: 22,
      avatarUri: null, bio: 'Corrida e musculação. Maratona em outubro.',
      trainingSince: '2015-01-01', rankingOptIn: true,
    },
    {
      id: 'm-004', gymId: GYM_ID, name: 'Gustavo Menezes', code: '1310', role: 'member',
      phone: '(11) 97001-3344', birthDate: '1971-01-24', joinedAt: '2026-07-28',
      planName: 'Mensal Full', planPriceCents: 15900, dueDay: 28,
      contractEndDate: isoDate(17), status: 'active', assignedTrainerId: 't-001',
      heightCm: 174, hideBodyNumbers: false, conditions: ['hipertensão'],
      injuries: [{ region: 'joelho direito', restriction: 'sem impacto' }],
      medicalClearanceRequired: true,
      visitsLast30: 7, weeklyBaseline: 1.8, daysSinceLastVisit: 0, streakWeeks: 2,
      avatarUri: null, bio: 'Comecei agora, indo com calma.',
      trainingSince: '2026-07-28', rankingOptIn: false,
    },
    {
      id: 'm-005', gymId: GYM_ID, name: 'Fernanda Lopes', code: '0854', role: 'member',
      phone: '(11) 98450-6612', birthDate: '2009-05-12', joinedAt: '2026-02-03',
      planName: 'Mensal Manhã', planPriceCents: 11900, dueDay: 3,
      contractEndDate: isoDate(18), status: 'active', assignedTrainerId: 't-001',
      heightCm: 162, hideBodyNumbers: false, conditions: [], injuries: [],
      medicalClearanceRequired: false,
      visitsLast30: 12, weeklyBaseline: 3.0, daysSinceLastVisit: 2, streakWeeks: 4,
      avatarUri: null, bio: 'Vôlei e treino funcional.', trainingSince: '2025-09-01',
      rankingOptIn: true,
    },
    {
      id: 't-001', gymId: GYM_ID, name: 'Téo Nakamura', code: 'T01', role: 'trainer',
      phone: '(11) 99111-2020', birthDate: '1990-04-04', joinedAt: '2021-03-01',
      planName: '—', planPriceCents: 0, dueDay: 1, contractEndDate: isoDate(999),
      status: 'active', assignedTrainerId: null, heightCm: null,
      hideBodyNumbers: false, conditions: [], injuries: [],
      medicalClearanceRequired: false,
      visitsLast30: 0, weeklyBaseline: 0, daysSinceLastVisit: 0, streakWeeks: 0,
      avatarUri: null, bio: '', trainingSince: null, rankingOptIn: false,
    },
    {
      id: 'o-001', gymId: GYM_ID, name: 'Ana Vasconcelos', code: 'D01', role: 'owner',
      phone: '(11) 99777-1010', birthDate: '1982-09-09', joinedAt: '2020-01-01',
      planName: '—', planPriceCents: 0, dueDay: 1, contractEndDate: isoDate(999),
      status: 'active', assignedTrainerId: null, heightCm: null,
      hideBodyNumbers: false, conditions: [], injuries: [],
      medicalClearanceRequired: false,
      visitsLast30: 0, weeklyBaseline: 0, daysSinceLastVisit: 0, streakWeeks: 0,
      avatarUri: null, bio: '', trainingSince: null, rankingOptIn: false,
    },
  ],

  // Um convite por pessoa, inclusive treinador e dona.
  //
  // Antes só a Beatriz tinha código, e qualquer tentativa de entrar como outro
  // aluno caía em "código não encontrado" — o que parece defeito do login e não
  // falta de dado. Numa academia real todo vínculo nasce com credencial, então a
  // semente também nasce assim.
  invites: [
    { code: 'VOLT-1042', gymId: GYM_ID, memberId: 'm-001', login: 'bia.almeida', password: 'volt1042', createdAt: '2023-08-14', usedAt: '2023-08-14' },
    { code: 'VOLT-1108', gymId: GYM_ID, memberId: 'm-002', login: 'caio.ribeiro', password: 'volt1108', createdAt: '2024-01-09', usedAt: null },
    { code: 'VOLT-0977', gymId: GYM_ID, memberId: 'm-003', login: 'daniela.prado', password: 'volt0977', createdAt: '2022-02-01', usedAt: '2022-02-02' },
    { code: 'VOLT-1310', gymId: GYM_ID, memberId: 'm-004', login: 'gustavo.menezes', password: 'volt1310', createdAt: '2026-07-28', usedAt: null },
    { code: 'VOLT-0854', gymId: GYM_ID, memberId: 'm-005', login: 'fernanda.lopes', password: 'volt0854', createdAt: '2026-02-03', usedAt: '2026-02-03' },
    { code: 'VOLT-TEO1', gymId: GYM_ID, memberId: 't-001', login: 'teo.nakamura', password: 'voltteo1', createdAt: '2021-03-01', usedAt: '2021-03-01' },
    { code: 'VOLT-ANA1', gymId: GYM_ID, memberId: 'o-001', login: 'ana.vasconcelos', password: 'voltana1', createdAt: '2020-01-01', usedAt: '2020-01-01' },
  ],

  // Histórico de check-ins: alimenta score, ranking e lotação.
  checkins: [
    { id: 'ck-1', gymId: GYM_ID, memberId: 'm-001', at: hoursAgo(1.3), exitAt: null, source: 'turnstile', closedBy: null, pointsAwarded: 10 },
    { id: 'ck-2', gymId: GYM_ID, memberId: 'm-004', at: hoursAgo(0.4), exitAt: null, source: 'turnstile', closedBy: null, pointsAwarded: 10 },
    { id: 'ck-3', gymId: GYM_ID, memberId: 'm-003', at: hoursAgo(0.2), exitAt: null, source: 'turnstile', closedBy: null, pointsAwarded: 10 },
    ...Array.from({ length: 26 }, (_, i) => ({
      id: `ck-h${i}`,
      gymId: GYM_ID,
      memberId: (['m-001', 'm-003', 'm-005', 'm-001', 'm-003'] as const)[i % 5]!,
      at: daysAgoIso(i * 1.1 + 1),
      exitAt: daysAgoIso(i * 1.1 + 0.95),
      source: 'turnstile' as const,
      closedBy: 'turnstile' as const,
      pointsAwarded: 10,
    })),
  ],

  equipment: [
    { id: 'e-1', gymId: GYM_ID, name: 'Leg Press 45°', category: 'machine', muscleGroups: ['quadríceps', 'glúteos'], status: 'maintenance', locationTag: 'Sala 2, fila B', maintenanceNote: 'Cabo de aço com desgaste — peça encomendada' },
    { id: 'e-2', gymId: GYM_ID, name: 'Supino reto com barra', category: 'free_weight', muscleGroups: ['peitoral', 'tríceps'], status: 'available', locationTag: 'Sala 1, fila A', maintenanceNote: null },
    { id: 'e-3', gymId: GYM_ID, name: 'Esteira Life Fitness #4', category: 'cardio', muscleGroups: ['cardio'], status: 'broken', locationTag: 'Mezanino', maintenanceNote: 'Painel não liga. Assistência na sexta.' },
    { id: 'e-4', gymId: GYM_ID, name: 'Cadeira extensora', category: 'machine', muscleGroups: ['quadríceps'], status: 'available', locationTag: 'Sala 2, fila A', maintenanceNote: null },
    { id: 'e-5', gymId: GYM_ID, name: 'Puxada frontal', category: 'machine', muscleGroups: ['dorsal', 'bíceps'], status: 'available', locationTag: 'Sala 1, fila C', maintenanceNote: null },
    { id: 'e-6', gymId: GYM_ID, name: 'Smith machine', category: 'machine', muscleGroups: ['quadríceps', 'glúteos', 'peitoral'], status: 'available', locationTag: 'Sala 2, fila C', maintenanceNote: null },
    { id: 'e-7', gymId: GYM_ID, name: 'Remada baixa', category: 'machine', muscleGroups: ['dorsal'], status: 'available', locationTag: 'Sala 1, fila C', maintenanceNote: null },
  ],

  programs: [
    {
      id: 'pr-1', memberId: 'm-001', name: 'Hipertrofia ABC — Fase 2',
      goal: 'Hipertrofia', splitType: 'ABC', perWeek: 5,
      days: [
        {
          id: 'd-a', label: 'A', name: 'Peito e tríceps',
          exercises: [
            { id: 'x-1', name: 'Supino reto com barra', equipmentId: 'e-2', muscle: 'peitoral', sets: 4, repsTarget: '8-12', loadKg: 40, restSeconds: 90, note: 'Desce controlado, 3 segundos.' },
            { id: 'x-2', name: 'Supino inclinado halteres', equipmentId: null, muscle: 'peitoral', sets: 3, repsTarget: '10-12', loadKg: 16, restSeconds: 75, note: null },
            { id: 'x-3', name: 'Tríceps na polia', equipmentId: 'e-5', muscle: 'tríceps', sets: 3, repsTarget: '12-15', loadKg: 25, restSeconds: 60, note: null },
          ],
        },
        {
          id: 'd-b', label: 'B', name: 'Costas e bíceps',
          exercises: [
            { id: 'x-4', name: 'Puxada frontal', equipmentId: 'e-5', muscle: 'dorsal', sets: 4, repsTarget: '10', loadKg: 45, restSeconds: 90, note: null },
            { id: 'x-5', name: 'Remada baixa', equipmentId: 'e-7', muscle: 'dorsal', sets: 3, repsTarget: '12', loadKg: 40, restSeconds: 75, note: null },
          ],
        },
        {
          id: 'd-c', label: 'C', name: 'Pernas',
          exercises: [
            { id: 'x-6', name: 'Leg Press 45°', equipmentId: 'e-1', muscle: 'quadríceps', sets: 4, repsTarget: '12', loadKg: 120, restSeconds: 120, note: null },
            { id: 'x-7', name: 'Cadeira extensora', equipmentId: 'e-4', muscle: 'quadríceps', sets: 3, repsTarget: '15', loadKg: 35, restSeconds: 60, note: null },
          ],
        },
      ],
    },
  ],

  logs: [],

  invoices: [
    { id: 'i-1', memberId: 'm-001', description: 'Mensalidade — set/2026', totalCents: 15900, dueDate: isoDate(4), status: 'open', pixCode: '00020126580014BR.GOV.BCB.PIX0136volt-vila-madalena-1042-set2026520400005303986540415.905802BR5920VOLT ACADEMIA LTDA6009SAO PAULO62070503***6304A1B2' },
    { id: 'i-2', memberId: 'm-001', description: 'Mensalidade — ago/2026', totalCents: 15900, dueDate: isoDate(-26), status: 'paid', pixCode: null },
    { id: 'i-3', memberId: 'm-001', description: 'Mensalidade — jul/2026', totalCents: 15900, dueDate: isoDate(-56), status: 'paid', pixCode: null },
    { id: 'i-4', memberId: 'm-004', description: 'Mensalidade — set/2026', totalCents: 15900, dueDate: isoDate(17), status: 'open', pixCode: '00020126580014BR.GOV.BCB.PIX0136volt-1310-set2026520400005303986540415.905802BR6304C3D4' },
  ],

  measurements: [
    ...buildMeasurements('m-001', 71, -0.18),
    ...buildMeasurements('m-003', 64, 0.02),
    ...buildMeasurements('m-004', 103, -0.12),
  ],

  goals: [
    { id: 'g-1', memberId: 'm-001', type: 'attendance_frequency', targetValue: 4, targetDate: null, status: 'active', blockedReason: null },
  ],

  heatmap: buildHeatmap(),
}

// -----------------------------------------------------------------------------
// Reatividade mínima
// -----------------------------------------------------------------------------
const listeners = new Set<() => void>()
let version = 0

/**
 * Toda mutação passa por aqui, então gravar aqui é o que garante que nenhuma
 * escapa. Espalhar `persist()` pelas 19 mutações seria convidar a próxima a
 * esquecer — e a que esquecesse produziria o pior defeito possível: um dado que
 * some sozinho ao recarregar, sem erro nenhum na tela.
 */
function emit() {
  version++
  persist()
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

// -----------------------------------------------------------------------------
// Persistência
// -----------------------------------------------------------------------------
/**
 * O estado sobrevive ao recarregamento.
 *
 * Sem isto, cadastrar um aluno pelo celular do treinador e fechar o aplicativo
 * apagava o convite — a pessoa recebia um código no papel que já não existia
 * mais. É o mesmo defeito de um caderno que se apaga sozinho.
 *
 * Só o que muda é gravado. Treino prescrito, heatmap e catálogo de exercícios
 * vêm da semente e não valem o custo de serializar a cada clique.
 */
const STORAGE_KEY = 'fitcore.app.v1'

type Persisted = Pick<
  State,
  'gyms' | 'members' | 'invites' | 'checkins' | 'invoices' | 'equipment' | 'logs' | 'measurements' | 'goals'
>

/**
 * `localStorage` no web, `AsyncStorage` no aparelho.
 *
 * A gravação síncrona do navegador é o que permite chamar `persist()` de dentro
 * de uma mutação sem tornar tudo assíncrono; no nativo a escrita é disparada e
 * não esperada, que é aceitável para dado de demonstração.
 */
function persist() {
  const data: Persisted = {
    gyms: state.gyms,
    members: state.members,
    invites: state.invites,
    checkins: state.checkins,
    invoices: state.invoices,
    equipment: state.equipment,
    logs: state.logs,
    measurements: state.measurements,
    goals: state.goals,
  }
  try {
    const json = JSON.stringify(data)
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, json)
    else void AsyncStorage.setItem(STORAGE_KEY, json)
  } catch {
    // Cota estourada ou armazenamento bloqueado: a sessão segue em memória.
    // Perder a persistência não pode derrubar o aplicativo.
  }
}

function hydrate(json: string | null) {
  if (!json) return
  try {
    const saved = JSON.parse(json) as Partial<Persisted>
    for (const [key, value] of Object.entries(saved)) {
      if (Array.isArray(value) && value.length > 0) {
        ;(state as unknown as Record<string, unknown>)[key] = value
      }
    }
    emit()
  } catch {
    // Formato antigo ou arquivo corrompido: descarta e segue com a semente.
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY)
  }
}

/** Chamado uma vez na abertura, antes de a primeira tela decidir o que mostrar. */
export async function restore(): Promise<void> {
  if (typeof localStorage !== 'undefined') hydrate(localStorage.getItem(STORAGE_KEY))
  else hydrate(await AsyncStorage.getItem(STORAGE_KEY))
}

/** Volta o aplicativo ao estado de fábrica. */
export async function resetToSeed(): Promise<void> {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY)
  else await AsyncStorage.removeItem(STORAGE_KEY)
}

export function useStore<T>(selector: (st: State) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state), () => selector(state))
}

export function useVersion(): number {
  return useSyncExternalStore(subscribe, () => version, () => version)
}

export function snapshot(): State {
  return state
}

// -----------------------------------------------------------------------------
// ACADEMIA
// -----------------------------------------------------------------------------
export function getGym(id: string): Gym | undefined {
  return state.gyms.find((g) => g.id === id)
}

export function listGyms(): Gym[] {
  return state.gyms
}

/**
 * Criação da academia pelo dono.
 *
 * Nome, logo e paleta vêm daqui e valem para o app de todo mundo daquela
 * academia. Aplica o tema na hora para o dono ver o resultado enquanto escolhe.
 */
export function createGym(input: {
  name: string
  logo: string
  logoUri: string | null
  paletteId: PaletteId
  capacityMax: number
  ownerName: string
}): { gym: Gym; ownerMembership: Member } {
  const gym: Gym = {
    id: nextId('g'),
    name: input.name.trim(),
    logo: input.logo || '💪',
    logoUri: input.logoUri,
    paletteId: input.paletteId,
    capacityMax: input.capacityMax || 60,
    createdAt: new Date().toISOString().slice(0, 10),
  }
  state.gyms.push(gym)

  const owner = blankMember({
    gymId: gym.id,
    name: input.ownerName.trim() || 'Dono',
    role: 'owner',
    code: 'D01',
  })
  state.members.push(owner)

  applyPalette(gym.paletteId)
  emit()
  return { gym, ownerMembership: owner }
}

export function updateGym(session: Session, patch: Partial<Gym>) {
  assert(session, 'unit.write')
  const gym = getGym(session.gymId)
  if (!gym) return
  Object.assign(gym, patch)
  if (patch.paletteId) applyPalette(patch.paletteId)
  emit()
}

// -----------------------------------------------------------------------------
// PERMISSÕES — o mesmo mapa de role_permissions do banco
// -----------------------------------------------------------------------------
const PERMISSIONS: Record<Role, string[]> = {
  member: ['workout.read', 'equipment.read', 'self.read'],
  trainer: [
    'member.read', 'member.write', 'workout.read', 'workout.write',
    'health.read', 'health.write', 'equipment.read', 'equipment.write', 'access.read',
  ],
  owner: [
    'member.read', 'member.write', 'member.delete', 'workout.read', 'workout.write',
    'health.read', 'equipment.read', 'equipment.write', 'access.read',
    'finance.read', 'finance.write', 'finance.report', 'staff.write', 'unit.write',
  ],
}

export function can(session: Session, permission: string): boolean {
  return PERMISSIONS[session.role].includes(permission)
}

/**
 * Quais alunos esta sessão alcança.
 *
 * Sempre dentro da própria academia. O aluno vê a si mesmo; o treinador, apenas
 * os atribuídos a ele; o dono, todos. É o recorte de `app.can_access_membership`.
 */
export function visibleMembers(session: Session): Member[] {
  const inGym = state.members.filter((m) => m.gymId === session.gymId)
  if (session.role === 'member') return inGym.filter((m) => m.id === session.membershipId)
  if (session.role === 'trainer') {
    return inGym.filter((m) => m.role === 'member' && m.assignedTrainerId === session.membershipId)
  }
  return inGym.filter((m) => m.role === 'member')
}

export function canAccessMember(session: Session, memberId: string): boolean {
  return visibleMembers(session).some((m) => m.id === memberId)
}

export function visibleInvoices(session: Session, memberId: string): Invoice[] {
  const own = memberId === session.membershipId
  if (!own && !can(session, 'finance.read')) return []
  if (!own && !canAccessMember(session, memberId)) return []
  return state.invoices.filter((i) => i.memberId === memberId)
}

// -----------------------------------------------------------------------------
// CHECK-IN E LOTAÇÃO
// -----------------------------------------------------------------------------
/** Sessões abertas agora — a catraca girou e ninguém registrou saída. */
export function openCheckIns(gymId: string): CheckIn[] {
  return state.checkins.filter((ck) => ck.gymId === gymId && !ck.exitAt)
}

export function occupancy(gymId: string): {
  count: number
  capacity: number
  label: string
  tone: 'ok' | 'warn' | 'danger'
} {
  const count = openCheckIns(gymId).length
  const capacity = getGym(gymId)?.capacityMax ?? 60
  const ratio = count / capacity
  return {
    count,
    capacity,
    label: ratio > 0.8 ? 'lotado' : ratio > 0.5 ? 'movimentado' : 'tranquilo',
    tone: ratio > 0.8 ? 'danger' : ratio > 0.5 ? 'warn' : 'ok',
  }
}

export function quietestHourToday(): number {
  const day = (new Date().getDay() + 6) % 7
  const row = state.heatmap[day] ?? []
  const nowHour = new Date().getHours()
  let best = { hour: 20, v: Infinity }
  row.forEach((v, i) => {
    const hour = i + 5
    if (hour > nowHour && hour <= 21 && v < best.v) best = { hour, v }
  })
  return best.hour
}

export function activeCheckIn(memberId: string): CheckIn | undefined {
  return state.checkins.find((ck) => ck.memberId === memberId && !ck.exitAt)
}

export function checkInsToday(memberId: string): CheckIn[] {
  const today = new Date().toDateString()
  return state.checkins.filter(
    (ck) => ck.memberId === memberId && new Date(ck.at).toDateString() === today,
  )
}

/**
 * Giro da catraca.
 *
 * É a única forma canônica de check-in: o aluno não "marca presença", ele
 * simplesmente entra. Sem confirmação, sem toque no app — o app recebe o
 * evento e abre a sessão sozinho (§5.2). Mais de uma entrada por dia é normal
 * (voltar à tarde) e cada uma contabiliza.
 */
/**
 * Traduz o aluno do estado para o formato que a regra de acesso espera.
 *
 * É esta função que o agente da catraca também vai ter — só que lendo do SQLite
 * local em vez do estado em memória. A decisão em si é a mesma, e é isso que
 * garante que app, painel e catraca nunca discordem sobre quem pode entrar.
 */
function toAuthorized(member: Member): AuthorizedMember {
  const openInvoice = state.invoices.find(
    (i) => i.memberId === member.id && i.status !== 'paid',
  )
  const daysOverdue = openInvoice
    ? Math.max(0, Math.floor((Date.now() - new Date(openInvoice.dueDate).getTime()) / 86_400_000))
    : 0

  return {
    membershipId: member.id,
    status: member.status,
    validUntil: member.contractEndDate,
    hasActiveCredential: true,
    // D+7 bloqueia a catraca — a régua da §4.4.
    blockAfterDaysOverdue: 7,
    daysOverdue,
    allowedDays: [],
    allowedWindows: [],
  }
}

const WEEKDAYS: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/**
 * Avalia se o aluno pode entrar, sem registrar nada.
 *
 * A recepção usa isto para explicar o motivo antes de o aluno chegar na catraca
 * e passar vergonha na frente da fila.
 */
export function evaluateAccess(memberId: string): AccessDecision | null {
  const member = getMember(memberId)
  if (!member) return null
  const now = new Date()
  return decideAccess({
    membership: toAuthorized(member),
    at: {
      date: now.toISOString().slice(0, 10),
      minutes: now.getHours() * 60 + now.getMinutes(),
      weekday: WEEKDAYS[now.getDay()]!,
    },
    occupancy: {
      current: openCheckIns(member.gymId).length,
      capacity: getGym(member.gymId)?.capacityMax ?? null,
    },
  })
}

export function turnstileEntry(
  memberId: string,
  source: CheckIn['source'] = 'turnstile',
): { checkin: CheckIn; points: number; nth: number; decision: AccessDecision } | null {
  const member = getMember(memberId)
  if (!member) return null

  // Já está dentro? O giro fecha a sessão em vez de abrir outra. Saída nunca é
  // barrada — trancar alguém dentro da academia é problema de segurança, não
  // de cobrança.
  const open = activeCheckIn(memberId)
  if (open) {
    open.exitAt = new Date().toISOString()
    open.closedBy = 'turnstile'
    emit()
    return null
  }

  // A decisão vem do núcleo testado, não de um `if` improvisado aqui.
  const decision = evaluateAccess(memberId)
  if (!decision || !decision.allowed) {
    emit()
    return decision ? { checkin: null as never, points: 0, nth: 0, decision } : null
  }

  const nth = checkInsToday(memberId).length + 1
  const points = pointsForCheckIn(nth)
  const checkin: CheckIn = {
    id: nextId('ck'),
    gymId: member.gymId,
    memberId,
    at: new Date().toISOString(),
    exitAt: null,
    source,
    closedBy: null,
    pointsAwarded: points,
  }
  state.checkins.push(checkin)

  member.daysSinceLastVisit = 0
  if (nth === 1) member.visitsLast30 += 1

  emit()
  return { checkin, points, nth, decision }
}

/** Botão "finalizar treino" no app. */
export function endSession(memberId: string) {
  const open = activeCheckIn(memberId)
  if (!open) return
  open.exitAt = new Date().toISOString()
  open.closedBy = 'button'
  emit()
}

/**
 * A regra dos 5% (§3.3).
 *
 * Sempre haverá quem entre e saia pela porta de emergência. Sem este
 * fechamento, o contador de lotação sobe eternamente e o recurso perde
 * credibilidade em duas semanas. No servidor isso é job noturno; aqui roda na
 * abertura do app.
 */
export function autoCloseStaleSessions(maxHours = 4) {
  const limit = Date.now() - maxHours * 3_600_000
  let changed = false
  for (const ck of state.checkins) {
    if (!ck.exitAt && new Date(ck.at).getTime() < limit) {
      ck.exitAt = new Date(new Date(ck.at).getTime() + maxHours * 3_600_000).toISOString()
      ck.closedBy = 'auto'
      changed = true
    }
  }
  if (changed) emit()
}

// -----------------------------------------------------------------------------
// SCORE E RANKING
// -----------------------------------------------------------------------------
export interface ScoreBreakdown {
  memberId: string
  checkInPoints: number
  streakBonus: number
  consistencyBonus: number
  total: number
  checkIns30d: number
  currentStreakDays: number
}

/**
 * Score da academia.
 *
 * Só mede COMPORTAMENTO: aparecer, manter sequência, manter regularidade.
 * Nunca peso, medida ou composição corporal — ranking corporal empurra para
 * restrição e vergonha, e vergonha reduz adesão a exercício (§7.2, §8.2).
 *
 * A janela é de 30 dias para que quem começou este mês possa competir; score
 * acumulado desde sempre premia antiguidade e desanima aluno novo.
 */
export function scoreOf(memberId: string): ScoreBreakdown {
  const since = Date.now() - 30 * 86_400_000
  const checkins = state.checkins.filter(
    (ck) => ck.memberId === memberId && new Date(ck.at).getTime() >= since,
  )
  const checkInPoints = checkins.reduce((sum, ck) => sum + ck.pointsAwarded, 0)
  const currentStreakDays = streakDays(memberId)
  const streakBonus = currentStreakDays * 5

  // Regularidade vale mais que volume: 3× por semana toda semana bate
  // 12 treinos numa semana e nada nas outras.
  const weeks = new Set(
    checkins.map((ck) => Math.floor((Date.now() - new Date(ck.at).getTime()) / (7 * 86_400_000))),
  )
  const consistencyBonus = weeks.size >= 4 ? 40 : weeks.size * 10

  return {
    memberId,
    checkInPoints,
    streakBonus,
    consistencyBonus,
    total: checkInPoints + streakBonus + consistencyBonus,
    checkIns30d: checkins.length,
    currentStreakDays,
  }
}

/**
 * Dias consecutivos com check-in.
 *
 * A conta vive em @fitcore/core, testada — aqui só traduzimos os timestamps do
 * estado para as datas ISO que ela espera.
 */
export function streakDays(memberId: string): number {
  const dates = state.checkins
    .filter((ck) => ck.memberId === memberId)
    .map((ck) => ck.at.slice(0, 10))
  return coreStreakDays(dates, new Date().toISOString().slice(0, 10))
}

export interface RankingRow extends ScoreBreakdown {
  member: Member
  position: number
}

/**
 * Ranking da academia — apenas entre quem optou por participar.
 *
 * Quem não quer competir simplesmente não aparece, e não é penalizado por isso.
 */
export function ranking(gymId: string): RankingRow[] {
  return state.members
    .filter((m) => m.gymId === gymId && m.role === 'member' && m.rankingOptIn)
    .map((m) => ({ ...scoreOf(m.id), member: m }))
    .sort((a, b) => b.total - a.total)
    .map((row, i) => ({ ...row, position: i + 1 }))
}

// -----------------------------------------------------------------------------
// CONVITES E ENTRADA NA ACADEMIA
// -----------------------------------------------------------------------------
/** Código curto, legível em voz alta e sem caracteres ambíguos (0/O, 1/I). */
function generateCode(gymName: string): string {
  const prefix = gymName.replace(/[^a-zA-ZÀ-ú]/g, '').slice(0, 4).toUpperCase() || 'GYM'
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let suffix = ''
  for (let i = 0; i < 5; i++) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)]
  }
  return `${prefix}-${suffix}`
}

export function inviteFor(memberId: string): Invite | undefined {
  return state.invites.find((i) => i.memberId === memberId)
}

/**
 * Conteúdo do QR.
 *
 * Formato próprio com esquema `fitcore://` para que o app reconheça o destino e
 * qualquer leitor genérico mostre algo compreensível.
 */
export function qrPayload(invite: Invite): string {
  return `fitcore://join?gym=${invite.gymId}&code=${invite.code}`
}

export type JoinResult =
  | { ok: true; session: Session; gym: Gym; member: Member }
  | { ok: false; reason: string }

/**
 * Entrada do aluno pelo código (digitado ou lido no QR).
 *
 * Aceita o código puro ou a URL inteira do QR. O vínculo já existe — quem o
 * criou foi a academia; o aluno só o reivindica.
 */
export function joinByCode(raw: string): JoinResult {
  const cleaned = raw.trim()
  const fromUrl = cleaned.match(/code=([A-Za-z0-9-]+)/)
  const code = (fromUrl?.[1] ?? cleaned).toUpperCase()

  const invite = state.invites.find((i) => i.code.toUpperCase() === code)
  if (!invite) return { ok: false, reason: 'Código não encontrado. Confira com a recepção.' }

  const member = getMember(invite.memberId)
  const gym = getGym(invite.gymId)
  if (!member || !gym) return { ok: false, reason: 'Este convite não aponta para uma academia válida.' }
  if (member.status === 'cancelled') {
    return { ok: false, reason: 'Esta matrícula está cancelada. Fale com a recepção.' }
  }

  invite.usedAt = invite.usedAt ?? new Date().toISOString()
  applyPalette(gym.paletteId)
  emit()

  return {
    ok: true,
    gym,
    member,
    session: { membershipId: member.id, profileName: member.name, role: member.role, gymId: gym.id },
  }
}

/**
 * Entrada por código, consultando também a nuvem.
 *
 * A base local só conhece quem foi cadastrado aqui dentro. Quem foi cadastrado
 * no balcão — que é o caminho normal — vive no outro aplicativo, e sem esta
 * consulta o código legítimo dele seria recusado como se fosse inválido.
 *
 * Local primeiro: é instantâneo, e a maioria dos casos resolve nele.
 */
export async function joinByCodeRemote(raw: string): Promise<JoinResult> {
  const local = joinByCode(raw)
  if (local.ok) {
    void cloud.claimInvite(local.member.code)
    return local
  }

  const remote = await cloud.resolveInvite(raw)
  if (!remote) return local

  return adoptRemote(remote)
}

export async function joinByCredentialsRemote(login: string, password: string): Promise<JoinResult> {
  const local = joinByCredentials(login, password)
  if (local.ok) return local

  const remote = await cloud.resolveCredentials(login, password)
  if (!remote) return local

  return adoptRemote(remote)
}

/**
 * Traz para a base local um vínculo que nasceu do outro lado.
 *
 * A partir daqui o aluno é um aluno como qualquer outro: aparece no ranking,
 * tem check-in, tem ficha. A origem dele deixa de importar.
 */
function adoptRemote(remote: cloud.RemoteInvite): JoinResult {
  const { invite, member, gym } = remote

  if (member.status === 'cancelled') {
    return { ok: false, reason: 'Esta matrícula está cancelada. Fale com a recepção.' }
  }

  const resolvedGym: Gym = gym ??
    getGym(member.gymId) ?? {
      id: member.gymId,
      name: 'Minha academia',
      logo: '🏋️',
      logoUri: null,
      paletteId: 'lime',
      capacityMax: 90,
      createdAt: new Date().toISOString().slice(0, 10),
    }

  if (!state.gyms.some((g) => g.id === resolvedGym.id)) state.gyms.push(resolvedGym)
  if (!state.members.some((m) => m.id === member.id)) state.members.push(member)
  if (!state.invites.some((i) => i.code.toUpperCase() === invite.code.toUpperCase())) {
    state.invites.push({ ...invite, gymId: resolvedGym.id, memberId: member.id })
  }

  applyPalette(resolvedGym.paletteId)
  void cloud.claimInvite(invite.code)
  emit()

  return {
    ok: true,
    gym: resolvedGym,
    member,
    session: {
      membershipId: member.id,
      profileName: member.name,
      role: member.role,
      gymId: resolvedGym.id,
    },
  }
}

/** Caminho alternativo: login e senha definidos no cadastro. */
export function joinByCredentials(login: string, password: string): JoinResult {
  const invite = state.invites.find(
    (i) => i.login.toLowerCase() === login.trim().toLowerCase() && i.password === password,
  )
  if (!invite) return { ok: false, reason: 'Login ou senha incorretos.' }
  return joinByCode(invite.code)
}

// -----------------------------------------------------------------------------
// MUTAÇÕES
// -----------------------------------------------------------------------------
export class PermissionError extends Error {}

function assert(session: Session, permission: string) {
  if (!can(session, permission)) {
    throw new PermissionError(`Seu perfil não tem permissão para isso (${permission}).`)
  }
}

let seq = 100
const nextId = (prefix: string) => `${prefix}-${++seq}`

function blankMember(input: { gymId: string; name: string; role: Role; code: string }): Member {
  return {
    id: nextId(input.role === 'member' ? 'm' : input.role === 'trainer' ? 't' : 'o'),
    gymId: input.gymId,
    name: input.name,
    code: input.code,
    role: input.role,
    phone: '',
    birthDate: '1990-01-01',
    joinedAt: new Date().toISOString().slice(0, 10),
    planName: '—',
    planPriceCents: 0,
    dueDay: 1,
    contractEndDate: isoDate(999),
    status: 'active',
    assignedTrainerId: null,
    heightCm: null,
    hideBodyNumbers: false,
    conditions: [],
    injuries: [],
    medicalClearanceRequired: false,
    visitsLast30: 0,
    weeklyBaseline: 0,
    daysSinceLastVisit: null,
    streakWeeks: 0,
    avatarUri: null,
    bio: '',
    trainingSince: null,
    rankingOptIn: false,
  }
}

/**
 * Cadastro de aluno. Devolve o convite junto — é ele que vira QR na tela do
 * balcão e código no WhatsApp.
 */
export function createMember(
  session: Session,
  input: {
    name: string
    phone: string
    birthDate: string
    planName: string
    planPriceCents: number
    dueDay: number
    assignToMe: boolean
    password: string
  },
): { member: Member; invite: Invite } {
  assert(session, 'member.write')
  const gym = getGym(session.gymId)!

  const member: Member = {
    ...blankMember({ gymId: gym.id, name: input.name.trim(), role: 'member', code: String(1400 + seq) }),
    phone: input.phone,
    birthDate: input.birthDate,
    planName: input.planName,
    planPriceCents: input.planPriceCents,
    dueDay: input.dueDay,
    contractEndDate: isoDate(30),
    assignedTrainerId: input.assignToMe && session.role === 'trainer' ? session.membershipId : null,
    weeklyBaseline: 3,
    rankingOptIn: true,
  }
  state.members.push(member)

  const invite: Invite = {
    code: generateCode(gym.name),
    gymId: gym.id,
    memberId: member.id,
    login: loginFromName(member.name),
    password: input.password || Math.random().toString(36).slice(2, 8),
    createdAt: new Date().toISOString(),
    usedAt: null,
  }
  state.invites.push(invite)

  state.invoices.push({
    id: nextId('i'),
    memberId: member.id,
    description: 'Primeira mensalidade',
    totalCents: member.planPriceCents,
    dueDate: isoDate(input.dueDay >= new Date().getDate() ? input.dueDay - new Date().getDate() : 30),
    status: 'open',
    pixCode: `00020126580014BR.GOV.BCB.PIX0136${invite.code.toLowerCase()}6304FFFF`,
  })

  // O código precisa valer no painel do balcão também: quem cadastrou pelo
  // celular do treinador não vai avisar a recepção aluno por aluno.
  void cloud.publishInvite(invite, member, gym)

  emit()
  return { member, invite }
}

function loginFromName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z\s]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join('.')
}

export function updateMember(session: Session, id: string, patch: Partial<Member>) {
  assert(session, 'member.write')
  if (!canAccessMember(session, id)) throw new PermissionError('Este aluno não está na sua carteira.')
  const m = state.members.find((x) => x.id === id)
  if (!m) return
  Object.assign(m, patch)
  emit()
}

/** O próprio aluno editando o próprio perfil — sem permissão de staff. */
export function updateOwnProfile(
  session: Session,
  patch: Pick<Partial<Member>, 'avatarUri' | 'bio' | 'trainingSince' | 'rankingOptIn' | 'hideBodyNumbers'>,
) {
  const m = state.members.find((x) => x.id === session.membershipId)
  if (!m) return
  Object.assign(m, patch)
  emit()
}

export function createEquipment(
  session: Session,
  input: { name: string; category: Equipment['category']; muscleGroups: string[]; locationTag: string },
): Equipment {
  assert(session, 'equipment.write')
  const eq: Equipment = {
    id: nextId('e'),
    gymId: session.gymId,
    name: input.name.trim(),
    category: input.category,
    muscleGroups: input.muscleGroups,
    status: 'available',
    locationTag: input.locationTag,
    maintenanceNote: null,
  }
  state.equipment.push(eq)
  emit()
  return eq
}

export function setEquipmentStatus(
  session: Session,
  id: string,
  status: Equipment['status'],
  note?: string,
) {
  assert(session, 'equipment.write')
  const eq = state.equipment.find((e) => e.id === id)
  if (!eq) return
  eq.status = status
  eq.maintenanceNote = status === 'available' ? null : (note ?? eq.maintenanceNote)
  emit()
}

export function equipmentOf(gymId: string): Equipment[] {
  return state.equipment.filter((e) => e.gymId === gymId)
}

export function membersAffectedBy(equipmentId: string): Member[] {
  const ids = state.programs
    .filter((p) => p.days.some((d) => d.exercises.some((x) => x.equipmentId === equipmentId)))
    .map((p) => p.memberId)
  return state.members.filter((m) => ids.includes(m.id))
}

export function suggestReplacement(exercise: ExercisePrescription): Equipment | undefined {
  return state.equipment.find(
    (e) => e.status === 'available' && e.muscleGroups.some((g) => g === exercise.muscle),
  )
}

// -----------------------------------------------------------------------------
// Consultas de treino
// -----------------------------------------------------------------------------
export function getMember(id: string): Member | undefined {
  return state.members.find((m) => m.id === id)
}

export function programFor(memberId: string): Program | undefined {
  return state.programs.find((p) => p.memberId === memberId)
}

export function todayWorkout(memberId: string): WorkoutDay | undefined {
  const program = programFor(memberId)
  if (!program) return undefined
  const done = state.logs.filter((l) => l.memberId === memberId && l.finished)
  const last = done[done.length - 1]
  if (!last) return program.days[0]
  const idx = program.days.findIndex((d) => d.id === last.dayId)
  return program.days[(idx + 1) % program.days.length]
}

export function personalRecord(memberId: string, exerciseId: string): number | null {
  const loads = state.logs
    .filter((l) => l.memberId === memberId)
    .flatMap((l) => l.sets)
    .filter((x) => x.exerciseId === exerciseId && !x.skipped && x.loadKg !== null)
    .map((x) => x.loadKg!)
  return loads.length > 0 ? Math.max(...loads) : null
}

export function measurementsFor(memberId: string): Measurement[] {
  return state.measurements.filter((m) => m.memberId === memberId)
}

export function goalsFor(memberId: string): Goal[] {
  return state.goals.filter((g) => g.memberId === memberId)
}

export function adherence(memberId: string): { done: number; expected: number; pct: number } {
  const program = programFor(memberId)
  const expected = (program?.perWeek ?? 3) * 4
  const member = getMember(memberId)
  const done = member?.visitsLast30 ?? 0
  return { done, expected, pct: Math.round((done / expected) * 100) }
}

export function ageOf(member: Member): number {
  const b = new Date(member.birthDate)
  const now = new Date()
  let age = now.getFullYear() - b.getFullYear()
  const m = now.getMonth() - b.getMonth()
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--
  return age
}

export function startWorkout(session: Session, dayId: string): WorkoutLog {
  const existing = state.logs.find(
    (l) => l.memberId === session.membershipId && l.dayId === dayId && !l.finished,
  )
  if (existing) return existing
  const log: WorkoutLog = {
    id: nextId('wl'),
    memberId: session.membershipId,
    dayId,
    performedAt: new Date().toISOString(),
    sets: [],
    perceivedEffort: null,
    finished: false,
  }
  state.logs.push(log)
  emit()
  return log
}

export function recordSet(logId: string, set: LoggedSet) {
  const log = state.logs.find((l) => l.id === logId)
  if (!log) return
  const i = log.sets.findIndex((x) => x.exerciseId === set.exerciseId && x.setNumber === set.setNumber)
  if (i >= 0) log.sets[i] = set
  else log.sets.push(set)
  emit()
}

/** Encerrar o treino também fecha a sessão de permanência da catraca. */
export function finishWorkout(logId: string, perceivedEffort: number) {
  const log = state.logs.find((l) => l.id === logId)
  if (!log) return
  log.finished = true
  log.perceivedEffort = perceivedEffort
  endSession(log.memberId)
  emit()
}

export function activeLog(memberId: string, dayId: string): WorkoutLog | undefined {
  return state.logs.find((l) => l.memberId === memberId && l.dayId === dayId && !l.finished)
}

export function prescribeExercise(
  session: Session,
  memberId: string,
  dayId: string,
  exercise: Omit<ExercisePrescription, 'id'>,
) {
  assert(session, 'workout.write')
  if (!canAccessMember(session, memberId)) throw new PermissionError('Aluno fora da sua carteira.')
  const day = programFor(memberId)?.days.find((d) => d.id === dayId)
  if (!day) return
  day.exercises.push({ ...exercise, id: nextId('x') })
  emit()
}

export function removeExercise(session: Session, memberId: string, dayId: string, exerciseId: string) {
  assert(session, 'workout.write')
  const day = programFor(memberId)?.days.find((d) => d.id === dayId)
  if (!day) return
  day.exercises = day.exercises.filter((x) => x.id !== exerciseId)
  emit()
}

export function injuryConflict(member: Member, exerciseName: string, muscle: string): string | null {
  for (const injury of member.injuries) {
    const region = injury.region.toLowerCase()
    const hay = `${exerciseName} ${muscle}`.toLowerCase()
    if (region.includes('lombar') && /terra|agachamento|remada curvada/.test(hay)) {
      return `${member.name.split(' ')[0]} tem restrição lombar — ${injury.restriction}.`
    }
    if (region.includes('joelho') && /leg press|agachamento|extensora|corrida/.test(hay)) {
      return `${member.name.split(' ')[0]} tem restrição no joelho — ${injury.restriction}.`
    }
    if (region.includes('ombro') && /supino|desenvolvimento|elevação/.test(hay)) {
      return `${member.name.split(' ')[0]} tem restrição no ombro — ${injury.restriction}.`
    }
  }
  return null
}

// -----------------------------------------------------------------------------
// GUARDRAILS DE SAÚDE (§7.3) — espelho dos triggers do banco
// -----------------------------------------------------------------------------
export function evaluateWeightGoal(
  member: Member,
  targetKg: number,
  targetDate: string | null,
): { status: 'active' | 'blocked'; reason: string | null; message: string } {
  if (ageOf(member) < 18) {
    return {
      status: 'blocked',
      reason: 'minor_no_weight_goal',
      message:
        'Para menores de 18 anos não definimos meta de peso. Acompanhamos constância e desempenho — que é o que sustenta resultado nessa idade.',
    }
  }

  if (member.heightCm) {
    const targetBmi = bmi(targetKg, member.heightCm)
    if (targetBmi < 18.5) {
      return {
        status: 'blocked',
        reason: 'target_below_healthy_bmi',
        message:
          'Essa meta fica abaixo da faixa de referência da OMS. Vamos conversar com o treinador antes de seguir por aí — dá para montar um objetivo que faça mais sentido.',
      }
    }
  }

  const current = measurementsFor(member.id).at(-1)?.weightKg
  if (current && targetDate) {
    const weeks = Math.max((new Date(targetDate).getTime() - Date.now()) / (7 * 86_400_000), 1)
    const weeklyPct = (((current - targetKg) / current) * 100) / weeks
    if (weeklyPct > 1) {
      return {
        status: 'active',
        reason: 'aggressive_rate_warning',
        message:
          'Esse ritmo é mais agressivo do que o sustentável. Um prazo mais largo costuma dar resultado que fica — e é bem menos sofrido.',
      }
    }
  }

  return { status: 'active', reason: null, message: 'Meta registrada.' }
}

export function setWeightGoal(memberId: string, targetKg: number, targetDate: string | null) {
  const member = getMember(memberId)
  if (!member) return null
  const verdict = evaluateWeightGoal(member, targetKg, targetDate)
  state.goals = state.goals.filter((g) => !(g.memberId === memberId && g.type === 'weight_loss'))
  state.goals.push({
    id: nextId('g'),
    memberId,
    type: 'weight_loss',
    targetValue: targetKg,
    targetDate,
    status: verdict.status,
    blockedReason: verdict.reason,
  })
  emit()
  return verdict
}

export function recordWeight(memberId: string, weightKg: number) {
  state.measurements.push({ memberId, date: new Date().toISOString().slice(0, 10), weightKg })
  emit()
}

export function toggleHideNumbers(memberId: string) {
  const m = getMember(memberId)
  if (!m) return
  m.hideBodyNumbers = !m.hideBodyNumbers
  emit()
}
