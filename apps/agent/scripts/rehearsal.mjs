/**
 * Ensaio ponta a ponta: nuvem falsa + agente + giros na catraca virtual.
 *
 * Não substitui os testes unitários; prova que as peças se encaixam quando
 * montadas de verdade, que é onde a integração costuma quebrar.
 */
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')

const cloud = spawn('node', [join(HERE, 'fake-cloud.mjs')], { stdio: 'inherit' })
await sleep(700)

const agent = spawn(
  'node',
  ['--experimental-strip-types', 'src/main.ts'],
  {
    cwd: ROOT,
    stdio: ['pipe', 'inherit', 'inherit'],
    env: {
      ...process.env,
      FITCORE_API_URL: 'http://127.0.0.1:9999',
      FITCORE_AGENT_TOKEN: 'token-de-teste',
      FITCORE_UNIT_ID: 'u-teste',
      FITCORE_DATA_DIR: join(ROOT, '.rehearsal-data'),
      FITCORE_DEVICE_VENDOR: 'virtual',
      FITCORE_SYNC_MS: '2000',
      FITCORE_HEARTBEAT_MS: '2500',
    },
  },
)

// Espera a primeira sincronização trazer o aluno, depois gira a catraca.
await sleep(4000)
console.log('[ensaio] --- girando a catraca: aluno conhecido')
agent.stdin.write('cartao-123\n')
await sleep(1200)
console.log('[ensaio] --- girando a catraca: credencial desconhecida')
agent.stdin.write('cartao-invasor\n')
await sleep(1200)
console.log('[ensaio] --- saída do aluno')
agent.stdin.write('cartao-123 out\n')
await sleep(4000)

agent.kill('SIGTERM')
await sleep(1500)
cloud.kill('SIGTERM')
console.log('[ensaio] concluído')
