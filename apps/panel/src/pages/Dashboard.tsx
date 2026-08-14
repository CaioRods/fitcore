import { useMutation, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowUpRight,
  Cake,
  CircleSlash,
  Dumbbell,
  Flame,
  HeartPulse,
  LogOut,
  TrendingUp,
  UserMinus,
  Wifi,
} from 'lucide-react'
import { api } from '@/lib/data'
import { useToast } from '@/components/Toast'
import { brlCompact, elapsed, time } from '@/lib/format'
import { cn } from '@/lib/cn'
import { Avatar, Badge, Card, CardHeader, Empty, Skeleton, Stat } from '@/components/ui'
import type { Alert } from '@/lib/types'

export function Dashboard() {
  const { data, isLoading } = useQuery({ queryKey: ['dashboard'], queryFn: api.getDashboard })

  if (isLoading || !data) return <DashboardSkeleton />

  const { liveNow, unit, today, money, heatmap, alerts } = data
  const occupancy = liveNow.length / unit.capacityMax

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Painel operacional</h1>
        <p className="mt-0.5 text-sm text-ink-faint">
          {unit.name} · atualizado em tempo real
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <LiveCard live={liveNow} capacity={unit.capacityMax} occupancy={occupancy} />

        <div className="space-y-4">
          <FlowCard today={today} />
          <MoneyCard money={money} />
        </div>

        <AlertsCard alerts={alerts} />
      </div>

      <HeatmapCard matrix={heatmap} />
    </div>
  )
}

// -----------------------------------------------------------------------------
// Pessoas na academia AGORA — o cartão que o dono abre de manhã
// -----------------------------------------------------------------------------
function LiveCard({
  live,
  capacity,
  occupancy,
}: {
  live: { membershipId: string; memberName: string; checkedInAt: string; healthFlags: string[] }[]
  capacity: number
  occupancy: number
}) {
  const toast = useToast()
  const tone = occupancy > 0.8 ? 'danger' : occupancy > 0.5 ? 'warn' : 'ok'
  const label = occupancy > 0.8 ? 'lotado' : occupancy > 0.5 ? 'movimentado' : 'tranquilo'

  const checkOut = useMutation({
    mutationFn: (membershipId: string) => api.checkOut(membershipId),
    onSuccess: () => toast('ok', 'Permanência encerrada'),
  })

  return (
    <Card className="row-span-2 flex flex-col">
      <CardHeader
        title="Na academia agora"
        hint="Sessões abertas — saídas não registradas são fechadas pelo job noturno"
        action={<Badge tone={tone}>{label}</Badge>}
      />

      <div className="px-5 pb-4">
        <div className="flex items-end gap-3">
          <span className="tnum text-5xl font-semibold leading-none tracking-tight">
            {live.length}
          </span>
          <span className="tnum pb-1 text-sm text-ink-faint">/ {capacity} lugares</span>
        </div>

        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3">
          <div
            className={cn(
              'h-full rounded-full transition-all duration-700',
              tone === 'danger' ? 'bg-danger' : tone === 'warn' ? 'bg-warn' : 'bg-accent',
            )}
            style={{ width: `${Math.min(100, occupancy * 100)}%` }}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto border-t border-line">
        {live.length === 0 && <Empty>Academia vazia.</Empty>}
        {live.map((v) => (
          <div
            key={v.membershipId}
            className="group flex items-center gap-3 border-b border-line/60 px-5 py-2.5 transition-colors last:border-0 hover:bg-surface-2"
          >
            <Link
              to={`/alunos/${v.membershipId}`}
              className="flex min-w-0 flex-1 items-center gap-3"
            >
              <Avatar name={v.memberName} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{v.memberName}</p>
                <p className="text-2xs text-ink-faint">
                  entrou {time(v.checkedInAt)} · há {elapsed(v.checkedInAt)}
                </p>
              </div>
            </Link>
            {/* Restrição de saúde visível para quem está no balcão (§11.2):
                se acontecer algo com essa pessoa, a informação precisa estar
                aqui, não a três cliques. */}
            {v.healthFlags.length > 0 && (
              <span title={v.healthFlags.join(' · ')}>
                <HeartPulse size={14} className="text-warn" />
              </span>
            )}
            {/* Baixa manual da permanência. Existe porque a saída nem sempre
                passa pela catraca: quem sai atrás de alguém fica "dentro" da
                academia para sempre e estraga a contagem de lotação. */}
            <button
              onClick={() => checkOut.mutate(v.membershipId)}
              title="Encerrar permanência"
              aria-label={`Encerrar permanência de ${v.memberName}`}
              className="shrink-0 rounded-md p-1 text-ink-faint opacity-0 transition-opacity hover:bg-surface-3 hover:text-ink group-hover:opacity-100"
            >
              <LogOut size={14} />
            </button>
          </div>
        ))}
      </div>
    </Card>
  )
}

// -----------------------------------------------------------------------------
function FlowCard({
  today,
}: {
  today: { entries: number; exits: number; peakHour: string; weekdayAverage: number }
}) {
  const delta = today.entries - today.weekdayAverage
  const pct = Math.round((delta / today.weekdayAverage) * 100)

  return (
    <Card>
      <CardHeader title="Movimento de hoje" icon={<TrendingUp size={14} />} />
      <div className="grid grid-cols-3 gap-4 px-5 pb-5">
        <Stat
          label="Entradas"
          value={today.entries}
          sub={
            <span className={delta >= 0 ? 'text-ok' : 'text-warn'}>
              {delta >= 0 ? '+' : ''}
              {pct}% vs média
            </span>
          }
        />
        <Stat label="Saídas" value={today.exits} sub="4 sessões abertas" />
        <Stat label="Pico" value={today.peakHour} sub="mesmo padrão" />
      </div>
    </Card>
  )
}

// -----------------------------------------------------------------------------
function MoneyCard({
  money,
}: {
  money: {
    receivedTodayCents: number
    expectedTodayCents: number
    overdueTotalCents: number
    overdueMembers: number
  }
}) {
  return (
    <Card>
      <CardHeader
        title="Financeiro do dia"
        hint="Caixa — a visão de competência fica no DRE"
      />
      <div className="grid grid-cols-3 gap-4 px-5 pb-5">
        <Stat label="Recebido" value={brlCompact(money.receivedTodayCents)} tone="ok" />
        <Stat label="A receber" value={brlCompact(money.expectedTodayCents)} />
        <Stat
          label="Inadimplência"
          value={brlCompact(money.overdueTotalCents)}
          tone="danger"
          sub={`${money.overdueMembers} alunos`}
        />
      </div>
    </Card>
  )
}

// -----------------------------------------------------------------------------
const ALERT_ICON = {
  device_offline: Wifi,
  overdue: CircleSlash,
  ghost: UserMinus,
  expiring: AlertTriangle,
  equipment: Dumbbell,
  birthday: Cake,
} as const

function AlertsCard({ alerts }: { alerts: Alert[] }) {
  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Precisa de você"
        hint="Ordenado por urgência, não por horário"
        action={<Badge tone="danger">{alerts.filter((a) => a.severity === 'critical').length}</Badge>}
      />
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-line">
        {alerts.map((a) => {
          const Icon = ALERT_ICON[a.kind]
          const tone =
            a.severity === 'critical' ? 'danger' : a.severity === 'attention' ? 'warn' : 'info'
          const body = (
            <div className="flex gap-3 px-5 py-3">
              <span
                className={cn(
                  'mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg',
                  tone === 'danger' && 'bg-danger/10 text-danger',
                  tone === 'warn' && 'bg-warn/10 text-warn',
                  tone === 'info' && 'bg-info/10 text-info',
                )}
              >
                <Icon size={14} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-snug">{a.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-faint">{a.detail}</p>
              </div>
              {a.href && <ArrowUpRight size={14} className="mt-1 shrink-0 text-ink-faint" />}
            </div>
          )
          return a.href ? (
            <Link
              key={a.id}
              to={a.href}
              className="block border-b border-line/60 transition-colors last:border-0 hover:bg-surface-2"
            >
              {body}
            </Link>
          ) : (
            <div key={a.id} className="border-b border-line/60 last:border-0">
              {body}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

// -----------------------------------------------------------------------------
// Heatmap de ocupação — vira argumento de venda, não enfeite
// -----------------------------------------------------------------------------
const DAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']
const HOURS = Array.from({ length: 17 }, (_, i) => i + 5)

function HeatmapCard({ matrix }: { matrix: number[][] }) {
  // O vale é o produto: "das 14h às 16h está vazio, tem plano com desconto".
  const valley = findValley(matrix)

  return (
    <Card>
      <CardHeader
        title="Ocupação por dia e hora"
        hint="Média das últimas 8 semanas"
        icon={<Flame size={14} />}
        action={
          <Badge tone="accent">
            ocioso {DAYS[valley.day]} {valley.from}h–{valley.to}h
          </Badge>
        }
      />
      <div className="overflow-x-auto px-5 pb-5">
        <div className="min-w-[680px]">
          <div className="mb-1 flex gap-1 pl-9">
            {HOURS.map((h) => (
              <div key={h} className="flex-1 text-center text-2xs text-ink-faint">
                {h % 2 === 1 ? h : ''}
              </div>
            ))}
          </div>
          {matrix.map((row, d) => (
            <div key={d} className="mb-1 flex items-center gap-1">
              <div className="w-8 text-right text-2xs text-ink-faint">{DAYS[d]}</div>
              {row.map((v, h) => (
                <div
                  key={h}
                  title={`${DAYS[d]} ${HOURS[h]}h — ${Math.round(v * 100)}% da capacidade`}
                  className="h-6 flex-1 rounded-[3px] transition-transform hover:scale-110"
                  style={{ backgroundColor: density(v) }}
                />
              ))}
            </div>
          ))}
          <div className="mt-3 flex items-center gap-2 pl-9 text-2xs text-ink-faint">
            vazio
            <div className="flex gap-0.5">
              {[0.05, 0.25, 0.45, 0.65, 0.85].map((v) => (
                <div key={v} className="h-3 w-6 rounded-[2px]" style={{ backgroundColor: density(v) }} />
              ))}
            </div>
            lotado
          </div>
        </div>
      </div>
    </Card>
  )
}

/**
 * Escala sequencial de uma cor só — arco-íris lê como categoria e confunde
 * densidade. A curva é exponencial (v^1.6) porque a diferença que interessa ao
 * dono está na parte baixa: onde está vazio, não onde está lotado.
 */
function density(v: number): string {
  if (v < 0.03) return 'rgb(19 22 28)'
  const t = Math.pow(v, 1.6)
  return `rgba(199, 249, 74, ${(0.06 + t * 0.94).toFixed(3)})`
}

/** Janela contígua de 3h com menor ocupação em dia útil. */
function findValley(matrix: number[][]) {
  let best = { day: 0, from: HOURS[0]!, to: HOURS[2]!, score: Infinity }
  for (let d = 0; d < 5; d++) {
    const row = matrix[d]
    if (!row) continue
    for (let h = 3; h < row.length - 3; h++) {
      const score = (row[h] ?? 0) + (row[h + 1] ?? 0) + (row[h + 2] ?? 0)
      if (score < best.score) {
        best = { day: d, from: HOURS[h]!, to: HOURS[h + 3] ?? 21, score }
      }
    }
  }
  return best
}

// -----------------------------------------------------------------------------
function DashboardSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-4 xl:grid-cols-3">
        <Skeleton className="h-[420px]" />
        <div className="space-y-4">
          <Skeleton className="h-[150px]" />
          <Skeleton className="h-[150px]" />
        </div>
        <Skeleton className="h-[420px]" />
      </div>
      <Skeleton className="h-64" />
    </div>
  )
}
