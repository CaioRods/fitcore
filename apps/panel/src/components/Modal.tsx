/**
 * Diálogo. Fecha no Esc, fecha no clique de fora, devolve o foco.
 *
 * O painel é operado por teclado com fila na frente do balcão: um diálogo que
 * só fecha no X obriga a largar o teclado e pegar o mouse, e é assim que a
 * recepcionista volta para a planilha.
 */
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'

export function Modal({
  title,
  hint,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string
  hint?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const returnFocusTo = useRef<HTMLElement | null>(null)

  useEffect(() => {
    returnFocusTo.current = document.activeElement as HTMLElement | null
    // Primeiro campo em foco: quem abriu o diálogo já sabe o que vai digitar.
    const first = panelRef.current?.querySelector<HTMLElement>(
      'input, select, textarea, button:not([data-close])',
    )
    first?.focus()

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      returnFocusTo.current?.focus()
    }
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/60 px-4 py-[8vh] backdrop-blur-sm"
      onMouseDown={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={cn(
          'w-full animate-fade-up overflow-hidden rounded-2xl border border-line-strong bg-surface-1 shadow-pop',
          wide ? 'max-w-2xl' : 'max-w-md',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-sm font-medium tracking-tight">{title}</h2>
            {hint && <p className="mt-0.5 text-xs text-ink-faint">{hint}</p>}
          </div>
          <button
            data-close
            onClick={onClose}
            aria-label="Fechar"
            className="shrink-0 text-ink-faint transition-colors hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-5 py-4">{children}</div>

        {footer && (
          <div className="flex justify-end gap-2 border-t border-line bg-surface-2/40 px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
