/**
 * POST /agent-events — recebe a fila de giros do agente.
 *
 * A função é fina de propósito: toda a decisão de idempotência, permanência e
 * pontuação está em `app.ingest_access_event`, no banco, onde ficam os índices
 * únicos e a transação. Aqui só há tradução e resposta.
 *
 * O agente reenvia o que não teve ACK, então o mesmo lote chega duas vezes com
 * frequência. Responder 200 para reenvio é o comportamento certo: ele precisa
 * poder marcar como entregue e seguir.
 */
import { json, withAgent } from '../_shared/agent.ts'

interface IncomingEvent {
  eventUuid: string
  deviceId: string
  externalRef: string | null
  direction: 'in' | 'out' | 'unknown'
  occurredAt: string
  result: string
  decidedOffline: boolean
  raw?: unknown
}

export default withAgent(async (ctx, body) => {
  const events = (body as { events?: IncomingEvent[] }).events ?? []
  if (events.length === 0) return json({ accepted: 0, results: [] })

  // Resolve credencial → vínculo em UMA consulta. Uma por evento faria um lote
  // de 100 virar 100 idas ao banco, e o agente reenvia lote inteiro.
  const refs = [...new Set(events.map((e) => e.externalRef).filter(Boolean))] as string[]
  const byRef = new Map<string, string>()

  if (refs.length > 0) {
    const { data } = await ctx.db
      .from('credentials')
      .select('external_ref, membership_id')
      .eq('unit_id', ctx.unitId)
      .in('external_ref', refs)
    for (const row of data ?? []) {
      byRef.set(row.external_ref as string, row.membership_id as string)
    }
  }

  const results = []
  for (const event of events) {
    const membershipId = event.externalRef ? (byRef.get(event.externalRef) ?? null) : null

    const { data, error } = await ctx.db
      .rpc('ingest_access_event', {
        p_event_uuid: event.eventUuid,
        p_tenant_id: ctx.tenantId,
        p_unit_id: ctx.unitId,
        p_device_id: event.deviceId,
        p_membership_id: membershipId,
        p_direction: event.direction,
        p_result: event.result,
        p_occurred_at: event.occurredAt,
        p_decided_offline: event.decidedOffline,
        p_raw: event.raw ?? null,
      })
      .single()

    if (error) {
      // Um evento problemático não pode derrubar o lote: os outros 99 são
      // válidos, e rejeitar tudo faria o agente reenviar para sempre.
      console.error(JSON.stringify({ event: event.eventUuid, error: error.message }))
      results.push({ eventUuid: event.eventUuid, ok: false })
      continue
    }

    results.push({
      eventUuid: event.eventUuid,
      ok: true,
      duplicate: !(data as { inserted: boolean }).inserted,
      points: (data as { points: number }).points,
    })
  }

  return json({ accepted: results.filter((r) => r.ok).length, results })
})
