import { useEffect } from 'react'
import { router } from 'expo-router'
import { View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useAuth } from '../src/session'
import { autoCloseStaleSessions, getGym, getMember, listGyms, type Role } from '../src/store'
import {
  Avatar,
  Badge,
  Body,
  Button,
  GymLogo,
  H1,
  Halo,
  Row,
  Screen,
  Small,
  Touchable,
  useTheme,
} from '../src/ui'
import { FadeIn } from '../src/anim'
import { applyPalette, c, r, s } from '../src/theme'

const DEMO: { id: string; role: Role; blurb: string }[] = [
  { id: 'm-001', role: 'member', blurb: 'Aluna · Mensal Full · treina 4×/semana' },
  { id: 't-001', role: 'trainer', blurb: 'Treinador · 5 alunos na carteira' },
  { id: 'o-001', role: 'owner', blurb: 'Dona da unidade · acesso total' },
]

const ROLE_LABEL: Record<Role, string> = { member: 'aluno', trainer: 'treinador', owner: 'dono' }

/**
 * Porta de entrada.
 *
 * Quem chega aqui está numa de três situações: é aluno com um código na mão, é
 * dono montando a academia, ou é você testando. Os atalhos de demonstração
 * ficam separados e rotulados — não se misturam com o fluxo real.
 */
export default function Entry() {
  useTheme()
  const { session, loading, signIn } = useAuth()

  // A regra dos 5%: sessões penduradas são fechadas na abertura do app.
  autoCloseStaleSessions()

  /**
   * Quem já entrou não vê a porta de entrada de novo.
   *
   * A sessão era gravada e restaurada, mas ninguém agia sobre ela aqui: o
   * aluno recarregava a página e caía na tela de código, como se tivesse sido
   * deslogado. Guardar a sessão sem usá-la é o mesmo que não guardar.
   *
   * Num efeito, e não durante o render: navegar enquanto a árvore monta é o que
   * produzia o laço de atualização infinito das telas de rota.
   */
  useEffect(() => {
    if (loading || !session) return
    router.replace(session.role === 'member' ? '/(aluno)' : '/(staff)')
  }, [loading, session])

  // Evita o piscar da tela de entrada enquanto o disco ainda está sendo lido.
  if (loading || session) {
    return (
      <Screen>
        <View />
      </Screen>
    )
  }


  function enterDemo(id: string, role: Role) {
    const member = getMember(id)
    if (!member) return
    const gym = getGym(member.gymId)
    if (gym) applyPalette(gym.paletteId)
    signIn({ membershipId: id, profileName: member.name, role, gymId: member.gymId })
    router.replace(role === 'member' ? '/(aluno)' : '/(staff)')
  }

  return (
    <Screen>
      <Halo size={340} style={{ top: -130, left: -120 }} />
      <Halo size={240} color={c.info} style={{ top: 300, right: -150 }} />

      <FadeIn>
        <View style={{ paddingTop: s.xxl * 1.6, paddingBottom: s.xl }}>
          <Row gap={s.md}>
            <GymLogo logo="⚡" size={40} />
            <H1>FitCore</H1>
          </Row>
          <Small faint style={{ marginTop: s.sm, lineHeight: 19 }}>
            O app da sua academia. Cada academia tem a própria marca, cores e
            time — e você entra na sua com o código da matrícula.
          </Small>
        </View>
      </FadeIn>

      <FadeIn delay={80}>
        <Button
          title="Tenho um código ou QR"
          variant="primary"
          onPress={() => router.push('/entrar')}
        />
        <Button
          title="Sou dono — criar academia"
          style={{ marginTop: s.sm }}
          onPress={() => router.push('/criar-academia')}
        />
      </FadeIn>

      <FadeIn delay={160}>
        <Row gap={s.sm} style={{ marginTop: s.xxl, marginBottom: s.md }}>
          <Ionicons name="flask-outline" size={15} color={c.inkFaint} />
          <Small faint>Atalhos de demonstração</Small>
        </Row>
      </FadeIn>

      <View style={{ gap: s.sm }}>
        {DEMO.map((p, i) => {
          const member = getMember(p.id)
          if (!member) return null
          const gym = getGym(member.gymId)
          const accent = p.role === 'member'
          return (
            <FadeIn key={p.id} delay={200 + i * 60}>
              <Touchable
                onPress={() => enterDemo(p.id, p.role)}
                style={{
                  backgroundColor: c.surface,
                  borderRadius: r.lg,
                  borderWidth: 1,
                  borderColor: c.line,
                  padding: s.md,
                }}
              >
                <Row gap={s.md}>
                  <Avatar name={member.name} size={38} uri={member.avatarUri} tone={accent ? 'accent' : 'info'} />
                  <View style={{ flex: 1 }}>
                    <Row gap={s.sm}>
                      <Body style={{ fontWeight: '600' }}>{member.name}</Body>
                      <Badge tone={accent ? 'accent' : 'info'}>{ROLE_LABEL[p.role]}</Badge>
                    </Row>
                    <Small faint style={{ marginTop: 2 }}>
                      {gym?.name} · {p.blurb}
                    </Small>
                  </View>
                </Row>
              </Touchable>
            </FadeIn>
          )
        })}
      </View>

      <Small faint style={{ marginTop: s.xl, lineHeight: 19 }}>
        {listGyms().length} academia{listGyms().length > 1 ? 's' : ''} nesta instalação. Aluno e
        treinador são o mesmo aplicativo: o que muda é o vínculo.
      </Small>
    </Screen>
  )
}
