/**
 * Ponte para o SQLite embutido do Node.
 *
 * `node:sqlite` chegou no Node 22 e ainda não está na lista de built-ins que o
 * Vite (usado pelo Vitest) conhece — ele tenta resolver como pacote, não acha e
 * quebra a suíte inteira. `createRequire` adia a resolução para o runtime do
 * Node, que sabe exatamente o que fazer.
 *
 * A alternativa seria `better-sqlite3`, que é nativo e exigiria toolchain de
 * compilação em cada máquina — inviável para instalar em 500 academias com o
 * binário empacotado por `pkg` (§2.3).
 */
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

interface StatementSync {
  run(...params: unknown[]): { changes: number; lastInsertRowid: number }
  get(...params: unknown[]): unknown
  all(...params: unknown[]): unknown[]
}

export interface SqliteDatabase {
  exec(sql: string): void
  prepare(sql: string): StatementSync
  close(): void
}

const { DatabaseSync } = require('node:sqlite') as {
  DatabaseSync: new (path: string) => SqliteDatabase
}

export function openDatabase(path: string): SqliteDatabase {
  return new DatabaseSync(path)
}
