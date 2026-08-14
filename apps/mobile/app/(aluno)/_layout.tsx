import { Tabs } from 'expo-router'
import { RoleGate } from '../../src/guard'
import { NeonTabBar } from '../../src/TabBar'

export default function AlunoLayout() {
  return (
    <RoleGate area="member">
      <Tabs tabBar={(props) => <NeonTabBar {...props} />} screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ title: 'Início' }} />
        <Tabs.Screen name="treino" options={{ title: 'Treino' }} />
        <Tabs.Screen name="ranking" options={{ title: 'Ranking' }} />
        <Tabs.Screen name="evolucao" options={{ title: 'Evolução' }} />
        <Tabs.Screen name="perfil" options={{ title: 'Perfil' }} />
        {/* Pagamento é rota empilhada: chega pelo banner do início e pelo
            perfil, sem gastar uma aba com algo que se usa uma vez por mês. */}
        <Tabs.Screen name="financeiro" options={{ href: null }} />
      </Tabs>
    </RoleGate>
  )
}
