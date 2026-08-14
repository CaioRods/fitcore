import { router } from 'expo-router'
import { useWindowDimensions, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSession } from '../../src/session'
import {
  activeCheckIn,
  adherence,
  checkInsToday,
  endSession,
  getGym,
  getMember,
  occupancy,
  quietestHourToday,
  scoreOf,
  snapshot,
  todayWorkout,
  useVersion,
  visibleInvoices,
} from '../../src/store'
import { brl, daysUntil, elapsed, firstName, time } from '../../src/format'
import {
  Badge,
  Body,
  Button,
  Card,
  GymLogo,
  H1,
  H2,
  Halo,
  HourBars,
  Label,
  NeonNumber,
  Progress,
  Row,
  Screen,
  Small,
  useTheme,
} from '../../src/ui'
import { FadeIn, LiveDot } from '../../src/anim'
import { c, glow, r, s } from '../../src/theme'

export default function Home() {
  useVersion()
  useTheme()
  const session = useSession()
  const { width } = useWindowDimensions()
  const member = getMember(session.membershipId)!
  const workout = todayWorkout(session.membershipId)
  const invoices = visibleInvoices(session, session.membershipId)
  const open = invoices.find((i) => i.status !== 'paid')
  const days = daysUntil(member.contractEndDate)
  const gym = getGym(session.gymId)
  const occ = occupancy(session.gymId)
  const inside = activeCheckIn(member.id)
  const todayCount = checkInsToday(member.id).length
  const score = scoreOf(member.id)
  const adh = adherence(session.membershipId)
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'

  return (
    <Screen>
      {/* Halo atrás do cabeçalho: dá profundidade à tela sem custar nada. */}
      <Halo size={300} style={{ top: -140, right: -110 }} />

      <FadeIn>
        <View style={{ paddingTop: s.lg, paddingBottom: s.lg }}>
          {/* A marca da academia no topo: é o que faz o app parecer "da minha
              academia" e não um aplicativo genérico. */}
          {gym && (
            <Row gap={s.sm} style={{ marginBottom: s.md }}>
              <GymLogo logo={gym.logo} uri={gym.logoUri} size={26} />
              <Small faint>{gym.name}</Small>
            </Row>
          )}
          <Small faint>{greeting},</Small>
          <H1 style={{ marginTop: 2 }}>{firstName(member.name)}</H1>
        </View>
      </FadeIn>

      {/* Check-in: o aluno não marca nada, a catraca marca por ele. Quando
          está dentro, o card vira o controle da sessão em andamento. */}
      {inside && (
        <Card tone="accent" neon delay={30} style={{ marginBottom: s.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={s.sm}>
              <LiveDot color={c.accent} />
              <Label>Você está treinando</Label>
            </Row>
            <Badge tone="accent" neon>
              +{inside.pointsAwarded} pts
            </Badge>
          </Row>
          <Small style={{ marginTop: s.sm }}>
            Entrada registrada na catraca às {time(inside.at)} · {elapsed(inside.at)} de treino
            {todayCount > 1 ? ` · ${todayCount}º check-in de hoje` : ''}
          </Small>
          <Button
            title="Finalizar treino"
            style={{ marginTop: s.md }}
            onPress={() => endSession(member.id)}
          />
        </Card>
      )}

      {/* Banner de plano. Discreto quando vence em breve, acionável quando
          venceu. Nunca alarmista — o aluno já sabe que precisa pagar. */}
      {open && days <= 7 && (
        <Card tone={days < 0 ? 'danger' : 'warn'} style={{ marginBottom: s.md }} delay={60}>
          <Row gap={s.md}>
            <Ionicons
              name={days < 0 ? 'alert-circle' : 'time-outline'}
              size={20}
              color={days < 0 ? c.danger : c.warn}
            />
            <View style={{ flex: 1 }}>
              <Body style={{ fontWeight: '600' }}>
                {days < 0 ? `Plano vencido há ${Math.abs(days)} dias` : `Seu plano vence em ${days} dias`}
              </Body>
              <Small faint style={{ marginTop: 2 }}>
                {brl(open.totalCents)} · vencimento dia {member.dueDay}
              </Small>
            </View>
          </Row>
          <Button
            title="Pagar com PIX"
            variant={days < 0 ? 'primary' : 'default'}
            onPress={() => router.push('/(aluno)/financeiro')}
            style={{ marginTop: s.md }}
          />
        </Card>
      )}

      {/* Lotação em tempo real — o recurso mais pedido por aluno (§5.1) e o que
          quase ninguém entrega bem. Não basta o número: precisa dizer quando ir. */}
      <Card style={{ marginBottom: s.md }} neon delay={120}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={s.sm}>
            <LiveDot color={c.accent} />
            <Label>Agora na academia</Label>
          </Row>
          <Badge tone={occ.tone} neon>
            {occ.label}
          </Badge>
        </Row>
        <View style={{ marginTop: s.sm }}>
          <NeonNumber
            value={occ.count}
            suffix={`de ${occ.capacity} lugares`}
            color={occ.tone === 'danger' ? c.danger : occ.tone === 'warn' ? c.warn : c.accent}
          />
        </View>
        <View style={{ marginTop: s.md }}>
          <Progress value={occ.count / occ.capacity} tone={occ.tone} />
        </View>

        <View style={{ marginTop: s.lg }}>
          <HourBars
            values={snapshot().heatmap[(new Date().getDay() + 6) % 7] ?? []}
            width={width - s.lg * 2 - s.lg * 2}
            currentHour={hour}
          />
          <Row style={{ justifyContent: 'space-between', marginTop: 2 }}>
            <Small faint>05h</Small>
            <Small faint>13h</Small>
            <Small faint>21h</Small>
          </Row>
        </View>

        <Small style={{ marginTop: s.md, lineHeight: 19 }}>
          Costuma esvaziar por volta das {quietestHourToday()}h. Se puder esperar, treina
          mais tranquilo.
        </Small>
      </Card>

      {/* Treino do dia */}
      <Card style={{ marginBottom: s.md }} delay={180}>
        <Label>Treino de hoje</Label>
        {workout ? (
          <>
            <Row gap={s.sm} style={{ marginTop: s.sm }}>
              <View
                style={[
                  {
                    width: 34,
                    height: 34,
                    borderRadius: r.sm,
                    backgroundColor: c.accentGhost,
                    borderWidth: 1,
                    borderColor: c.accent + '55',
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                  glow(c.accent, 14, 0.3),
                ]}
              >
                <Body style={{ color: c.accent, fontWeight: '700' }}>{workout.label}</Body>
              </View>
              <View style={{ flex: 1 }}>
                <H2>{workout.name}</H2>
                <Small faint>
                  {workout.exercises.length} exercícios ·{' '}
                  {workout.exercises.reduce((n, e) => n + e.sets, 0)} séries
                </Small>
              </View>
            </Row>
            <Button
              title="Iniciar treino"
              variant="primary"
              onPress={() => router.push('/(aluno)/treino')}
              style={{ marginTop: s.lg }}
            />
          </>
        ) : (
          <Small style={{ marginTop: s.sm }}>
            Você ainda não tem um programa ativo. Fale com o treinador na recepção.
          </Small>
        )}
      </Card>

      {/* Constância — comportamento, não peso. É o que o aluno controla. */}
      <Card delay={240}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Label>Sua constância</Label>
          {member.streakWeeks > 0 && (
            <Badge tone="accent" neon>
              🔥 {member.streakWeeks} semanas seguidas
            </Badge>
          )}
        </Row>
        <Row gap={s.sm} style={{ marginTop: s.sm, alignItems: 'flex-end' }}>
          <Body style={{ fontSize: 28, fontWeight: '700' }}>{adh.done}</Body>
          <Small faint style={{ paddingBottom: 5 }}>
            treinos nos últimos 30 dias · meta {adh.expected}
          </Small>
        </Row>
        <View style={{ marginTop: s.md }}>
          <Progress value={adh.done / adh.expected} />
        </View>

        <Row style={{ marginTop: s.lg, justifyContent: 'space-between' }}>
          <Small faint>Pontos no ranking</Small>
          <Row gap={s.sm}>
            <Body style={{ fontWeight: '700', color: c.accent }}>{score.total}</Body>
            <Button title="Ver" variant="ghost" onPress={() => router.push('/(aluno)/ranking')} />
          </Row>
        </Row>
      </Card>
    </Screen>
  )
}
