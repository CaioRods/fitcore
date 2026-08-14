/**
 * Catraca virtual.
 *
 * Não é brinquedo de teste: é o que permite construir e validar toda a lógica
 * do agente — fila offline, deduplicação, contingência, reconciliação — antes
 * de a Control iD chegar na mesa. Quando o hardware chegar, o que muda é um
 * arquivo; o resto já está testado.
 *
 * Também vira o modo de demonstração comercial: dá para mostrar o sistema
 * inteiro funcionando num notebook, sem levar catraca para a reunião.
 */
import type {
  AccessEvent,
  Credential,
  DeviceConfig,
  DeviceHealth,
  DeviceUser,
  SyncResult,
  TurnstileDriver,
} from '../driver.ts'

export class VirtualDriver implements TurnstileDriver {
  readonly vendor = 'virtual'

  private users = new Map<string, DeviceUser>()
  private listeners: ((event: AccessEvent) => void)[] = []
  private config: DeviceConfig | null = null
  private connected = false

  /** Giros liberados, na ordem. Os testes conferem isto. */
  readonly rotations: { direction: 'in' | 'out'; at: string }[] = []

  /** Simula equipamento fora do ar, para exercitar o caminho de falha. */
  offline = false

  async connect(config: DeviceConfig): Promise<void> {
    if (this.offline) throw new Error(`Catraca ${config.name} não respondeu`)
    this.config = config
    this.connected = true
  }

  async disconnect(): Promise<void> {
    this.connected = false
  }

  async syncUsers(users: DeviceUser[]): Promise<SyncResult> {
    if (this.offline) {
      return { added: 0, updated: 0, removed: 0, errors: ['equipamento offline'] }
    }

    let added = 0
    let updated = 0
    const incoming = new Set(users.map((u) => u.externalRef))

    for (const user of users) {
      if (this.users.has(user.externalRef)) updated++
      else added++
      this.users.set(user.externalRef, user)
    }

    // Quem saiu da lista sai do equipamento. Sem isso, ex-aluno continua
    // entrando porque a digital dele nunca foi apagada da catraca.
    let removed = 0
    for (const ref of [...this.users.keys()]) {
      if (!incoming.has(ref)) {
        this.users.delete(ref)
        removed++
      }
    }

    return { added, updated, removed, errors: [] }
  }

  onAccessEvent(callback: (event: AccessEvent) => void): void {
    this.listeners.push(callback)
  }

  async releaseRotation(direction: 'in' | 'out'): Promise<void> {
    if (this.offline) throw new Error('equipamento offline')
    this.rotations.push({ direction, at: new Date().toISOString() })
  }

  async enrollBiometric(membershipId: string): Promise<Credential> {
    return {
      externalRef: membershipId,
      type: 'facial',
      // Template sintético. Nunca imagem, nem no driver virtual — para o
      // formato de dado ser o mesmo do real desde o começo.
      template: new Uint8Array([1, 2, 3, 4]),
    }
  }

  async getHealth(): Promise<DeviceHealth> {
    return this.offline
      ? { online: false, error: 'sem resposta' }
      : { online: true, firmwareVersion: 'virtual-1.0', userCount: this.users.size, latencyMs: 1 }
  }

  // ---------------------------------------------------------------------------
  // Controle do teste / demonstração
  // ---------------------------------------------------------------------------
  /** Simula alguém apresentando a credencial na catraca. */
  simulatePresentation(externalRef: string | null, direction: 'in' | 'out' = 'in'): void {
    const event: AccessEvent = {
      eventUuid: crypto.randomUUID(),
      deviceId: this.config?.id ?? 'virtual',
      externalRef,
      direction,
      occurredAt: new Date().toISOString(),
      raw: { simulated: true },
    }
    for (const listener of this.listeners) listener(event)
  }

  knownUsers(): DeviceUser[] {
    return [...this.users.values()]
  }

  isConnected(): boolean {
    return this.connected
  }
}
