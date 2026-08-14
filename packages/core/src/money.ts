/**
 * Dinheiro.
 *
 * Tudo aqui é `Cents` — inteiro. Nenhum valor monetário passa por `float` em
 * lugar nenhum do sistema: `0.1 + 0.2` não é `0.3`, e num boleto isso vira
 * ligação de cliente. A conversão para reais acontece só na apresentação.
 *
 * O tipo é nominal (marcado) de propósito: `precoCents + quantidade` não
 * compila, o que pega a classe de bug mais comum em código financeiro — somar
 * centavos com reais, ou centavos com contagem.
 */
export type Cents = number & { readonly __brand: 'Cents' }

export function cents(value: number): Cents {
  if (!Number.isInteger(value)) {
    throw new RangeError(`Centavos precisam ser inteiros, recebido ${value}`)
  }
  return value as Cents
}

export function fromReais(reais: number): Cents {
  return cents(Math.round(reais * 100))
}

export function toReais(value: Cents): number {
  return value / 100
}

export function addCents(...values: Cents[]): Cents {
  return cents(values.reduce((sum, v) => sum + v, 0))
}

export function subCents(a: Cents, b: Cents): Cents {
  return cents(a - b)
}

/**
 * Multiplicação por fração — juros, proporcional, desconto percentual.
 *
 * Arredonda meio-para-cima, o padrão comercial brasileiro. O importante não é
 * qual regra, e sim que exista UMA e que ela esteja testada: divergência de
 * arredondamento entre telas é o tipo de bug que ninguém acha e todo mundo vê.
 */
export function mulCents(value: Cents, factor: number): Cents {
  return cents(Math.round(value * factor))
}

/**
 * Rateio que preserva o total.
 *
 * Dividir R$ 100,00 em 3 dá 33,33 + 33,33 + 33,33 = 99,99 — some um centavo.
 * Aqui a sobra é distribuída nas primeiras parcelas, então a soma das partes é
 * SEMPRE igual ao todo. É o que impede o razão de não fechar.
 */
export function splitCents(total: Cents, parts: number): Cents[] {
  if (parts < 1 || !Number.isInteger(parts)) {
    throw new RangeError(`Número de partes inválido: ${parts}`)
  }
  const base = Math.floor(total / parts)
  const remainder = total - base * parts
  return Array.from({ length: parts }, (_, i) => cents(base + (i < remainder ? 1 : 0)))
}

export function formatBRL(value: Cents): string {
  return (value / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
  })
}
