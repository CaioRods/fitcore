import { beforeEach, describe, expect, it } from 'vitest'
import { Agent, type AgentConfig } from './agent.ts'
import { VirtualDriver } from './drivers/virtual.ts'
import { EventQueue } from './queue.ts'
import { Replica, type ReplicaRecord } from './replica.ts'
import type { AccessEvent } from './driver.ts'

const CONFIG: AgentConfig = {
  unitId: 'u-1',
  capacityMax: 3,
  offlineGraceHours: 72,
  offlineFallback: 'keep_last_list',
  timezoneOffsetMinutes: -180, // São Paulo
}

function record(overrides: Partial<ReplicaRecord> = {}): ReplicaRecord {
  return {
    membershipId: 'm-1',
    externalRef: 'ref-1',
    name: 'Beatriz Almeida',
    status: 'active',
    validUntil: '2030-12-31',
    hasActiveCredential: true,
    blockAfterDaysOverdue: 7,
    daysOverdue: 0,
    allowedDays: [],
    allowedWindows: [],
    updatedAt: '2026-06-01T00:00:00Z',
    ...overrides,
  }
}

function presentation(externalRef: string | null, direction: 'in' | 'out' = 'in'): AccessEvent {
  return {
    eventUuid: crypto.randomUUID(),
    deviceId: 'd-1',
    externalRef,
    direction,
    occurredAt: '2026-06-10T15:00:00Z', // 12h em São Paulo
    raw: null,
  }
}

describe('agente: decisão local', () => {
  let driver: VirtualDriver
  let replica: Replica
  let queue: EventQueue
  let agent: Agent

  beforeEach(() => {
    driver = new VirtualDriver()
    replica = new Replica()
    queue = new EventQueue()
    agent = new Agent(CONFIG, { driver, replica, queue })
  })

  it('libera aluno em dia e gira a catraca', () => {
    replica.upsert([record()])
    const r = agent.handleEvent(presentation('ref-1'))

    expect(r.decision.allowed).toBe(true)
    expect(r.released).toBe(true)
    expect(driver.rotations).toHaveLength(1)
    expect(driver.rotations[0]!.direction).toBe('in')
  })

  it('barra credencial desconhecida', () => {
    const r = agent.handleEvent(presentation('ninguem'))
    expect(r.decision.result).toBe('denied_unknown_user')
    expect(driver.rotations).toHaveLength(0)
  })

  it('registra até a tentativa negada', () => {
    // A auditoria precisa das negativas: é o que responde "por que meu aluno
    // não conseguiu entrar ontem?".
    agent.handleEvent(presentation('ninguem'))
    expect(queue.pendingCount()).toBe(1)
    expect(queue.pending()[0]!.result).toBe('denied_unknown_user')
  })

  it('nunca barra a saída', () => {
    // Mesmo cancelado e devendo: trancar alguém dentro é problema de segurança.
    replica.upsert([record({ status: 'cancelled', daysOverdue: 90 })])
    const r = agent.handleEvent(presentation('ref-1', 'out'))
    expect(r.decision.allowed).toBe(true)
    expect(driver.rotations[0]!.direction).toBe('out')
  })
})

describe('agente: lotação', () => {
  it('conta quem entra e quem sai', () => {
    const driver = new VirtualDriver()
    const replica = new Replica()
    const queue = new EventQueue()
    const agent = new Agent(CONFIG, { driver, replica, queue })
    replica.upsert([record(), record({ membershipId: 'm-2', externalRef: 'ref-2' })])

    agent.handleEvent(presentation('ref-1'))
    agent.handleEvent(presentation('ref-2'))
    expect(agent.currentOccupancy()).toBe(2)

    agent.handleEvent(presentation('ref-1', 'out'))
    expect(agent.currentOccupancy()).toBe(1)
  })

  it('barra quando a capacidade estoura', () => {
    const driver = new VirtualDriver()
    const replica = new Replica()
    const queue = new EventQueue()
    const agent = new Agent(CONFIG, { driver, replica, queue })
    replica.upsert([record()])
    agent.setOccupancy(3) // capacidade é 3

    const r = agent.handleEvent(presentation('ref-1'))
    expect(r.decision.result).toBe('denied_capacity')
  })

  it('não deixa a lotação ficar negativa', () => {
    const driver = new VirtualDriver()
    const replica = new Replica()
    const queue = new EventQueue()
    const agent = new Agent(CONFIG, { driver, replica, queue })
    replica.upsert([record()])

    // Saída sem entrada correspondente acontece o tempo todo: o aluno entrou
    // antes do agente subir, ou pulou a catraca na entrada.
    agent.handleEvent(presentation('ref-1', 'out'))
    expect(agent.currentOccupancy()).toBe(0)
  })
})

describe('agente: internet caída', () => {
  let driver: VirtualDriver
  let replica: Replica
  let queue: EventQueue

  beforeEach(() => {
    driver = new VirtualDriver()
    replica = new Replica()
    queue = new EventQueue()
    replica.upsert([record()])
  })

  it('continua liberando com a nuvem fora — a academia não para', () => {
    const agent = new Agent(CONFIG, { driver, replica, queue })
    agent.markCloudUnreachable()

    const r = agent.handleEvent(presentation('ref-1'))
    expect(r.decision.allowed).toBe(true)
    expect(r.offline).toBe(true)
    expect(driver.rotations).toHaveLength(1)
  })

  it('marca o evento como decidido offline', () => {
    // Sem essa marca a auditoria mente: não dá para saber se a decisão foi
    // tomada com dado fresco ou com a réplica envelhecida.
    const agent = new Agent(CONFIG, { driver, replica, queue })
    agent.markCloudUnreachable()
    agent.handleEvent(presentation('ref-1'))
    expect(queue.pending()[0]!.decidedOffline).toBe(true)
  })

  it('mantém a decisão normal dentro da tolerância', () => {
    let clock = new Date('2026-06-10T15:00:00Z')
    const agent = new Agent(CONFIG, { driver, replica, queue, now: () => clock })
    agent.markCloudUnreachable()

    clock = new Date('2026-06-12T15:00:00Z') // 48h, tolerância é 72h
    const r = agent.handleEvent(presentation('ninguem'))
    expect(r.decision.result).toBe('denied_unknown_user')
  })

  it('libera todo mundo passada a tolerância, se o dono escolheu assim', () => {
    let clock = new Date('2026-06-10T15:00:00Z')
    const agent = new Agent(
      { ...CONFIG, offlineFallback: 'allow_all' },
      { driver, replica, queue, now: () => clock },
    )
    agent.markCloudUnreachable()

    clock = new Date('2026-06-14T15:00:00Z') // 96h > 72h
    const r = agent.handleEvent(presentation('desconhecido'))
    expect(r.decision.allowed).toBe(true)
    expect(r.decision.detail).toContain('Contingência')
  })

  it('fecha tudo passada a tolerância, se o dono escolheu assim', () => {
    let clock = new Date('2026-06-10T15:00:00Z')
    const agent = new Agent(
      { ...CONFIG, offlineFallback: 'deny_all' },
      { driver, replica, queue, now: () => clock },
    )
    agent.markCloudUnreachable()

    clock = new Date('2026-06-14T15:00:00Z')
    const r = agent.handleEvent(presentation('ref-1'))
    expect(r.decision.allowed).toBe(false)
  })
})

describe('agente: fila de eventos', () => {
  it('não perde evento quando o envio falha', () => {
    const driver = new VirtualDriver()
    const replica = new Replica()
    const queue = new EventQueue()
    const agent = new Agent(CONFIG, { driver, replica, queue })
    replica.upsert([record()])

    agent.handleEvent(presentation('ref-1'))
    expect(queue.pendingCount()).toBe(1)

    return agent
      .flush(async () => {
        throw new Error('sem rede')
      })
      .then((r) => {
        expect(r.failed).toBe(1)
        // Continua pendente: perder frequência corrompe o histórico do aluno.
        expect(queue.pendingCount()).toBe(1)
        expect(agent.isOffline()).toBe(true)
      })
  })

  it('confirma só depois do ACK da nuvem', async () => {
    const driver = new VirtualDriver()
    const replica = new Replica()
    const queue = new EventQueue()
    const agent = new Agent(CONFIG, { driver, replica, queue })
    replica.upsert([record()])

    agent.handleEvent(presentation('ref-1'))
    const r = await agent.flush(async () => {})

    expect(r.sent).toBe(1)
    expect(queue.pendingCount()).toBe(0)
    expect(agent.isOffline()).toBe(false)
  })

  it('deduplica o mesmo giro chegando duas vezes', () => {
    // Leitor facial repete evento. Sem isso, o aluno ganharia pontos em dobro.
    const queue = new EventQueue()
    const event = presentation('ref-1')
    expect(queue.enqueue(event, 'granted', false)).toBe(true)
    expect(queue.enqueue(event, 'granted', false)).toBe(false)
    expect(queue.pendingCount()).toBe(1)
  })

  it('poda eventos antigos já confirmados', () => {
    const queue = new EventQueue()
    const event = presentation('ref-1')
    queue.enqueue(event, 'granted', false)
    queue.markSent([event.eventUuid])
    // Recém-enviado não é podado; o disco do mini-PC só se protege do histórico.
    expect(queue.pruneSent(30)).toBe(0)
    // Corte no futuro: tudo que já foi enviado é "antigo". Comparar com `agora`
    // seria corrida de milissegundo — o teste passaria ou não conforme a
    // velocidade da máquina, que é o pior tipo de teste.
    expect(queue.pruneSent(-1)).toBe(1)
  })
})

describe('réplica local', () => {
  it('sincroniza por delta, guardando a marca d\'água', () => {
    const replica = new Replica()
    replica.upsert([record()])
    replica.setLastSync('2026-06-10T15:00:00Z')
    expect(replica.getLastSync()).toBe('2026-06-10T15:00:00Z')
  })

  it('atualiza registro existente em vez de duplicar', () => {
    const replica = new Replica()
    replica.upsert([record()])
    replica.upsert([record({ daysOverdue: 10 })])
    expect(replica.count()).toBe(1)
    expect(replica.findByExternalRef('ref-1')!.daysOverdue).toBe(10)
  })

  it('remove quem saiu da academia', () => {
    const replica = new Replica()
    replica.upsert([record()])
    replica.remove(['m-1'])
    expect(replica.findByExternalRef('ref-1')).toBeNull()
  })
})

describe('driver virtual', () => {
  it('espelha a lista e remove quem não está mais nela', async () => {
    const driver = new VirtualDriver()
    await driver.connect({ id: 'd-1', name: 'Entrada', host: '10.0.0.5', port: 80, direction: 'in' })

    await driver.syncUsers([
      { membershipId: 'm-1', name: 'Bia', externalRef: 'ref-1', validUntil: '2030-01-01', active: true },
      { membershipId: 'm-2', name: 'Caio', externalRef: 'ref-2', validUntil: '2030-01-01', active: true },
    ])
    expect(driver.knownUsers()).toHaveLength(2)

    // Ex-aluno tem que sair do equipamento, senão a digital dele continua
    // abrindo a catraca para sempre.
    const r = await driver.syncUsers([
      { membershipId: 'm-1', name: 'Bia', externalRef: 'ref-1', validUntil: '2030-01-01', active: true },
    ])
    expect(r.removed).toBe(1)
    expect(driver.knownUsers()).toHaveLength(1)
  })

  it('reporta equipamento fora do ar', async () => {
    const driver = new VirtualDriver()
    driver.offline = true
    const health = await driver.getHealth()
    expect(health.online).toBe(false)
  })
})
