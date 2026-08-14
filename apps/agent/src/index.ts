/**
 * Superfície pública do agente.
 *
 * O programa de PC importa daqui, não de arquivos internos — assim reorganizar
 * o diretório não quebra quem consome.
 */
export { Agent } from './agent.ts'
export type { AgentConfig, AgentDeps, HandledEvent, OfflineFallback } from './agent.ts'
export { VirtualDriver } from './drivers/virtual.ts'
export { EventQueue } from './queue.ts'
export { Replica } from './replica.ts'
export type { ReplicaRecord } from './replica.ts'
export { applyDelta, backoffDelay, HttpTransport, syncOnce } from './sync.ts'
export type { SyncResponse, Transport } from './sync.ts'
export type { AccessEvent, DeviceConfig, DeviceUser, TurnstileDriver } from './driver.ts'
