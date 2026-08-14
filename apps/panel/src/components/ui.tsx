/**
 * Kit mínimo. Cada primitiva existe porque aparece em três telas ou mais —
 * abstração antes disso é peso morto.
 */
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { initials } from '@/lib/format'

// -----------------------------------------------------------------------------
export function Card({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-line bg-surface-1 shadow-card',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  )
}

export function CardHeader({
  title,
  hint,
  action,
  icon,
}: {
  title: string
  hint?: string
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {icon && <span className="text-ink-faint">{icon}</span>}
          <h3 className="text-sm font-medium tracking-tight text-ink">{title}</h3>
        </div>
        {hint && <p className="mt-0.5 text-xs text-ink-faint">{hint}</p>}
      </div>
      {action}
    </div>
  )
}

// -----------------------------------------------------------------------------
type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'accent'

const TONE: Record<Tone, string> = {
  neutral: 'bg-surface-3 text-ink-muted border-line-strong',
  ok: 'bg-ok/10 text-ok border-ok/25',
  warn: 'bg-warn/10 text-warn border-warn/25',
  danger: 'bg-danger/10 text-danger border-danger/25',
  info: 'bg-info/10 text-info border-info/25',
  accent: 'bg-accent-ghost text-accent border-accent/25',
}

export function Badge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: Tone
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-2xs font-medium',
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

/** Bolinha de status. Pulsa só quando é "ao vivo" — animação sem motivo cansa. */
export function Dot({ tone = 'neutral', live = false }: { tone?: Tone; live?: boolean }) {
  const color =
    tone === 'ok' ? 'bg-ok' : tone === 'warn' ? 'bg-warn' : tone === 'danger' ? 'bg-danger' : tone === 'accent' ? 'bg-accent' : 'bg-ink-faint'
  return (
    <span className="relative flex h-2 w-2 shrink-0">
      {live && (
        <span className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-60', color)} />
      )}
      <span className={cn('relative inline-flex h-2 w-2 rounded-full', color)} />
    </span>
  )
}

// -----------------------------------------------------------------------------
export function Button({
  variant = 'default',
  size = 'md',
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
}) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:pointer-events-none disabled:opacity-40',
        size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-9 px-3.5 text-sm',
        variant === 'primary' && 'bg-accent text-surface-0 hover:bg-accent-dim',
        variant === 'default' && 'border border-line-strong bg-surface-2 text-ink hover:bg-surface-3',
        variant === 'ghost' && 'text-ink-muted hover:bg-surface-2 hover:text-ink',
        variant === 'danger' && 'border border-danger/30 bg-danger/10 text-danger hover:bg-danger/20',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

/** Rótulo de campo de formulário. Miúdo e em caixa alta: é referência, não leitura. */
export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'block text-2xs uppercase tracking-wider text-ink-faint',
        className,
      )}
    >
      {children}
    </span>
  )
}

// -----------------------------------------------------------------------------
export function Avatar({
  name,
  size = 'md',
  tone,
}: {
  name: string
  size?: 'sm' | 'md' | 'lg'
  tone?: Tone
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full border font-medium',
        size === 'sm' && 'h-7 w-7 text-2xs',
        size === 'md' && 'h-9 w-9 text-xs',
        size === 'lg' && 'h-14 w-14 text-base',
        tone ? TONE[tone] : 'border-line-strong bg-surface-3 text-ink-muted',
      )}
    >
      {initials(name)}
    </span>
  )
}

// -----------------------------------------------------------------------------
/**
 * Número grande de dashboard. `tnum` porque o valor muda em tempo real e o
 * layout não pode dançar a cada atualização.
 */
export function Stat({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: Tone
}) {
  return (
    <div>
      <p className="text-2xs uppercase tracking-wider text-ink-faint">{label}</p>
      <p
        className={cn(
          'tnum mt-1 text-2xl font-semibold tracking-tight',
          tone === 'ok' && 'text-ok',
          tone === 'warn' && 'text-warn',
          tone === 'danger' && 'text-danger',
          tone === 'accent' && 'text-accent',
        )}
      >
        {value}
      </p>
      {sub && <p className="mt-0.5 text-xs text-ink-muted">{sub}</p>}
    </div>
  )
}

// -----------------------------------------------------------------------------
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="px-5 py-10 text-center text-sm text-ink-faint">{children}</div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-surface-2', className)} />
}
