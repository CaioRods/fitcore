import { NavLink, useNavigate } from 'react-router-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  BadgeDollarSign,
  DoorOpen,
  Dumbbell,
  LayoutDashboard,
  Search,
  Settings,
  Users,
  Zap,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/data'
import { cn } from '@/lib/cn'
import { Avatar, Badge, Dot } from './ui'

const NAV = [
  { to: '/', label: 'Painel', icon: LayoutDashboard, end: true },
  { to: '/alunos', label: 'Alunos', icon: Users },
  { to: '/financeiro', label: 'Financeiro', icon: BadgeDollarSign },
  { to: '/equipamentos', label: 'Equipamentos', icon: Dumbbell },
  { to: '/acessos', label: 'Acessos', icon: Activity },
  { to: '/catraca', label: 'Catraca', icon: DoorOpen },
]

export function Shell({ children }: { children: React.ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false)
  const navigate = useNavigate()

  // Atalhos de teclado (§4.3): a recepcionista atende com fila na frente.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing =
        e.target instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA'].includes(e.target.tagName)
      if ((e.key === '/' && !typing) || (e.key === 'k' && (e.metaKey || e.ctrlKey))) {
        e.preventDefault()
        setPaletteOpen(true)
      }
      // ⌘N é o atalho anunciado na tela de alunos. Anunciar um atalho que não
      // funciona é pior do que não ter atalho.
      if (e.key === 'n' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        navigate('/alunos/novo')
      }
      if (e.key === 'Escape') setPaletteOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onSearch={() => setPaletteOpen(true)} />
        <main className="grid-bg min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1500px] px-6 py-6">{children}</div>
        </main>
      </div>
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </div>
  )
}

function Sidebar() {
  return (
    <aside className="flex w-[228px] shrink-0 flex-col border-r border-line bg-surface-1">
      <div className="flex h-14 items-center gap-2.5 px-5">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-surface-0">
          <Zap size={15} strokeWidth={2.5} />
        </span>
        <span className="text-sm font-semibold tracking-tight">FitCore</span>
      </div>

      <nav className="flex-1 space-y-0.5 px-3 py-2">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors',
                isActive
                  ? 'bg-surface-3 text-ink'
                  : 'text-ink-muted hover:bg-surface-2 hover:text-ink',
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon size={16} className={isActive ? 'text-accent' : ''} />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <UnitFooter />
    </aside>
  )
}

/** O rodapé é onde a operação olha quando algo não funciona: catraca de pé? */
function UnitFooter() {
  const { data: devices } = useQuery({ queryKey: ['devices'], queryFn: api.listDevices })
  const offline = devices?.filter((d) => d.status !== 'online').length ?? 0

  return (
    <div className="border-t border-line p-3">
      <div className="rounded-xl bg-surface-2 p-3">
        <p className="text-xs font-medium">Volt — Vila Madalena</p>
        <div className="mt-2 flex items-center gap-1.5 text-2xs text-ink-muted">
          <Dot tone={offline > 0 ? 'warn' : 'ok'} live={offline === 0} />
          {offline > 0 ? `${offline} dispositivo offline` : 'Todos os dispositivos online'}
        </div>
      </div>
      <NavLink
        to="/configuracoes"
        className={({ isActive }) =>
          cn(
            'mt-2 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors',
            isActive ? 'bg-surface-3 text-ink' : 'text-ink-muted hover:bg-surface-2 hover:text-ink',
          )
        }
      >
        <Settings size={16} />
        Configurações
      </NavLink>
    </div>
  )
}

function TopBar({ onSearch }: { onSearch: () => void }) {
  const now = new Date()
  const { data } = useQuery({ queryKey: ['dashboard'], queryFn: api.getDashboard })
  const live = data?.liveNow.length ?? 0
  const cap = data?.unit.capacityMax ?? 0

  return (
    <header className="flex h-14 shrink-0 items-center gap-4 border-b border-line bg-surface-1/80 px-6 backdrop-blur">
      <button
        onClick={onSearch}
        className="group flex h-9 flex-1 max-w-md items-center gap-2.5 rounded-lg border border-line bg-surface-2 px-3 text-sm text-ink-faint transition-colors hover:border-line-strong"
      >
        <Search size={15} />
        <span className="flex-1 text-left">Buscar aluno, CPF ou código…</span>
        <kbd className="rounded border border-line-strong bg-surface-3 px-1.5 py-0.5 font-mono text-2xs text-ink-faint">
          /
        </kbd>
      </button>

      <div className="ml-auto flex items-center gap-4">
        <div className="hidden items-center gap-2 md:flex">
          <Dot tone="accent" live />
          <span className="tnum text-sm">
            <span className="font-semibold">{live}</span>
            <span className="text-ink-faint"> / {cap}</span>
          </span>
          <span className="text-xs text-ink-faint">na academia</span>
        </div>
        <span className="hidden text-xs text-ink-faint lg:block">
          {now.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}
        </span>
        <div className="flex items-center gap-2">
          <Avatar name="Rita Moraes" size="sm" />
          <div className="hidden leading-tight sm:block">
            <p className="text-xs font-medium">Rita Moraes</p>
            <Badge tone="neutral" className="mt-0.5">recepção</Badge>
          </div>
        </div>
      </div>
    </header>
  )
}

/**
 * Busca global. Abre com `/` ou ⌘K, navega com setas, entra com Enter.
 * Regra de UX do briefing: nenhum dado importante a mais de dois cliques —
 * aqui são zero cliques.
 */
function CommandPalette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('')
  const [cursor, setCursor] = useState(0)
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const { data: members = [] } = useQuery({ queryKey: ['members'], queryFn: api.listMembers })

  useEffect(() => inputRef.current?.focus(), [])

  const results = useMemo(() => {
    const term = q.trim().toLowerCase()
    const list = term
      ? members.filter(
          (m) =>
            m.fullName.toLowerCase().includes(term) ||
            m.memberCode.includes(term) ||
            m.phone.includes(term),
        )
      : members.slice(0, 6)
    return list.slice(0, 8)
  }, [q, members])

  useEffect(() => setCursor(0), [q])

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCursor((c) => Math.min(c + 1, results.length - 1))
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCursor((c) => Math.max(c - 1, 0))
    }
    if (e.key === 'Enter') {
      const hit = results[cursor]
      if (hit) {
        navigate(`/alunos/${hit.id}`)
        onClose()
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-[12vh] backdrop-blur-sm"
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-xl animate-fade-up overflow-hidden rounded-2xl border border-line-strong bg-surface-1 shadow-pop"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={16} className="text-ink-faint" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Nome, código do aluno ou telefone…"
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-faint"
          />
          <kbd className="rounded border border-line-strong bg-surface-3 px-1.5 py-0.5 font-mono text-2xs text-ink-faint">
            esc
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-ink-faint">
              Nenhum aluno encontrado.
            </p>
          )}
          {results.map((m, i) => (
            <button
              key={m.id}
              onMouseEnter={() => setCursor(i)}
              onClick={() => {
                navigate(`/alunos/${m.id}`)
                onClose()
              }}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left',
                i === cursor ? 'bg-surface-3' : 'hover:bg-surface-2',
              )}
            >
              <Avatar name={m.fullName} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{m.fullName}</p>
                <p className="text-2xs text-ink-faint">
                  #{m.memberCode} · {m.planName}
                </p>
              </div>
              {m.paymentHealth === 'overdue' && <Badge tone="danger">vencido</Badge>}
              {m.paymentHealth === 'due_soon' && <Badge tone="warn">vence</Badge>}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
