/**
 * POST /agent-heartbeat — o agente diz que está vivo.
 *
 * É o que faz o painel mostrar catraca offline em vermelho antes de o dono
 * descobrir pelo telefone tocando. Falhar aqui não é grave: a sincronização já
 * detecta o offline por outro caminho.
 */
import { json, withAgent } from '../_shared/agent.ts'

export default withAgent(async (ctx, body) => {
  const payload = body as {
    agentVersion?: string
    occupancy?: number
    pendingEvents?: number
    devices?: { id: string; online: boolean; error?: string }[]
  }

  const { error } = await ctx.db.rpc('agent_heartbeat', {
    p_agent_id: ctx.agentId,
    p_version: payload.agentVersion ?? 'desconhecida',
    p_devices: payload.devices ?? [],
  })

  if (error) throw error

  // A fila pendente sobe junto: fila crescendo com o agente online significa
  // que a ingestão está rejeitando algo, e isso precisa de alerta próprio.
  return json({ ok: true, pendingEvents: payload.pendingEvents ?? 0 })
})
