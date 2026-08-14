/**
 * Movimento do app.
 *
 * Duas regras que valem para tudo aqui:
 *   1. Animação carrega significado ou não existe. Entrada escalonada mostra
 *      hierarquia; barra que cresce mostra progresso; pulso mostra "ao vivo".
 *      Decoração que só se mexe cansa na terceira abertura do app.
 *   2. Nada acima de ~350ms. O usuário está com fila na recepção ou com o
 *      halter na mão — a interface tem que sair da frente.
 *
 * Tudo roda no driver nativo (transform/opacity), então mantém 60fps mesmo
 * durante o scroll.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { Animated, Easing, type StyleProp, type ViewStyle } from 'react-native'

/** Curva de saída suave — rápida no começo, assenta no fim. */
const EASE = Easing.bezier(0.22, 1, 0.36, 1)

/**
 * Entrada escalonada. Cada cartão entra um pouco depois do anterior, o que faz
 * o olho ler a tela de cima para baixo em vez de receber tudo de uma vez.
 */
export function FadeIn({
  children,
  delay = 0,
  distance = 14,
  style,
}: {
  children: ReactNode
  delay?: number
  distance?: number
  style?: StyleProp<ViewStyle>
}) {
  const progress = useRef(new Animated.Value(0)).current

  useEffect(() => {
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 320,
      delay,
      easing: EASE,
      useNativeDriver: true,
    })
    anim.start()
    return () => anim.stop()
  }, [delay, progress])

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  )
}

/**
 * Pulso lento. Reservado para o que está REALMENTE ao vivo — o contador de
 * lotação, a catraca online. Se tudo pulsa, nada é ao vivo.
 */
export function usePulse(active = true) {
  const value = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (!active) return
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(value, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [active, value])

  return value
}

/** Anel que expande e some — o "batimento" do indicador ao vivo. */
export function LiveDot({ color, size = 8 }: { color: string; size?: number }) {
  const pulse = useRef(new Animated.Value(0)).current

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1800,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    )
    loop.start()
    return () => loop.stop()
  }, [pulse])

  return (
    <Animated.View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.8] }) }],
        }}
      />
      <Animated.View
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }}
      />
    </Animated.View>
  )
}

/**
 * Contador que sobe até o valor. Usado nos números grandes: a subida comunica
 * "isto é medido agora", e o olho pega a ordem de grandeza no caminho.
 */
export function useCountUp(target: number, duration = 700): Animated.Value {
  const value = useRef(new Animated.Value(0)).current

  useEffect(() => {
    const anim = Animated.timing(value, {
      toValue: target,
      duration,
      easing: EASE,
      // Interpolamos para texto, então não dá para usar o driver nativo aqui.
      useNativeDriver: false,
    })
    anim.start()
    return () => anim.stop()
  }, [target, duration, value])

  return value
}

/** Escala sutil ao tocar. Feedback de toque sem plástico. */
export function usePressScale() {
  const scale = useRef(new Animated.Value(1)).current

  const onPressIn = () =>
    Animated.spring(scale, { toValue: 0.975, useNativeDriver: true, speed: 40, bounciness: 0 }).start()
  const onPressOut = () =>
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 6 }).start()

  return { scale, onPressIn, onPressOut }
}
