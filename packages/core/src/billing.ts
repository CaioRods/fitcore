/**
 * Regras de cobrança.
 *
 * Vencimento, proporcional, multa, juros, congelamento e renegociação — a lista
 * que o §12 do briefing manda testar antes de escrever a UI. Cada função aqui é
 * pura: entra dado, sai dado. Nada de data "de hoje" implícita, nada de acesso
 * a banco. É o que torna essas regras testáveis de verdade e reutilizáveis pelo
 * painel, pelo app e pela Edge Function que gera as faturas.
 */
import { addCents, cents, mulCents, splitCents, subCents, type Cents } from './money.ts'

export type BillingPeriod =
  | 'monthly'
  | 'quarterly'
  | 'semiannual'
  | 'annual'
  | 'daily_pass'
  | 'session_pack'

export const MONTHS_IN_PERIOD: Record<BillingPeriod, number> = {
  monthly: 1,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
  daily_pass: 0,
  session_pack: 0,
}

// -----------------------------------------------------------------------------
// Datas
// -----------------------------------------------------------------------------
/**
 * Datas de cobrança são DIAS, não instantes.
 *
 * Guardar vencimento como timestamp faz o vencimento "andar" com o fuso: a
 * fatura que vence dia 10 em São Paulo vence dia 9 às 21h em UTC, e o job
 * noturno bloqueia o aluno um dia antes. Usamos ISO `aaaa-mm-dd` e aritmética
 * em dias, sem hora nenhuma.
 */
export type IsoDate = string

export function parseDate(iso: IsoDate): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) throw new RangeError(`Data inválida: ${iso}`)
  return { y, m, d }
}

export function toIso(y: number, m: number, d: number): IsoDate {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function addDays(iso: IsoDate, days: number): IsoDate {
  const { y, m, d } = parseDate(iso)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return toIso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

/**
 * Soma meses preservando o "fim do mês".
 *
 * 31/01 + 1 mês = 28/02 (ou 29 em bissexto), não 03/03 como faria a aritmética
 * ingênua de `setMonth`. Quem assina dia 31 espera vencer no último dia útil do
 * mês seguinte, não no começo do outro.
 */
export function addMonths(iso: IsoDate, months: number): IsoDate {
  const { y, m, d } = parseDate(iso)
  const totalMonths = (y * 12 + (m - 1)) + months
  const ny = Math.floor(totalMonths / 12)
  const nm = (totalMonths % 12) + 1
  return toIso(ny, nm, Math.min(d, daysInMonth(ny, nm)))
}

export function diffDays(from: IsoDate, to: IsoDate): number {
  const a = parseDate(from)
  const b = parseDate(to)
  return Math.round(
    (Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000,
  )
}

// -----------------------------------------------------------------------------
// Vencimento
// -----------------------------------------------------------------------------
/**
 * Data final do contrato a partir do início e do período.
 *
 * O fim é o último dia de vigência, não o primeiro dia sem acesso — por isso o
 * `-1 dia`. Errar esse detalhe faz a catraca barrar o aluno no dia em que ele
 * ainda pagou para treinar, e é o tipo de bug que gera reclamação no balcão.
 */
export function contractEndDate(startDate: IsoDate, period: BillingPeriod): IsoDate {
  const months = MONTHS_IN_PERIOD[period]
  if (months === 0) return startDate
  return addDays(addMonths(startDate, months), -1)
}

/**
 * Vencimento da próxima fatura, respeitando o dia escolhido pelo aluno.
 *
 * Quem escolheu dia 31 vence dia 28 em fevereiro — o mês curto manda.
 */
export function nextDueDate(reference: IsoDate, dueDay: number): IsoDate {
  if (dueDay < 1 || dueDay > 31) throw new RangeError(`Dia de vencimento inválido: ${dueDay}`)
  const { y, m, d } = parseDate(reference)
  const thisMonth = toIso(y, m, Math.min(dueDay, daysInMonth(y, m)))
  if (diffDays(reference, thisMonth) >= 0 && d <= dueDay) return thisMonth
  const next = addMonths(toIso(y, m, 1), 1)
  const n = parseDate(next)
  return toIso(n.y, n.m, Math.min(dueDay, daysInMonth(n.y, n.m)))
}

// -----------------------------------------------------------------------------
// Proporcional
// -----------------------------------------------------------------------------
/**
 * Primeira mensalidade proporcional.
 *
 * O aluno que entra dia 20 e escolhe vencimento dia 1 não paga o mês cheio: ele
 * paga os dias que faltam. Sem isso, ou a academia cobra a mais (e devolve
 * depois, irritada) ou cobra a menos (e perde).
 *
 * A base é o número de dias do mês de entrada, não 30 fixo — em fevereiro o dia
 * vale mais, e é assim que o contador espera ver.
 */
export function proRataAmount(
  fullAmount: Cents,
  startDate: IsoDate,
  nextDue: IsoDate,
): Cents {
  const days = diffDays(startDate, nextDue)
  if (days <= 0) return cents(0)
  const { y, m } = parseDate(startDate)
  const monthDays = daysInMonth(y, m)
  if (days >= monthDays) return fullAmount
  return mulCents(fullAmount, days / monthDays)
}

// -----------------------------------------------------------------------------
// Multa e juros
// -----------------------------------------------------------------------------
export interface LateFeePolicy {
  /** Multa fixa sobre o valor, aplicada uma vez. Padrão de mercado: 2%. */
  finePercent: number
  /** Juros ao mês, pro rata die. Padrão: 1% a.m. */
  monthlyInterestPercent: number
  /** Dias de tolerância antes de qualquer cobrança adicional. */
  graceDays: number
}

export const DEFAULT_LATE_FEE: LateFeePolicy = {
  finePercent: 2,
  monthlyInterestPercent: 1,
  graceDays: 0,
}

export interface LateCharges {
  daysLate: number
  fine: Cents
  interest: Cents
  total: Cents
}

/**
 * Multa e juros de uma fatura vencida.
 *
 * Multa incide uma vez; juros correm por dia (1% ao mês ÷ 30 por dia), que é o
 * que o Código de Defesa do Consumidor admite e o que os gateways calculam.
 * Dentro da tolerância, nada é cobrado — e "nada" é zero mesmo, não centavo
 * arredondado.
 */
export function calculateLateCharges(
  amount: Cents,
  dueDate: IsoDate,
  onDate: IsoDate,
  policy: LateFeePolicy = DEFAULT_LATE_FEE,
): LateCharges {
  const daysLate = diffDays(dueDate, onDate)

  if (daysLate <= policy.graceDays) {
    return { daysLate: Math.max(0, daysLate), fine: cents(0), interest: cents(0), total: amount }
  }

  const fine = mulCents(amount, policy.finePercent / 100)
  const dailyRate = policy.monthlyInterestPercent / 100 / 30
  const interest = mulCents(amount, dailyRate * daysLate)

  return {
    daysLate,
    fine,
    interest,
    total: addCents(amount, fine, interest),
  }
}

// -----------------------------------------------------------------------------
// Congelamento
// -----------------------------------------------------------------------------
export interface FreezeResult {
  ok: boolean
  reason?: string
  /** Nova data final, estendida pelos dias congelados. */
  newEndDate: IsoDate
  daysFrozen: number
  daysRemainingInYear: number
}

/**
 * Congelamento de contrato (viagem, lesão).
 *
 * O contrato não é "pausado" no sentido de parar o relógio: a data final é
 * ESTENDIDA pelos dias congelados. O aluno não perde o que pagou, e a academia
 * não fica devendo um crédito solto que ninguém sabe cobrar depois.
 *
 * O limite anual existe porque congelamento sem limite é plano barato disfarçado
 * — o aluno congela dez meses por ano e usa dois.
 */
export function freezeContract(
  endDate: IsoDate,
  freezeStart: IsoDate,
  freezeEnd: IsoDate,
  daysAlreadyUsedThisYear: number,
  maxDaysPerYear = 60,
): FreezeResult {
  const daysFrozen = diffDays(freezeStart, freezeEnd)

  if (daysFrozen <= 0) {
    return {
      ok: false,
      reason: 'O período de congelamento precisa terminar depois de começar.',
      newEndDate: endDate,
      daysFrozen: 0,
      daysRemainingInYear: maxDaysPerYear - daysAlreadyUsedThisYear,
    }
  }

  const remaining = maxDaysPerYear - daysAlreadyUsedThisYear
  if (daysFrozen > remaining) {
    return {
      ok: false,
      reason:
        remaining <= 0
          ? `O limite de ${maxDaysPerYear} dias de congelamento por ano já foi usado.`
          : `Restam ${remaining} dias de congelamento neste ano, e foram pedidos ${daysFrozen}.`,
      newEndDate: endDate,
      daysFrozen,
      daysRemainingInYear: Math.max(0, remaining),
    }
  }

  return {
    ok: true,
    newEndDate: addDays(endDate, daysFrozen),
    daysFrozen,
    daysRemainingInYear: remaining - daysFrozen,
  }
}

// -----------------------------------------------------------------------------
// Renegociação
// -----------------------------------------------------------------------------
export interface InstallmentPlan {
  dueDate: IsoDate
  amount: Cents
}

/**
 * Parcelamento de dívida.
 *
 * A soma das parcelas é sempre igual ao total, garantido pelo `splitCents` — a
 * sobra de centavos vai nas primeiras. Se cada parcela fosse arredondada por
 * conta própria, o razão fecharia com diferença e o dono notaria.
 */
export function buildInstallments(
  total: Cents,
  count: number,
  firstDueDate: IsoDate,
): InstallmentPlan[] {
  return splitCents(total, count).map((amount, i) => ({
    amount,
    dueDate: addMonths(firstDueDate, i),
  }))
}

// -----------------------------------------------------------------------------
// Competência
// -----------------------------------------------------------------------------
export interface RevenueRecognition {
  competenceMonth: IsoDate
  amount: Cents
}

/**
 * Reconhecimento de receita, mês a mês.
 *
 * Plano anual de R$ 1.200 pago em janeiro é UMA entrada de caixa e DOZE linhas
 * de competência. Sem isso o DRE mostra um janeiro milionário e onze meses
 * mortos, e o dono não consegue saber se o negócio está de pé (§4.4).
 *
 * Retrofit disso depois é das refatorações mais dolorosas que existem, porque
 * obriga a reprocessar todo o histórico — por isso está aqui desde o começo.
 */
export function recognizeRevenue(
  total: Cents,
  startDate: IsoDate,
  period: BillingPeriod,
): RevenueRecognition[] {
  const months = MONTHS_IN_PERIOD[period]
  if (months <= 1) {
    const { y, m } = parseDate(startDate)
    return [{ competenceMonth: toIso(y, m, 1), amount: total }]
  }
  return splitCents(total, months).map((amount, i) => {
    const month = addMonths(startDate, i)
    const { y, m } = parseDate(month)
    return { competenceMonth: toIso(y, m, 1), amount }
  })
}

// -----------------------------------------------------------------------------
// Cancelamento
// -----------------------------------------------------------------------------
export interface CancellationResult {
  /** Multa de fidelidade, se ainda estiver dentro do período. */
  fee: Cents
  /** Devolução proporcional ao que foi pago e não usado. */
  refund: Cents
  monthsRemaining: number
  withinLoyalty: boolean
}

/**
 * Cancelamento com fidelidade.
 *
 * Duas contas independentes que a recepção sempre confunde: a multa por quebrar
 * a fidelidade, e a devolução do que foi pago adiantado e não usado. Elas não se
 * anulam — o aluno pode dever multa E ter direito a devolução no mesmo dia.
 */
export function calculateCancellation(
  paidAmount: Cents,
  startDate: IsoDate,
  endDate: IsoDate,
  cancelDate: IsoDate,
  loyaltyMonths: number,
  cancellationFee: Cents,
): CancellationResult {
  const totalDays = diffDays(startDate, endDate)
  const usedDays = Math.max(0, diffDays(startDate, cancelDate))
  const unusedDays = Math.max(0, totalDays - usedDays)

  const monthsElapsed = Math.floor(usedDays / 30)
  const withinLoyalty = monthsElapsed < loyaltyMonths

  return {
    fee: withinLoyalty ? cancellationFee : cents(0),
    refund: totalDays > 0 ? mulCents(paidAmount, unusedDays / totalDays) : cents(0),
    monthsRemaining: Math.max(0, loyaltyMonths - monthsElapsed),
    withinLoyalty,
  }
}

export { addCents, cents, mulCents, splitCents, subCents }
