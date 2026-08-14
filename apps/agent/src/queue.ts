/**
 * Fila persistente de eventos.
 *
 * A internet da academia cai. Quando cair, o agente continua liberando o acesso
 * (autoridade local) e os eventos ficam aqui até a nuvem voltar. Persistente
 * porque o mini-PC da recepção também reinicia — se a fila viver em memória, um
 * pico de energia apaga a tarde inteira de frequência.
 *
 * Garantia: **at-least-once**. É deliberado. Perder um check-in corrompe o
 * histórico de frequência do aluno e a receita de day-use; entregar duas vezes
 * é resolvido com deduplicação por `eventUuid` do outro lado (§2.3). Entre
 * perder e duplicar, duplica.
 *
 * Usa `node:sqlite`, embutido no Node 22+. Sem dependência nativa para
 * compilar — o binário empacotado com `pkg` roda em Windows e Linux sem
 * toolchain, que é o que permite instalar em 500 academias sem enviar técnico.
 */
import { openDatabase, type SqliteDatabase } from './sqlite.ts'
import type { AccessEvent } from './driver.ts'

export interface QueuedEvent extends AccessEvent {
  /** Tentativas de envio. Cresce com backoff; nunca faz o evento sumir. */
  attempts: number
  /** Decisão tomada localmente, para a nuvem auditar sem recalcular. */
  result: string
  decidedOffline: boolean
}

export class EventQueue {
  private db: SqliteDatabase

  constructor(path = ':memory:') {
    this.db = openDatabase(path)
    this.db.exec(`
      create table if not exists events (
        event_uuid     text primary key,
        device_id      text not null,
        external_ref   text,
        direction      text not null,
        occurred_at    text not null,
        result         text not null,
        decided_offline integer not null default 0,
        raw            text,
        attempts       integer not null default 0,
        sent_at        text
      );
      create index if not exists events_pending
        on events (occurred_at) where sent_at is null;
    `)
  }

  /**
   * Enfileira um evento.
   *
   * O `insert or ignore` faz a idempotência local: se o mesmo giro chegar duas
   * vezes do equipamento (acontece com leitor facial), a fila guarda um só.
   */
  enqueue(event: AccessEvent, result: string, decidedOffline: boolean): boolean {
    const stmt = this.db.prepare(`
      insert or ignore into events
        (event_uuid, device_id, external_ref, direction, occurred_at, result, decided_offline, raw)
      values (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const info = stmt.run(
      event.eventUuid,
      event.deviceId,
      event.externalRef,
      event.direction,
      event.occurredAt,
      result,
      decidedOffline ? 1 : 0,
      JSON.stringify(event.raw ?? null),
    )
    return info.changes > 0
  }

  /** Lote de eventos pendentes, do mais antigo para o mais novo. */
  pending(limit = 100): QueuedEvent[] {
    const rows = this.db
      .prepare(
        `select * from events where sent_at is null order by occurred_at asc limit ?`,
      )
      .all(limit) as Record<string, unknown>[]

    return rows.map((r) => ({
      eventUuid: String(r.event_uuid),
      deviceId: String(r.device_id),
      externalRef: r.external_ref === null ? null : String(r.external_ref),
      direction: r.direction as 'in' | 'out' | 'unknown',
      occurredAt: String(r.occurred_at),
      result: String(r.result),
      decidedOffline: Number(r.decided_offline) === 1,
      attempts: Number(r.attempts),
      raw: r.raw ? JSON.parse(String(r.raw)) : null,
    }))
  }

  /**
   * Confirma o envio.
   *
   * Só depois do ACK da nuvem. Marcar como enviado ao despachar perderia os
   * eventos de qualquer requisição que falhasse no meio.
   */
  markSent(eventUuids: string[]): void {
    if (eventUuids.length === 0) return
    const stmt = this.db.prepare(`update events set sent_at = ? where event_uuid = ?`)
    const now = new Date().toISOString()
    for (const uuid of eventUuids) stmt.run(now, uuid)
  }

  /** Registra a falha sem descartar o evento. */
  markFailed(eventUuids: string[]): void {
    if (eventUuids.length === 0) return
    const stmt = this.db.prepare(
      `update events set attempts = attempts + 1 where event_uuid = ?`,
    )
    for (const uuid of eventUuids) stmt.run(uuid)
  }

  pendingCount(): number {
    const row = this.db
      .prepare(`select count(*) as n from events where sent_at is null`)
      .get() as { n: number }
    return row.n
  }

  /**
   * Limpa eventos já confirmados e antigos.
   *
   * O mini-PC da recepção tem disco pequeno e ninguém faz manutenção nele. Sem
   * essa poda, o SQLite cresce até encher o disco — e aí a catraca para por um
   * motivo que ninguém vai adivinhar.
   */
  pruneSent(olderThanDays = 30): number {
    const cutoff = new Date(Date.now() - olderThanDays * 86_400_000).toISOString()
    const info = this.db
      .prepare(`delete from events where sent_at is not null and sent_at < ?`)
      .run(cutoff)
    return info.changes
  }

  close(): void {
    this.db.close()
  }
}
