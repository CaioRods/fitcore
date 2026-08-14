/**
 * Seed de demonstração.
 *
 * Não é lorem ipsum: é uma academia de bairro plausível, com inadimplência real,
 * uma catraca caída, gente sumida, uma máquina quebrada e um aluno que precisa
 * de liberação médica. Demo com dado perfeito não mostra o produto — mostra o
 * screenshot. O valor do painel aparece quando algo está errado.
 */
import type {
  AccessEvent,
  Alert,
  DashboardSnapshot,
  Device,
  Equipment,
  HealthSummary,
  Invoice,
  LedgerEntry,
  LiveVisitor,
  Member,
  Unit,
  WorkoutAdherence,
} from '../types'

const UNIT: Unit = {
  id: 'a0000000-0000-0000-0000-0000000000a1',
  name: 'Volt — Vila Madalena',
  capacityMax: 90,
  timezone: 'America/Sao_Paulo',
}

/** Hoje às HH:MM, em ISO. Mantém a demo sempre "agora". */
function at(hour: number, minute = 0): string {
  const d = new Date()
  d.setHours(hour, minute, 0, 0)
  return d.toISOString()
}

function daysAgo(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString()
}

function isoDate(offsetDays: number): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return d.toISOString().slice(0, 10)
}

// -----------------------------------------------------------------------------
// Alunos
// -----------------------------------------------------------------------------
const MEMBERS: Member[] = [
  {
    id: 'm-001',
    profileId: 'p-001',
    fullName: 'Beatriz Almeida',
    memberCode: '1042',
    avatarUrl: null,
    phone: '(11) 98812-4477',
    email: 'bia.almeida@email.com',
    birthDate: '1994-03-18',
    joinedAt: '2023-08-14',
    status: 'active',
    planName: 'Mensal Full',
    planPriceCents: 15900,
    contractEndDate: isoDate(4),
    paymentHealth: 'due_soon',
    assignedTrainerName: 'Téo Nakamura',
    daysSinceLastVisit: 0,
    visitsLast30: 18,
    weeklyBaseline: 4.2,
    emergencyContact: { name: 'Marcos Almeida', phone: '(11) 99120-3388', relation: 'irmão' },
  },
  {
    id: 'm-002',
    profileId: 'p-002',
    fullName: 'Caio Ribeiro',
    memberCode: '1108',
    avatarUrl: null,
    phone: '(11) 99640-1122',
    email: 'caio.ribeiro@email.com',
    birthDate: '1988-11-02',
    joinedAt: '2024-01-09',
    status: 'active',
    planName: 'Trimestral',
    planPriceCents: 41900,
    contractEndDate: isoDate(52),
    paymentHealth: 'current',
    assignedTrainerName: null,
    daysSinceLastVisit: 14,
    visitsLast30: 3,
    weeklyBaseline: 3.8,
    emergencyContact: null,
  },
  {
    id: 'm-003',
    profileId: 'p-003',
    fullName: 'Daniela Prado',
    memberCode: '0977',
    avatarUrl: null,
    phone: '(11) 97733-9091',
    email: 'dani.prado@email.com',
    birthDate: '1979-06-27',
    joinedAt: '2022-02-01',
    status: 'active',
    planName: 'Anual',
    planPriceCents: 149000,
    contractEndDate: isoDate(203),
    paymentHealth: 'current',
    assignedTrainerName: 'Téo Nakamura',
    daysSinceLastVisit: 1,
    visitsLast30: 21,
    weeklyBaseline: 5.1,
    emergencyContact: { name: 'Rui Prado', phone: '(11) 98001-2233', relation: 'cônjuge' },
  },
  {
    id: 'm-004',
    profileId: 'p-004',
    fullName: 'Eduardo Fontes',
    memberCode: '1201',
    avatarUrl: null,
    phone: '(11) 96122-7788',
    email: 'edu.fontes@email.com',
    birthDate: '1996-09-30',
    joinedAt: '2025-11-20',
    status: 'active',
    planName: 'Mensal Full',
    planPriceCents: 15900,
    contractEndDate: isoDate(-9),
    paymentHealth: 'overdue',
    assignedTrainerName: null,
    daysSinceLastVisit: 11,
    visitsLast30: 6,
    weeklyBaseline: 2.4,
    emergencyContact: null,
  },
  {
    id: 'm-005',
    profileId: 'p-005',
    fullName: 'Fernanda Lopes',
    memberCode: '0854',
    avatarUrl: null,
    phone: '(11) 98450-6612',
    email: 'fe.lopes@email.com',
    birthDate: '2009-05-12',
    joinedAt: '2026-02-03',
    status: 'active',
    planName: 'Mensal Manhã',
    planPriceCents: 11900,
    contractEndDate: isoDate(18),
    paymentHealth: 'current',
    assignedTrainerName: 'Téo Nakamura',
    daysSinceLastVisit: 2,
    visitsLast30: 12,
    weeklyBaseline: 3.0,
    emergencyContact: { name: 'Cláudia Lopes', phone: '(11) 99800-4411', relation: 'mãe' },
  },
  {
    id: 'm-006',
    profileId: 'p-006',
    fullName: 'Gustavo Menezes',
    memberCode: '1310',
    avatarUrl: null,
    phone: '(11) 97001-3344',
    email: 'gu.menezes@email.com',
    birthDate: '1971-01-24',
    joinedAt: '2026-07-28',
    status: 'active',
    planName: 'Mensal Full',
    planPriceCents: 15900,
    contractEndDate: isoDate(17),
    paymentHealth: 'current',
    assignedTrainerName: 'Téo Nakamura',
    daysSinceLastVisit: 0,
    visitsLast30: 7,
    weeklyBaseline: 1.8,
    emergencyContact: { name: 'Sônia Menezes', phone: '(11) 96777-1200', relation: 'esposa' },
  },
  {
    id: 'm-007',
    profileId: 'p-007',
    fullName: 'Helena Vasques',
    memberCode: '1155',
    avatarUrl: null,
    phone: '(11) 98123-0099',
    email: 'helena.v@email.com',
    birthDate: '1992-08-11',
    joinedAt: '2024-06-15',
    status: 'frozen',
    planName: 'Semestral',
    planPriceCents: 79900,
    contractEndDate: isoDate(88),
    paymentHealth: 'current',
    assignedTrainerName: null,
    daysSinceLastVisit: 34,
    visitsLast30: 0,
    weeklyBaseline: 3.3,
    emergencyContact: null,
  },
  {
    id: 'm-008',
    profileId: 'p-008',
    fullName: 'Igor Salgado',
    memberCode: '1288',
    avatarUrl: null,
    phone: '(11) 99555-7712',
    email: 'igor.salgado@email.com',
    birthDate: '2000-12-05',
    joinedAt: '2026-05-02',
    status: 'active',
    planName: 'Mensal Full',
    planPriceCents: 15900,
    contractEndDate: isoDate(-2),
    paymentHealth: 'overdue',
    assignedTrainerName: 'Téo Nakamura',
    daysSinceLastVisit: 3,
    visitsLast30: 15,
    weeklyBaseline: 4.6,
    emergencyContact: null,
  },
]

// -----------------------------------------------------------------------------
// Quem está na academia agora
// -----------------------------------------------------------------------------
const LIVE: LiveVisitor[] = [
  { membershipId: 'm-001', memberName: 'Beatriz Almeida', avatarUrl: null, checkedInAt: at(new Date().getHours() - 1, 12), healthFlags: [] },
  { membershipId: 'm-006', memberName: 'Gustavo Menezes', avatarUrl: null, checkedInAt: at(new Date().getHours(), 5), healthFlags: ['hipertensão', 'liberação médica pendente'] },
  { membershipId: 'm-003', memberName: 'Daniela Prado', avatarUrl: null, checkedInAt: at(new Date().getHours(), 22), healthFlags: ['restrição lombar'] },
  { membershipId: 'm-002', memberName: 'Caio Ribeiro', avatarUrl: null, checkedInAt: at(new Date().getHours(), 31), healthFlags: [] },
]

// -----------------------------------------------------------------------------
// Heatmap semanal: seg–dom × 05h–21h
// -----------------------------------------------------------------------------
function buildHeatmap(): number[][] {
  // Padrão real de academia: pico às 7h e às 19h, vale entre 14h e 16h,
  // fim de semana só de manhã. É esse vale que vira argumento comercial.
  const weekday = [0.15, 0.55, 0.82, 0.61, 0.34, 0.28, 0.3, 0.36, 0.33, 0.18, 0.14, 0.16, 0.29, 0.58, 0.88, 0.95, 0.72]
  const saturday = [0.05, 0.2, 0.45, 0.58, 0.5, 0.36, 0.22, 0.12, 0.08, 0.05, 0.04, 0.03, 0.03, 0.02, 0.02, 0.01, 0]
  const sunday = saturday.map((v) => v * 0.55)
  const jitter = (v: number, i: number, d: number) =>
    Math.max(0, Math.min(1, v + Math.sin(i * 1.7 + d * 2.3) * 0.05))
  return [
    weekday.map((v, i) => jitter(v, i, 0)),
    weekday.map((v, i) => jitter(v, i, 1)),
    weekday.map((v, i) => jitter(v, i, 2)),
    weekday.map((v, i) => jitter(v, i, 3)),
    weekday.map((v, i) => jitter(v * 0.9, i, 4)),
    saturday,
    sunday,
  ]
}

const DEVICES: Device[] = [
  { id: 'd-1', name: 'Catraca Entrada Principal', vendor: 'control_id', status: 'online', lastHeartbeatAt: at(new Date().getHours(), new Date().getMinutes()) },
  { id: 'd-2', name: 'Catraca Saída', vendor: 'control_id', status: 'online', lastHeartbeatAt: at(new Date().getHours(), new Date().getMinutes()) },
  { id: 'd-3', name: 'Leitor Facial — Sala 2', vendor: 'control_id', status: 'offline', lastHeartbeatAt: daysAgo(0.08) },
]

const ALERTS: Alert[] = [
  {
    id: 'al-1',
    kind: 'device_offline',
    severity: 'critical',
    title: 'Leitor Facial — Sala 2 offline',
    detail: 'Sem heartbeat há 1h54. O agente segue decidindo local; entradas por lá estão sem registro.',
  },
  {
    id: 'al-2',
    kind: 'overdue',
    severity: 'critical',
    title: '2 alunos vencidos',
    detail: 'Eduardo Fontes (9 dias) e Igor Salgado (2 dias). D+7 bloqueia a catraca.',
    href: '/financeiro',
  },
  {
    id: 'al-3',
    kind: 'ghost',
    severity: 'attention',
    title: 'Caio Ribeiro sumiu',
    detail: 'Treinava 3,8×/semana e está há 14 dias sem aparecer. Ligar hoje.',
    href: '/alunos/m-002',
  },
  {
    id: 'al-4',
    kind: 'expiring',
    severity: 'attention',
    title: '3 planos vencem em 7 dias',
    detail: 'Beatriz Almeida, Fernanda Lopes e Gustavo Menezes.',
  },
  {
    id: 'al-5',
    kind: 'equipment',
    severity: 'attention',
    title: 'Leg Press 45° em manutenção',
    detail: '23 alunos com treino ativo usam essa máquina. Substituição sugerida pendente de aprovação.',
    href: '/equipamentos',
  },
  {
    id: 'al-6',
    kind: 'birthday',
    severity: 'info',
    title: 'Aniversário hoje',
    detail: 'Daniela Prado faz 47 anos. Está treinando agora.',
  },
]

const SNAPSHOT: DashboardSnapshot = {
  unit: UNIT,
  liveNow: LIVE,
  today: { entries: 87, exits: 83, peakHour: '19h', weekdayAverage: 79 },
  money: {
    receivedTodayCents: 248_700,
    expectedTodayCents: 63_600,
    overdueTotalCents: 318_000,
    overdueMembers: 2,
  },
  heatmap: buildHeatmap(),
  alerts: ALERTS,
}

// -----------------------------------------------------------------------------
// Financeiro por aluno
// -----------------------------------------------------------------------------
const INVOICES: Record<string, Invoice[]> = {
  'm-001': [
    { id: 'i-11', membershipId: 'm-001', description: 'Mensalidade — set/2026', amountCents: 15900, discountCents: 0, fineCents: 0, interestCents: 0, totalCents: 15900, dueDate: isoDate(4), paidAt: null, status: 'open', paymentMethod: null },
    { id: 'i-12', membershipId: 'm-001', description: 'Mensalidade — ago/2026', amountCents: 15900, discountCents: 0, fineCents: 0, interestCents: 0, totalCents: 15900, dueDate: isoDate(-26), paidAt: daysAgo(27), status: 'paid', paymentMethod: 'pix' },
    { id: 'i-13', membershipId: 'm-001', description: 'Avaliação física', amountCents: 8000, discountCents: 8000, fineCents: 0, interestCents: 0, totalCents: 0, dueDate: isoDate(-40), paidAt: daysAgo(40), status: 'paid', paymentMethod: 'cash' },
  ],
  'm-004': [
    { id: 'i-41', membershipId: 'm-004', description: 'Mensalidade — ago/2026', amountCents: 15900, discountCents: 0, fineCents: 318, interestCents: 143, totalCents: 16361, dueDate: isoDate(-9), paidAt: null, status: 'overdue', paymentMethod: null },
    { id: 'i-42', membershipId: 'm-004', description: 'Mensalidade — jul/2026', amountCents: 15900, discountCents: 0, fineCents: 0, interestCents: 0, totalCents: 15900, dueDate: isoDate(-39), paidAt: daysAgo(36), status: 'paid', paymentMethod: 'boleto' },
  ],
}

const LEDGER: Record<string, LedgerEntry[]> = {
  'm-001': [
    { id: 'l-1', entryType: 'charge', amountCents: 15900, occurredAt: daysAgo(0.2), actorName: 'Sistema', reason: 'Fatura set/2026 gerada' },
    { id: 'l-2', entryType: 'payment', amountCents: 15900, occurredAt: daysAgo(27), actorName: 'Gateway (PIX)', reason: 'Mensalidade ago/2026' },
    { id: 'l-3', entryType: 'adjustment', amountCents: -8000, occurredAt: daysAgo(40), actorName: 'Rita (recepção)', reason: 'Cortesia avaliação física — campanha de aniversário' },
  ],
  'm-004': [
    { id: 'l-4', entryType: 'fee', amountCents: 461, occurredAt: daysAgo(2), actorName: 'Sistema', reason: 'Multa 2% + juros 1% a.m.' },
    { id: 'l-5', entryType: 'charge', amountCents: 15900, occurredAt: daysAgo(39), actorName: 'Sistema', reason: 'Fatura ago/2026 gerada' },
    { id: 'l-6', entryType: 'payment', amountCents: 15900, occurredAt: daysAgo(36), actorName: 'Gateway (boleto)', reason: 'Mensalidade jul/2026' },
  ],
}

const ACCESS: Record<string, AccessEvent[]> = {
  'm-001': [
    { id: 'a-1', membershipId: 'm-001', memberName: 'Beatriz Almeida', deviceName: 'Catraca Entrada Principal', direction: 'in', result: 'granted', occurredAt: at(new Date().getHours() - 1, 12), decidedOffline: false },
    { id: 'a-2', membershipId: 'm-001', memberName: 'Beatriz Almeida', deviceName: 'Catraca Saída', direction: 'out', result: 'granted', occurredAt: daysAgo(1.6), decidedOffline: false },
    { id: 'a-3', membershipId: 'm-001', memberName: 'Beatriz Almeida', deviceName: 'Catraca Entrada Principal', direction: 'in', result: 'granted', occurredAt: daysAgo(1.7), decidedOffline: true },
  ],
  'm-004': [
    { id: 'a-4', membershipId: 'm-004', memberName: 'Eduardo Fontes', deviceName: 'Catraca Entrada Principal', direction: 'in', result: 'denied_overdue', occurredAt: daysAgo(2.4), decidedOffline: false },
    { id: 'a-5', membershipId: 'm-004', memberName: 'Eduardo Fontes', deviceName: 'Catraca Entrada Principal', direction: 'in', result: 'manual_override', occurredAt: daysAgo(5.3), decidedOffline: false },
    { id: 'a-6', membershipId: 'm-004', memberName: 'Eduardo Fontes', deviceName: 'Catraca Entrada Principal', direction: 'in', result: 'granted', occurredAt: daysAgo(11.2), decidedOffline: false },
  ],
}

const ADHERENCE: Record<string, WorkoutAdherence> = {
  'm-001': {
    programName: 'Hipertrofia ABC — Fase 2',
    goal: 'Hipertrofia',
    splitType: 'ABC',
    prescribedPerWeek: 5,
    doneLast4Weeks: 18,
    expectedLast4Weeks: 20,
    mostSkipped: { exercise: 'Leg Press 45°', reason: 'máquina ocupada', times: 4 },
    loadProgress: [
      { exercise: 'Supino reto', from: 32, to: 40 },
      { exercise: 'Agachamento livre', from: 45, to: 60 },
      { exercise: 'Remada curvada', from: 30, to: 34 },
      { exercise: 'Desenvolvimento', from: 18, to: 20 },
    ],
  },
  'm-004': {
    programName: 'Full Body — Iniciante',
    goal: 'Saúde geral',
    splitType: 'Full body',
    prescribedPerWeek: 3,
    doneLast4Weeks: 6,
    expectedLast4Weeks: 12,
    mostSkipped: { exercise: 'Agachamento livre', reason: 'dor', times: 3 },
    loadProgress: [{ exercise: 'Leg press', from: 60, to: 60 }],
  },
}

function buildBodyPoints(start: number, drift: number, n = 26): { date: string; weightKg: number; bodyFatPct: number | null }[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (n - 1 - i) * 7)
    // Ruído de hidratação: é exatamente isso que a linha de tendência esconde.
    const noise = Math.sin(i * 2.1) * 0.9 + Math.cos(i * 0.7) * 0.5
    return {
      date: d.toISOString().slice(0, 10),
      weightKg: Number((start + drift * i + noise).toFixed(1)),
      bodyFatPct: i % 4 === 0 ? Number((26 - i * 0.18).toFixed(1)) : null,
    }
  })
}

const HEALTH: Record<string, HealthSummary> = {
  'm-001': {
    heightCm: 168,
    points: buildBodyPoints(71, -0.18),
    bmi: 23.4,
    parqRiskLevel: 'low',
    parqExpiresAt: isoDate(140),
    medicalClearanceRequired: false,
    medicalClearanceUrl: null,
    conditions: [],
    injuries: [],
    hideBodyNumbers: false,
    isMinor: false,
  },
  'm-006': {
    heightCm: 174,
    points: buildBodyPoints(103, -0.12),
    bmi: 34.0,
    parqRiskLevel: 'high',
    parqExpiresAt: isoDate(300),
    medicalClearanceRequired: true,
    medicalClearanceUrl: null,
    conditions: ['hipertensão'],
    injuries: [{ region: 'joelho direito', restriction: 'sem impacto' }],
    hideBodyNumbers: false,
    isMinor: false,
  },
  'm-005': {
    heightCm: 162,
    points: [],
    bmi: null,
    parqRiskLevel: 'low',
    parqExpiresAt: isoDate(210),
    medicalClearanceRequired: false,
    medicalClearanceUrl: null,
    conditions: [],
    injuries: [],
    hideBodyNumbers: false,
    isMinor: true,
  },
  'm-003': {
    heightCm: 165,
    points: buildBodyPoints(64, 0.02),
    bmi: 23.5,
    parqRiskLevel: 'moderate',
    parqExpiresAt: isoDate(-12),
    medicalClearanceRequired: false,
    medicalClearanceUrl: null,
    conditions: [],
    injuries: [{ region: 'lombar', restriction: 'sem levantamento terra' }],
    hideBodyNumbers: true,
    isMinor: false,
  },
}

const EQUIPMENT: Equipment[] = [
  { id: 'e-1', name: 'Leg Press 45°', category: 'machine', muscleGroups: ['quadríceps', 'glúteos'], status: 'maintenance', locationTag: 'Sala 2, fila B', maintenanceNote: 'Cabo de aço com desgaste — peça encomendada', affectedMembers: 23 },
  { id: 'e-2', name: 'Supino reto com barra', category: 'free_weight', muscleGroups: ['peitoral', 'tríceps'], status: 'available', locationTag: 'Sala 1, fila A', maintenanceNote: null, affectedMembers: 0 },
  { id: 'e-3', name: 'Esteira Life Fitness #4', category: 'cardio', muscleGroups: ['cardio'], status: 'broken', locationTag: 'Mezanino', maintenanceNote: 'Painel não liga. Assistência agendada para sexta.', affectedMembers: 8 },
  { id: 'e-4', name: 'Cadeira extensora', category: 'machine', muscleGroups: ['quadríceps'], status: 'available', locationTag: 'Sala 2, fila A', maintenanceNote: null, affectedMembers: 0 },
  { id: 'e-5', name: 'Puxada frontal', category: 'machine', muscleGroups: ['dorsal', 'bíceps'], status: 'available', locationTag: 'Sala 1, fila C', maintenanceNote: null, affectedMembers: 0 },
  { id: 'e-6', name: 'Smith machine', category: 'machine', muscleGroups: ['quadríceps', 'glúteos', 'peitoral'], status: 'available', locationTag: 'Sala 2, fila C', maintenanceNote: null, affectedMembers: 0 },
]

export const mockDb = {
  unit: UNIT,
  members: MEMBERS,
  snapshot: SNAPSHOT,
  devices: DEVICES,
  invoices: INVOICES,
  ledger: LEDGER,
  access: ACCESS,
  adherence: ADHERENCE,
  health: HEALTH,
  equipment: EQUIPMENT,
}
