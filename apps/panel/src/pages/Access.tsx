import { useQuery } from '@tanstack/react-query'
import { CloudOff, Cpu, Wifi, WifiOff } from 'lucide-react'
import { api } from '@/lib/data'
import { elapsed, time } from '@/lib/format'
import { Badge, Card, CardHeader, Dot, Skeleton } from '@/components/ui'

export function Access() {
  const { data: devices, isLoading } = useQuery({ queryKey: ['devices'], queryFn: api.listDevices })

  if (isLoading || !devices) return <Skeleton className="h-96" />

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Controle de acesso</h1>
        <p className="mt-0.5 text-sm text-ink-faint">
          Dispositivos, agente local e eventos de catraca
        </p>
      </div>

      {/* A explicação que evita a ligação de suporte: internet caída não fecha
          a academia. O agente decide local e reconcilia depois (§2.3). */}
      <Card>
        <div className="flex flex-wrap items-center gap-4 p-5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-ghost text-accent">
            <Cpu size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium">Agente local — recepção</p>
              <Badge tone="ok">
                <Dot tone="ok" live /> online
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              v1.4.2 · réplica com 412 autorizados · fila vazia · decide o acesso em menos de
              200ms, sem depender da nuvem
            </p>
          </div>
          <div className="text-right">
            <p className="text-2xs uppercase tracking-wider text-ink-faint">Contingência</p>
            <p className="text-sm">manter última lista por 72h</p>
          </div>
        </div>
      </Card>

      <div className="grid gap-3 md:grid-cols-3">
        {devices.map((d) => {
          const online = d.status === 'online'
          return (
            <Card key={d.id} className={online ? 'p-4' : 'border-danger/25 bg-danger/5 p-4'}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{d.name}</p>
                  <p className="mt-0.5 text-2xs text-ink-faint">Control iD</p>
                </div>
                {online ? (
                  <Wifi size={16} className="shrink-0 text-ok" />
                ) : (
                  <WifiOff size={16} className="shrink-0 text-danger" />
                )}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                <Badge tone={online ? 'ok' : 'danger'}>{online ? 'online' : 'offline'}</Badge>
                <span className="text-2xs text-ink-faint">
                  {online
                    ? `heartbeat ${time(d.lastHeartbeatAt)}`
                    : `sem sinal há ${elapsed(d.lastHeartbeatAt)}`}
                </span>
              </div>
            </Card>
          )
        })}
      </div>

      <Card>
        <CardHeader
          title="Como o sistema decide"
          hint="Sem isso o dono não confia no bloqueio automático"
          icon={<CloudOff size={14} />}
        />
        <div className="grid gap-px overflow-hidden border-t border-line bg-line md:grid-cols-3">
          {[
            {
              t: 'A nuvem é a fonte da verdade',
              d: 'Quem pagou e quem pode entrar é decidido aqui, e sincronizado por delta a cada 30s.',
            },
            {
              t: 'O agente tem autoridade local',
              d: 'Se a internet cair, ele decide sozinho pela última lista. Academia não para.',
            },
            {
              t: 'Nada se perde',
              d: 'Eventos entram numa fila persistente e são deduplicados por UUID quando a conexão volta.',
            },
          ].map((s) => (
            <div key={s.t} className="bg-surface-1 p-5">
              <p className="text-sm font-medium">{s.t}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">{s.d}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
