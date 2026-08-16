/**
 * Estado mutável do painel.
 *
 * O `mockDb` nasceu como semente de leitura. Isto o transforma em algo que
 * aceita escrita: cadastrar um aluno faz ele aparecer na lista, dar baixa numa
 * fatura muda o dashboard, quebrar uma máquina cria o alerta. Sem isso os
 * botões seriam enfeite — e um botão que não faz nada é pior do que botão
 * nenhum, porque a recepcionista clica, acha que salvou, e não salvou.
 *
 * Persistimos em `localStorage` porque a demonstração precisa sobreviver ao
 * F5: quem cadastra um aluno e recarrega a página espera encontrá-lo lá.
 *
 * Quando o Supabase entrar, este arquivo vira chamadas ao client. A fronteira
 * é `api` em `./index` — nenhum componente conhece este módulo.
 */
import { mockDb } from './mock'
import { publishInvite } from './cloud'
import type {
  AccessEvent,
  Alert,
  Equipment,
  Invite,
  Invoice,
  LedgerEntry,
  Member,
  MembershipStatus,
} from '../types'

// -----------------------------------------------------------------------------
// Assinatura
// -----------------------------------------------------------------------------
type Listener = () => void
const listeners = new Set<Listener>()

/** O painel inteiro reage a isto: `main.tsx` invalida o cache do React Query. */
export function subscribe(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function emit() {
  persist()
  for (const fn of listeners) fn()
}

// -----------------------------------------------------------------------------
// Persistência
// -----------------------------------------------------------------------------
/**
 * A versão faz parte da chave. Quando a semente muda, o estado salvo do
 * navegador ficaria inconsistente com ela — melhor descartar do que exibir uma
 * mistura das duas.
 */
const STORAGE_KEY = 'fitcore.panel.v1'

interface Persisted {
  members: Member[]
  invites: Invite[]
  invoices: Record<string, Invoice[]>
  ledger: Record<string, LedgerEntry[]>
  access: Record<string, AccessEvent[]>
  equipment: Equipment[]
  liveNow: typeof mockDb.snapshot.liveNow
  money: typeof mockDb.snapshot.money
  seq: number
}

export const db = {
  ...mockDb,
  invites: [] as Invite[],
}

let seq = 500

function persist() {
  try {
    const snapshot: Persisted = {
      members: db.members,
      invites: db.invites,
      invoices: db.invoices,
      ledger: db.ledger,
      access: db.access,
      equipment: db.equipment,
      liveNow: db.snapshot.liveNow,
      money: db.snapshot.money,
      seq,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
  } catch {
    // Aba anônima, cota estourada, storage bloqueado: a sessão segue em
    // memória. Perder a persistência não pode derrubar a tela.
  }
}

export function restore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const saved = JSON.parse(raw) as Persisted
    db.members = saved.members
    db.invites = saved.invites
    db.invoices = saved.invoices
    db.ledger = saved.ledger
    db.access = saved.access
    db.equipment = saved.equipment
    db.snapshot.liveNow = saved.liveNow
    db.snapshot.money = saved.money
    seq = saved.seq
    rebuildAlerts()
  } catch {
    localStorage.removeItem(STORAGE_KEY)
  }
}

/** Volta a demo ao estado de fábrica. Existe para a tela de configurações. */
export function resetToSeed() {
  localStorage.removeItem(STORAGE_KEY)
  location.reload()
}

const nextId = (prefix: string) => `${prefix}-${++seq}`
const nowIso = () => new Date().toISOString()
const today = () => new Date().toISOString().slice(0, 10)

// -----------------------------------------------------------------------------
// Convites: código, login e o payload do QR
// -----------------------------------------------------------------------------
/**
 * Código curto, ditável por telefone.
 *
 * Sem 0/O e sem 1/I: o aluno lê do papel amassado e a recepcionista escuta pelo
 * telefone. Alfabeto ambíguo transforma isso em ligação repetida.
 *
 * Precisa bater com `generateCode` do app do aluno — os dois leem o mesmo
 * código.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function generateCode(gymName: string): string {
  const prefix = gymName.replace(/[^a-zA-ZÀ-ú]/g, '').slice(0, 4).toUpperCase() || 'GYM'
  let suffix = ''
  for (let i = 0; i < 5; i++) {
    suffix += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  }
  return `${prefix}-${suffix}`
}

/**
 * Conteúdo do QR — o mesmo formato que `joinByCode` do app aceita.
 *
 * Esquema próprio para o app reconhecer o destino; um leitor genérico ainda
 * mostra algo legível em vez de lixo binário.
 */
export function qrPayload(invite: Invite): string {
  return `fitcore://join?gym=${db.unit.id}&code=${invite.code}`
}

function loginFromName(name: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z\s]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join('.')
  // Homônimos existem. Sufixo numérico antes de deixar dois logins iguais —
  // dois alunos com a mesma credencial é um entrando na conta do outro.
  if (!db.invites.some((i) => i.login === base)) return base
  let n = 2
  while (db.invites.some((i) => i.login === `${base}${n}`)) n++
  return `${base}${n}`
}

export function inviteFor(membershipId: string): Invite | undefined {
  return db.invites.find((i) => i.membershipId === membershipId)
}

/** Segunda via: invalida o anterior. Código velho circulando é porta aberta. */
export function regenerateInvite(membershipId: string): Invite {
  db.invites = db.invites.filter((i) => i.membershipId !== membershipId)
  const member = db.members.find((m) => m.id === membershipId)
  const invite: Invite = {
    code: generateCode(db.unit.name),
    membershipId,
    login: member ? loginFromName(member.fullName) : `aluno${seq}`,
    password: randomPassword(),
    createdAt: nowIso(),
    usedAt: null,
  }
  db.invites.push(invite)
  emit()
  // A segunda via só serve se o aplicativo do aluno enxergar o código novo.
  if (member) void publishInvite(invite, member, db.unit)
  return invite
}

function randomPassword(): string {
  return Math.random().toString(36).slice(2, 8)
}

// -----------------------------------------------------------------------------
// Alunos
// -----------------------------------------------------------------------------
/**
 * Consulta de CPF na plataforma inteira.
 *
 * A pessoa é global (§2.1): quem já treina em outra unidade da rede não é
 * recadastrado — o vínculo novo herda o histórico de treino e a triagem de
 * saúde que já existem. Aqui a busca é local por falta de servidor; a forma da
 * resposta já é a definitiva.
 */
export function lookupCpf(cpf: string): { name: string; unit: string; phone: string; birthDate: string } | null {
  const digits = cpf.replace(/\D/g, '')
  if (digits.length !== 11) return null
  // Semente: o CPF do cadastro herda os últimos 4 dígitos do código do aluno.
  const found = db.members.find((m) => digits.endsWith(m.memberCode))
  if (!found) return null
  return {
    name: found.fullName,
    unit: 'Volt — Pinheiros',
    phone: found.phone,
    birthDate: found.birthDate,
  }
}

export interface NewMemberInput {
  fullName: string
  cpf: string
  phone: string
  email: string
  birthDate: string
  planName: string
  planPriceCents: number
  dueDay: number
  paymentMethod: string
  firstChargeCents: number
  firstDueDate: string
  contractEndDate: string
  avatarUrl: string | null
  password: string
}

/**
 * Cadastro. Devolve o convite junto porque é ele que vira QR na tela e código
 * no WhatsApp — a recepcionista não pode ter que ir procurar numa segunda tela.
 */
export function createMember(input: NewMemberInput): { member: Member; invite: Invite } {
  const member: Member = {
    id: nextId('m'),
    profileId: nextId('p'),
    fullName: input.fullName.trim(),
    memberCode: String(1400 + seq),
    avatarUrl: input.avatarUrl,
    phone: input.phone,
    email: input.email,
    birthDate: input.birthDate,
    joinedAt: today(),
    status: 'active',
    planName: input.planName,
    planPriceCents: input.planPriceCents,
    contractEndDate: input.contractEndDate,
    paymentHealth: 'current',
    assignedTrainerName: null,
    daysSinceLastVisit: null,
    visitsLast30: 0,
    // Ainda não há histórico: a linha de base nasce zerada e o §8.1 só passa a
    // valer quando a pessoa tiver frequência própria para comparar.
    weeklyBaseline: 0,
    emergencyContact: null,
  }
  db.members = [...db.members, member]

  const invite: Invite = {
    code: generateCode(db.unit.name),
    membershipId: member.id,
    login: loginFromName(member.fullName),
    password: input.password || randomPassword(),
    createdAt: nowIso(),
    usedAt: null,
  }
  db.invites.push(invite)

  db.invoices[member.id] = [
    {
      id: nextId('i'),
      membershipId: member.id,
      description: 'Primeira mensalidade (proporcional)',
      amountCents: input.firstChargeCents,
      discountCents: 0,
      fineCents: 0,
      interestCents: 0,
      totalCents: input.firstChargeCents,
      dueDate: input.firstDueDate,
      paidAt: null,
      status: 'open',
      paymentMethod: input.paymentMethod,
    },
  ]

  db.ledger[member.id] = [
    {
      id: nextId('l'),
      entryType: 'charge',
      amountCents: input.firstChargeCents,
      occurredAt: nowIso(),
      actorName: 'Rita (recepção)',
      reason: `Matrícula — ${input.planName}`,
    },
  ]

  db.snapshot.money.expectedTodayCents += input.firstChargeCents
  rebuildAlerts()
  emit()

  // Sem aguardar: a matrícula já está feita, e a recepcionista não pode ficar
  // olhando um botão girando por causa de um processo auxiliar.
  void publishInvite(invite, member, db.unit)

  return { member, invite }
}

/** Reemite na nuvem — usado quando o aluno diz que o código não abre o app. */
export function republishInvite(membershipId: string): Promise<boolean> {
  const invite = inviteFor(membershipId)
  const member = db.members.find((m) => m.id === membershipId)
  if (!invite || !member) return Promise.resolve(false)
  return publishInvite(invite, member, db.unit)
}

export function updateMember(id: string, patch: Partial<Member>) {
  db.members = db.members.map((m) => (m.id === id ? { ...m, ...patch } : m))
  rebuildAlerts()
  emit()
}

/**
 * Mudança de situação do vínculo.
 *
 * Congelar não é cancelar: o contrato estende pelo tempo parado em vez de
 * simplesmente parar de cobrar. Quem congela 30 dias volta com 30 dias a mais,
 * e é isso que separa uma pausa de uma perda de cliente.
 */
export function setMemberStatus(id: string, status: MembershipStatus, freezeDays = 0) {
  const member = db.members.find((m) => m.id === id)
  if (!member) return

  let contractEndDate = member.contractEndDate
  if (status === 'frozen' && freezeDays > 0) {
    const end = new Date(`${member.contractEndDate}T12:00:00`)
    end.setDate(end.getDate() + freezeDays)
    contractEndDate = end.toISOString().slice(0, 10)
  }

  updateMember(id, { status, contractEndDate })

  const reason: Record<MembershipStatus, string> = {
    frozen: `Congelado por ${freezeDays} dias — contrato estendido até ${contractEndDate}`,
    active: 'Vínculo reativado',
    suspended: 'Vínculo suspenso',
    cancelled: 'Vínculo cancelado',
  }
  pushLedger(id, {
    entryType: 'adjustment',
    amountCents: 0,
    reason: reason[status],
  })

  // Quem sai do ativo não pode continuar contado como presente: a catraca
  // fecharia para ele e a lista mentiria para quem está no balcão.
  if (status !== 'active') {
    db.snapshot.liveNow = db.snapshot.liveNow.filter((v) => v.membershipId !== id)
  }
  emit()
}

function pushLedger(membershipId: string, entry: Omit<LedgerEntry, 'id' | 'occurredAt' | 'actorName'> & { actorName?: string }) {
  const list = db.ledger[membershipId] ?? []
  db.ledger[membershipId] = [
    {
      id: nextId('l'),
      occurredAt: nowIso(),
      actorName: entry.actorName ?? 'Rita (recepção)',
      entryType: entry.entryType,
      amountCents: entry.amountCents,
      reason: entry.reason,
    },
    ...list,
  ]
}

/**
 * Renovação. Soma o período ao fim do contrato atual, não à data de hoje —
 * quem renova três dias antes do vencimento não pode perder esses três dias.
 */
export function renewContract(id: string, months: number) {
  const member = db.members.find((m) => m.id === id)
  if (!member) return
  const base = new Date(`${member.contractEndDate}T12:00:00`)
  const start = base.getTime() > Date.now() ? base : new Date()
  const end = new Date(start)
  end.setMonth(end.getMonth() + months)
  const contractEndDate = end.toISOString().slice(0, 10)

  updateMember(id, { contractEndDate, status: 'active' })
  const invoice = openInvoice(id, {
    description: `Renovação — ${months} ${months === 1 ? 'mês' : 'meses'}`,
    amountCents: member.planPriceCents * months,
    dueDate: today(),
  })
  emit()
  return invoice
}

// -----------------------------------------------------------------------------
// Financeiro
// -----------------------------------------------------------------------------
export function openInvoice(
  membershipId: string,
  input: { description: string; amountCents: number; dueDate: string },
): Invoice {
  const invoice: Invoice = {
    id: nextId('i'),
    membershipId,
    description: input.description,
    amountCents: input.amountCents,
    discountCents: 0,
    fineCents: 0,
    interestCents: 0,
    totalCents: input.amountCents,
    dueDate: input.dueDate,
    paidAt: null,
    status: 'open',
    paymentMethod: null,
  }
  db.invoices[membershipId] = [invoice, ...(db.invoices[membershipId] ?? [])]
  pushLedger(membershipId, {
    entryType: 'charge',
    amountCents: input.amountCents,
    reason: input.description,
  })
  emit()
  return invoice
}

/**
 * Baixa de pagamento.
 *
 * Espelha `app.settle_invoice` do banco: pagamento parcial não vira "pago", e
 * quem quita atrasado volta a poder passar na catraca no mesmo instante — a
 * pessoa está no balcão esperando para entrar.
 */
export function settleInvoice(
  invoiceId: string,
  membershipId: string,
  method: string,
): 'paid' | 'partial' | 'already_paid' {
  const list = db.invoices[membershipId]
  const invoice = list?.find((i) => i.id === invoiceId)
  if (!invoice) return 'already_paid'
  if (invoice.status === 'paid') return 'already_paid'

  invoice.status = 'paid'
  invoice.paidAt = nowIso()
  invoice.paymentMethod = method

  pushLedger(membershipId, {
    entryType: 'payment',
    amountCents: invoice.totalCents,
    reason: `${invoice.description} — ${method}`,
  })

  db.snapshot.money.receivedTodayCents += invoice.totalCents

  const stillOwing = (db.invoices[membershipId] ?? []).some(
    (i) => i.status === 'open' || i.status === 'overdue' || i.status === 'partial',
  )
  if (!stillOwing) {
    const wasOverdue = db.members.find((m) => m.id === membershipId)?.paymentHealth === 'overdue'
    if (wasOverdue) {
      db.snapshot.money.overdueTotalCents = Math.max(
        0,
        db.snapshot.money.overdueTotalCents - invoice.totalCents,
      )
      db.snapshot.money.overdueMembers = Math.max(0, db.snapshot.money.overdueMembers - 1)
    }
    updateMember(membershipId, { paymentHealth: 'current' })
  }

  emit()
  return 'paid'
}

/** Cortesia, desconto retroativo, correção de lançamento errado. */
export function adjustInvoice(invoiceId: string, membershipId: string, discountCents: number, reason: string) {
  const invoice = db.invoices[membershipId]?.find((i) => i.id === invoiceId)
  if (!invoice) return
  invoice.discountCents += discountCents
  invoice.totalCents = Math.max(
    0,
    invoice.amountCents - invoice.discountCents + invoice.fineCents + invoice.interestCents,
  )
  pushLedger(membershipId, { entryType: 'adjustment', amountCents: -discountCents, reason })
  emit()
}

// -----------------------------------------------------------------------------
// Equipamentos
// -----------------------------------------------------------------------------
export function createEquipment(input: {
  name: string
  category: string
  muscleGroups: string[]
  locationTag: string
}): Equipment {
  const eq: Equipment = {
    id: nextId('e'),
    name: input.name.trim(),
    category: input.category,
    muscleGroups: input.muscleGroups,
    status: 'available',
    locationTag: input.locationTag,
    maintenanceNote: null,
    affectedMembers: 0,
  }
  db.equipment = [...db.equipment, eq]
  emit()
  return eq
}

export function updateEquipment(id: string, patch: Partial<Equipment>) {
  db.equipment = db.equipment.map((e) => (e.id === id ? { ...e, ...patch } : e))
  rebuildAlerts()
  emit()
}

export function setEquipmentStatus(id: string, status: Equipment['status'], note?: string) {
  const eq = db.equipment.find((e) => e.id === id)
  if (!eq) return
  updateEquipment(id, {
    status,
    // Voltar a funcionar apaga a nota: nota de manutenção antiga em máquina boa
    // é ruído que ensina a ignorar o campo.
    maintenanceNote: status === 'available' ? null : (note ?? eq.maintenanceNote),
  })
}

export function deleteEquipment(id: string) {
  db.equipment = db.equipment.filter((e) => e.id !== id)
  rebuildAlerts()
  emit()
}

/**
 * Substituição sugerida para uma máquina fora de operação.
 *
 * Mesmo grupo muscular, disponível agora. É a conta que o treinador faria à
 * mão para cada aluno afetado — e que ele não faz, por isso o aluno chega e
 * descobre a máquina quebrada sozinho.
 */
export function suggestReplacements(): { down: Equipment; replacement: Equipment | null }[] {
  const available = db.equipment.filter((e) => e.status === 'available')
  return db.equipment
    .filter((e) => e.status === 'maintenance' || e.status === 'broken')
    .map((down) => ({
      down,
      replacement:
        available.find((a) => a.muscleGroups.some((g) => down.muscleGroups.includes(g))) ?? null,
    }))
}

/** Aprovação em lote: o treinador confirma de uma vez e o app do aluno atualiza. */
export function approveReplacements(): number {
  const pending = suggestReplacements().filter((r) => r.replacement)
  for (const { down } of pending) {
    updateEquipment(down.id, { affectedMembers: 0 })
  }
  emit()
  return pending.length
}

// -----------------------------------------------------------------------------
// Catraca (liberação manual pelo balcão)
// -----------------------------------------------------------------------------
/**
 * Liberação manual.
 *
 * Nunca some do registro: quem liberou, para quem e quando. A porta destrancada
 * "sem deixar rastro" é como o desvio começa.
 */
export function manualRelease(membershipId: string, deviceName: string): AccessEvent {
  const member = db.members.find((m) => m.id === membershipId)
  const event: AccessEvent = {
    id: nextId('a'),
    membershipId,
    memberName: member?.fullName ?? 'Desconhecido',
    deviceName,
    direction: 'in',
    result: 'manual_override',
    occurredAt: nowIso(),
    decidedOffline: false,
  }
  db.access[membershipId] = [event, ...(db.access[membershipId] ?? [])]
  checkIn(membershipId)
  return event
}

export function checkIn(membershipId: string) {
  const member = db.members.find((m) => m.id === membershipId)
  if (!member) return
  if (db.snapshot.liveNow.some((v) => v.membershipId === membershipId)) return
  db.snapshot.liveNow = [
    ...db.snapshot.liveNow,
    {
      membershipId,
      memberName: member.fullName,
      avatarUrl: member.avatarUrl,
      checkedInAt: nowIso(),
      healthFlags: db.health[membershipId]?.conditions ?? [],
    },
  ]
  db.snapshot.today.entries += 1
  updateMember(membershipId, {
    daysSinceLastVisit: 0,
    visitsLast30: member.visitsLast30 + 1,
  })
  emit()
}

export function checkOut(membershipId: string) {
  db.snapshot.liveNow = db.snapshot.liveNow.filter((v) => v.membershipId !== membershipId)
  db.snapshot.today.exits += 1
  emit()
}

// -----------------------------------------------------------------------------
// Alertas derivados
// -----------------------------------------------------------------------------
/**
 * Os alertas não são uma lista escrita à mão: são consequência do estado.
 *
 * Se fossem fixos, dar baixa numa fatura deixaria o alerta de inadimplência na
 * tela — e o painel passaria a mentir logo no primeiro clique de quem o usa.
 */
function rebuildAlerts() {
  const alerts: Alert[] = []

  const offline = db.devices.filter((d) => d.status !== 'online')
  for (const d of offline) {
    alerts.push({
      id: `al-dev-${d.id}`,
      kind: 'device_offline',
      severity: 'critical',
      title: `${d.name} offline`,
      detail: 'O agente segue decidindo local; entradas por lá estão sem registro.',
      href: '/catraca',
    })
  }

  const overdue = db.members.filter((m) => m.paymentHealth === 'overdue')
  if (overdue.length > 0) {
    alerts.push({
      id: 'al-overdue',
      kind: 'overdue',
      severity: 'critical',
      title: `${overdue.length} ${overdue.length === 1 ? 'aluno vencido' : 'alunos vencidos'}`,
      detail: `${overdue.map((m) => m.fullName).join(', ')}. D+7 bloqueia a catraca.`,
      href: '/financeiro',
    })
  }

  // Sumiço é relativo à pessoa (§8.1): quem treina 4×/semana some em 10 dias,
  // quem treina 1× não. Comparar todo mundo com a média da academia produz
  // alerta para quem está bem e silêncio para quem está saindo.
  const ghosts = db.members.filter(
    (m) =>
      m.status === 'active' &&
      m.weeklyBaseline >= 2 &&
      m.daysSinceLastVisit !== null &&
      m.daysSinceLastVisit > Math.max(7, 21 / m.weeklyBaseline),
  )
  for (const g of ghosts) {
    alerts.push({
      id: `al-ghost-${g.id}`,
      kind: 'ghost',
      severity: 'attention',
      title: `${g.fullName} sumiu`,
      detail: `Treinava ${g.weeklyBaseline.toFixed(1)}×/semana e está há ${g.daysSinceLastVisit} dias sem aparecer. Ligar hoje.`,
      href: `/alunos/${g.id}`,
    })
  }

  const expiring = db.members.filter((m) => {
    const days = daysUntil(m.contractEndDate)
    return m.status === 'active' && days >= 0 && days <= 7
  })
  if (expiring.length > 0) {
    alerts.push({
      id: 'al-expiring',
      kind: 'expiring',
      severity: 'attention',
      title: `${expiring.length} ${expiring.length === 1 ? 'plano vence' : 'planos vencem'} em 7 dias`,
      detail: expiring.map((m) => m.fullName).join(', ') + '.',
      href: '/alunos',
    })
  }

  for (const eq of db.equipment.filter((e) => e.status !== 'available' && e.status !== 'retired')) {
    alerts.push({
      id: `al-eq-${eq.id}`,
      kind: 'equipment',
      severity: 'attention',
      title: `${eq.name} ${eq.status === 'broken' ? 'quebrada' : 'em manutenção'}`,
      detail:
        eq.affectedMembers > 0
          ? `${eq.affectedMembers} alunos com treino ativo usam essa máquina. Substituição sugerida pendente de aprovação.`
          : 'Nenhum treino ativo depende dela no momento.',
      href: '/equipamentos',
    })
  }

  const birthdays = db.members.filter((m) => {
    const b = new Date(`${m.birthDate}T12:00:00`)
    const n = new Date()
    return b.getMonth() === n.getMonth() && b.getDate() === n.getDate()
  })
  for (const b of birthdays) {
    alerts.push({
      id: `al-bday-${b.id}`,
      kind: 'birthday',
      severity: 'info',
      title: 'Aniversário hoje',
      detail: `${b.fullName} faz ${new Date().getFullYear() - new Date(b.birthDate).getFullYear()} anos.`,
      href: `/alunos/${b.id}`,
    })
  }

  db.snapshot.alerts = alerts
}

function daysUntil(isoDay: string): number {
  const target = new Date(`${isoDay}T12:00:00`).getTime()
  return Math.round((target - Date.now()) / 86_400_000)
}

// -----------------------------------------------------------------------------
// Exportação
// -----------------------------------------------------------------------------
/**
 * CSV com BOM e separador `;`.
 *
 * O destino real deste arquivo é o Excel em português, que abre `,` como
 * separador decimal e quebra a planilha inteira. O BOM é o que faz "José"
 * aparecer como José e não como JosÃ©.
 */
export function toCsv(rows: Record<string, string | number>[]): string {
  if (rows.length === 0) return ''
  const headers = Object.keys(rows[0]!)
  const escape = (v: string | number) => {
    const s = String(v)
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [
    headers.join(';'),
    ...rows.map((r) => headers.map((h) => escape(r[h] ?? '')).join(';')),
  ]
  return '﻿' + lines.join('\r\n')
}

export function downloadCsv(filename: string, rows: Record<string, string | number>[]) {
  const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

// Os alertas da semente são recalculados já na carga, para que a primeira tela
// seja consequência do estado como todas as seguintes.
rebuildAlerts()
