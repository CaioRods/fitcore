/**
 * Base compartilhada das funções do agente.
 *
 * As três rotas (`agent-sync`, `agent-events`, `agent-heartbeat`) têm o mesmo
 * preâmbulo: autenticar o agente e resolver a unidade dele. Repetir isso em
 * cada arquivo é como uma delas acaba com a checagem sutilmente diferente.
 */
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'

export interface AgentContext {
  agentId: string
  tenantId: string
  unitId: string
  db: SupabaseClient
}

/**
 * Cliente com `service_role`.
 *
 * O agente não é um usuário: ele é infraestrutura da própria academia, e as
 * políticas de RLS são escritas para pessoas. O isolamento aqui vem do token,
 * que resolve exatamente uma unidade — nenhuma consulta desta função usa id de
 * unidade vindo do corpo da requisição.
 */
function serviceClient(): SupabaseClient {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  )
}

/** SHA-256 do token. O banco guarda só o hash. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export async function authenticate(request: Request): Promise<AgentContext | null> {
  const header = request.headers.get('authorization')
  if (!header?.startsWith('Bearer ')) return null

  const db = serviceClient()
  const { data, error } = await db
    .rpc('authenticate_agent', { p_token_hash: await hashToken(header.slice(7)) })
    .single()

  if (error || !data) return null

  return {
    agentId: (data as { agent_id: string }).agent_id,
    tenantId: (data as { tenant_id: string }).tenant_id,
    unitId: (data as { unit_id: string }).unit_id,
    db,
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

/**
 * Envelopa a rota com autenticação e captura de erro.
 *
 * Erro não tratado aqui vira 500 sem corpo, e o agente trata 500 como "nuvem
 * fora" — o que está certo, mas some com a causa. O log fica do lado do
 * servidor, onde dá para investigar.
 */
export function withAgent(
  handler: (ctx: AgentContext, body: unknown) => Promise<Response>,
): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

    const ctx = await authenticate(request)
    if (!ctx) return json({ error: 'unauthorized' }, 401)

    try {
      return await handler(ctx, await request.json().catch(() => ({})))
    } catch (error) {
      console.error(JSON.stringify({ route: request.url, agent: ctx.agentId, error: String(error) }))
      return json({ error: 'internal' }, 500)
    }
  }
}
