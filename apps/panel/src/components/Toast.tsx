/**
 * Confirmação de que a ação aconteceu.
 *
 * Sem isto o botão parece quebrado mesmo funcionando: a recepcionista clica em
 * "dar baixa", nada visível muda naquele canto da tela, e ela clica de novo. O
 * aviso é o que evita o pagamento lançado duas vezes.
 *
 * Fica embaixo e à direita, longe do foco de digitação, e some sozinho — erro
 * de operação some depois de mais tempo, porque quem errou precisa ler.
 */
import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, Check, Info, X } from 'lucide-react'
import { cn } from '@/lib/cn'

type ToastTone = 'ok' | 'danger' | 'info'

interface Toast {
  id: number
  tone: ToastTone
  message: string
  detail?: string
}

const ToastContext = createContext<{
  show: (tone: ToastTone, message: string, detail?: string) => void
} | null>(null)

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast fora do ToastProvider')
  return ctx.show
}

let nextId = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id))
  }, [])

  const show = useCallback(
    (tone: ToastTone, message: string, detail?: string) => {
      const id = nextId++
      setToasts((list) => [...list, { id, tone, message, detail }])
      setTimeout(() => dismiss(id), tone === 'danger' ? 7000 : 4000)
    },
    [dismiss],
  )

  const value = useMemo(() => ({ show }), [show])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-full max-w-sm flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={cn(
              'pointer-events-auto flex animate-fade-up items-start gap-3 rounded-xl border bg-surface-1 p-3.5 shadow-pop',
              t.tone === 'ok' && 'border-ok/30',
              t.tone === 'danger' && 'border-danger/30',
              t.tone === 'info' && 'border-line-strong',
            )}
          >
            <span
              className={cn(
                'mt-0.5 shrink-0',
                t.tone === 'ok' && 'text-ok',
                t.tone === 'danger' && 'text-danger',
                t.tone === 'info' && 'text-info',
              )}
            >
              {t.tone === 'ok' && <Check size={16} />}
              {t.tone === 'danger' && <AlertTriangle size={16} />}
              {t.tone === 'info' && <Info size={16} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm">{t.message}</p>
              {t.detail && <p className="mt-0.5 text-xs text-ink-muted">{t.detail}</p>}
            </div>
            <button
              onClick={() => dismiss(t.id)}
              aria-label="Fechar aviso"
              className="shrink-0 text-ink-faint transition-colors hover:text-ink"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
