/** Dinheiro em centavos, inteiro, sempre. A divisão por 100 acontece só aqui. */
export function brl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
  })
}

export function date(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

export function dateFull(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })
}

export function time(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

/** "1h12" — tempo de permanência, lido de relance. */
export function elapsed(fromIso: string, now = new Date()): string {
  const min = Math.max(0, Math.floor((now.getTime() - new Date(fromIso).getTime()) / 60000))
  if (min < 60) return `${min}min`
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`
}

export function daysUntil(dateStr: string): number {
  const target = new Date(`${dateStr}T00:00:00`)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

export function initials(name: string): string {
  const p = name.trim().split(/\s+/)
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? (p[p.length - 1]?.[0] ?? '') : '')).toUpperCase()
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}

/**
 * Média móvel. Peso oscila 2kg por dia por hidratação; o app mostra a
 * tendência, não o ponto cru (§5.3 do briefing).
 */
export function trendline(values: number[], window = 5): number[] {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1)
    return slice.reduce((a, b) => a + b, 0) / slice.length
  })
}

export function bmi(weightKg: number, heightCm: number): number {
  return Number((weightKg / (heightCm / 100) ** 2).toFixed(1))
}

/** Volume levantado numa sessão: séries × reps × carga. */
export function volumeKg(sets: { reps: number | null; load: number | null }[]): number {
  return sets.reduce((sum, s) => sum + (s.reps ?? 0) * (s.load ?? 0), 0)
}
