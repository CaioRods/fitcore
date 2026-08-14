/**
 * Barra de abas com o indicador que desliza.
 *
 * O react-navigation entrega uma barra funcional; o que ela não entrega é a
 * continuidade — a luz que viaja de um ícone ao outro. É esse deslizamento que
 * faz a navegação parecer um aparelho, e não uma pilha de telas.
 */
import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Pressable, Text, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { c, glow, r, rgba, s } from './theme'

const ICONS: Record<string, string> = {
  index: 'home',
  treino: 'barbell',
  evolucao: 'trending-up',
  ranking: 'trophy',
  financeiro: 'card',
  perfil: 'person',
  maquinas: 'construct',
  catraca: 'log-in',
  'novo-aluno': 'person-add',
  conta: 'person-circle',
}

/**
 * Tipagem estrutural, não a do @react-navigation/bottom-tabs.
 *
 * O expo-router traz a própria cópia dos tipos de bottom-tabs, e as duas
 * divergem em detalhes irrelevantes para nós (assinaturas de header). Declarar
 * só o que a barra consome desacopla das duas versões e não perde segurança —
 * é exatamente a superfície que usamos.
 */
type TabBarProps = {
  state: { index: number; routes: { key: string; name: string }[] }
  descriptors: Record<string, { options: { title?: string; href?: string | null } }>
  navigation: {
    emit: (event: { type: 'tabPress'; target: string; canPreventDefault: true }) => {
      defaultPrevented: boolean
    }
    navigate: (name: never) => void
  }
}

export function NeonTabBar({ state, descriptors, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets()
  const [barWidth, setBarWidth] = useState(0)

  // Convenção: só vira aba a rota que declarou `title` no layout. `href: null`
  // nem sempre chega ao descriptor em runtime, então o título é o sinal
  // confiável — e deixa explícito no layout o que é aba e o que é empilhado.
  const routes = state.routes.filter((route) => {
    const options = descriptors[route.key]?.options
    if (!options?.title) return false
    return options.href !== null && !route.name.includes('/')
  })
  const activeKey = state.routes[state.index]?.key
  const activeIndex = Math.max(0, routes.findIndex((route) => route.key === activeKey))
  const tabWidth = routes.length > 0 ? barWidth / routes.length : 0

  const slide = useRef(new Animated.Value(0)).current

  useEffect(() => {
    Animated.spring(slide, {
      toValue: activeIndex * tabWidth,
      useNativeDriver: true,
      speed: 16,
      bounciness: 7,
    }).start()
  }, [activeIndex, tabWidth, slide])

  return (
    <View
      onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
      style={{
        flexDirection: 'row',
        backgroundColor: c.surface,
        borderTopWidth: 1,
        borderTopColor: c.line,
        paddingBottom: Math.max(insets.bottom, s.md),
        paddingTop: s.md,
      }}
    >
      {/* A luz que acompanha a aba ativa. */}
      {tabWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: -1,
            left: 0,
            width: tabWidth,
            alignItems: 'center',
            transform: [{ translateX: slide }],
          }}
        >
          <View
            style={[
              { width: 30, height: 2, borderRadius: r.full, backgroundColor: c.accent },
              glow(c.accent, 12, 0.9),
            ]}
          />
        </Animated.View>
      )}

      {routes.map((route) => {
        const { options } = descriptors[route.key]!
        const focused = activeKey === route.key
        const label = (options.title ?? route.name) as string
        const icon = ICONS[route.name] ?? 'ellipse'

        return (
          <Pressable
            key={route.key}
            accessibilityRole="button"
            accessibilityState={focused ? { selected: true } : {}}
            onPress={() => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              })
              if (!focused && !event.defaultPrevented) navigation.navigate(route.name as never)
            }}
            style={{ flex: 1, alignItems: 'center', gap: 4 }}
          >
            <TabIcon name={`${icon}${focused ? '' : '-outline'}`} focused={focused} />
            <Text style={{ fontSize: 11, fontWeight: '500', color: focused ? c.accent : c.inkFaint }}>
              {label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function TabIcon({ name, focused }: { name: string; focused: boolean }) {
  const anim = useRef(new Animated.Value(focused ? 1 : 0)).current

  useEffect(() => {
    Animated.timing(anim, {
      toValue: focused ? 1 : 0,
      duration: 220,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start()
  }, [focused, anim])

  return (
    <Animated.View
      style={{
        transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }) }],
      }}
    >
      {focused && (
        <Animated.View
          style={[
            {
              position: 'absolute',
              top: -7,
              left: -11,
              right: -11,
              bottom: -7,
              borderRadius: r.full,
              backgroundColor: rgba(c.accent, 0.1),
              opacity: anim,
            },
            glow(c.accent, 16, 0.25),
          ]}
        />
      )}
      <Ionicons name={name as never} size={22} color={focused ? c.accent : c.inkFaint} />
    </Animated.View>
  )
}
