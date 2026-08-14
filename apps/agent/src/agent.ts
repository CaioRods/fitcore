/**
 * O agente.
 *
 * Vive num mini-PC na recepção, entre a catraca (LAN) e o Supabase (nuvem).
 * Elas não se falam diretamente; ele é a ponte — e, principalmente, a
 * autoridade que decide sozinha quando a ponte cai.
 *
 *   nuvem  →  fonte da verdade (quem pagou, quem pode entrar)
 *   agente →  réplica local + DECISÃO em <200ms + fila de eventos
 *   catraca→  gira ou não gira
 */
import { decideAccess, type AccessDecision, type Weekday } from '@fitcore/core'
import type { AccessEvent, TurnstileDriver } from './driver.ts'
import { EventQueue } from './queue.ts'
import { Replica } from './replica.ts'

/**
 * O que fazer quando a nuvem some por tempo demais.
 *
 * Não existe resposta certa universal, e por isso quem escolhe é o dono, com
 * aviso explícito no painel (§2.3):
 *
 *   keep_last_list — segue com a última lista conhecida. O padrão sensato.
 *   allow_all      — libera todo mundo. Academia 24h sem recepcionista prefere
 *                    isso a deixar o aluno na calçada às 5h da manhã.
 *   deny_all       — fecha. Só faz sentido onde barrar desconhecido importa
 *                    mais que atender associado.
 */
export type OfflineFallback = 'keep_last_list' | 'allow_all' | 'deny_all'

export interface AgentConfig {
  unitId: string
  capacityMax: number | null
  offlineGraceHours: number
  offlineFallback: OfflineFallback
  /** Fuso da unidade. A decisão de horário é local, não UTC. */
  timezoneOffsetMinutes: number
}

export interface AgentDeps {
  driver: TurnstileDriver
  replica: Replica
  queue: EventQueue
  now?: () => Date
}

export interface HandledEvent {
  decision: AccessDecision
  released: boolean
  queued: boolean
  offline: boolean
}

const WEEKDAYS: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

export class Agent {
  private cloudReachable = true
  private lastCloudContact: Date
  private occupancy = 0

  // Campos declarados explicitamente, não como parameter properties: o
  // `--experimental-strip-types` do Node apenas REMOVE tipos, não transforma
  // sintaxe. `constructor(private x: T)` não compila lá, e o agente roda
  // exatamente assim em produção.
  private config: AgentConfig
  private deps: AgentDeps

  constructor(config: AgentConfig, deps: AgentDeps) {
    this.config = config
    this.deps = deps
    this.lastCloudContact = this.now()
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date()
  }

  /**
   * Um giro na catraca.
   *
   * Este é o caminho crítico do sistema inteiro: precisa terminar em menos de
   * 200ms, sem rede, sem exceção não tratada. Se ele falhar, a academia para.
   */
  handleEvent(event: AccessEvent): HandledEvent {
    const offline = !this.cloudReachable
    const member = event.externalRef
      ? this.deps.replica.findByExternalRef(event.externalRef)
      : null

    // Saída nunca é barrada. Trancar alguém dentro da academia é problema de
    // segurança, não de cobrança — e o corpo de bombeiros concorda.
    if (event.direction === 'out') {
      const decision: AccessDecision = {
        result: 'granted',
        allowed: true,
        display: 'Até logo!',
        detail: 'Saída registrada.',
      }
      return this.finish(event, decision, offline, () => {
        this.occupancy = Math.max(0, this.occupancy - 1)
      })
    }

    const fallback = this.fallbackDecision(offline)
    const decision = fallback ?? decideAccess({
      membership: member,
      at: this.localMoment(event.occurredAt),
      occupancy: { current: this.occupancy, capacity: this.config.capacityMax },
    })

    return this.finish(event, decision, offline, () => {
      if (decision.allowed) this.occupancy++
    })
  }

  /**
   * Contingência: a nuvem sumiu há mais tempo que o tolerado.
   *
   * Enquanto está dentro da janela de tolerância, a réplica local é confiável o
   * bastante e a decisão é normal. Passado o prazo, os dados envelheceram
   * demais e vale a escolha do dono.
   */
  private fallbackDecision(offline: boolean): AccessDecision | null {
    if (!offline) return null

    const hoursOffline =
      (this.now().getTime() - this.lastCloudContact.getTime()) / 3_600_000
    if (hoursOffline < this.config.offlineGraceHours) return null

    if (this.config.offlineFallback === 'allow_all') {
      return {
        result: 'manual_override' as AccessDecision['result'],
        allowed: true,
        display: 'Bem-vindo!',
        detail: `Contingência: liberado sem validação após ${Math.floor(hoursOffline)}h sem nuvem.`,
      }
    }

    if (this.config.offlineFallback === 'deny_all') {
      return {
        result: 'denied_unknown_user',
        allowed: false,
        display: 'Procure a recepção',
        detail: `Contingência: bloqueado após ${Math.floor(hoursOffline)}h sem nuvem.`,
      }
    }

    return null // keep_last_list: decide normalmente com o que tem
  }

  private finish(
    event: AccessEvent,
    decision: AccessDecision,
    offline: boolean,
    sideEffect: () => void,
  ): HandledEvent {
    let released = false
    if (decision.allowed) {
      sideEffect()
      // Dispara e segue: o giro não pode esperar I/O. Se o equipamento falhar,
      // o evento já está na fila e a auditoria registra a divergência.
      void this.deps.driver
        .releaseRotation(event.direction === 'out' ? 'out' : 'in')
        .catch(() => {})
      released = true
    }

    const queued = this.deps.queue.enqueue(event, decision.result, offline)
    return { decision, released, queued, offline }
  }

  /** Converte o instante do giro para o calendário local da unidade. */
  private localMoment(occurredAt: string) {
    const utc = new Date(occurredAt)
    const local = new Date(utc.getTime() + this.config.timezoneOffsetMinutes * 60_000)
    return {
      date: local.toISOString().slice(0, 10),
      minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
      weekday: WEEKDAYS[local.getUTCDay()]!,
    }
  }

  // ---------------------------------------------------------------------------
  // Conexão com a nuvem
  // ---------------------------------------------------------------------------
  markCloudReachable(): void {
    this.cloudReachable = true
    this.lastCloudContact = this.now()
  }

  markCloudUnreachable(): void {
    this.cloudReachable = false
  }

  isOffline(): boolean {
    return !this.cloudReachable
  }

  hoursOffline(): number {
    if (this.cloudReachable) return 0
    return (this.now().getTime() - this.lastCloudContact.getTime()) / 3_600_000
  }

  /**
   * Envia a fila para a nuvem.
   *
   * Só marca como enviado depois do ACK. Falha não descarta nada: o evento
   * volta na próxima tentativa, e a nuvem deduplica por `eventUuid`.
   */
  async flush(
    send: (events: ReturnType<EventQueue['pending']>) => Promise<void>,
    batchSize = 100,
  ): Promise<{ sent: number; failed: number }> {
    const batch = this.deps.queue.pending(batchSize)
    if (batch.length === 0) return { sent: 0, failed: 0 }

    try {
      await send(batch)
      this.deps.queue.markSent(batch.map((e) => e.eventUuid))
      this.markCloudReachable()
      return { sent: batch.length, failed: 0 }
    } catch {
      this.deps.queue.markFailed(batch.map((e) => e.eventUuid))
      this.markCloudUnreachable()
      return { sent: 0, failed: batch.length }
    }
  }

  /** Lotação conhecida. O painel mostra isto em tempo real. */
  currentOccupancy(): number {
    return this.occupancy
  }

  setOccupancy(value: number): void {
    this.occupancy = Math.max(0, value)
  }
}
