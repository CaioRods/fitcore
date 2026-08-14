/**
 * Tema — agora por academia.
 *
 * Cada tenant escolhe a própria combinação no cadastro, e o app inteiro passa a
 * usá-la: aluno da Volt vê lima sobre preto, aluno da Iron vê âmbar. Isso não é
 * enfeite — é o que faz o aluno reconhecer o app como "da minha academia", e é
 * o tier de marca branca do §8.5 do briefing entregue desde o começo.
 *
 * Implementação: `c` é um objeto VIVO. `applyPalette` sobrescreve as chaves e
 * avisa quem estiver ouvindo; como todos os estilos são calculados no render
 * (nada de StyleSheet.create com cor congelada), a troca aparece na hora.
 */

export type PaletteId = 'lime' | 'amber' | 'ice' | 'crimson' | 'violet' | 'mint'

export interface Palette {
  id: PaletteId
  name: string
  /** Cor de destaque — o neon da marca. */
  accent: string
  accentDim: string
  /** Fundo: sempre escuro. Academia é escura e tela branca cega (§11.3). */
  bg: string
  surface: string
  surface2: string
  surface3: string
  line: string
  lineStrong: string
}

/**
 * As combinações oferecidas ao dono.
 *
 * Todas são preto fosco + uma cor. Não é falta de opção: fundo claro com neon
 * fica ilegível, e deixar o dono escolher "roxo sobre rosa" produz um app que
 * ninguém consegue ler na academia mal iluminada. A liberdade fica na cor de
 * marca; o contraste a gente garante.
 */
export const PALETTES: Palette[] = [
  {
    id: 'lime', name: 'Lima', accent: '#c7f94a', accentDim: '#9fc93a',
    bg: '#08090b', surface: '#101217', surface2: '#171a21', surface3: '#1f232c',
    line: '#242932', lineStrong: '#343b48',
  },
  {
    id: 'amber', name: 'Âmbar', accent: '#ffb020', accentDim: '#cc8c19',
    bg: '#0a0806', surface: '#151210', surface2: '#1d1916', surface3: '#26211c',
    line: '#2b2621', lineStrong: '#3d362e',
  },
  {
    id: 'ice', name: 'Gelo', accent: '#5ac8fa', accentDim: '#3ba2cf',
    bg: '#06080b', surface: '#0f1319', surface2: '#161b23', surface3: '#1e242e',
    line: '#232a34', lineStrong: '#333c49',
  },
  {
    id: 'crimson', name: 'Carmim', accent: '#ff4d5e', accentDim: '#cc3d4b',
    bg: '#0a0607', surface: '#161011', surface2: '#1e1618', surface3: '#281d20',
    line: '#2d2124', lineStrong: '#402f33',
  },
  {
    id: 'violet', name: 'Violeta', accent: '#b388ff', accentDim: '#8f6bcc',
    bg: '#08070c', surface: '#131118', surface2: '#1a1722', surface3: '#231e2d',
    line: '#282334', lineStrong: '#383049',
  },
  {
    id: 'mint', name: 'Menta', accent: '#3ddc97', accentDim: '#2fae78',
    bg: '#060908', surface: '#0f1412', surface2: '#151c19', surface3: '#1d2622',
    line: '#222b27', lineStrong: '#313e38',
  },
]

export function paletteById(id: PaletteId): Palette {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0]!
}

// -----------------------------------------------------------------------------
// Cores vivas
// -----------------------------------------------------------------------------
const semantic = {
  ink: '#eef0f3',
  inkMuted: '#98a0ae',
  inkFaint: '#626a78',

  // Semânticos NÃO mudam com a marca: verde é "em dia" em qualquer academia.
  // Trocar o significado de cor por tenant é receita para erro operacional.
  ok: '#3ddc97',
  warn: '#ffc857',
  danger: '#ff6b6b',
  info: '#5ac8fa',

  okGhost: 'rgba(61,220,151,0.12)',
  warnGhost: 'rgba(255,200,87,0.12)',
  dangerGhost: 'rgba(255,107,107,0.12)',
  infoGhost: 'rgba(90,200,250,0.12)',
}

function paletteColors(p: Palette) {
  return {
    bg: p.bg,
    surface: p.surface,
    surface2: p.surface2,
    surface3: p.surface3,
    line: p.line,
    lineStrong: p.lineStrong,
    accent: p.accent,
    accentDim: p.accentDim,
    accentGhost: rgba(p.accent, 0.12),
  }
}

export const c = { ...paletteColors(PALETTES[0]!), ...semantic }

const listeners = new Set<() => void>()
let paletteId: PaletteId = 'lime'

export function applyPalette(id: PaletteId) {
  if (id === paletteId) return
  paletteId = id
  Object.assign(c, paletteColors(paletteById(id)))
  listeners.forEach((l) => l())
}

export function currentPaletteId(): PaletteId {
  return paletteId
}

export function subscribeTheme(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

// -----------------------------------------------------------------------------
export const s = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const

export const r = { sm: 8, md: 12, lg: 16, xl: 22, full: 999 } as const

/**
 * Neon.
 *
 * O brilho aparece onde há energia de verdade: o que está ao vivo, o que está
 * ativo, o que a pessoa acabou de conquistar. Neon em tudo vira fliperama.
 *
 * `boxShadow` como string funciona igual em iOS, Android e web desde o React
 * Native 0.76 — sem Platform.select, sem biblioteca de sombra.
 */
export function glow(color: string, radius = 18, opacity = 0.5) {
  return { boxShadow: `0px 0px ${radius}px ${rgba(color, opacity)}` } as const
}

export function textGlow(color: string, radius = 14) {
  return {
    textShadowColor: rgba(color, 0.55),
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: radius,
  } as const
}

export function rgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h
  const n = parseInt(full, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

export const type = {
  display: { fontSize: 40, fontWeight: '700' as const, letterSpacing: -1 },
  h1: { fontSize: 24, fontWeight: '700' as const, letterSpacing: -0.5 },
  h2: { fontSize: 18, fontWeight: '600' as const, letterSpacing: -0.2 },
  body: { fontSize: 15, fontWeight: '400' as const },
  bodyStrong: { fontSize: 15, fontWeight: '600' as const },
  small: { fontSize: 13, fontWeight: '400' as const },
  tiny: { fontSize: 11, fontWeight: '500' as const, letterSpacing: 0.4 },
}
