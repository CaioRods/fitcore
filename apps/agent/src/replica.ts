/**
 * Réplica local da lista de autorizados.
 *
 * É o que permite decidir o acesso sem nuvem. A nuvem continua sendo a fonte da
 * verdade — quem pagou, quem pode entrar —, mas a decisão acontece aqui, em
 * milissegundos, porque a alternativa é a academia parar quando a internet cai.
 *
 * O pior caso deste desenho é "alguém que acabou de vencer entrou uma vez".
 * O pior caso do desenho oposto é "ninguém entra". Não é escolha difícil.
 */
import { openDatabase, type SqliteDatabase } from './sqlite.ts'
import type { AuthorizedMember, Weekday } from '@fitcore/core'

export interface ReplicaRecord extends AuthorizedMember {
  name: string
  externalRef: string
  /** Versão do registro na nuvem — a sincronização é por delta, não por lista inteira. */
  updatedAt: string
}

export class Replica {
  private db: SqliteDatabase

  constructor(path = ':memory:') {
    this.db = openDatabase(path)
    this.db.exec(`
      create table if not exists members (
        membership_id           text primary key,
        external_ref            text not null,
        name                    text not null,
        status                  text not null,
        valid_until             text not null,
        has_active_credential   integer not null,
        block_after_days_overdue integer,
        days_overdue            integer not null default 0,
        allowed_days            text not null default '[]',
        allowed_windows         text not null default '[]',
        updated_at              text not null
      );
      create index if not exists members_ref on members (external_ref);

      create table if not exists meta (key text primary key, value text not null);
    `)
  }

  upsert(records: ReplicaRecord[]): void {
    const stmt = this.db.prepare(`
      insert into members (
        membership_id, external_ref, name, status, valid_until,
        has_active_credential, block_after_days_overdue, days_overdue,
        allowed_days, allowed_windows, updated_at
      ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      on conflict(membership_id) do update set
        external_ref = excluded.external_ref,
        name = excluded.name,
        status = excluded.status,
        valid_until = excluded.valid_until,
        has_active_credential = excluded.has_active_credential,
        block_after_days_overdue = excluded.block_after_days_overdue,
        days_overdue = excluded.days_overdue,
        allowed_days = excluded.allowed_days,
        allowed_windows = excluded.allowed_windows,
        updated_at = excluded.updated_at
    `)

    for (const r of records) {
      stmt.run(
        r.membershipId,
        r.externalRef,
        r.name,
        r.status,
        r.validUntil,
        r.hasActiveCredential ? 1 : 0,
        r.blockAfterDaysOverdue,
        r.daysOverdue,
        JSON.stringify(r.allowedDays),
        JSON.stringify(r.allowedWindows),
        r.updatedAt,
      )
    }
  }

  /** Busca por credencial — é isto que a catraca entrega quando alguém passa. */
  findByExternalRef(externalRef: string): ReplicaRecord | null {
    const row = this.db
      .prepare(`select * from members where external_ref = ?`)
      .get(externalRef) as Record<string, unknown> | undefined
    return row ? toRecord(row) : null
  }

  remove(membershipIds: string[]): void {
    const stmt = this.db.prepare(`delete from members where membership_id = ?`)
    for (const id of membershipIds) stmt.run(id)
  }

  all(): ReplicaRecord[] {
    const rows = this.db.prepare(`select * from members`).all() as Record<string, unknown>[]
    return rows.map(toRecord)
  }

  count(): number {
    const row = this.db.prepare(`select count(*) as n from members`).get() as { n: number }
    return row.n
  }

  /**
   * Marca d'água da sincronização.
   *
   * Guardar o instante do último delta é o que evita baixar a base inteira a
   * cada 30 segundos — numa rede de academia com 4.000 alunos isso seria a
   * diferença entre sincronizar e entupir o link.
   */
  setLastSync(iso: string): void {
    this.db
      .prepare(`insert into meta (key, value) values ('last_sync', ?)
                on conflict(key) do update set value = excluded.value`)
      .run(iso)
  }

  getLastSync(): string | null {
    const row = this.db.prepare(`select value from meta where key = 'last_sync'`).get() as
      | { value: string }
      | undefined
    return row?.value ?? null
  }

  close(): void {
    this.db.close()
  }
}

function toRecord(row: Record<string, unknown>): ReplicaRecord {
  return {
    membershipId: String(row.membership_id),
    externalRef: String(row.external_ref),
    name: String(row.name),
    status: row.status as ReplicaRecord['status'],
    validUntil: String(row.valid_until),
    hasActiveCredential: Number(row.has_active_credential) === 1,
    blockAfterDaysOverdue:
      row.block_after_days_overdue === null ? null : Number(row.block_after_days_overdue),
    daysOverdue: Number(row.days_overdue),
    allowedDays: JSON.parse(String(row.allowed_days)) as Weekday[],
    allowedWindows: JSON.parse(String(row.allowed_windows)),
    updatedAt: String(row.updated_at),
  }
}
