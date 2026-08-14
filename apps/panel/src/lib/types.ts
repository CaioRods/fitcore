/**
 * Espelho tipado do schema em supabase/migrations.
 *
 * Provisório: quando o Supabase estiver de pé, isto vira `supabase gen types`
 * num pacote compartilhado entre painel, app e agente (§12 do briefing). Até lá,
 * escrito à mão seguindo o schema — as regras que importam já valem aqui.
 *
 * REGRA: dinheiro é `number` de CENTAVOS, inteiro. Nenhum float, nenhum real.
 * O tipo `Cents` existe para que um `price * 1.1` esquecido doa aos olhos.
 */
export type Cents = number

export type UUID = string

export type Role = 'owner' | 'manager' | 'receptionist' | 'trainer' | 'member'

export type MembershipStatus = 'active' | 'suspended' | 'frozen' | 'cancelled'

/** Verde / âmbar / vermelho do cabeçalho da ficha (§4.2). */
export type PaymentHealth = 'current' | 'due_soon' | 'overdue'

export interface Unit {
  id: UUID
  name: string
  capacityMax: number
  timezone: string
}

export interface Member {
  id: UUID
  profileId: UUID
  fullName: string
  memberCode: string
  avatarUrl: string | null
  phone: string
  email: string
  birthDate: string
  joinedAt: string
  status: MembershipStatus
  planName: string
  planPriceCents: Cents
  contractEndDate: string
  paymentHealth: PaymentHealth
  assignedTrainerName: string | null
  /** Dias desde o último check-in. null = nunca apareceu. */
  daysSinceLastVisit: number | null
  /** Frequência dos últimos 30 dias. */
  visitsLast30: number
  /** Média de visitas/semana no histórico da PESSOA, não da academia (§8.1). */
  weeklyBaseline: number
  emergencyContact: { name: string; phone: string; relation: string } | null
}

/**
 * Convite de acesso ao app.
 *
 * Nasce junto com o cadastro: o aluno não "cria conta", ele reivindica um
 * vínculo que a academia já criou. O mesmo formato que o app do aluno lê em
 * `joinByCode` — se os dois lados divergirem, o QR do balcão não abre o app.
 */
export interface Invite {
  code: string
  membershipId: UUID
  login: string
  password: string
  createdAt: string
  usedAt: string | null
}

export interface LiveVisitor {
  membershipId: UUID
  memberName: string
  avatarUrl: string | null
  checkedInAt: string
  /** Restrições de saúde visíveis para quem está no balcão (§11.2). */
  healthFlags: string[]
}

export interface Invoice {
  id: UUID
  membershipId: UUID
  description: string
  amountCents: Cents
  discountCents: Cents
  fineCents: Cents
  interestCents: Cents
  totalCents: Cents
  dueDate: string
  paidAt: string | null
  status: 'open' | 'paid' | 'overdue' | 'cancelled' | 'refunded' | 'partial'
  paymentMethod: string | null
}

export interface LedgerEntry {
  id: UUID
  entryType: 'charge' | 'payment' | 'refund' | 'chargeback' | 'adjustment' | 'fee'
  amountCents: Cents
  occurredAt: string
  actorName: string | null
  reason: string | null
}

export interface AccessEvent {
  id: UUID
  membershipId: UUID
  memberName: string
  deviceName: string
  direction: 'in' | 'out' | 'unknown'
  result:
    | 'granted'
    | 'denied_overdue'
    | 'denied_expired'
    | 'denied_no_credential'
    | 'denied_outside_hours'
    | 'denied_capacity'
    | 'denied_suspended'
    | 'denied_unknown_user'
    | 'manual_override'
    | 'tailgating_suspected'
  occurredAt: string
  decidedOffline: boolean
}

export interface Device {
  id: UUID
  name: string
  vendor: 'control_id' | 'topdata' | 'henry' | 'virtual'
  status: 'online' | 'offline' | 'error' | 'maintenance' | 'unknown'
  lastHeartbeatAt: string
}

export interface Equipment {
  id: UUID
  name: string
  category: string
  muscleGroups: string[]
  status: 'available' | 'maintenance' | 'broken' | 'retired'
  locationTag: string
  maintenanceNote: string | null
  /** Alunos com treino ativo que usa esta máquina — a conta que dói. */
  affectedMembers: number
}

export interface WorkoutAdherence {
  programName: string
  goal: string
  splitType: string
  prescribedPerWeek: number
  doneLast4Weeks: number
  expectedLast4Weeks: number
  /** Exercício que o aluno mais pula, com o motivo mais frequente (§5.2). */
  mostSkipped: { exercise: string; reason: string; times: number } | null
  loadProgress: { exercise: string; from: number; to: number }[]
}

export interface BodyPoint {
  date: string
  weightKg: number
  bodyFatPct: number | null
}

export interface HealthSummary {
  heightCm: number
  points: BodyPoint[]
  /** Cru. Quem decide como exibir é a UI, com o cuidado da §7. */
  bmi: number | null
  parqRiskLevel: 'low' | 'moderate' | 'high'
  parqExpiresAt: string | null
  medicalClearanceRequired: boolean
  medicalClearanceUrl: string | null
  conditions: string[]
  injuries: { region: string; restriction: string }[]
  /** Modo "ocultar números" (§7.3). A UI respeita sem discutir. */
  hideBodyNumbers: boolean
  isMinor: boolean
}

export interface Alert {
  id: string
  kind: 'device_offline' | 'expiring' | 'birthday' | 'ghost' | 'equipment' | 'overdue'
  severity: 'critical' | 'attention' | 'info'
  title: string
  detail: string
  href?: string
}

export interface DashboardSnapshot {
  unit: Unit
  liveNow: LiveVisitor[]
  today: {
    entries: number
    exits: number
    peakHour: string
    weekdayAverage: number
  }
  money: {
    receivedTodayCents: Cents
    expectedTodayCents: Cents
    overdueTotalCents: Cents
    overdueMembers: number
  }
  /** Matriz dia × hora, 7 × 17 (05h–21h), densidade 0..1. */
  heatmap: number[][]
  alerts: Alert[]
}
