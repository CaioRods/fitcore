import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, Download, Info } from 'lucide-react'
import { api, downloadCsv } from '@/lib/data'
import { brl, daysUntil } from '@/lib/format'
import { useToast } from '@/components/Toast'
import { Avatar, Badge, Button, Card, CardHeader, Skeleton, Stat } from '@/components/ui'

/** A régua de cobrança da §4.4. Cada etapa é configurável por canal e texto. */
const DUNNING = [
  { day: 'D−5', channel: 'push', text: 'lembrete amigável', tone: 'info' as const },
  { day: 'D0', channel: 'WhatsApp', text: 'vence hoje', tone: 'info' as const },
  { day: 'D+1', channel: 'WhatsApp', text: 'aviso de atraso', tone: 'warn' as const },
  { day: 'D+3', channel: 'e-mail', text: 'segunda tentativa de cobrança', tone: 'warn' as const },
  { day: 'D+7', channel: 'catraca', text: 'bloqueio de acesso', tone: 'danger' as const },
  { day: 'D+15', channel: 'gestor', text: 'escalonamento humano', tone: 'danger' as const },
]

export function Finance() {
  const { data: members, isLoading } = useQuery({ queryKey: ['members'], queryFn: api.listMembers })
  const { data: snapshot } = useQuery({ queryKey: ['dashboard'], queryFn: api.getDashboard })
  const toast = useToast()

  if (isLoading || !members || !snapshot) return <Skeleton className="h-96" />

  const overdue = members
    .filter((m) => m.paymentHealth === 'overdue')
    .sort((a, b) => daysUntil(a.contractEndDate) - daysUntil(b.contractEndDate))

  const mrr = members
    .filter((m) => m.status === 'active')
    .reduce((s, m) => s + monthlyEquivalent(m.planName, m.planPriceCents), 0)

  /**
   * Lista de ligação do dia.
   *
   * Sai com telefone e dias de atraso porque o destino real é alguém com o
   * celular na mão ligando um por um — não um relatório para arquivar.
   */
  function exportDunning() {
    downloadCsv(
      `fitcore-cobranca-${new Date().toISOString().slice(0, 10)}.csv`,
      overdue.map((m) => {
        const late = Math.abs(daysUntil(m.contractEndDate))
        return {
          nome: m.fullName,
          telefone: m.phone,
          codigo: m.memberCode,
          plano: m.planName,
          valor: (m.planPriceCents / 100).toFixed(2).replace('.', ','),
          dias_atraso: late,
          acesso: late >= 7 ? 'bloqueado' : 'liberado',
          etapa: late >= 15 ? 'D+15 gestor' : late >= 7 ? 'D+7 bloqueio' : late >= 3 ? 'D+3 e-mail' : 'D+1 WhatsApp',
        }
      }),
    )
    toast('ok', 'Fila de cobrança exportada', `${overdue.length} alunos para ligar hoje.`)
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Financeiro</h1>
        <p className="mt-0.5 text-sm text-ink-faint">Caixa e competência, lado a lado</p>
      </div>

      {/* Nesta tela o valor é exato, sem abreviação. "R$ 1 mil" serve para o
          relance do dashboard; quem abre o financeiro quer o número. */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card className="p-5">
          <Stat label="Recebido hoje" value={brl(snapshot.money.receivedTodayCents)} tone="ok" />
        </Card>
        <Card className="p-5">
          <Stat label="MRR estimado" value={brl(mrr)} sub="competência, não caixa" />
        </Card>
        <Card className="p-5">
          <Stat
            label="Inadimplência"
            value={brl(snapshot.money.overdueTotalCents)}
            tone="danger"
            sub={`${overdue.length} alunos`}
          />
        </Card>
        <Card className="p-5">
          <Stat label="Ticket médio" value={brl(Math.round(mrr / Math.max(members.length, 1)))} />
        </Card>
      </div>

      {/* Competência ≠ caixa (§4.4). Sem os dois números o DRE é inútil, e
          retrofit disso depois é uma das refatorações mais dolorosas que existem. */}
      <Card className="border-info/20 bg-info/5">
        <div className="flex gap-3 p-4">
          <Info size={16} className="mt-0.5 shrink-0 text-info" />
          <p className="text-sm leading-relaxed text-ink-muted">
            O plano anual da Daniela Prado entrou como {brl(149000)} de caixa em fevereiro, mas
            reconhece {brl(12417)} de receita por mês até janeiro. Os dois números vivem juntos
            desde a primeira migration — o painel nunca mostra um sem o outro.
          </p>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Fila de cobrança"
            hint="Ordenada por dias de atraso — quem ligar primeiro hoje"
            action={
              <Button size="sm" onClick={exportDunning} disabled={overdue.length === 0}>
                <Download size={14} />
                Exportar
              </Button>
            }
          />
          <div className="border-t border-line">
            {overdue.map((m) => {
              const late = Math.abs(daysUntil(m.contractEndDate))
              return (
                <Link
                  key={m.id}
                  to={`/alunos/${m.id}`}
                  className="flex items-center gap-3 border-b border-line/50 px-5 py-3 transition-colors last:border-0 hover:bg-surface-2"
                >
                  <Avatar name={m.fullName} size="sm" tone="danger" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{m.fullName}</p>
                    <p className="text-2xs text-ink-faint">
                      {m.planName} · atrasado há {late} dias
                      {late >= 7 && ' · acesso bloqueado'}
                    </p>
                  </div>
                  <span className="tnum text-sm text-danger">{brl(m.planPriceCents)}</span>
                  <ArrowRight size={14} className="text-ink-faint" />
                </Link>
              )
            })}
            {overdue.length === 0 && (
              <p className="px-5 py-10 text-center text-sm text-ink-faint">
                Ninguém em atraso. Raro e bom.
              </p>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Régua de cobrança" hint="Automática, editável por etapa" />
          <div className="border-t border-line">
            {DUNNING.map((d) => (
              <div key={d.day} className="flex items-center gap-3 border-b border-line/50 px-5 py-2.5 last:border-0">
                <span className="tnum w-11 shrink-0 text-xs text-ink-faint">{d.day}</span>
                <Badge tone={d.tone}>{d.channel}</Badge>
                <span className="text-xs text-ink-muted">{d.text}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}

/** Normaliza planos de períodos diferentes para MRR. */
function monthlyEquivalent(planName: string, priceCents: number): number {
  if (planName.includes('Anual')) return Math.round(priceCents / 12)
  if (planName.includes('Semestral')) return Math.round(priceCents / 6)
  if (planName.includes('Trimestral')) return Math.round(priceCents / 3)
  return priceCents
}
