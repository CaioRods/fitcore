import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { SessionProvider } from '../src/session'
import { c } from '../src/theme'

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="light" />
        {/* Entrar num perfil é uma troca de contexto, não uma navegação lateral:
            fade + escala lê como "o app inteiro mudou". */}
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: c.bg },
            animation: 'fade',
            animationDuration: 260,
          }}
        />
      </SessionProvider>
    </SafeAreaProvider>
  )
}
