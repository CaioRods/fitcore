import type { Cents } from './types'

/**
 * Dinheiro entra em centavos e sai como string. Não existe caminho no app em
 * que um valor monetário vire float — a divisão por 100 acontece aqui, uma vez,
 * na fronteira da apresentação.
 */
export function brl(cents: Cents, opts: { sign?: boolean } = {}): string {
  const value = cents / 100
  const s = value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
  })
  return opts.sign && cents > 0 ? `+${s}` : s
}

/** Valor grande em cartão de dashboard: "R$ 12,4 mil" lê melhor que 7 dígitos. */
export function brlCompact(cents: Cents): string {
  const value = cents / 100
  if (Math.abs(value) >= 1000) {
    return `R$ ${(value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
  }
  return brl(cents)
}

const TZ = 'America/Sao_Paulo'

export function time(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TZ,
  })
}

export function date(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { timeZone: TZ })
}

export function dateLong(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: TZ,
  })
}

/** "há 1h12" — permanência na academia, lida de relance. */
export function elapsed(fromIso: string, now = new Date()): string {
  const min = Math.max(0, Math.floor((now.getTime() - new Date(fromIso).getTime()) / 60000))
  if (min < 60) return `${min}min`
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`
}

export function daysUntil(dateStr: string, now = new Date()): number {
  const target = new Date(`${dateStr}T00:00:00`)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  const first = parts[0]?.[0] ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : ''
  return (first + last).toUpperCase()
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}

/**
 * IMC. Sempre acompanhado de contexto na UI — é medida populacional, classifica
 * atleta musculoso como obeso e não distingue gordura visceral de subcutânea
 * (§7.1 do briefing).
 */
export function bmi(weightKg: number, heightCm: number): number {
  return Number((weightKg / (heightCm / 100) ** 2).toFixed(1))
}

/**
 * Suavização por média móvel. Peso oscila 2kg por dia por hidratação; mostrar
 * ponto cru gera ansiedade sem informar nada (§5.3). O gráfico mostra a
 * tendência; o ponto cru fica de fundo, discreto.
 */
export function trendline(values: number[], window = 5): number[] {
  return values.map((_, i) => {
    const start = Math.max(0, i - window + 1)
    const slice = values.slice(start, i + 1)
    return Number((slice.reduce((a, b) => a + b, 0) / slice.length).toFixed(2))
  })
}
