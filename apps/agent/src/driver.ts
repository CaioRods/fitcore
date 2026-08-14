/**
 * Driver de catraca.
 *
 * Toda a arquitetura de acesso depende de premissas sobre o hardware, e cada
 * fabricante tem a sua ideia de API: a Control iD fala REST, a Topdata exige
 * SDK com DLL e Windows, a Henry tem protocolo próprio. Nada disso pode vazar
 * para fora desta interface (§2.3).
 *
 * O motivo é prático: quando a academia piloto tiver uma catraca diferente da
 * prevista — e vai ter —, o trabalho é escrever um arquivo novo, não caçar
 * `if (vendor === ...)` espalhado pelo agente.
 */
import type { IsoDate } from '@fitcore/core'

export interface DeviceConfig {
  id: string
  name: string
  host: string
  port: number
  username?: string
  password?: string
  /** Sentido do giro que este equipamento controla. */
  direction: 'in' | 'out' | 'bidirectional'
}

/** Uma pessoa autorizada, do jeito que a catraca precisa conhecer. */
export interface DeviceUser {
  membershipId: string
  name: string
  /** Identificador do usuário dentro do equipamento. */
  externalRef: string
  validUntil: IsoDate
  active: boolean
}

export interface SyncResult {
  added: number
  updated: number
  removed: number
  errors: string[]
}

export interface AccessEvent {
  /** Gerado no agente. É por ele que o backend deduplica (§2.3). */
  eventUuid: string
  deviceId: string
  externalRef: string | null
  direction: 'in' | 'out' | 'unknown'
  occurredAt: string
  /** Payload cru do equipamento, para depurar o que a gente não previu. */
  raw: unknown
}

export interface DeviceHealth {
  online: boolean
  firmwareVersion?: string
  /** Quantos usuários o equipamento diz ter — usado para detectar dessincronia. */
  userCount?: number
  latencyMs?: number
  error?: string
}

export interface Credential {
  externalRef: string
  type: 'facial' | 'fingerprint' | 'rfid_card'
  /**
   * Template do fabricante, NUNCA a imagem bruta (§9, LGPD art. 5º II).
   * Template não reverte para imagem; foto reverte para identidade.
   */
  template: Uint8Array
}

export interface TurnstileDriver {
  readonly vendor: string
  connect(config: DeviceConfig): Promise<void>
  disconnect(): Promise<void>
  /** Espelha a lista de autorizados no equipamento. */
  syncUsers(users: DeviceUser[]): Promise<SyncResult>
  /** Assina os giros. O agente decide o que fazer com cada um. */
  onAccessEvent(callback: (event: AccessEvent) => void): void
  /** Libera o giro. É a única ação que abre a catraca. */
  releaseRotation(direction: 'in' | 'out'): Promise<void>
  enrollBiometric(membershipId: string, type: 'face' | 'finger'): Promise<Credential>
  getHealth(): Promise<DeviceHealth>
}
