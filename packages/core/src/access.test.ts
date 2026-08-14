import { describe, expect, it } from 'vitest'
import {
  decideAccess,
  parseTime,
  pointsForCheckIn,
  streakDays,
  type AuthorizedMember,
} from './access.ts'

/** Aluno em dia, sem restrição — o ponto de partida de cada teste. */
function member(overrides: Partial<AuthorizedMember> = {}): AuthorizedMember {
  return {
    membershipId: 'm-1',
    status: 'active',
    validUntil: '2026-12-31',
    hasActiveCredential: true,
    blockAfterDaysOverdue: 7,
    daysOverdue: 0,
    allowedDays: [],
    allowedWindows: [],
    ...overrides,
  }
}

const noon = { date: '2026-06-10', minutes: parseTime('12:00'), weekday: 'wed' as const }
const roomy = { current: 20, capacity: 90 }

describe('liberação de acesso', () => {
  it('libera aluno em dia', () => {
    const d = decideAccess({ membership: member(), at: noon, occupancy: roomy })
    expect(d.allowed).toBe(true)
    expect(d.result).toBe('granted')
  })

  it('barra credencial desconhecida', () => {
    const d = decideAccess({ membership: null, at: noon, occupancy: roomy })
    expect(d.result).toBe('denied_unknown_user')
  })

  it('barra sem credencial ativa', () => {
    const d = decideAccess({
      membership: member({ hasActiveCredential: false }),
      at: noon,
      occupancy: roomy,
    })
    expect(d.result).toBe('denied_no_credential')
  })
})

describe('vigência do contrato', () => {
  it('libera no ÚLTIMO dia de vigência', () => {
    // O caso que mais gera reclamação no balcão: o aluno pagou até dia 10 e
    // tenta entrar dia 10. Tem que entrar.
    const d = decideAccess({
      membership: member({ validUntil: '2026-06-10' }),
      at: noon,
      occupancy: roomy,
    })
    expect(d.allowed).toBe(true)
  })

  it('barra no dia seguinte ao vencimento', () => {
    const d = decideAccess({
      membership: member({ validUntil: '2026-06-09' }),
      at: noon,
      occupancy: roomy,
    })
    expect(d.result).toBe('denied_expired')
    expect(d.detail).toContain('1 dia')
  })

  it('avisa no visor quando está perto de vencer, sem barrar', () => {
    const d = decideAccess({
      membership: member({ validUntil: '2026-06-12' }),
      at: noon,
      occupancy: roomy,
    })
    expect(d.allowed).toBe(true)
    expect(d.display).toContain('vence em 2')
  })
})

describe('inadimplência', () => {
  it('libera antes do prazo de bloqueio', () => {
    const d = decideAccess({
      membership: member({ daysOverdue: 6, blockAfterDaysOverdue: 7 }),
      at: noon,
      occupancy: roomy,
    })
    expect(d.allowed).toBe(true)
  })

  it('barra a partir do prazo configurado', () => {
    const d = decideAccess({
      membership: member({ daysOverdue: 7, blockAfterDaysOverdue: 7 }),
      at: noon,
      occupancy: roomy,
    })
    expect(d.result).toBe('denied_overdue')
  })

  it('nunca barra quando a academia desliga o bloqueio', () => {
    // Quem decide a régua é o dono, não o sistema.
    const d = decideAccess({
      membership: member({ daysOverdue: 90, blockAfterDaysOverdue: null }),
      at: noon,
      occupancy: roomy,
    })
    expect(d.allowed).toBe(true)
  })
})

describe('situação da matrícula', () => {
  it.each([
    ['cancelled', 'Matrícula cancelada'],
    ['suspended', 'Acesso suspenso'],
    ['frozen', 'Plano congelado'],
  ] as const)('barra matrícula %s', (status, display) => {
    const d = decideAccess({
      membership: member({ status }),
      at: noon,
      occupancy: roomy,
    })
    expect(d.allowed).toBe(false)
    expect(d.display).toBe(display)
  })

  it('não trata congelado como punição na mensagem', () => {
    const d = decideAccess({ membership: member({ status: 'frozen' }), at: noon, occupancy: roomy })
    expect(d.detail).toContain('a pedido do aluno')
  })
})

describe('restrição de horário do plano', () => {
  const manha = member({
    allowedDays: ['mon', 'tue', 'wed', 'thu', 'fri'],
    allowedWindows: [{ start: parseTime('06:00'), end: parseTime('12:00') }],
  })

  it('libera dentro da janela', () => {
    const d = decideAccess({
      membership: manha,
      at: { date: '2026-06-10', minutes: parseTime('07:30'), weekday: 'wed' },
      occupancy: roomy,
    })
    expect(d.allowed).toBe(true)
  })

  it('libera exatamente no limite da janela', () => {
    const d = decideAccess({
      membership: manha,
      at: { date: '2026-06-10', minutes: parseTime('12:00'), weekday: 'wed' },
      occupancy: roomy,
    })
    expect(d.allowed).toBe(true)
  })

  it('barra um minuto depois', () => {
    const d = decideAccess({
      membership: manha,
      at: { date: '2026-06-10', minutes: parseTime('12:01'), weekday: 'wed' },
      occupancy: roomy,
    })
    expect(d.result).toBe('denied_outside_hours')
  })

  it('barra em dia fora do plano', () => {
    const d = decideAccess({
      membership: manha,
      at: { date: '2026-06-13', minutes: parseTime('08:00'), weekday: 'sat' },
      occupancy: roomy,
    })
    expect(d.result).toBe('denied_outside_hours')
  })
})

describe('lotação', () => {
  it('barra com a academia cheia', () => {
    const d = decideAccess({
      membership: member(),
      at: noon,
      occupancy: { current: 90, capacity: 90 },
    })
    expect(d.result).toBe('denied_capacity')
  })

  it('libera quando não há limite configurado', () => {
    const d = decideAccess({
      membership: member(),
      at: noon,
      occupancy: { current: 500, capacity: null },
    })
    expect(d.allowed).toBe(true)
  })
})

describe('ordem dos motivos', () => {
  it('reporta a causa estrutural, não a circunstancial', () => {
    // Aluno cancelado, vencido, inadimplente, fora do horário e com a academia
    // cheia. A auditoria precisa dizer "cancelado" — é o que resolve o caso.
    const d = decideAccess({
      membership: member({
        status: 'cancelled',
        validUntil: '2020-01-01',
        daysOverdue: 90,
        allowedWindows: [{ start: parseTime('06:00'), end: parseTime('07:00') }],
      }),
      at: noon,
      occupancy: { current: 90, capacity: 90 },
    })
    expect(d.result).toBe('denied_suspended')
    expect(d.display).toBe('Matrícula cancelada')
  })

  it('vencimento vem antes de inadimplência', () => {
    const d = decideAccess({
      membership: member({ validUntil: '2020-01-01', daysOverdue: 90 }),
      at: noon,
      occupancy: roomy,
    })
    expect(d.result).toBe('denied_expired')
  })
})

describe('pontuação de check-in', () => {
  it('primeiro do dia vale cheio, os seguintes valem metade', () => {
    expect(pointsForCheckIn(1)).toBe(10)
    expect(pointsForCheckIn(2)).toBe(5)
    expect(pointsForCheckIn(5)).toBe(5)
  })

  it('recusa índice inválido', () => {
    expect(() => pointsForCheckIn(0)).toThrow()
  })
})

describe('sequência de dias', () => {
  it('conta dias consecutivos até hoje', () => {
    expect(streakDays(['2026-06-08', '2026-06-09', '2026-06-10'], '2026-06-10')).toBe(3)
  })

  it('mantém a sequência de ontem se ainda não treinou hoje', () => {
    // Zerar o contador à meia-noite seria hostil: a pessoa ainda tem o dia todo.
    expect(streakDays(['2026-06-08', '2026-06-09'], '2026-06-10')).toBe(2)
  })

  it('quebra a sequência com um dia de buraco', () => {
    expect(streakDays(['2026-06-05', '2026-06-06', '2026-06-09'], '2026-06-10')).toBe(1)
  })

  it('ignora check-ins duplicados no mesmo dia', () => {
    expect(streakDays(['2026-06-10', '2026-06-10', '2026-06-09'], '2026-06-10')).toBe(2)
  })

  it('devolve zero sem histórico', () => {
    expect(streakDays([], '2026-06-10')).toBe(0)
  })
})
