/**
 * Ponto de entrada do agente.
 *
 * Roda como serviço no mini-PC da recepção, 24 horas por dia, sem ninguém
 * olhando. Todo o desenho aqui parte disso:
 *
 *   • Nenhum laço pode morrer por exceção. Serviço morto = academia parada, e
 *     ninguém na recepção sabe reiniciar nada.
 *   • Desligar é ordenado: fila descarregada antes de sair, senão o pico de
 *     energia leva junto a frequência da tarde.
 *   • Log é a única janela de diagnóstico. Sem console, sem depurador — o que
 *     não estiver no log não existe.
 */
import { mkdirSync } from 'node:fs'
import { Agent, type AgentConfig } from './agent.ts'
import { VirtualDriver } from './drivers/virtual.ts'
import type { TurnstileDriver } from './driver.ts'
import { EventQueue } from './queue.ts'
import { Replica } from './replica.ts'
import { applyDelta, backoffDelay, HttpTransport, syncOnce, type Transport } from './sync.ts'

const AGENT_VERSION = '0.1.0'

interface Env {
  apiUrl: string
  token: string
  unitId: string
  dataDir: string
  deviceHost: string
  devicePort: number
  vendor: string
  syncIntervalMs: number
  heartbeatIntervalMs: number
}

function readEnv(): Env {
  const need = (key: string): string => {
    const value = process.env[key]
    if (!value) throw new Error(`Variável de ambiente obrigatória ausente: ${key}`)
    return value
  }

  return {
    apiUrl: need('FITCORE_API_URL'),
    token: need('FITCORE_AGENT_TOKEN'),
    unitId: need('FITCORE_UNIT_ID'),
    // Fica junto do binário por padrão: o instalador não deve depender de o
    // técnico criar pasta com a permissão certa.
    dataDir: process.env.FITCORE_DATA_DIR ?? './data',
    deviceHost: process.env.FITCORE_DEVICE_HOST ?? '127.0.0.1',
    devicePort: Number(process.env.FITCORE_DEVICE_PORT ?? 80),
    vendor: process.env.FITCORE_DEVICE_VENDOR ?? 'virtual',
    syncIntervalMs: Number(process.env.FITCORE_SYNC_MS ?? 30_000),
    heartbeatIntervalMs: Number(process.env.FITCORE_HEARTBEAT_MS ?? 60_000),
  }
}

function log(level: 'info' | 'warn' | 'error', message: string, extra?: unknown): void {
  // JSON por linha: o painel ingere isso sem parser próprio, e `grep` continua
  // funcionando quando alguém precisa depurar por SSH.
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    message,
    ...(extra ? { extra } : {}),
  })
  if (level === 'error') console.error(line)
  else console.log(line)
}

function createDriver(vendor: string): TurnstileDriver {
  switch (vendor) {
    case 'virtual':
      return new VirtualDriver()
    // control_id, topdata e henry entram aqui. Nenhum código específico de
    // fabricante existe fora do respectivo driver (§2.3).
    default:
      throw new Error(`Driver não implementado: ${vendor}. Use FITCORE_DEVICE_VENDOR=virtual.`)
  }
}

export async function run(): Promise<void> {
  const env = readEnv()
  log('info', 'agente iniciando', { version: AGENT_VERSION, unit: env.unitId, vendor: env.vendor })

  // Numa instalação nova a pasta não existe, e o SQLite não a cria sozinho —
  // o erro seria "unable to open database file", que não diz nada a quem está
  // instalando na recepção.
  mkdirSync(env.dataDir, { recursive: true })

  const replica = new Replica(`${env.dataDir}/replica.db`)
  const queue = new EventQueue(`${env.dataDir}/queue.db`)
  const driver = createDriver(env.vendor)
  const transport: Transport = new HttpTransport(env.apiUrl, () => env.token)

  let config: AgentConfig = {
    unitId: env.unitId,
    capacityMax: null,
    offlineGraceHours: 72,
    offlineFallback: 'keep_last_list',
    timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
  }

  const agent = new Agent(config, { driver, replica, queue })

  await driver.connect({
    id: `${env.unitId}-main`,
    name: 'Catraca principal',
    host: env.deviceHost,
    port: env.devicePort,
    direction: 'bidirectional',
  })

  // O caminho crítico: giro → decisão → catraca. Nada de await antes da
  // decisão, e nada que possa lançar sem captura.
  driver.onAccessEvent((event) => {
    try {
      const result = agent.handleEvent(event)
      log(result.decision.allowed ? 'info' : 'warn', 'giro', {
        externalRef: event.externalRef,
        result: result.decision.result,
        offline: result.offline,
      })
    } catch (error) {
      // Um bug na decisão não pode derrubar o processo inteiro. Ele vira log e
      // a próxima pessoa da fila ainda consegue passar.
      log('error', 'falha ao processar giro', { error: String(error) })
    }
  })

  let syncFailures = 0
  let running = true

  const syncLoop = async (): Promise<void> => {
    while (running) {
      const result = await syncOnce(transport, replica.getLastSync())

      if (result.ok) {
        const applied = applyDelta(replica, result.response)
        agent.markCloudReachable()
        syncFailures = 0

        if (result.response.config) {
          config = { ...config, ...result.response.config } as AgentConfig
        }

        // Espelha no equipamento só o que mudou. Reenviar 4.000 usuários a cada
        // 30s satura a catraca e ela para de responder aos giros.
        if (applied.applied > 0 || applied.removed > 0) {
          const users = replica.all().map((r) => ({
            membershipId: r.membershipId,
            name: r.name,
            externalRef: r.externalRef,
            validUntil: r.validUntil,
            active: r.status === 'active',
          }))
          const sync = await driver.syncUsers(users).catch((error) => {
            log('error', 'falha ao espelhar usuários na catraca', { error: String(error) })
            return null
          })
          if (sync) log('info', 'catraca sincronizada', sync)
        }

        await agent.flush(async (events) => {
          await transport.pushEvents(events)
        })

        queue.pruneSent(30)
        await sleep(env.syncIntervalMs)
        continue
      }

      // Falhou: continua decidindo local e volta com backoff.
      agent.markCloudUnreachable()
      syncFailures++
      const delay = backoffDelay(syncFailures)
      log('warn', 'sincronização falhou; seguindo com autoridade local', {
        attempt: syncFailures,
        retryInMs: delay,
        hoursOffline: Number(agent.hoursOffline().toFixed(2)),
        pendingEvents: queue.pendingCount(),
      })
      await sleep(delay)
    }
  }

  const heartbeatLoop = async (): Promise<void> => {
    while (running) {
      const health = await driver.getHealth().catch(() => ({ online: false, error: 'sem resposta' }))
      await transport
        .heartbeat({
          agentVersion: AGENT_VERSION,
          occupancy: agent.currentOccupancy(),
          pendingEvents: queue.pendingCount(),
          devices: [{ id: `${env.unitId}-main`, online: health.online, error: health.error }],
        })
        .catch(() => {
          // Heartbeat que falha não é notícia: a sincronização já detecta o
          // offline. Logar aqui só encheria o disco durante uma queda longa.
        })
      await sleep(env.heartbeatIntervalMs)
    }
  }

  const shutdown = async (signal: string): Promise<void> => {
    log('info', 'desligando', { signal, pendingEvents: queue.pendingCount() })
    running = false

    // Última tentativa de descarregar a fila. Se a nuvem estiver fora, os
    // eventos ficam no SQLite e sobem no próximo boot — que é o motivo de a
    // fila ser persistente.
    await agent
      .flush(async (events) => {
        await transport.pushEvents(events)
      })
      .catch(() => {})

    await driver.disconnect().catch(() => {})
    queue.close()
    replica.close()
    log('info', 'desligado')
    process.exit(0)
  }

  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))

  // Exceção não capturada não pode matar o serviço em silêncio.
  process.on('uncaughtException', (error) => {
    log('error', 'exceção não capturada', { error: String(error) })
  })
  process.on('unhandledRejection', (reason) => {
    log('error', 'promessa rejeitada sem tratamento', { reason: String(reason) })
  })

  // Modo virtual: cada linha na entrada padrão é uma credencial apresentada.
  // Serve para ensaiar o fluxo inteiro antes do hardware e para demonstrar o
  // sistema num notebook — `echo cartao-123 | agente`.
  if (driver instanceof VirtualDriver) {
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (chunk) => {
      for (const line of String(chunk).split('\n')) {
        const [ref, direction] = line.trim().split(/\s+/)
        if (!ref) continue
        driver.simulatePresentation(ref, direction === 'out' ? 'out' : 'in')
      }
    })
    log('info', 'modo virtual: digite uma credencial por linha para simular giros')
  }

  log('info', 'agente no ar', {
    autorizados: replica.count(),
    filaPendente: queue.pendingCount(),
  })

  await Promise.all([syncLoop(), heartbeatLoop()])
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// Só executa quando chamado como binário, nunca quando importado por teste.
if (process.argv[1]?.endsWith('main.ts') || process.argv[1]?.endsWith('agent')) {
  run().catch((error) => {
    log('error', 'agente não conseguiu iniciar', { error: String(error) })
    process.exit(1)
  })
}
