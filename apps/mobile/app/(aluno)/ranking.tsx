import { View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSession } from '../../src/session'
import {
  getGym,
  getMember,
  ranking,
  scoreOf,
  updateOwnProfile,
  useVersion,
  type RankingRow,
} from '../../src/store'
import { firstName } from '../../src/format'
import {
  Avatar,
  Badge,
  Body,
  Button,
  Card,
  GymLogo,
  H1,
  Halo,
  Label,
  NeonNumber,
  Progress,
  Row,
  Screen,
  Small,
  useTheme,
} from '../../src/ui'
import { FadeIn } from '../../src/anim'
import { c, glow, r, rgba, s } from '../../src/theme'

/**
 * Ranking da academia.
 *
 * Duas decisões que não são negociáveis (§7.2, §8.2):
 *
 * 1. Compete-se por COMPORTAMENTO — aparecer, manter sequência, manter
 *    regularidade. Nunca por peso, medida ou composição corporal. Ranking
 *    corporal empurra para restrição e vergonha, e vergonha reduz adesão a
 *    exercício em vez de aumentar.
 * 2. É opt-in. Quem não quer competir não aparece e não é penalizado — competir
 *    motiva parte das pessoas e afasta a outra parte.
 */
export default function Ranking() {
  useVersion()
  useTheme()
  const session = useSession()
  const me = getMember(session.membershipId)!
  const gym = getGym(session.gymId)
  const rows = ranking(session.gymId)
  const myRow = rows.find((row) => row.member.id === me.id)
  const myScore = scoreOf(me.id)

  if (!me.rankingOptIn) {
    return (
      <Screen>
        <H1 style={{ paddingTop: s.lg, paddingBottom: s.md }}>Ranking</H1>
        <Card tone="info">
          <Row gap={s.sm}>
            <Ionicons name="trophy-outline" size={18} color={c.info} />
            <Body style={{ fontWeight: '600', flex: 1 }}>Você está fora do ranking</Body>
          </Row>
          <Small style={{ marginTop: s.sm, lineHeight: 20 }}>
            A competição é opcional. Se entrar, você aparece para os outros alunos com sua
            pontuação de frequência — nunca com peso ou medidas.
          </Small>
          <Button
            title="Quero participar"
            variant="primary"
            style={{ marginTop: s.lg }}
            onPress={() => updateOwnProfile(session, { rankingOptIn: true })}
          />
        </Card>

        <Card style={{ marginTop: s.md }}>
          <Label>Sua pontuação</Label>
          <Small faint style={{ marginTop: 4 }}>
            Continua sendo contada, só não é exibida para os outros.
          </Small>
          <View style={{ marginTop: s.md }}>
            <NeonNumber value={myScore.total} suffix="pontos nos últimos 30 dias" />
          </View>
        </Card>
      </Screen>
    )
  }

  return (
    <Screen>
      <Halo size={300} style={{ top: -150, right: -120 }} />

      <FadeIn>
        <View style={{ paddingTop: s.lg, paddingBottom: s.md }}>
          <Row gap={s.sm}>
            {gym && <GymLogo logo={gym.logo} uri={gym.logoUri} size={24} />}
            <Small faint>{gym?.name}</Small>
          </Row>
          <H1 style={{ marginTop: 4 }}>Ranking</H1>
          <Small faint style={{ marginTop: 2 }}>
            Últimos 30 dias · frequência e constância
          </Small>
        </View>
      </FadeIn>

      {/* A própria posição vem primeiro: é o que a pessoa abriu a tela para ver. */}
      <Card neon delay={60} style={{ marginBottom: s.md }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Label>Você</Label>
          {myRow && (
            <Badge tone="accent" neon>
              {myRow.position}º de {rows.length}
            </Badge>
          )}
        </Row>
        <Row gap={s.lg} style={{ marginTop: s.md, alignItems: 'flex-end' }}>
          <NeonNumber value={myScore.total} suffix="pontos" />
        </Row>

        <View style={{ marginTop: s.lg, gap: s.sm }}>
          <ScoreLine
            icon="log-in-outline"
            label={`${myScore.checkIns30d} check-ins`}
            value={myScore.checkInPoints}
          />
          <ScoreLine
            icon="flame-outline"
            label={`${myScore.currentStreakDays} dias seguidos`}
            value={myScore.streakBonus}
          />
          <ScoreLine icon="calendar-outline" label="Regularidade semanal" value={myScore.consistencyBonus} />
        </View>

        <Small faint style={{ marginTop: s.md, lineHeight: 18 }}>
          Pontos vêm da catraca: entrou, contou. O primeiro check-in do dia vale 10 e os
          seguintes valem 5 — voltar à tarde conta, mas o que pesa mesmo é a constância.
        </Small>
      </Card>

      <Label>Academia</Label>
      <View style={{ gap: s.sm, marginTop: s.sm }}>
        {rows.map((row, i) => (
          <FadeIn key={row.member.id} delay={120 + i * 50}>
            <RankRow row={row} isMe={row.member.id === me.id} />
          </FadeIn>
        ))}
      </View>

      <Small faint style={{ marginTop: s.lg, lineHeight: 18 }}>
        O ranking mede presença e constância — nunca peso, medidas ou composição corporal.
        Quem preferir ficar de fora pode sair a qualquer momento no perfil.
      </Small>
    </Screen>
  )
}

function ScoreLine({ icon, label, value }: { icon: string; label: string; value: number }) {
  return (
    <Row gap={s.sm}>
      <Ionicons name={icon as never} size={15} color={c.inkFaint} />
      <Small style={{ flex: 1 }}>{label}</Small>
      <Body style={{ fontWeight: '600', color: c.accent }}>+{value}</Body>
    </Row>
  )
}

const MEDAL = ['🥇', '🥈', '🥉']

function RankRow({ row, isMe }: { row: RankingRow; isMe: boolean }) {
  const top = row.position <= 3
  const max = 260

  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: s.md,
          padding: s.md,
          borderRadius: r.lg,
          backgroundColor: c.surface,
          borderWidth: 1,
          borderColor: isMe ? rgba(c.accent, 0.45) : c.line,
        },
        isMe ? glow(c.accent, 18, 0.16) : {},
      ]}
    >
      <View style={{ width: 26, alignItems: 'center' }}>
        {top ? (
          <Body style={{ fontSize: 18 }}>{MEDAL[row.position - 1]}</Body>
        ) : (
          <Small faint>{row.position}º</Small>
        )}
      </View>

      <Avatar
        name={row.member.name}
        uri={row.member.avatarUri}
        size={38}
        tone={isMe ? 'accent' : undefined}
      />

      <View style={{ flex: 1 }}>
        <Row gap={s.sm}>
          <Body style={{ fontWeight: '600' }}>{firstName(row.member.name)}</Body>
          {row.currentStreakDays >= 3 && (
            <Small faint>🔥 {row.currentStreakDays}d</Small>
          )}
        </Row>
        <View style={{ marginTop: 6 }}>
          <Progress value={Math.min(1, row.total / max)} tone={isMe ? 'accent' : 'neutral'} />
        </View>
      </View>

      <Body style={{ fontWeight: '700', color: isMe ? c.accent : c.inkMuted }}>{row.total}</Body>
    </View>
  )
}
