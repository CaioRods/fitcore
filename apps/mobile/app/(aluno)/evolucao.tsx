import { useState } from 'react'
import { TextInput, useWindowDimensions, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSession } from '../../src/session'
import {
  ageOf,
  evaluateWeightGoal,
  getMember,
  goalsFor,
  measurementsFor,
  programFor,
  recordWeight,
  setWeightGoal,
  snapshot,
  useVersion,
} from '../../src/store'
import { bmi, trendline } from '../../src/format'
import {
  Badge,
  Body,
  Button,
  Card,
  H1,
  Label,
  Progress,
  Row,
  Screen,
  Small,
  TrendChart,
} from '../../src/ui'
import { c, r, s } from '../../src/theme'

export default function Evolucao() {
  useVersion()
  const session = useSession()
  const { width } = useWindowDimensions()
  const member = getMember(session.membershipId)!
  const points = measurementsFor(member.id)
  const isMinor = ageOf(member) < 18
  const chartWidth = width - s.lg * 2 - s.lg * 2

  return (
    <Screen>
      <H1 style={{ paddingTop: s.lg, paddingBottom: s.md }}>Sua evolução</H1>

      {/* O que mais motiva e o que menos aparece nos apps: carga subindo.
          Vem ANTES do peso de propósito — é desempenho, é controlável. */}
      <LoadProgress memberId={member.id} />

      {isMinor ? (
        <Card style={{ marginTop: s.md }}>
          <Row gap={s.sm}>
            <Ionicons name="shield-checkmark-outline" size={18} color={c.info} />
            <Body style={{ fontWeight: '600', flex: 1 }}>Acompanhamento por desempenho</Body>
          </Row>
          <Small style={{ marginTop: s.sm, lineHeight: 20 }}>
            Como você tem menos de 18 anos, aqui a gente acompanha constância, carga e
            desempenho — não peso nem composição corporal. É o que faz sentido nessa fase.
          </Small>
        </Card>
      ) : (
        <>
          <WeightCard memberId={member.id} points={points} width={chartWidth} />
          <GoalCard memberId={member.id} />
        </>
      )}
    </Screen>
  )
}

function LoadProgress({ memberId }: { memberId: string }) {
  const program = programFor(memberId)
  const logs = snapshot().logs.filter((l) => l.memberId === memberId)
  const exercises = program?.days.flatMap((d) => d.exercises) ?? []

  const rows = exercises
    .map((ex) => {
      const loads = logs
        .flatMap((l) => l.sets)
        .filter((x) => x.exerciseId === ex.id && !x.skipped && x.loadKg)
        .map((x) => x.loadKg!)
      const best = loads.length > 0 ? Math.max(...loads) : null
      return { name: ex.name, prescribed: ex.loadKg, best }
    })
    .filter((x) => x.prescribed !== null)
    .slice(0, 4)

  return (
    <Card>
      <Label>Carga por exercício</Label>
      <View style={{ gap: s.md, marginTop: s.md }}>
        {rows.map((row) => {
          const gain = row.best && row.prescribed ? row.best - row.prescribed : 0
          return (
            <View key={row.name}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Small style={{ flex: 1 }}>{row.name}</Small>
                <Row gap={s.xs}>
                  <Body style={{ fontWeight: '600' }}>{row.best ?? row.prescribed} kg</Body>
                  {gain > 0 && <Badge tone="accent">+{gain} kg</Badge>}
                </Row>
              </Row>
              <View style={{ marginTop: 6 }}>
                <Progress value={Math.min(1, (row.best ?? row.prescribed ?? 0) / ((row.prescribed ?? 1) * 1.5))} />
              </View>
            </View>
          )
        })}
        {rows.length === 0 && (
          <Small faint>Registre seu primeiro treino para começar a acompanhar a carga.</Small>
        )}
      </View>
    </Card>
  )
}

function WeightCard({
  memberId,
  points,
  width,
}: {
  memberId: string
  points: { date: string; weightKg: number }[]
  width: number
}) {
  const member = getMember(memberId)!
  const [adding, setAdding] = useState(false)
  const [value, setValue] = useState('')

  if (points.length === 0) {
    return (
      <Card style={{ marginTop: s.md }}>
        <Label>Peso</Label>
        <Small faint style={{ marginTop: s.sm }}>Nenhuma pesagem registrada ainda.</Small>
        <Button title="Registrar peso" style={{ marginTop: s.md }} onPress={() => setAdding(true)} />
      </Card>
    )
  }

  const raw = points.map((p) => p.weightKg)
  const trend = trendline(raw)
  const current = raw[raw.length - 1]!
  const first = trend[0]!
  const last = trend[trend.length - 1]!
  const deltaPct = ((last - first) / first) * 100
  const hidden = member.hideBodyNumbers

  return (
    <Card style={{ marginTop: s.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Label>Peso</Label>
        {hidden && <Badge tone="info">números ocultos</Badge>}
      </Row>

      {/* Modo "ocultar números" (§7.3). Para quem tem histórico de transtorno
          alimentar, é a diferença entre usar e não usar o app. */}
      {hidden ? (
        <Small style={{ marginTop: s.sm, lineHeight: 20 }}>
          Você escolheu não ver números. A linha mostra a direção da sua tendência —{' '}
          {deltaPct < -0.5 ? 'em queda' : deltaPct > 0.5 ? 'em alta' : 'estável'} nos últimos meses.
        </Small>
      ) : (
        <Row gap={s.lg} style={{ marginTop: s.sm, alignItems: 'flex-end' }}>
          <View>
            <Body style={{ fontSize: 30, fontWeight: '700' }}>{current} kg</Body>
            <Small faint>hoje</Small>
          </View>
          <View style={{ paddingBottom: 4 }}>
            <Body style={{ color: c.inkMuted }}>
              {deltaPct >= 0 ? '+' : ''}
              {deltaPct.toFixed(1)}%
            </Body>
            <Small faint>tendência</Small>
          </View>
        </Row>
      )}

      <View style={{ marginTop: s.md }}>
        <TrendChart raw={raw} trend={trend} width={width} hideValues={hidden} />
      </View>

      <Small faint style={{ marginTop: s.sm, lineHeight: 18 }}>
        A linha grossa é a tendência. Os pontinhos são as pesagens — o peso oscila até 2kg
        num mesmo dia só por hidratação, então é a linha que conta a história.
      </Small>

      {!hidden && member.heightCm && (
        <View
          style={{
            marginTop: s.md,
            padding: s.md,
            borderRadius: r.md,
            backgroundColor: c.surface2,
          }}
        >
          <Small>
            IMC {bmi(current, member.heightCm)} · faixa de referência da OMS 18,5–24,9. O IMC é
            uma medida simples: não separa músculo de gordura, então serve de bússola, não de
            veredito.
          </Small>
        </View>
      )}

      {adding ? (
        <Row gap={s.sm} style={{ marginTop: s.md }}>
          <View
            style={{
              flex: 1,
              height: 46,
              borderRadius: r.sm,
              backgroundColor: c.surface2,
              borderWidth: 1,
              borderColor: c.line,
              paddingHorizontal: s.md,
              justifyContent: 'center',
            }}
          >
            <TextInput
              value={value}
              onChangeText={setValue}
              keyboardType="decimal-pad"
              placeholder="kg"
              placeholderTextColor={c.inkFaint}
              style={{ color: c.ink, fontSize: 15, padding: 0 }}
            />
          </View>
          <Button
            title="Salvar"
            variant="primary"
            onPress={() => {
              const n = Number(value.replace(',', '.'))
              if (n > 0) recordWeight(memberId, n)
              setValue('')
              setAdding(false)
            }}
          />
        </Row>
      ) : (
        <Button title="Registrar pesagem" style={{ marginTop: s.md }} onPress={() => setAdding(true)} />
      )}
    </Card>
  )
}

/**
 * Meta de peso com os guardrails da §7.3.
 *
 * O app avalia antes de salvar e explica o motivo com o tom da §7.2 — sem
 * vermelho, sem julgamento, com um caminho alternativo. O banco bloqueia de
 * novo do outro lado; aqui é para a pessoa entender, não para segurar.
 */
function GoalCard({ memberId }: { memberId: string }) {
  useVersion()
  const member = getMember(memberId)!
  const goal = goalsFor(memberId).find((g) => g.type === 'weight_loss')
  const [target, setTarget] = useState('')
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'warn' | 'info'; text: string } | null>(null)

  function submit() {
    const n = Number(target.replace(',', '.'))
    if (!n) return
    const preview = evaluateWeightGoal(member, n, null)
    setWeightGoal(memberId, n, null)
    setFeedback({
      tone: preview.status === 'blocked' ? 'info' : preview.reason ? 'warn' : 'ok',
      text: preview.message,
    })
    setTarget('')
  }

  return (
    <Card style={{ marginTop: s.md }}>
      <Label>Meta</Label>

      {goal && goal.status === 'active' && (
        <Body style={{ marginTop: s.sm }}>Chegar a {goal.targetValue} kg</Body>
      )}

      {goal && goal.status === 'blocked' && (
        <Row gap={s.sm} style={{ marginTop: s.sm }}>
          <Ionicons name="information-circle-outline" size={18} color={c.info} />
          <Small style={{ flex: 1, lineHeight: 19 }}>
            Não registramos essa meta — veja o motivo abaixo.
          </Small>
        </Row>
      )}

      <Small faint style={{ marginTop: s.sm, lineHeight: 19 }}>
        A meta que mais funciona não é um número na balança: é quantas vezes por semana você
        aparece. Perder 5–10% do peso já traz benefício comprovado, e não há pressa.
      </Small>

      <Row gap={s.sm} style={{ marginTop: s.md }}>
        <View
          style={{
            flex: 1,
            height: 46,
            borderRadius: r.sm,
            backgroundColor: c.surface2,
            borderWidth: 1,
            borderColor: c.line,
            paddingHorizontal: s.md,
            justifyContent: 'center',
          }}
        >
          <TextInput
            value={target}
            onChangeText={setTarget}
            keyboardType="decimal-pad"
            placeholder="peso alvo em kg"
            placeholderTextColor={c.inkFaint}
            style={{ color: c.ink, fontSize: 15, padding: 0 }}
          />
        </View>
        <Button title="Definir" onPress={submit} />
      </Row>

      {feedback && (
        <View
          style={{
            marginTop: s.md,
            padding: s.md,
            borderRadius: r.md,
            backgroundColor:
              feedback.tone === 'ok' ? c.okGhost : feedback.tone === 'warn' ? c.warnGhost : c.infoGhost,
          }}
        >
          <Small style={{ lineHeight: 20 }}>{feedback.text}</Small>
          {feedback.tone !== 'ok' && (
            <Button title="Falar com meu treinador" style={{ marginTop: s.md }} />
          )}
        </View>
      )}
    </Card>
  )
}
