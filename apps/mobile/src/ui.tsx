/**
 * Primitivas do app. React Native puro, sem dependência de
 * biblioteca de UI: roda igual em iOS, Android e web.
 */
import React, { useEffect, useRef, type ReactNode } from 'react'
import { Easing } from 'react-native'
import {
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { Animated } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Line as SvgLine,
  Path,
  Rect,
  Stop,
} from 'react-native-svg'
import { c, glow, r, rgba, s, subscribeTheme, currentPaletteId, textGlow, type as t } from './theme'
import { initials } from './format'
import { FadeIn, usePressScale } from './anim'

export type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'accent'

/**
 * Cores por tom, resolvidas a cada chamada.
 *
 * Um mapa constante congelaria a paleta no import — e `accent` muda quando o
 * aluno entra numa academia de outra cor.
 */
function toneBg(tone: Tone): string {
  return {
    neutral: c.surface3,
    ok: c.okGhost,
    warn: c.warnGhost,
    danger: c.dangerGhost,
    info: c.infoGhost,
    accent: c.accentGhost,
  }[tone]
}

function toneFg(tone: Tone): string {
  return {
    neutral: c.inkMuted,
    ok: c.ok,
    warn: c.warn,
    danger: c.danger,
    info: c.info,
    accent: c.accent,
  }[tone]
}

// -----------------------------------------------------------------------------
export function Screen({
  children,
  scroll = true,
  padded = true,
}: {
  children: ReactNode
  scroll?: boolean
  padded?: boolean
}) {
  const inner = (
    <View style={[padded && { paddingHorizontal: s.lg }, { paddingBottom: s.xxl * 2 }]}>
      {children}
    </View>
  )
  return (
    <SafeAreaView style={st.screen} edges={['top']}>
      {scroll ? (
        <ScrollView showsVerticalScrollIndicator={false}>{inner}</ScrollView>
      ) : (
        inner
      )}
    </SafeAreaView>
  )
}

export function Card({
  children,
  style,
  tone,
  neon,
  delay,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  tone?: Tone
  /** Acende a borda. Reservado ao cartão que é o assunto da tela. */
  neon?: boolean
  /** Entrada escalonada: passe o índice × 60ms. */
  delay?: number
}) {
  const accentColor = tone ? toneFg(tone) : c.accent
  const body = (
    <View
      style={[
        st.card,
        tone && { borderColor: rgba(accentColor, 0.28), backgroundColor: toneBg(tone) },
        neon && { borderColor: rgba(accentColor, 0.45), ...glow(accentColor, 26, 0.22) },
        style,
      ]}
    >
      {children}
    </View>
  )
  return delay === undefined ? body : <FadeIn delay={delay}>{body}</FadeIn>
}

/**
 * Halo de fundo. Um borrão de luz atrás do cabeçalho que dá profundidade sem
 * custar nada em performance — é um único elemento com sombra.
 */
export function Halo({
  color = c.accent,
  size = 260,
  style,
}: {
  color?: string
  size?: number
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: rgba(color, 0.055),
          ...glow(color, size * 0.55, 0.1),
        },
        style,
      ]}
    />
  )
}

export function H1({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[t.h1, { color: c.ink }, style]}>{children}</Text>
}

export function H2({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[t.h2, { color: c.ink }, style]}>{children}</Text>
}

export function Body({
  children,
  muted,
  style,
}: {
  children: ReactNode
  muted?: boolean
  style?: StyleProp<TextStyle>
}) {
  return <Text style={[t.body, { color: muted ? c.inkMuted : c.ink }, style]}>{children}</Text>
}

export function Small({
  children,
  faint,
  style,
  numberOfLines,
}: {
  children: ReactNode
  faint?: boolean
  style?: StyleProp<TextStyle>
  numberOfLines?: number
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[t.small, { color: faint ? c.inkFaint : c.inkMuted }, style]}
    >
      {children}
    </Text>
  )
}

export function Label({ children }: { children: ReactNode }) {
  return (
    <Text style={[t.tiny, { color: c.inkFaint, textTransform: 'uppercase' }]}>{children}</Text>
  )
}

export function Badge({
  children,
  tone = 'neutral',
  neon,
}: {
  children: ReactNode
  tone?: Tone
  neon?: boolean
}) {
  return (
    <View
      style={[
        st.badge,
        { backgroundColor: toneBg(tone), borderColor: rgba(toneFg(tone), 0.3) },
        neon && tone !== 'neutral' && glow(toneFg(tone), 14, 0.35),
      ]}
    >
      <Text style={[t.tiny, { color: toneFg(tone) }, neon && textGlow(toneFg(tone), 8)]}>
        {children}
      </Text>
    </View>
  )
}

/**
 * Número grande com halo. É o elemento que dá o tom "smart" da tela: o valor
 * acende, o resto fica quieto.
 */
export function NeonNumber({
  value,
  suffix,
  color = c.accent,
  size = 44,
}: {
  value: ReactNode
  suffix?: string
  color?: string
  size?: number
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
      <Text
        style={[
          { fontSize: size, lineHeight: size * 1.08, fontWeight: '800', color, letterSpacing: -1.5 },
          textGlow(color, size * 0.4),
        ]}
      >
        {value}
      </Text>
      {suffix && <Text style={[t.small, { color: c.inkFaint, paddingBottom: size * 0.16 }]}>{suffix}</Text>}
    </View>
  )
}

export function Button({
  title,
  onPress,
  variant = 'default',
  disabled,
  style,
}: {
  title: string
  onPress?: () => void
  variant?: 'default' | 'primary' | 'ghost' | 'danger'
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const bg =
    variant === 'primary' ? c.accent
    : variant === 'danger' ? c.dangerGhost
    : variant === 'ghost' ? 'transparent'
    : c.surface2
  const fg =
    variant === 'primary' ? c.bg
    : variant === 'danger' ? c.danger
    : variant === 'ghost' ? c.inkMuted
    : c.ink

  const { scale, onPressIn, onPressOut } = usePressScale()

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={disabled}
        style={({ pressed }) => [
          st.button,
          {
            backgroundColor: bg,
            borderColor: variant === 'default' ? c.lineStrong : 'transparent',
            opacity: disabled ? 0.4 : pressed ? 0.9 : 1,
          },
          // O botão principal é a única coisa que brilha na tela. Se dois
          // brilham, nenhum é o principal.
          variant === 'primary' && !disabled && glow(c.accent, 22, 0.45),
        ]}
      >
        <Text style={[t.bodyStrong, { color: fg }]}>{title}</Text>
      </Pressable>
    </Animated.View>
  )
}

/** Cartão tocável com a mesma resposta de toque dos botões. */
export function Touchable({
  children,
  onPress,
  style,
}: {
  children: ReactNode
  onPress?: () => void
  style?: StyleProp<ViewStyle>
}) {
  const { scale, onPressIn, onPressOut } = usePressScale()
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut} style={style}>
        {children}
      </Pressable>
    </Animated.View>
  )
}

export function Avatar({
  name,
  size = 40,
  tone,
  uri,
}: {
  name: string
  size?: number
  tone?: Tone
  /** Foto de perfil. Sem foto, as iniciais — nunca um boneco genérico. */
  uri?: string | null
}) {
  if (uri) {
    // O brilho vai no contêiner: `boxShadow` não é estilo válido de Image.
    return (
      <View style={tone ? glow(toneFg(tone), size * 0.4, 0.3) : undefined}>
        <Image
          source={{ uri }}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: 1,
            borderColor: tone ? rgba(toneFg(tone), 0.45) : c.lineStrong,
          }}
        />
      </View>
    )
  }

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: tone ? toneBg(tone) : c.surface3,
          borderWidth: 1,
          borderColor: tone ? rgba(toneFg(tone), 0.35) : c.lineStrong,
          alignItems: 'center',
          justifyContent: 'center',
        },
        tone && glow(toneFg(tone), size * 0.4, 0.3),
      ]}
    >
      <Text style={{ color: tone ? toneFg(tone) : c.inkMuted, fontSize: size * 0.34, fontWeight: '600' }}>
        {initials(name)}
      </Text>
    </View>
  )
}

export function Row({
  children,
  gap = s.sm,
  style,
}: {
  children: ReactNode
  gap?: number
  style?: StyleProp<ViewStyle>
}) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
}

/**
 * Barra que cresce até o valor ao entrar na tela. O crescimento é a informação:
 * "isto é o quanto você andou", não "aqui está um retângulo".
 */
export function Progress({ value, tone = 'accent' }: { value: number; tone?: Tone }) {
  const target = Math.max(2, Math.min(100, value * 100))
  const width = useRef(new Animated.Value(0)).current
  const color = tone === 'accent' ? c.accent : toneFg(tone)

  useEffect(() => {
    const anim = Animated.timing(width, {
      toValue: target,
      duration: 720,
      delay: 90,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: false,
    })
    anim.start()
    return () => anim.stop()
  }, [target, width])

  return (
    <View style={st.track}>
      <Animated.View
        style={[
          {
            width: width.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }),
            height: '100%',
            borderRadius: r.full,
            backgroundColor: color,
          },
          glow(color, 10, 0.55),
        ]}
      />
    </View>
  )
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: c.line }} />
}

// -----------------------------------------------------------------------------
/**
 * Sparkline de peso. Duas séries: a pesagem crua, fina e pontilhada, e a
 * tendência, grossa. A hierarquia visual É a mensagem — peso oscila 2kg por dia
 * e o olho precisa seguir a linha suave, não o ruído (§5.3).
 */
export function TrendChart({
  raw,
  trend,
  width,
  height = 140,
  hideValues = false,
}: {
  raw: number[]
  trend: number[]
  width: number
  height?: number
  hideValues?: boolean
}) {
  if (raw.length < 2) return null
  const all = [...raw, ...trend]
  const min = Math.min(...all) - 1
  const max = Math.max(...all) + 1
  const span = max - min || 1
  const pad = 6

  const x = (i: number) => pad + (i / (raw.length - 1)) * (width - pad * 2)
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2)

  const toPath = (vals: number[]) =>
    vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')

  // Área sob a tendência: dá corpo ao gráfico e reforça o brilho da linha.
  const areaPath = `${toPath(trend)} L${x(trend.length - 1).toFixed(1)},${height} L${x(0).toFixed(1)},${height} Z`
  const lastX = x(trend.length - 1)
  const lastY = y(trend[trend.length - 1]!)

  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.accent} stopOpacity={0.22} />
          <Stop offset="1" stopColor={c.accent} stopOpacity={0} />
        </LinearGradient>
      </Defs>

      <Path d={areaPath} fill="url(#trendFill)" />
      <Path d={toPath(raw)} stroke={c.lineStrong} strokeWidth={1} strokeDasharray="3 3" fill="none" />

      {/* Duas passadas na mesma curva: a de baixo, grossa e translúcida, faz o
          halo; a de cima é a linha. Neon barato e que roda em qualquer device. */}
      <Path
        d={toPath(trend)}
        stroke={rgba(c.accent, 0.35)}
        strokeWidth={7}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d={toPath(trend)}
        stroke={c.accent}
        strokeWidth={2.5}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {!hideValues && (
        <>
          <Circle cx={lastX} cy={lastY} r={9} fill={rgba(c.accent, 0.22)} />
          <Circle cx={lastX} cy={lastY} r={4} fill={c.accent} />
        </>
      )}
    </Svg>
  )
}

/** Barras de ocupação por hora — o "quando ir" do aluno. */
export function HourBars({
  values,
  width,
  height = 72,
  currentHour,
}: {
  values: number[]
  width: number
  height?: number
  currentHour: number
}) {
  const n = values.length
  const gap = 3
  const bw = (width - gap * (n - 1)) / n

  return (
    <Svg width={width} height={height}>
      {values.map((v, i) => {
        const hour = i + 5
        const h = Math.max(3, v * (height - 14))
        const isNow = hour === currentHour
        const fill = isNow
          ? c.accent
          : v > 0.7 ? rgba(c.danger, 0.6)
          : v > 0.45 ? rgba(c.warn, 0.45)
          : c.lineStrong
        return (
          <React.Fragment key={i}>
            {/* Halo só na hora atual: é a única barra que precisa saltar. */}
            {isNow && (
              <Rect
                x={i * (bw + gap) - 2}
                y={height - 16 - h}
                width={bw + 4}
                height={h + 4}
                rx={4}
                fill={rgba(c.accent, 0.25)}
              />
            )}
            <Rect x={i * (bw + gap)} y={height - 14 - h} width={bw} height={h} rx={2} fill={fill} />
          </React.Fragment>
        )
      })}
      <SvgLine x1={0} y1={height - 12} x2={width} y2={height - 12} stroke={c.line} strokeWidth={1} />
    </Svg>
  )
}

// -----------------------------------------------------------------------------
/**
 * Estilos VIVOS.
 *
 * `StyleSheet.create` congela as cores no carregamento do módulo — e o tema
 * muda em runtime quando o aluno entra numa academia com outra paleta. Estes
 * getters são avaliados a cada render, então a troca aparece na hora.
 */
const st = {
  get screen() {
    return { flex: 1, backgroundColor: c.bg } as const
  },
  get card() {
    return {
      backgroundColor: c.surface,
      borderRadius: r.xl,
      borderWidth: 1,
      borderColor: c.line,
      padding: s.lg,
    } as const
  },
  get badge() {
    return {
      paddingHorizontal: s.sm,
      paddingVertical: 3,
      borderRadius: r.full,
      borderWidth: 1,
      alignSelf: 'flex-start',
    } as const
  },
  get button() {
    return {
      minHeight: 46,
      paddingHorizontal: s.lg,
      borderRadius: r.md,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    } as const
  },
  get track() {
    return {
      height: 6,
      borderRadius: r.full,
      backgroundColor: c.surface3,
      overflow: 'hidden',
    } as const
  },
}

/**
 * Assina a paleta ativa.
 *
 * Quem chamar re-renderiza quando a academia troca de cor. Basta usar na raiz
 * de cada tela: os filhos leem `c` no render e acompanham.
 */
export function useTheme(): string {
  return React.useSyncExternalStore(subscribeTheme, currentPaletteId, currentPaletteId)
}

/** Logo da academia: imagem enviada pelo dono ou o emoji escolhido. */
export function GymLogo({
  logo,
  uri,
  size = 40,
}: {
  logo: string
  uri?: string | null
  size?: number
}) {
  if (uri) {
    return (
      <View style={glow(c.accent, size * 0.5, 0.35)}>
        <Image
          source={{ uri }}
          style={{ width: size, height: size, borderRadius: size * 0.28 }}
        />
      </View>
    )
  }
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size * 0.28,
          backgroundColor: c.accent,
          alignItems: 'center',
          justifyContent: 'center',
        },
        glow(c.accent, size * 0.6, 0.5),
      ]}
    >
      <Text style={{ fontSize: size * 0.5, color: c.bg }}>{logo}</Text>
    </View>
  )
}
