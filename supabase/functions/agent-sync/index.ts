/**
 * POST /agent-sync — delta da lista de autorizados.
 *
 * A unidade vem do TOKEN, nunca do corpo da requisição. Aceitar `unitId` do
 * cliente aqui seria entregar a base de alunos de qualquer academia a quem
 * copiasse um binário do mini-PC de uma recepção.
 */
import { json, withAgent } from '../_shared/agent.ts'

export default withAgent(async (ctx, body) => {
  const cursor = (body as { cursor?: string | null }).cursor ?? null

  const { data, error } = await ctx.db.rpc('agent_sync_delta', {
    p_unit_id: ctx.unitId,
    p_since: cursor,
  })

  if (error) throw error

  const rows = (data ?? []) as {
    membership_id: string
    external_ref: string
    full_name: string
    status: string
    valid_until: string
    has_active_credential: boolean
    block_after_days_overdue: number | null
    days_overdue: number
    updated_at: string
  }[]

  const { data: unit } = await ctx.db
    .from('units')
    .select('capacity_max, settings')
    .eq('id', ctx.unitId)
    .single()

  const { data: agent } = await ctx.db
    .from('agents')
    .select('offline_grace_hours, offline_fallback_mode')
    .eq('id', ctx.agentId)
    .single()

  return json({
    changed: rows.map((r) => ({
      membershipId: r.membership_id,
      externalRef: r.external_ref,
      name: r.full_name,
      status: r.status,
      validUntil: r.valid_until,
      hasActiveCredential: r.has_active_credential,
      blockAfterDaysOverdue: r.block_after_days_overdue,
      daysOverdue: r.days_overdue,
      allowedDays: [],
      allowedWindows: [],
      updatedAt: r.updated_at,
    })),
    // Remoções ainda não são calculadas por delta: exigem histórico de exclusão
    // (soft delete com marca temporal), que já existe no schema mas precisa de
    // uma consulta própria. Até lá, ex-aluno some da réplica no próximo boot.
    removed: [],
    // A marca d'água é o maior `updated_at` do lote, não `now()`: usar o
    // relógio do servidor perderia registros alterados durante a consulta.
    cursor: rows.reduce((max, r) => (r.updated_at > max ? r.updated_at : max), cursor ?? ''),
    config: {
      capacityMax: unit?.capacity_max ?? null,
      offlineGraceHours: agent?.offline_grace_hours ?? 72,
      offlineFallback: agent?.offline_fallback_mode ?? 'keep_last_list',
    },
  })
})
