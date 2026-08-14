import { useEffect, useState } from 'react'
import { Activity, CircleSlash, Cpu, LogIn, LogOut, MonitorDown, WifiOff } from 'lucide-react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '@/lib/data'
import { bridge, isDesktop, type AgentStatus, type TurnstileEvent } from '@/lib/desktop'
import { time } from '@/lib/format'
import { cn } from '@/lib/cn'
import { useToast } from '@/components/Toast'
import { Avatar, Badge, Button, Card, CardHeader, Dot, Empty, Skeleton, Stat } from '@/components/ui'
import type { Member } from '@/lib/types'

/**
 * Controle de acesso ao vivo.
 *
 * Esta tela só faz sentido dentro do FitCore para PC — é lá que existe um
 * agente de catraca no mesmo processo. No navegador ela explica isso em vez de
 * mostrar campos vazios: tela morta sem explicação faz o usuário achar que
 * quebrou.
 */
export function Turnstile() {
  const desktop = isDesktop()

  if (!desktop) return <BrowserNotice />
  return <LiveTurnstile />
}

function BrowserNotice() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Controle de acesso</h1>
        <p className="mt-0.5 text-sm text-ink-faint">Catraca, lotação e liberação manual</p>
      </div>

      <Card className="max-w-2xl">
        <div className="flex gap-4 p-5">
          <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-ghost text-accent">
            <MonitorDown size={18} />
          </span>
          <div>
            <p className="text-sm font-medium">Disponível no FitCore para PC</p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              A catraca fica na rede local da academia, e o navegador não alcança
              equipamento de rede interna — nem deveria. Quem conversa com ela é o programa
              instalado na máquina da recepção, que decide o acesso em menos de 200ms mesmo
              com a internet fora.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              Todo o resto do painel funciona igual aqui e lá.
            </p>
          </div>
        </div>
      </Card>
    </div>
  )
}

const RESULT_LABEL: Record<string, { label: string; tone: 'ok' | 'danger' | 'warn' }> = {
  granted: { label: 'liberado', tone: 'ok' },
  denied_overdue: { label: 'inadimplente', tone: 'danger' },
  denied_expired: { label: 'plano vencido', tone: 'danger' },
  denied_no_credential: { label: 'sem credencial', tone: 'danger' },
  denied_outside_hours: { label: 'fora do horário', tone: 'danger' },
  denied_capacity: { label: 'academia lotada', tone: 'warn' },
  denied_suspended: { label: 'matrícula suspensa', tone: 'danger' },
  denied_unknown_user: { label: 'não identificado', tone: 'danger' },
}

function LiveTurnstile() {
  const [status, setStatus] = useState<AgentStatus | null>(null)
  const [feed, setFeed] = useState<(TurnstileEvent & { at: string })[]>([])
  const { data: members = [] } = useQuery({ queryKey: ['members'], queryFn: api.listMembers })
  const toast = useToast()

  /**
   * Liberação manual: gira a catraca E registra no painel.
   *
   * Antes só chamava a ponte do desktop — a porta abria e o sistema não sabia
   * de nada. Abrir a porta sem registro é exatamente o que a auditoria
   * existe para impedir.
   */
  const release = useMutation({
    mutationFn: async (m: Member) => {
      bridge()?.simulateTurnstile(m.memberCode, 'in')
      await api.manualRelease(m.id, 'Catraca Entrada Principal')
    },
    onSuccess: (_r, m) =>
      toast('ok', `${m.fullName.split(' ')[0]} liberado`, 'Registrado como liberação manual.'),
  })

  const leave = useMutation({
    mutationFn: async (m: Member) => {
      bridge()?.simulateTurnstile(m.memberCode, 'out')
      await api.checkOut(m.id)
    },
    onSuccess: (_r, m) => toast('ok', `Saída de ${m.fullName.split(' ')[0]} registrada`),
  })

  // Estado do agente por sondagem: são dados de contador, não de transação, e
  // 2s é imperceptível para quem olha o balcão.
  useEffect(() => {
    const api = bridge()
    if (!api) return

    let alive = true
    const tick = () => {
      api.agentStatus().then((s) => alive && setStatus(s)).catch(() => {})
    }
    tick()
    const id = setInterval(tick, 2000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])

  // Os giros chegam por evento, não por sondagem: a recepcionista precisa ver o
  // nome aparecer no instante em que a pessoa passa, senão ela olha a catraca
  // em vez da tela.
  useEffect(() => {
    const api = bridge()
    if (!api) return
    return api.onTurnstileEvent((event) => {
      setFeed((current) => [{ ...event, at: new Date().toISOString() }, ...current].slice(0, 40))
    })
  }, [])

  if (!status) return <Skeleton className="h-96" />

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Controle de acesso</h1>
          <p className="mt-0.5 text-sm text-ink-faint">
            Decidido nesta máquina, sem depender da internet
          </p>
        </div>
        <Badge tone={status.running ? 'ok' : 'danger'} className="ml-auto">
          <Dot tone={status.running ? 'ok' : 'danger'} live={status.running} />
          {status.running ? 'agente no ar' : 'agente parado'}
        </Badge>
      </div>

      {/* A queda de internet é informação, não alarme: a academia continua
          funcionando, e é isso que a mensagem precisa comunicar. */}
      {status.offline && (
        <Card className="border-warn/25 bg-warn/5">
          <div className="flex items-center gap-3 p-4">
            <WifiOff size={18} className="shrink-0 text-warn" />
            <p className="text-sm text-ink-muted">
              Sem conexão com a nuvem. A catraca continua liberando normalmente com a última
              lista sincronizada, e {status.pendingEvents} evento(s) sobem assim que a internet
              voltar.
            </p>
          </div>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        <Card className="p-5">
          <Stat label="Na academia" value={status.occupancy} tone="accent" />
        </Card>
        <Card className="p-5">
          <Stat label="Autorizados" value={status.authorized} sub="na réplica local" />
        </Card>
        <Card className="p-5">
          <Stat
            label="Fila de eventos"
            value={status.pendingEvents}
            tone={status.pendingEvents > 50 ? 'warn' : 'neutral'}
            sub={status.pendingEvents > 0 ? 'aguardando envio' : 'tudo enviado'}
          />
        </Card>
        <Card className="p-5">
          <Stat
            label="Nuvem"
            value={status.offline ? 'fora' : 'ok'}
            tone={status.offline ? 'warn' : 'ok'}
          />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Giros em tempo real"
            hint="Inclui os negados e o motivo — é registro de auditoria"
            icon={<Activity size={14} />}
          />
          <div className="max-h-[420px] overflow-y-auto border-t border-line">
            {feed.length === 0 && (
              <Empty>Nenhum giro desde que o painel abriu.</Empty>
            )}
            {feed.map((event, i) => {
              const r = RESULT_LABEL[event.result] ?? { label: event.result, tone: 'warn' as const }
              return (
                <div
                  key={`${event.at}-${i}`}
                  className="flex items-center gap-3 border-b border-line/60 px-5 py-2.5 last:border-0"
                >
                  <span className="tnum w-12 shrink-0 text-xs text-ink-faint">
                    {time(event.at)}
                  </span>
                  <span
                    className={cn(
                      'grid h-7 w-7 shrink-0 place-items-center rounded-lg',
                      event.allowed ? 'bg-ok/10 text-ok' : 'bg-danger/10 text-danger',
                    )}
                  >
                    {event.allowed ? <LogIn size={14} /> : <CircleSlash size={14} />}
                  </span>
                  <span className="flex-1 truncate text-sm">
                    {event.externalRef ?? 'credencial desconhecida'}
                  </span>
                  <Badge tone={r.tone}>{r.label}</Badge>
                </div>
              )
            })}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Liberação manual"
            hint="Quando a credencial falha e a fila não pode esperar"
            icon={<Cpu size={14} />}
          />
          <div className="max-h-[420px] overflow-y-auto border-t border-line">
            {members.map((m) => (
              <div
                key={m.id}
                className="flex items-center gap-3 border-b border-line/60 px-5 py-2.5 last:border-0"
              >
                <Avatar name={m.fullName} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{m.fullName}</p>
                  <p className="tnum text-2xs text-ink-faint">#{m.memberCode}</p>
                </div>
                <Button
                  size="sm"
                  onClick={() => release.mutate(m)}
                  disabled={release.isPending}
                  title="Registra a entrada como se a pessoa tivesse passado"
                  aria-label={`Liberar entrada de ${m.fullName}`}
                >
                  <LogIn size={13} />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => leave.mutate(m)}
                  disabled={leave.isPending}
                  title="Registra a saída"
                  aria-label={`Registrar saída de ${m.fullName}`}
                >
                  <LogOut size={13} />
                </Button>
              </div>
            ))}
          </div>
          <div className="border-t border-line px-5 py-3">
            <p className="text-xs leading-relaxed text-ink-faint">
              Liberação manual passa pela mesma regra da catraca e fica registrada com o
              motivo. Ninguém entra sem deixar rastro.
            </p>
          </div>
        </Card>
      </div>
    </div>
  )
}
