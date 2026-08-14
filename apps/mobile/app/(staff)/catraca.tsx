import { useState } from 'react'
import { View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSession } from '../../src/session'
import {
  autoCloseStaleSessions,
  getGym,
  occupancy,
  openCheckIns,
  evaluateAccess,
  turnstileEntry,
  useVersion,
  visibleMembers,
  activeCheckIn,
  checkInsToday,
  getMember,
} from '../../src/store'
import { elapsed, firstName, time } from '../../src/format'
import {
  Avatar,
  Badge,
  Body,
  Card,
  H1,
  Halo,
  Label,
  NeonNumber,
  Progress,
  Row,
  Screen,
  Small,
  Touchable,
  useTheme,
} from '../../src/ui'
import { FadeIn, LiveDot } from '../../src/anim'
import { c, glow, r, rgba, s } from '../../src/theme'

/**
 * Catraca.
 *
 * Em produção o giro chega da catraca física pelo agente local (§2.3) e o
 * backend só recebe o evento. Esta tela é a mesma coisa vista de dentro: cada
 * toque equivale a um giro, e serve tanto para operar manualmente quanto para
 * demonstrar o fluxo antes de o hardware chegar.
 *
 * O que ela prova: o aluno não marca presença nenhuma. Ele entra, e o app dele
 * já sabe.
 */
export default function Catraca() {
  useVersion()
  useTheme()
  const session = useSession()
  const gym = getGym(session.gymId)
  const occ = occupancy(session.gymId)
  const inside = openCheckIns(session.gymId)
  const members = visibleMembers(session)
  const [feedback, setFeedback] = useState<{
    name: string
    text: string
    tone: 'ok' | 'danger'
  } | null>(null)

  // A regra dos 5%: quem entrou e sumiu é fechado automaticamente.
  autoCloseStaleSessions()

  /** Motivo pelo qual o aluno seria barrado agora, ou null se pode entrar. */
  function blocked(memberId: string): string | null {
    const d = evaluateAccess(memberId)
    return d && !d.allowed ? d.display : null
  }

  function turn(memberId: string) {
    const member = getMember(memberId)
    if (!member) return
    const wasInside = !!activeCheckIn(memberId)
    const result = turnstileEntry(memberId)

    if (wasInside || !result) {
      setFeedback({ name: firstName(member.name), text: 'saída registrada', tone: 'ok' })
      return
    }

    // Negativa: mostra o motivo que a regra decidiu, não um "acesso negado"
    // genérico. É o que a recepção precisa para resolver na hora.
    if (!result.decision.allowed) {
      setFeedback({
        name: firstName(member.name),
        text: result.decision.detail,
        tone: 'danger',
      })
      return
    }

    setFeedback({
      name: firstName(member.name),
      tone: 'ok',
      text:
        result.nth === 1
          ? `entrou · +${result.points} pontos`
          : `${result.nth}º check-in de hoje · +${result.points} pontos`,
    })
  }

  return (
    <Screen>
      <Halo size={300} style={{ top: -150, right: -120 }} />

      <FadeIn>
        <View style={{ paddingTop: s.lg, paddingBottom: s.md }}>
          <Small faint>{gym?.name}</Small>
          <H1 style={{ marginTop: 2 }}>Catraca</H1>
        </View>
      </FadeIn>

      <Card neon delay={60} style={{ marginBottom: s.md }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={s.sm}>
            <LiveDot color={c.accent} />
            <Label>Dentro agora</Label>
          </Row>
          <Badge tone={occ.tone} neon>
            {occ.label}
          </Badge>
        </Row>
        <View style={{ marginTop: s.sm }}>
          <NeonNumber value={occ.count} suffix={`de ${occ.capacity} lugares`} />
        </View>
        <View style={{ marginTop: s.md }}>
          <Progress value={occ.count / occ.capacity} tone={occ.tone} />
        </View>
      </Card>

      {feedback && (
        <Card tone={feedback.tone} style={{ marginBottom: s.md }}>
          <Row gap={s.sm}>
            <Ionicons
              name={feedback.tone === 'ok' ? 'checkmark-circle' : 'close-circle'}
              size={20}
              color={feedback.tone === 'ok' ? c.ok : c.danger}
            />
            <Body style={{ flex: 1 }}>
              <Body style={{ fontWeight: '700' }}>{feedback.name}</Body> — {feedback.text}
            </Body>
          </Row>
        </Card>
      )}

      <Label>Girar a catraca</Label>
      <Small faint style={{ marginTop: 4, marginBottom: s.sm, lineHeight: 18 }}>
        Um toque = um giro. Quem está fora entra e pontua; quem está dentro sai.
      </Small>

      <View style={{ gap: s.sm }}>
        {members.map((m, i) => {
          const open = activeCheckIn(m.id)
          const today = checkInsToday(m.id).length
          return (
            <FadeIn key={m.id} delay={100 + i * 50}>
              <Touchable
                onPress={() => turn(m.id)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: s.md,
                  padding: s.md,
                  borderRadius: r.lg,
                  backgroundColor: c.surface,
                  borderWidth: 1,
                  borderColor: open ? rgba(c.accent, 0.45) : c.line,
                  ...(open ? glow(c.accent, 16, 0.14) : {}),
                }}
              >
                <Avatar name={m.name} uri={m.avatarUri} size={40} tone={open ? 'accent' : undefined} />
                <View style={{ flex: 1 }}>
                  <Body style={{ fontWeight: '600' }}>{m.name}</Body>
                  <Small faint style={{ marginTop: 2 }}>
                    {open
                      ? `dentro desde ${time(open.at)} · ${elapsed(open.at)}`
                      : today > 0
                        ? `já treinou hoje (${today}×)`
                        : 'fora'}
                  </Small>
                  {/* Previsão antes do giro: a recepção resolve a pendência
                      antes de o aluno passar vergonha na frente da fila. */}
                  {!open && blocked(m.id) && (
                    <Small style={{ marginTop: 2, color: c.danger }}>
                      {blocked(m.id)}
                    </Small>
                  )}
                </View>
                <Ionicons
                  name={open ? 'log-out-outline' : 'log-in-outline'}
                  size={20}
                  color={open ? c.accent : c.inkFaint}
                />
              </Touchable>
            </FadeIn>
          )
        })}
      </View>

      {inside.length > 0 && (
        <Card style={{ marginTop: s.lg }}>
          <Label>Sessões abertas</Label>
          <Small faint style={{ marginTop: 4, lineHeight: 18 }}>
            Sessões sem saída registrada são fechadas automaticamente após 4 horas — sem isso o
            contador de lotação sobe para sempre e ninguém confia mais nele.
          </Small>
        </Card>
      )}
    </Screen>
  )
}
