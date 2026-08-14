/**
 * Ponte com o FitCore para PC.
 *
 * O painel é a MESMA base de código nos dois lugares: no navegador (SaaS) e
 * dentro do programa instalado. A diferença é que, no programa, existe um
 * agente de catraca rodando no mesmo processo — e `window.fitcore` é a única
 * porta para ele.
 *
 * Toda função aqui degrada em silêncio quando roda no navegador. Nenhuma tela
 * precisa perguntar "estou no Electron?" antes de renderizar; ela pergunta
 * "tenho catraca?", que é a pergunta de produto.
 */

export interface AgentStatus {
  running: boolean
  occupancy: number
  offline: boolean
  pendingEvents: number
  authorized: number
}

export interface TurnstileEvent {
  externalRef: string | null
  result: string
  display: string
  allowed: boolean
}

interface DesktopBridge {
  isDesktop: true
  agentStatus: () => Promise<AgentStatus>
  simulateTurnstile: (externalRef: string, direction?: 'in' | 'out') => Promise<boolean>
  onTurnstileEvent: (callback: (event: TurnstileEvent) => void) => () => void
}

declare global {
  interface Window {
    fitcore?: DesktopBridge
  }
}

/** No navegador isto é `undefined`, e as telas se adaptam. */
export function bridge(): DesktopBridge | undefined {
  return typeof window !== 'undefined' ? window.fitcore : undefined
}

export function isDesktop(): boolean {
  return bridge()?.isDesktop === true
}
