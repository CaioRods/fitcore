import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Download, Plus, Search } from 'lucide-react'
import { api, downloadCsv } from '@/lib/data'
import { useToast } from '@/components/Toast'
import { brl, daysUntil } from '@/lib/format'
import { cn } from '@/lib/cn'
import { Avatar, Badge, Button, Card, Skeleton } from '@/components/ui'
import type { Member } from '@/lib/types'

type Filter = 'todos' | 'em_dia' | 'vencendo' | 'vencidos' | 'sumidos' | 'congelados'

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'vencidos', label: 'Vencidos' },
  { key: 'vencendo', label: 'Vencendo' },
  { key: 'sumidos', label: 'Sumidos' },
  { key: 'congelados', label: 'Congelados' },
  { key: 'em_dia', label: 'Em dia' },
]

export function Members() {
  const { data: members, isLoading } = useQuery({ queryKey: ['members'], queryFn: api.listMembers })
  const [filter, setFilter] = useState<Filter>('todos')
  const [q, setQ] = useState('')
  const navigate = useNavigate()
  const toast = useToast()

  const counts = useMemo(() => countBy(members ?? []), [members])

  const rows = useMemo(() => {
    let list = members ?? []
    if (filter === 'em_dia') list = list.filter((m) => m.paymentHealth === 'current')
    if (filter === 'vencendo') list = list.filter((m) => m.paymentHealth === 'due_soon')
    if (filter === 'vencidos') list = list.filter((m) => m.paymentHealth === 'overdue')
    if (filter === 'congelados') list = list.filter((m) => m.status === 'frozen')
    if (filter === 'sumidos') list = list.filter(isGhost)
    const term = q.trim().toLowerCase()
    if (term) {
      list = list.filter(
        (m) => m.fullName.toLowerCase().includes(term) || m.memberCode.includes(term),
      )
    }
    // Ordena por urgência, nunca alfabeticamente (§6.1). Quem precisa de
    // atenção vem antes de quem está bem.
    return [...list].sort((a, b) => urgency(b) - urgency(a))
  }, [members, filter, q])

  /**
   * Exporta o que está na tela, não a base inteira.
   *
   * Quem filtrou por "vencidos" e clicou em exportar quer a lista de cobrança —
   * receber os 8 alunos todos misturados obrigaria a filtrar de novo no Excel.
   */
  function exportMembers() {
    downloadCsv(
      `fitcore-alunos-${filter}-${new Date().toISOString().slice(0, 10)}.csv`,
      rows.map((m) => ({
        codigo: m.memberCode,
        nome: m.fullName,
        telefone: m.phone,
        plano: m.planName,
        mensalidade: (m.planPriceCents / 100).toFixed(2).replace('.', ','),
        contrato_ate: m.contractEndDate,
        situacao: m.status,
        pagamento: m.paymentHealth,
        visitas_30d: m.visitsLast30,
        dias_sem_vir: m.daysSinceLastVisit ?? '',
        treinador: m.assignedTrainerName ?? '',
      })),
    )
    toast('ok', 'Lista exportada', `${rows.length} alunos do filtro "${filter}".`)
  }

  if (isLoading) return <Skeleton className="h-96" />

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Alunos</h1>
          <p className="mt-0.5 text-sm text-ink-faint">
            {members?.length} vínculos ativos nesta unidade
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button onClick={exportMembers} disabled={rows.length === 0}>
            <Download size={15} />
            Exportar
          </Button>
          <Button variant="primary" onClick={() => navigate('/alunos/novo')}>
            <Plus size={15} />
            Novo aluno
            <kbd className="ml-1 rounded border border-surface-0/20 px-1 font-mono text-2xs">
              ⌘N
            </kbd>
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="flex h-8 min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5">
            <Search size={14} className="text-ink-faint" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filtrar por nome ou código"
              className="h-full flex-1 bg-transparent text-sm outline-none placeholder:text-ink-faint"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={cn(
                  'rounded-lg px-2.5 py-1.5 text-xs transition-colors',
                  filter === f.key
                    ? 'bg-surface-3 text-ink'
                    : 'text-ink-muted hover:bg-surface-2 hover:text-ink',
                )}
              >
                {f.label}
                {counts[f.key] > 0 && (
                  <span className="tnum ml-1.5 text-ink-faint">{counts[f.key]}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        <table className="w-full">
          <thead>
            <tr className="border-b border-line text-left text-2xs uppercase tracking-wider text-ink-faint">
              <th className="px-4 py-2.5 font-medium">Aluno</th>
              <th className="px-4 py-2.5 font-medium">Plano</th>
              <th className="px-4 py-2.5 font-medium">Vencimento</th>
              <th className="px-4 py-2.5 font-medium">Frequência 30d</th>
              <th className="px-4 py-2.5 font-medium">Treinador</th>
              <th className="px-4 py-2.5 font-medium">Situação</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <MemberRow key={m.id} member={m} />
            ))}
          </tbody>
        </table>

        {rows.length === 0 && (
          <p className="px-4 py-12 text-center text-sm text-ink-faint">
            Nenhum aluno neste filtro.
          </p>
        )}
      </Card>
    </div>
  )
}

function MemberRow({ member: m }: { member: Member }) {
  const days = daysUntil(m.contractEndDate)
  const ghost = isGhost(m)

  return (
    <tr className="group border-b border-line/50 transition-colors last:border-0 hover:bg-surface-2">
      <td className="px-4 py-2.5">
        <Link to={`/alunos/${m.id}`} className="flex items-center gap-3">
          <Avatar name={m.fullName} size="sm" />
          <div className="min-w-0">
            <p className="truncate text-sm group-hover:text-accent">{m.fullName}</p>
            <p className="tnum text-2xs text-ink-faint">#{m.memberCode}</p>
          </div>
        </Link>
      </td>
      <td className="px-4 py-2.5">
        <p className="text-sm">{m.planName}</p>
        <p className="tnum text-2xs text-ink-faint">{brl(m.planPriceCents)}</p>
      </td>
      <td className="tnum px-4 py-2.5 text-sm">
        {days < 0 ? (
          <span className="text-danger">{Math.abs(days)}d vencido</span>
        ) : days <= 7 ? (
          <span className="text-warn">em {days}d</span>
        ) : (
          <span className="text-ink-muted">em {days}d</span>
        )}
      </td>
      <td className="px-4 py-2.5">
        <FrequencyBar visits={m.visitsLast30} baseline={m.weeklyBaseline} />
      </td>
      <td className="px-4 py-2.5 text-sm text-ink-muted">
        {m.assignedTrainerName ?? <span className="text-ink-faint">—</span>}
      </td>
      <td className="px-4 py-2.5">
        <div className="flex flex-wrap gap-1">
          {m.status === 'frozen' && <Badge tone="info">congelado</Badge>}
          {m.paymentHealth === 'overdue' && <Badge tone="danger">vencido</Badge>}
          {m.paymentHealth === 'due_soon' && <Badge tone="warn">vence em breve</Badge>}
          {m.paymentHealth === 'current' && m.status === 'active' && !ghost && (
            <Badge tone="ok">em dia</Badge>
          )}
          {ghost && <Badge tone="warn">sumido {m.daysSinceLastVisit}d</Badge>}
        </div>
      </td>
    </tr>
  )
}

/**
 * Barra de frequência comparada com a linha de base DA PESSOA (§8.1).
 * 7 dias sem aparecer significa coisas muito diferentes para quem treina 4×/sem
 * e para quem treina 1×/sem. Média geral esconde exatamente o caso que importa.
 */
function FrequencyBar({ visits, baseline }: { visits: number; baseline: number }) {
  const expected = baseline * 4.3
  const ratio = expected > 0 ? visits / expected : 0
  const tone = ratio >= 0.85 ? 'bg-accent' : ratio >= 0.5 ? 'bg-warn' : 'bg-danger'

  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-3">
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>
      <span className="tnum text-2xs text-ink-faint">
        {visits}
        <span className="text-ink-faint/60">/{Math.round(expected)}</span>
      </span>
    </div>
  )
}

function isGhost(m: Member): boolean {
  if (m.daysSinceLastVisit === null) return true
  if (m.status === 'frozen') return false
  // Limiar proporcional ao hábito: 2,5× o intervalo típico da pessoa.
  const typicalGap = 7 / Math.max(m.weeklyBaseline, 0.5)
  return m.daysSinceLastVisit > typicalGap * 2.5
}

function urgency(m: Member): number {
  let score = 0
  if (m.paymentHealth === 'overdue') score += 100
  if (m.paymentHealth === 'due_soon') score += 40
  if (isGhost(m)) score += 60
  if (m.status === 'frozen') score -= 30
  return score
}

function countBy(members: Member[]): Record<Filter, number> {
  return {
    todos: members.length,
    em_dia: members.filter((m) => m.paymentHealth === 'current').length,
    vencendo: members.filter((m) => m.paymentHealth === 'due_soon').length,
    vencidos: members.filter((m) => m.paymentHealth === 'overdue').length,
    sumidos: members.filter(isGhost).length,
    congelados: members.filter((m) => m.status === 'frozen').length,
  }
}
