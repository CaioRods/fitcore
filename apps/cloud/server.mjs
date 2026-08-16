/**
 * Nuvem local do FitCore.
 *
 * Existe para resolver um problema concreto: o painel roda em :5173 e o app do
 * aluno em :8081. São origens diferentes, com armazenamentos diferentes — um
 * aluno cadastrado no balcão simplesmente não existia para o aplicativo dele, e
 * o login falhava com "código não encontrado" como se o código estivesse
 * errado.
 *
 * Este servidor é o lugar onde os dois se encontram. É o mesmo papel que o
 * Supabase cumpre em produção; aqui, sem dependência nenhuma, com o estado num
 * arquivo JSON ao lado. Quando o Supabase entrar, este arquivo sai e as URLs
 * mudam de `localhost:5174` para o projeto — o contrato é o mesmo de
 * propósito.
 *
 *   node apps/cloud/server.mjs
 */
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const DATA_FILE = join(HERE, 'data', 'state.json')
const PORT = Number(process.env.FITCORE_CLOUD_PORT ?? 5174)

// -----------------------------------------------------------------------------
// Estado
// -----------------------------------------------------------------------------
/**
 * Só o que atravessa a fronteira entre os dois aplicativos mora aqui.
 *
 * Treino, medidas e histórico de acesso continuam locais de cada lado: nada
 * deles precisa cruzar para o login funcionar, e trazer tudo para cá seria
 * reescrever dois aplicativos por causa de um bug de credencial.
 */
const EMPTY = { members: [], invites: [], gyms: [] }

let state = load()

function load() {
  try {
    return { ...EMPTY, ...JSON.parse(readFileSync(DATA_FILE, 'utf8')) }
  } catch {
    return structuredClone(EMPTY)
  }
}

function save() {
  try {
    mkdirSync(dirname(DATA_FILE), { recursive: true })
    writeFileSync(DATA_FILE, JSON.stringify(state, null, 2))
  } catch (e) {
    // Disco cheio ou permissão negada não pode derrubar o servidor: o estado
    // em memória segue servindo, e a próxima escrita tenta de novo.
    console.error('[cloud] falha ao persistir:', e.message)
  }
}

/**
 * Convite + aluno + academia numa resposta só.
 *
 * O app precisa dos três para entrar: o vínculo, quem é a pessoa e de qual
 * academia vestir a marca. Três chamadas separadas dariam três oportunidades
 * de a rede falhar no meio e deixar a tela num estado sem sentido.
 */
function hydrate(invite) {
  if (!invite) return { found: false }
  const memberId = invite.membershipId ?? invite.memberId
  const member = state.members.find((m) => m.id === memberId) ?? null
  const gym = state.gyms.find((g) => g.id === (member?.gymId ?? invite.gymId)) ?? null
  return { found: true, invite, member, gym }
}

// -----------------------------------------------------------------------------
// Rotas
// -----------------------------------------------------------------------------
const routes = {
  /** Tudo que o app precisa para se sincronizar na abertura. */
  'GET /state': () => state,

  /**
   * Registro de um convite emitido por qualquer lado.
   *
   * Idempotente pelo código: reenviar o mesmo convite (retentativa de rede,
   * duplo clique no balcão) atualiza em vez de criar um segundo vínculo com o
   * mesmo código, que é o pior desfecho possível — duas pessoas entrando com a
   * mesma credencial.
   */
  'POST /invites': (body) => {
    const invite = body
    if (!invite?.code) return { error: 'invite.code é obrigatório', status: 400 }

    const code = invite.code.toUpperCase()
    const i = state.invites.findIndex((x) => x.code.toUpperCase() === code)
    if (i >= 0) state.invites[i] = { ...state.invites[i], ...invite, code }
    else state.invites.push({ ...invite, code })

    if (invite.member) {
      const j = state.members.findIndex((m) => m.id === invite.member.id)
      if (j >= 0) state.members[j] = { ...state.members[j], ...invite.member }
      else state.members.push(invite.member)
    }

    save()
    return { ok: true, code }
  },

  /**
   * Resolução de código para login.
   *
   * Aceita o código puro ou a URL inteira do QR — o leitor de câmera devolve a
   * URL, o balcão dita o código, e os dois têm que entrar pela mesma porta.
   */
  'GET /invites/resolve': (_body, query) => {
    const raw = (query.get('code') ?? '').trim()
    const code = (raw.match(/code=([A-Za-z0-9-]+)/)?.[1] ?? raw).toUpperCase()
    return hydrate(state.invites.find((x) => x.code.toUpperCase() === code))
  },

  'POST /invites/login': (body) => {
    const login = String(body?.login ?? '').trim().toLowerCase()
    const password = String(body?.password ?? '')
    return hydrate(
      state.invites.find(
        (x) => String(x.login ?? '').toLowerCase() === login && x.password === password,
      ),
    )
  },

  /** Marca o convite como usado — mostra no balcão quem já instalou o app. */
  'POST /invites/claim': (body) => {
    const code = String(body?.code ?? '').toUpperCase()
    const invite = state.invites.find((x) => x.code.toUpperCase() === code)
    if (!invite) return { ok: false }
    invite.usedAt = invite.usedAt ?? new Date().toISOString()
    save()
    return { ok: true, usedAt: invite.usedAt }
  },

  'POST /gyms': (body) => {
    const gym = body
    if (!gym?.id) return { error: 'gym.id é obrigatório', status: 400 }
    const i = state.gyms.findIndex((g) => g.id === gym.id)
    if (i >= 0) state.gyms[i] = { ...state.gyms[i], ...gym }
    else state.gyms.push(gym)
    save()
    return { ok: true }
  },

  /** Zera a nuvem. Serve à demonstração, e só a ela. */
  'POST /reset': () => {
    state = structuredClone(EMPTY)
    save()
    return { ok: true }
  },
}

// -----------------------------------------------------------------------------
// HTTP
// -----------------------------------------------------------------------------
const server = createServer((req, res) => {
  // Os dois aplicativos vivem em portas diferentes da mesma máquina: sem CORS
  // liberado, o navegador barra a chamada antes de ela sair.
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')

  if (req.method === 'OPTIONS') {
    res.writeHead(204).end()
    return
  }

  const url = new URL(req.url, `http://localhost:${PORT}`)
  const handler = routes[`${req.method} ${url.pathname}`]

  if (!handler) {
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'rota desconhecida' }))
    return
  }

  let raw = ''
  req.on('data', (chunk) => {
    raw += chunk
    // Um corpo gigante aqui só pode ser erro ou abuso: o maior payload legítimo
    // é um convite com os dados de um aluno.
    if (raw.length > 1_000_000) req.destroy()
  })

  req.on('end', () => {
    let body = null
    try {
      body = raw ? JSON.parse(raw) : null
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'JSON inválido' }))
      return
    }

    try {
      const result = handler(body, url.searchParams) ?? {}
      const status = result.status ?? 200
      delete result.status
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(result))
    } catch (e) {
      console.error('[cloud]', e)
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: e.message }))
    }
  })
})

server.listen(PORT, () => {
  console.log(`[cloud] FitCore na porta ${PORT}`)
  console.log(`[cloud] ${state.invites.length} convites, ${state.members.length} alunos`)
})
