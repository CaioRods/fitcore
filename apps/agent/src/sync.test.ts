import { describe, expect, it, vi } from 'vitest'
import { applyDelta, backoffDelay, HttpTransport, syncOnce, type SyncResponse, type Transport } from './sync.ts'
import { Replica, type ReplicaRecord } from './replica.ts'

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

describe('backoff', () => {
  it('cresce exponencialmente', () => {
    // Com jitter de até 30%, cada tentativa fica na faixa esperada.
    expect(backoffDelay(0, 1000, 60_000)).toBeGreaterThanOrEqual(700)
    expect(backoffDelay(0, 1000, 60_000)).toBeLessThanOrEqual(1000)
    expect(backoffDelay(3, 1000, 60_000)).toBeGreaterThanOrEqual(5600)
    expect(backoffDelay(3, 1000, 60_000)).toBeLessThanOrEqual(8000)
  })

  it('respeita o teto', () => {
    // Sem teto, uma noite offline viraria horas de espera — e o dono abre às 6h
    // esperando a catraca sincronizada.
    for (let attempt = 10; attempt < 40; attempt++) {
      expect(backoffDelay(attempt, 1000, 60_000)).toBeLessThanOrEqual(60_000)
    }
  })

  it('espalha as reconexões com jitter', () => {
    // Quando a operadora cai num bairro, todas as academias voltam juntas. Sem
    // jitter elas viram um ataque ao próprio backend.
    const delays = new Set(Array.from({ length: 30 }, () => backoffDelay(5)))
    expect(delays.size).toBeGreaterThan(1)
  })
})

describe('sincronização por delta', () => {
  it('não deixa erro de rede escapar', async () => {
    // Exceção não tratada aqui derruba o serviço, e derrubar o serviço fecha a
    // academia. O laço principal precisa receber um resultado, nunca um throw.
    const transport: Transport = {
      pullDelta: async () => {
        throw new Error('ECONNREFUSED')
      },
      pushEvents: async () => {},
      heartbeat: async () => {},
    }
    const r = await syncOnce(transport, null)
    expect(r.ok).toBe(false)
  })

  it('aplica alterações e avança a marca d\'água', () => {
    const replica = new Replica()
    const response: SyncResponse = {
      changed: [record()],
      removed: [],
      cursor: '2026-06-10T12:00:00Z',
    }

    const r = applyDelta(replica, response)
    expect(r.applied).toBe(1)
    expect(replica.count()).toBe(1)
    expect(replica.getLastSync()).toBe('2026-06-10T12:00:00Z')
  })

  it('remove quem saiu da unidade', () => {
    const replica = new Replica()
    replica.upsert([record()])

    applyDelta(replica, { changed: [], removed: ['m-1'], cursor: 'c2' })
    expect(replica.count()).toBe(0)
  })

  it('insere antes de remover, para não apagar quem acabou de migrar', () => {
    // Vínculo transferido chega como `changed` na unidade nova e `removed` na
    // antiga. Se a remoção viesse primeiro com o mesmo id, ele sumiria.
    const replica = new Replica()
    applyDelta(replica, {
      changed: [record({ membershipId: 'm-2', externalRef: 'ref-2' })],
      removed: ['m-1'],
      cursor: 'c3',
    })
    expect(replica.findByExternalRef('ref-2')).not.toBeNull()
  })

  it('atualiza registro existente sem duplicar', () => {
    const replica = new Replica()
    applyDelta(replica, { changed: [record()], removed: [], cursor: 'c1' })
    applyDelta(replica, { changed: [record({ daysOverdue: 12 })], removed: [], cursor: 'c2' })

    expect(replica.count()).toBe(1)
    expect(replica.findByExternalRef('ref-1')!.daysOverdue).toBe(12)
    expect(replica.getLastSync()).toBe('c2')
  })
})

describe('transporte HTTP', () => {
  it('envia o token do device a cada requisição', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ changed: [], removed: [], cursor: 'c1' }), { status: 200 }),
    )
    const transport = new HttpTransport('https://api.exemplo', () => 'token-rotacionado', fetchMock as never)

    await transport.pullDelta(null)

    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(call[1].headers).toMatchObject({ authorization: 'Bearer token-rotacionado' })
  })

  it('lê o token a cada chamada, para a rotação valer na hora', async () => {
    // Se o token fosse capturado uma vez, a rotação só passaria a valer no
    // próximo reinício do agente — e um mini-PC de recepção reinicia raramente.
    let token = 'antigo'
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ changed: [], removed: [], cursor: 'c' }), { status: 200 }),
    )
    const transport = new HttpTransport('https://api.exemplo', () => token, fetchMock as never)

    await transport.pullDelta(null)
    token = 'novo'
    await transport.pullDelta(null)

    const call = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect(call[1].headers).toMatchObject({ authorization: 'Bearer novo' })
  })

  it('trata resposta de erro como falha, não como sucesso vazio', async () => {
    // Um 500 que retornasse silenciosamente faria a réplica "sincronizar" com
    // uma lista vazia — e aí ninguém entra na academia.
    const fetchMock = vi.fn(async () => new Response('erro', { status: 500 }))
    const transport = new HttpTransport('https://api.exemplo', () => 't', fetchMock as never)

    await expect(transport.pullDelta(null)).rejects.toThrow('500')
  })
})
