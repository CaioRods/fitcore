/**
 * Regra de liberação de acesso.
 *
 * Esta é a função que o agente da catraca vai executar dentro da academia, sem
 * internet, em menos de 200ms (§2.3). Por isso ela é pura e síncrona: nada de
 * consulta, nada de rede. O agente carrega a réplica local e chama isto.
 *
 * O briefing é explícito: nunca implementar regra de liberação sem teste
 * cobrindo os casos de borda. É a segunda coisa que, quebrando, derruba a
 * confiança do cliente — a primeira é dinheiro.
 */
import type { IsoDate } from './billing.ts'
import { diffDays } from './billing.ts'

export type AccessResult =
  | 'granted'
  | 'denied_overdue'
  | 'denied_expired'
  | 'denied_no_credential'
  | 'denied_outside_hours'
  | 'denied_capacity'
  | 'denied_suspended'
  | 'denied_unknown_user'

export interface AccessRequest {
  /** null = credencial não reconhecida pelo leitor. */
  membership: AuthorizedMember | null
  /** Momento do giro, no fuso da unidade. */
  at: { date: IsoDate; minutes: number; weekday: Weekday }
  occupancy: { current: number; capacity: number | null }
}

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

export interface TimeWindow {
  /** Minutos desde a meia-noite. 06:00 = 360. */
  start: number
  end: number
}

export interface AuthorizedMember {
  membershipId: string
  status: 'active' | 'suspended' | 'frozen' | 'cancelled'
  /** Último dia de vigência do contrato, inclusive. */
  validUntil: IsoDate
  hasActiveCredential: boolean
  /** Dias de atraso a partir dos quais a catraca barra. null = nunca barra. */
  blockAfterDaysOverdue: number | null
  daysOverdue: number
  /** Restrição do plano: dias e horários. Vazio = sem restrição. */
  allowedDays: Weekday[]
  allowedWindows: TimeWindow[]
}

export interface AccessDecision {
  result: AccessResult
  allowed: boolean
  /** Mensagem para o visor da catraca — curta, o aluno lê andando. */
  display: string
  /** Contexto para o painel e para a auditoria. */
  detail: string
}

/**
 * A ordem das checagens não é arbitrária.
 *
 * Vai da causa mais "estrutural" para a mais circunstancial: quem nem é aluno,
 * depois quem está suspenso, depois vencido, depois inadimplente, e só então
 * horário e lotação. Assim o motivo registrado é o motivo REAL — se um aluno
 * cancelado tenta entrar fora do horário, a auditoria diz "cancelado", não
 * "fora do horário", que confundiria a recepção.
 */
export function decideAccess(request: AccessRequest): AccessDecision {
  const { membership: m, at, occupancy } = request

  if (!m) {
    return deny('denied_unknown_user', 'Não identificado', 'Credencial não corresponde a nenhum aluno desta unidade.')
  }

  if (m.status === 'cancelled') {
    return deny('denied_suspended', 'Matrícula cancelada', 'Matrícula cancelada. Procure a recepção.')
  }

  if (m.status === 'suspended') {
    return deny('denied_suspended', 'Acesso suspenso', 'Matrícula suspensa administrativamente.')
  }

  // Congelado é diferente de suspenso: foi o aluno que pediu, e a data final já
  // foi estendida. Barrar é correto, mas a mensagem não pode soar punitiva.
  if (m.status === 'frozen') {
    return deny('denied_suspended', 'Plano congelado', 'Plano congelado a pedido do aluno. Reative na recepção.')
  }

  if (!m.hasActiveCredential) {
    return deny('denied_no_credential', 'Sem credencial', 'Nenhuma credencial ativa cadastrada.')
  }

  const daysToExpiry = diffDays(at.date, m.validUntil)
  if (daysToExpiry < 0) {
    return deny(
      'denied_expired',
      'Plano vencido',
      `Contrato venceu há ${Math.abs(daysToExpiry)} dia(s), em ${m.validUntil}.`,
    )
  }

  // Inadimplência só barra depois do prazo configurado pela academia. Antes
  // disso o aluno entra — quem decide a régua é o dono, não o sistema (§4.4).
  if (m.blockAfterDaysOverdue !== null && m.daysOverdue >= m.blockAfterDaysOverdue) {
    return deny(
      'denied_overdue',
      'Pendência financeira',
      `${m.daysOverdue} dia(s) de atraso; a unidade bloqueia a partir de ${m.blockAfterDaysOverdue}.`,
    )
  }

  if (m.allowedDays.length > 0 && !m.allowedDays.includes(at.weekday)) {
    return deny(
      'denied_outside_hours',
      'Fora do seu plano',
      `O plano não inclui ${at.weekday}.`,
    )
  }

  if (m.allowedWindows.length > 0) {
    const inWindow = m.allowedWindows.some((w) => at.minutes >= w.start && at.minutes <= w.end)
    if (!inWindow) {
      return deny(
        'denied_outside_hours',
        'Fora do horário',
        `Horário ${formatMinutes(at.minutes)} fora das janelas do plano.`,
      )
    }
  }

  // Lotação é a última checagem: barrar aluno em dia por causa de fila é o
  // menos ofensivo dos bloqueios, e o único que se resolve esperando.
  if (occupancy.capacity !== null && occupancy.current >= occupancy.capacity) {
    return deny(
      'denied_capacity',
      'Academia lotada',
      `${occupancy.current} de ${occupancy.capacity} lugares ocupados.`,
    )
  }

  // O aviso de vencimento próximo vai no visor, mas NÃO impede a entrada.
  const display =
    daysToExpiry <= 3 ? `Bem-vindo! Plano vence em ${daysToExpiry} dia(s)` : 'Bem-vindo!'

  return {
    result: 'granted',
    allowed: true,
    display,
    detail: `Acesso liberado. Contrato válido até ${m.validUntil}.`,
  }
}

function deny(result: AccessResult, display: string, detail: string): AccessDecision {
  return { result, allowed: false, display, detail }
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function parseTime(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  if (h === undefined || m === undefined || h > 23 || m > 59) {
    throw new RangeError(`Horário inválido: ${hhmm}`)
  }
  return h * 60 + m
}

// -----------------------------------------------------------------------------
// Pontuação de check-in
// -----------------------------------------------------------------------------
export const POINTS_FIRST_OF_DAY = 10
export const POINTS_ADDITIONAL = 5
export const POINTS_PER_STREAK_DAY = 5

/**
 * Pontos de um check-in.
 *
 * O primeiro do dia vale cheio; os seguintes valem metade. Voltar à tarde conta
 * — é treino de verdade — mas não pode valer igual, senão vira jogo de girar a
 * catraca. O que realmente pesa no score é a constância, não o volume.
 */
export function pointsForCheckIn(nthOfDay: number): number {
  if (nthOfDay < 1) throw new RangeError(`Check-in do dia inválido: ${nthOfDay}`)
  return nthOfDay === 1 ? POINTS_FIRST_OF_DAY : POINTS_ADDITIONAL
}

/**
 * Sequência de dias consecutivos.
 *
 * Conta de hoje para trás. Se ainda não treinou hoje, a sequência de ontem
 * continua válida — a pessoa ainda tem o dia inteiro pela frente, e zerar o
 * contador às 00h01 seria hostil.
 */
export function streakDays(checkInDates: IsoDate[], today: IsoDate): number {
  const days = new Set(checkInDates)
  let cursor = days.has(today) ? today : addDaysIso(today, -1)
  let streak = 0
  while (days.has(cursor)) {
    streak++
    cursor = addDaysIso(cursor, -1)
  }
  return streak
}

function addDaysIso(iso: IsoDate, days: number): IsoDate {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}
