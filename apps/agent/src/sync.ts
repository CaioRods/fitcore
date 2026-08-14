/**
 * Transporte entre o agente e a nuvem.
 *
 * Duas direções, com naturezas diferentes:
 *
 *   ↓ descida  — a lista de autorizados, por DELTA. Baixar a base inteira a
 *                cada 30s numa academia de 4.000 alunos entope o link da
 *                recepção, que costuma ser o mesmo do wi-fi dos clientes.
 *   ↑ subida   — a fila de eventos, em lote, com confirmação.
 *
 * O que este módulo não faz: decidir acesso. Isso é do agente, e continua
 * funcionando com este arquivo inteiro fora do ar — que é o ponto.
 */
import type { ReplicaRecord } from './replica.ts'

export interface SyncResponse {
  /** Registros criados ou alterados desde a marca d'água. */
  changed: ReplicaRecord[]
  /** Vínculos que saíram: cancelados, transferidos, excluídos. */
  removed: string[]
  /** Nova marca d'água. O servidor manda; o agente não inventa. */
  cursor: string
  /** Configuração da unidade, que o dono muda pelo painel. */
  config?: {
    capacityMax: number | null
    offlineGraceHours: number
    offlineFallback: 'keep_last_list' | 'allow_all' | 'deny_all'
  }
}

export interface Transport {
  pullDelta(cursor: string | null): Promise<SyncResponse>
  pushEvents(events: unknown[]): Promise<void>
  heartbeat(status: HeartbeatPayload): Promise<void>
}

export interface HeartbeatPayload {
  agentVersion: string
  occupancy: number
  pendingEvents: number
  devices: { id: string; online: boolean; error?: string }[]
}

/**
 * Backoff exponencial com teto e jitter.
 *
 * O teto existe porque uma academia que ficou a noite inteira offline não pode
 * levar horas para reconectar quando a internet volta — o dono abre às 6h e
 * quer a catraca sincronizada.
 *
 * O jitter existe porque, quando a operadora cai num bairro, TODAS as academias
 * daquela região reconectam no mesmo instante. Sem espalhar, elas se tornam um
 * ataque de negação de serviço contra o próprio backend.
 */
export function backoffDelay(attempt: number, baseMs = 1_000, capMs = 60_000): number {
  const exponential = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt))
  const jitter = Math.random() * exponential * 0.3
  return Math.round(exponential - jitter)
}

export interface SyncLoopOptions {
  intervalMs: number
  maxAttempts?: number
  onError?: (error: unknown, attempt: number) => void
}

/**
 * Uma rodada de sincronização.
 *
 * Devolve o resultado em vez de lançar: o laço principal do agente nunca pode
 * morrer por causa de rede. Uma exceção não tratada aqui derruba o serviço, e
 * derrubar o serviço fecha a academia.
 */
export async function syncOnce(
  transport: Transport,
  cursor: string | null,
): Promise<{ ok: true; response: SyncResponse } | { ok: false; error: unknown }> {
  try {
    return { ok: true, response: await transport.pullDelta(cursor) }
  } catch (error) {
    return { ok: false, error }
  }
}

/**
 * Aplica o delta na réplica local.
 *
 * A ordem importa: remove depois de inserir. Se um vínculo migrou de unidade,
 * ele chega como `changed` na nova e `removed` na antiga — invertendo a ordem,
 * uma sincronização mal ordenada apagaria quem acabou de chegar.
 */
export function applyDelta(
  replica: { upsert: (r: ReplicaRecord[]) => void; remove: (ids: string[]) => void; setLastSync: (iso: string) => void },
  response: SyncResponse,
): { applied: number; removed: number } {
  if (response.changed.length > 0) replica.upsert(response.changed)
  if (response.removed.length > 0) replica.remove(response.removed)
  replica.setLastSync(response.cursor)
  return { applied: response.changed.length, removed: response.removed.length }
}

/**
 * Transporte HTTP contra as Edge Functions do Supabase.
 *
 * Autenticação por token de device rotacionado, nunca chave estática no
 * binário (§2.3): o binário do agente vai parar num mini-PC sem senha na
 * recepção, e qualquer pessoa com um pendrive consegue copiá-lo.
 */
export class HttpTransport implements Transport {
  private baseUrl: string
  private getToken: () => string
  private fetchImpl: typeof fetch

  constructor(baseUrl: string, getToken: () => string, fetchImpl: typeof fetch = fetch) {
    this.baseUrl = baseUrl
    this.getToken = getToken
    this.fetchImpl = fetchImpl
  }

  private async request<T>(path: string, body: unknown): Promise<T> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.getToken()}`,
      },
      body: JSON.stringify(body),
    })

    if (!response.ok) {
      throw new Error(`${path} respondeu ${response.status}`)
    }
    return (await response.json()) as T
  }

  pullDelta(cursor: string | null): Promise<SyncResponse> {
    return this.request<SyncResponse>('/agent-sync', { cursor })
  }

  async pushEvents(events: unknown[]): Promise<void> {
    await this.request('/agent-events', { events })
  }

  async heartbeat(status: HeartbeatPayload): Promise<void> {
    await this.request('/agent-heartbeat', status)
  }
}
