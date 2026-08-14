/**
 * Núcleo de regras de negócio do FitCore.
 *
 * Funções puras, sem dependência de React, de banco ou de rede — consumidas
 * pelo painel, pelo app e pelo agente da catraca. É o "pacote comum" que o §12
 * do briefing pede, e o lugar onde dinheiro e liberação de acesso são
 * decididos uma vez só.
 */
export * from './money.ts'
export * from './billing.ts'
export * from './access.ts'
