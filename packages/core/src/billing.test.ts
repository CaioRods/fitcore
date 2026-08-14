import { describe, expect, it } from 'vitest'
import {
  addMonths,
  buildInstallments,
  calculateCancellation,
  calculateLateCharges,
  contractEndDate,
  diffDays,
  freezeContract,
  nextDueDate,
  proRataAmount,
  recognizeRevenue,
} from './billing.ts'
import { cents, fromReais, splitCents } from './money.ts'

describe('aritmética de datas', () => {
  it('preserva o fim do mês ao somar meses', () => {
    // 31/01 + 1 mês tem que virar 28/02, não 03/03.
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29') // bissexto
    expect(addMonths('2026-01-31', 3)).toBe('2026-04-30')
  })

  it('atravessa a virada do ano', () => {
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15')
    expect(addMonths('2026-03-10', -4)).toBe('2025-11-10')
  })

  it('conta dias sem se perder no horário de verão', () => {
    expect(diffDays('2026-10-15', '2026-10-20')).toBe(5)
    expect(diffDays('2026-02-25', '2026-03-05')).toBe(8)
    expect(diffDays('2026-10-20', '2026-10-15')).toBe(-5)
  })
})

describe('data final do contrato', () => {
  it('termina no último dia de vigência, não no primeiro sem acesso', () => {
    // Mensal começando 10/03 vale ATÉ 09/04. Se marcasse 10/04, a catraca
    // barraria o aluno num dia que ele pagou.
    expect(contractEndDate('2026-03-10', 'monthly')).toBe('2026-04-09')
    expect(contractEndDate('2026-01-01', 'annual')).toBe('2026-12-31')
    expect(contractEndDate('2026-01-31', 'monthly')).toBe('2026-02-27')
  })

  it('day pass começa e termina no mesmo dia', () => {
    expect(contractEndDate('2026-05-20', 'daily_pass')).toBe('2026-05-20')
  })
})

describe('próximo vencimento', () => {
  it('respeita o dia escolhido pelo aluno', () => {
    expect(nextDueDate('2026-03-05', 10)).toBe('2026-03-10')
    expect(nextDueDate('2026-03-15', 10)).toBe('2026-04-10')
  })

  it('encurta o dia 31 em meses curtos', () => {
    expect(nextDueDate('2026-02-01', 31)).toBe('2026-02-28')
    expect(nextDueDate('2026-04-02', 31)).toBe('2026-04-30')
  })

  it('recusa dia de vencimento impossível', () => {
    expect(() => nextDueDate('2026-03-01', 0)).toThrow()
    expect(() => nextDueDate('2026-03-01', 32)).toThrow()
  })
})

describe('proporcional da primeira mensalidade', () => {
  it('cobra só os dias que faltam', () => {
    // Entra dia 21/03, vence dia 01/04: 11 dias de 31.
    const amount = proRataAmount(fromReais(155), '2026-03-21', '2026-04-01')
    expect(amount).toBe(cents(Math.round(15500 * (11 / 31))))
  })

  it('usa os dias reais do mês, não 30 fixo', () => {
    // Em fevereiro o dia vale mais: 10 dias de 28, não de 30.
    const fev = proRataAmount(fromReais(140), '2026-02-19', '2026-03-01')
    expect(fev).toBe(cents(Math.round(14000 * (10 / 28))))
  })

  it('cobra o mês cheio quando o período é o mês inteiro', () => {
    expect(proRataAmount(fromReais(159), '2026-03-01', '2026-04-01')).toBe(fromReais(159))
  })

  it('não cobra nada se o vencimento já passou', () => {
    expect(proRataAmount(fromReais(159), '2026-03-10', '2026-03-05')).toBe(cents(0))
  })
})

describe('multa e juros', () => {
  it('não cobra nada dentro do prazo', () => {
    const r = calculateLateCharges(fromReais(159), '2026-03-10', '2026-03-10')
    expect(r.fine).toBe(cents(0))
    expect(r.interest).toBe(cents(0))
    expect(r.total).toBe(fromReais(159))
  })

  it('aplica multa de 2% uma vez e juros por dia', () => {
    const r = calculateLateCharges(fromReais(100), '2026-03-10', '2026-03-25')
    expect(r.daysLate).toBe(15)
    expect(r.fine).toBe(fromReais(2)) // 2% de 100
    expect(r.interest).toBe(cents(50)) // 1% a.m. ÷ 30 × 15 dias = 0,5%
    expect(r.total).toBe(cents(10250))
  })

  it('respeita a tolerância configurada', () => {
    const policy = { finePercent: 2, monthlyInterestPercent: 1, graceDays: 5 }
    const dentro = calculateLateCharges(fromReais(100), '2026-03-10', '2026-03-15', policy)
    expect(dentro.total).toBe(fromReais(100))

    const fora = calculateLateCharges(fromReais(100), '2026-03-10', '2026-03-16', policy)
    expect(fora.fine).toBeGreaterThan(0)
  })

  it('nunca devolve valor fracionado de centavo', () => {
    const r = calculateLateCharges(cents(9999), '2026-03-10', '2026-03-17')
    expect(Number.isInteger(r.fine)).toBe(true)
    expect(Number.isInteger(r.interest)).toBe(true)
    expect(Number.isInteger(r.total)).toBe(true)
  })
})

describe('congelamento', () => {
  it('estende a data final pelos dias congelados', () => {
    const r = freezeContract('2026-06-30', '2026-04-01', '2026-04-15', 0)
    expect(r.ok).toBe(true)
    expect(r.daysFrozen).toBe(14)
    expect(r.newEndDate).toBe('2026-07-14')
  })

  it('recusa quando estoura o limite anual', () => {
    const r = freezeContract('2026-12-31', '2026-04-01', '2026-06-30', 30, 60)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('Restam 30 dias')
    expect(r.newEndDate).toBe('2026-12-31') // não mexe na data
  })

  it('avisa quando o limite já foi todo usado', () => {
    const r = freezeContract('2026-12-31', '2026-08-01', '2026-08-10', 60, 60)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('já foi usado')
  })

  it('recusa período invertido', () => {
    const r = freezeContract('2026-12-31', '2026-05-10', '2026-05-01', 0)
    expect(r.ok).toBe(false)
  })

  it('acumula o consumo do limite', () => {
    const primeiro = freezeContract('2026-12-31', '2026-03-01', '2026-03-21', 0, 60)
    expect(primeiro.daysRemainingInYear).toBe(40)
  })
})

describe('parcelamento de dívida', () => {
  it('mantém a soma das parcelas igual ao total', () => {
    const plano = buildInstallments(cents(10000), 3, '2026-04-10')
    expect(plano.reduce((s, p) => s + p.amount, 0)).toBe(10000)
    // A sobra de centavo vai nas primeiras, nunca some.
    expect(plano.map((p) => p.amount)).toEqual([3334, 3333, 3333])
  })

  it('espaça as parcelas mês a mês', () => {
    const plano = buildInstallments(cents(30000), 3, '2026-01-31')
    expect(plano.map((p) => p.dueDate)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31'])
  })
})

describe('reconhecimento de receita (competência)', () => {
  it('divide o plano anual em doze meses sem perder centavo', () => {
    const linhas = recognizeRevenue(fromReais(1490), '2026-02-01', 'annual')
    expect(linhas).toHaveLength(12)
    expect(linhas.reduce((s, l) => s + l.amount, 0)).toBe(149000)
    expect(linhas[0]!.competenceMonth).toBe('2026-02-01')
    expect(linhas[11]!.competenceMonth).toBe('2027-01-01')
  })

  it('mensal reconhece tudo no mês', () => {
    const linhas = recognizeRevenue(fromReais(159), '2026-03-20', 'monthly')
    expect(linhas).toHaveLength(1)
    expect(linhas[0]!.competenceMonth).toBe('2026-03-01')
  })
})

describe('cancelamento', () => {
  it('cobra multa dentro da fidelidade e devolve o não usado', () => {
    const r = calculateCancellation(
      fromReais(1490),
      '2026-01-01',
      '2026-12-31',
      '2026-04-01',
      12,
      fromReais(300),
    )
    expect(r.withinLoyalty).toBe(true)
    expect(r.fee).toBe(fromReais(300))
    expect(r.refund).toBeGreaterThan(0)
    expect(r.monthsRemaining).toBeGreaterThan(0)
  })

  it('não cobra multa depois da fidelidade', () => {
    const r = calculateCancellation(
      fromReais(1490),
      '2025-01-01',
      '2026-12-31',
      '2026-06-01',
      12,
      fromReais(300),
    )
    expect(r.withinLoyalty).toBe(false)
    expect(r.fee).toBe(0)
  })

  it('multa e devolução são independentes', () => {
    // O aluno pode dever multa E ter direito a devolução no mesmo dia — é a
    // confusão mais comum no balcão.
    const r = calculateCancellation(
      fromReais(1200),
      '2026-01-01',
      '2026-12-31',
      '2026-02-01',
      12,
      fromReais(200),
    )
    expect(r.fee).toBeGreaterThan(0)
    expect(r.refund).toBeGreaterThan(0)
  })
})

describe('centavos', () => {
  it('recusa valor fracionado', () => {
    expect(() => cents(10.5)).toThrow()
  })

  it('rateia preservando o total em qualquer divisão', () => {
    for (const [total, parts] of [[10000, 3], [999, 7], [1, 5], [12345, 11]] as const) {
      const partes = splitCents(cents(total), parts)
      expect(partes.reduce((s, p) => s + p, 0)).toBe(total)
      expect(partes).toHaveLength(parts)
    }
  })
})
