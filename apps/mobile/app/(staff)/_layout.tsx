import { Tabs } from 'expo-router'
import { RoleGate } from '../../src/guard'
import { NeonTabBar } from '../../src/TabBar'

export default function StaffLayout() {
  return (
    <RoleGate area="staff">
      <Tabs tabBar={(props) => <NeonTabBar {...props} />} screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="index" options={{ title: 'Alunos' }} />
        <Tabs.Screen name="catraca" options={{ title: 'Catraca' }} />
        <Tabs.Screen name="novo-aluno" options={{ title: 'Cadastrar' }} />
        <Tabs.Screen name="maquinas" options={{ title: 'Máquinas' }} />
        <Tabs.Screen name="conta" options={{ title: 'Conta' }} />
        {/* Ficha do aluno é rota empilhada, não aba. */}
        <Tabs.Screen name="aluno/[id]" options={{ href: null }} />
      </Tabs>
    </RoleGate>
  )
}
