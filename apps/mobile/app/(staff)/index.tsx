import { router } from 'expo-router'
import { Pressable, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSession } from '../../src/session'
import {
  adherence,
  getGym,
  occupancy,
  openCheckIns,
  useVersion,
  visibleMembers,
  type Member,
} from '../../src/store'
import { daysUntil, firstName } from '../../src/format'
import {
  Avatar,
  Badge,
  Body,
  Card,
  GymLogo,
  H1,
  Halo,
  Label,
  Progress,
  Row,
  Screen,
  Small,
  Touchable,
  useTheme,
} from '../../src/ui'
import { FadeIn, LiveDot } from '../../src/anim'
import { c, glow, r, s } from '../../src/theme'

export default function Alunos() {
  useVersion()
  useTheme()
  const session = useSession()
  const members = visibleMembers(session)
  const gym = getGym(session.gymId)
  const live = openCheckIns(session.gymId).map((ck) => ck.memberId)
  const occ = occupancy(session.gymId)

  // Ordenado por quem PRECISA de atenção, nunca alfabético (§6.1).
  const sorted = [...members].sort((a, b) => urgency(b) - urgency(a))
  const hereNow = sorted.filter((m) => live.includes(m.id))

  return (
    <Screen>
      <Halo size={300} style={{ top: -150, right: -120 }} />

      <FadeIn>
        <View style={{ paddingTop: s.lg, paddingBottom: s.md }}>
          <Row gap={s.sm} style={{ marginBottom: s.sm }}>
            {gym && <GymLogo logo={gym.logo} uri={gym.logoUri} size={24} />}
            <Small faint>{gym?.name}</Small>
          </Row>
          <Small faint>{session.role === 'owner' ? 'Todos os alunos da unidade' : 'Sua carteira'}</Small>
          <H1 style={{ marginTop: 2 }}>{members.length} alunos</H1>
        </View>
      </FadeIn>

      {/* Quem está na academia agora, dos MEUS alunos: permite ir até a pessoa
          e corrigir execução (§6.1). */}
      {hereNow.length > 0 && (
        <Card style={{ marginBottom: s.md }} tone="accent" neon delay={60}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={s.sm}>
              <LiveDot color={c.accent} />
              <Label>Na academia agora</Label>
            </Row>
            <Badge tone={occ.tone} neon>
              {occ.count}/{occ.capacity} · {occ.label}
            </Badge>
          </Row>
          <Row gap={s.sm} style={{ marginTop: s.md, flexWrap: 'wrap' }}>
            {hereNow.map((m) => (
              <Pressable key={m.id} onPress={() => router.push(`/(staff)/aluno/${m.id}`)}>
                <Row gap={6}>
                  <Avatar name={m.name} size={30} />
                  <Body style={{ fontWeight: '600' }}>{firstName(m.name)}</Body>
                  {m.medicalClearanceRequired && (
                    <Ionicons name="medical-outline" size={14} color={c.warn} />
                  )}
                </Row>
              </Pressable>
            ))}
          </Row>
        </Card>
      )}

      <Label>Ordenados por urgência</Label>
      <View style={{ gap: s.sm, marginTop: s.sm }}>
        {sorted.map((m, i) => (
          <FadeIn key={m.id} delay={120 + i * 55}>
            <MemberRow member={m} here={live.includes(m.id)} />
          </FadeIn>
        ))}
      </View>
    </Screen>
  )
}

function MemberRow({ member: m, here }: { member: Member; here: boolean }) {
  const adh = adherence(m.id)
  const days = daysUntil(m.contractEndDate)
  const ghost = isGhost(m)

  return (
    <Touchable
      onPress={() => router.push(`/(staff)/aluno/${m.id}`)}
      style={{
        backgroundColor: c.surface,
        borderRadius: r.lg,
        borderWidth: 1,
        // A borda acende em quem está na academia agora: é quem o treinador
        // pode alcançar neste minuto.
        borderColor: here ? c.accent + '3a' : ghost ? c.warn + '30' : c.line,
        padding: s.md,
        ...(here ? glow(c.accent, 18, 0.14) : {}),
      }}
    >
      <Row gap={s.md}>
        <Avatar name={m.name} uri={m.avatarUri} size={40} tone={ghost ? 'warn' : here ? 'accent' : undefined} />
        <View style={{ flex: 1 }}>
          <Row gap={s.sm}>
            <Body style={{ fontWeight: '600', flex: 1 }}>{m.name}</Body>
            {here && (
              <Badge tone="accent" neon>
                aqui
              </Badge>
            )}
          </Row>

          <Row gap={s.sm} style={{ marginTop: 4, flexWrap: 'wrap' }}>
            {ghost && (
              <Badge tone="warn">
                sumido há {m.daysSinceLastVisit}d
              </Badge>
            )}
            {days < 0 && <Badge tone="danger">plano vencido</Badge>}
            {m.medicalClearanceRequired && <Badge tone="warn">liberação médica</Badge>}
            {m.injuries.length > 0 && <Badge tone="info">{m.injuries[0]!.region}</Badge>}
            {!ghost && days >= 0 && !m.medicalClearanceRequired && m.injuries.length === 0 && (
              <Badge tone="ok">em dia</Badge>
            )}
          </Row>

          <Row gap={s.sm} style={{ marginTop: s.sm }}>
            <View style={{ flex: 1 }}>
              <Progress
                value={adh.done / adh.expected}
                tone={adh.pct >= 80 ? 'accent' : adh.pct >= 50 ? 'warn' : 'danger'}
              />
            </View>
            <Small faint>
              {adh.done}/{adh.expected} treinos
            </Small>
          </Row>
        </View>
      </Row>
    </Touchable>
  )
}

/**
 * Sumiço é relativo ao hábito da pessoa (§8.1): 7 dias para quem treina
 * 4×/semana é sinal forte; para quem treina 1×/semana, não é nada.
 */
function isGhost(m: Member): boolean {
  if (m.daysSinceLastVisit === null) return true
  const typicalGap = 7 / Math.max(m.weeklyBaseline, 0.5)
  return m.daysSinceLastVisit > typicalGap * 2.5
}

function urgency(m: Member): number {
  let score = 0
  if (isGhost(m)) score += 60
  if (daysUntil(m.contractEndDate) < 0) score += 100
  if (m.medicalClearanceRequired) score += 40
  const adh = adherence(m.id)
  if (adh.pct < 50) score += 30
  return score
}
