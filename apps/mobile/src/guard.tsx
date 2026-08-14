import { router } from 'expo-router'
import { View } from 'react-native'
import { useAuth } from './session'
import { Button, Card, H2, Screen, Small } from './ui'
import { s } from './theme'

/**
 * Porteiro das áreas por papel.
 *
 * A tentação é redirecionar sozinho, e foi o que quebrou: `router.replace`
 * disparado enquanto o expo-router ainda está montando a rota faz o navegador
 * remontar, o efeito rodar de novo e o React estourar em "maximum update
 * depth". Aqui a tela simplesmente não renderiza o conteúdo protegido e
 * oferece o caminho de volta — a navegação vira ação do usuário, que sempre
 * acontece depois do commit.
 *
 * Isto é conveniência, não segurança: quem impede um aluno de ler dados de
 * staff é a RLS no banco.
 */
export function RoleGate({
  area,
  children,
}: {
  area: 'member' | 'staff'
  children: React.ReactNode
}) {
  const { session, loading } = useAuth()
  const allowed = session ? (area === 'member') === (session.role === 'member') : false

  // Enquanto a sessão é lida do disco não dá para decidir nada. Mostrar
  // "sessão encerrada" aqui seria mentira — e um susto para quem só abriu o app.
  if (loading) return <Screen>{null}</Screen>

  if (allowed) return <>{children}</>

  return (
    <Screen>
      <View style={{ paddingTop: s.xxl * 2 }}>
        <Card tone="info">
          <H2>{session ? 'Área de outro perfil' : 'Sessão encerrada'}</H2>
          <Small style={{ marginTop: s.sm, lineHeight: 20 }}>
            {session
              ? `Você está conectado como ${session.role === 'member' ? 'aluno' : session.role === 'trainer' ? 'treinador' : 'dono'}. Esta área pertence a outro perfil.`
              : 'Entre novamente para continuar.'}
          </Small>
          <Button
            title={session ? 'Ir para a minha área' : 'Entrar'}
            variant="primary"
            style={{ marginTop: s.lg }}
            onPress={() =>
              router.replace(
                !session ? '/' : session.role === 'member' ? '/(aluno)' : '/(staff)',
              )
            }
          />
        </Card>
      </View>
    </Screen>
  )
}
