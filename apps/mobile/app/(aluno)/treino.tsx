import { useEffect, useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSession } from '../../src/session'
import {
  activeLog,
  finishWorkout,
  personalRecord,
  recordSet,
  snapshot,
  startWorkout,
  suggestReplacement,
  todayWorkout,
  useVersion,
  type ExercisePrescription,
  type LoggedSet,
} from '../../src/store'
import { volumeKg } from '../../src/format'
import { Badge, Body, Button, Card, Divider, H1, H2, Label, Row, Screen, Small } from '../../src/ui'
import { c, r, s } from '../../src/theme'

const SKIP_REASONS: { key: NonNullable<LoggedSet['skipReason']>; label: string }[] = [
  { key: 'machine_busy', label: 'Máquina ocupada' },
  { key: 'pain', label: 'Senti dor' },
  { key: 'no_time', label: 'Sem tempo' },
  { key: 'too_heavy', label: 'Carga pesada demais' },
]

export default function Treino() {
  useVersion()
  const session = useSession()
  const day = todayWorkout(session.membershipId)
  const [effortOpen, setEffortOpen] = useState(false)
  const log = day ? activeLog(session.membershipId, day.id) : undefined

  // Abrir a sessão é um EFEITO, nunca render. Criar durante o render faz o
  // store notificar assinantes no meio da renderização — o React entra em
  // laço e derruba a tela inteira.
  useEffect(() => {
    if (day && !log) startWorkout(session, day.id)
  }, [day, log, session])

  if (!day) {
    return (
      <Screen>
        <H1 style={{ paddingTop: s.lg }}>Treino</H1>
        <Card style={{ marginTop: s.lg }}>
          <Body muted>Nenhum programa ativo. Fale com seu treinador.</Body>
        </Card>
      </Screen>
    )
  }

  if (!log) return <Screen>{null}</Screen>

  const doneSets = log.sets.filter((x) => !x.skipped).length
  const totalSets = day.exercises.reduce((n, e) => n + e.sets, 0)
  const volume = volumeKg(log.sets.map((x) => ({ reps: x.reps, load: x.loadKg })))

  return (
    <Screen>
      <View style={{ paddingTop: s.lg, paddingBottom: s.md }}>
        <Row gap={s.sm}>
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: r.sm,
              backgroundColor: c.accentGhost,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Body style={{ color: c.accent, fontWeight: '700' }}>{day.label}</Body>
          </View>
          <H1>{day.name}</H1>
        </Row>
        <Small faint style={{ marginTop: s.sm }}>
          {doneSets} de {totalSets} séries · {volume.toLocaleString('pt-BR')} kg levantados
        </Small>
      </View>

      <View style={{ gap: s.md }}>
        {day.exercises.map((ex) => (
          <ExerciseCard key={ex.id} exercise={ex} logId={log.id} memberId={session.membershipId} />
        ))}
      </View>

      {!effortOpen ? (
        <Button
          title="Encerrar treino"
          variant="primary"
          onPress={() => setEffortOpen(true)}
          style={{ marginTop: s.xl }}
        />
      ) : (
        <EffortCard
          onDone={(rpe) => {
            finishWorkout(log.id, rpe)
            setEffortOpen(false)
          }}
        />
      )}
    </Screen>
  )
}

function ExerciseCard({
  exercise,
  logId,
  memberId,
}: {
  exercise: ExercisePrescription
  logId: string
  memberId: string
}) {
  const [open, setOpen] = useState(false)
  const equipment = snapshot().equipment.find((e) => e.id === exercise.equipmentId)
  const down = equipment && equipment.status !== 'available'
  const replacement = down ? suggestReplacement(exercise) : undefined

  return (
    <Card>
      <Pressable onPress={() => setOpen((v) => !v)}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <H2>{exercise.name}</H2>
            <Small faint style={{ marginTop: 2 }}>
              {exercise.sets} × {exercise.repsTarget}
              {exercise.loadKg ? ` · ${exercise.loadKg} kg` : ''} · descanso {exercise.restSeconds}s
            </Small>
            {equipment && (
              <Small faint style={{ marginTop: 2 }}>
                {equipment.locationTag}
              </Small>
            )}
          </View>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.inkFaint} />
        </Row>
      </Pressable>

      {exercise.note && (
        <Small style={{ marginTop: s.sm, fontStyle: 'italic' }}>“{exercise.note}”</Small>
      )}

      {/* Máquina fora de operação: o aluno descobre AQUI, não na frente dela.
          E já vem com a substituição sugerida (§4.5). */}
      {down && (
        <View
          style={{
            marginTop: s.md,
            padding: s.md,
            borderRadius: r.md,
            backgroundColor: c.warnGhost,
            borderWidth: 1,
            borderColor: c.warn + '40',
          }}
        >
          <Row gap={s.sm}>
            <Ionicons name="construct-outline" size={16} color={c.warn} />
            <Body style={{ color: c.warn, fontWeight: '600', flex: 1 }}>
              {equipment.name} em manutenção
            </Body>
          </Row>
          <Small style={{ marginTop: 4 }}>
            {replacement
              ? `O professor sugeriu ${replacement.name} hoje — ${replacement.locationTag}.`
              : 'Fale com o professor para ajustar o exercício de hoje.'}
          </Small>
        </View>
      )}

      {open && (
        <View style={{ marginTop: s.md }}>
          <Divider />
          {Array.from({ length: exercise.sets }, (_, i) => (
            <SetRow
              key={i}
              logId={logId}
              memberId={memberId}
              exercise={exercise}
              setNumber={i + 1}
            />
          ))}
        </View>
      )}
    </Card>
  )
}

function SetRow({
  logId,
  memberId,
  exercise,
  setNumber,
}: {
  logId: string
  memberId: string
  exercise: ExercisePrescription
  setNumber: number
}) {
  // Pré-preenchido com a última carga usada: o aluno só ajusta (§5.2).
  const [reps, setReps] = useState(String(parseInt(exercise.repsTarget, 10) || 10))
  const [load, setLoad] = useState(String(exercise.loadKg ?? ''))
  const [done, setDone] = useState(false)
  const [skipping, setSkipping] = useState(false)
  const [pr, setPr] = useState(false)

  function save() {
    const loadNum = Number(load) || 0
    const record = personalRecord(memberId, exercise.id)
    recordSet(logId, {
      exerciseId: exercise.id,
      setNumber,
      reps: Number(reps) || 0,
      loadKg: loadNum,
      skipped: false,
      skipReason: null,
    })
    // Recorde pessoal celebrado na hora, não num resumo semanal (§11.3).
    if (record !== null && loadNum > record) setPr(true)
    setDone(true)
  }

  function skip(reason: NonNullable<LoggedSet['skipReason']>) {
    recordSet(logId, {
      exerciseId: exercise.id,
      setNumber,
      reps: null,
      loadKg: null,
      skipped: true,
      skipReason: reason,
    })
    setSkipping(false)
    setDone(true)
  }

  if (skipping) {
    return (
      <View style={{ paddingVertical: s.md }}>
        <Small faint>Por que pulou a série {setNumber}?</Small>
        <View style={{ gap: s.sm, marginTop: s.sm }}>
          {SKIP_REASONS.map((rsn) => (
            <Button key={rsn.key} title={rsn.label} onPress={() => skip(rsn.key)} />
          ))}
          <Button title="Cancelar" variant="ghost" onPress={() => setSkipping(false)} />
        </View>
      </View>
    )
  }

  return (
    <View style={{ paddingVertical: s.sm }}>
      <Row gap={s.sm}>
        <Small faint style={{ width: 22 }}>{setNumber}ª</Small>

        <Field value={reps} onChange={setReps} suffix="reps" editable={!done} />
        <Field value={load} onChange={setLoad} suffix="kg" editable={!done} />

        <Pressable
          onPress={() => (done ? setDone(false) : save())}
          style={{
            width: 44,
            height: 40,
            borderRadius: r.sm,
            backgroundColor: done ? c.accent : c.surface2,
            borderWidth: 1,
            borderColor: done ? c.accent : c.lineStrong,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="checkmark" size={18} color={done ? c.bg : c.inkFaint} />
        </Pressable>

        {!done && (
          <Pressable onPress={() => setSkipping(true)} style={{ paddingHorizontal: s.xs }}>
            <Ionicons name="close" size={18} color={c.inkFaint} />
          </Pressable>
        )}
      </Row>

      {pr && (
        <Row gap={s.sm} style={{ marginTop: s.sm }}>
          <Badge tone="accent">🎉 recorde pessoal</Badge>
          <Small faint>maior carga sua nesse exercício</Small>
        </Row>
      )}
    </View>
  )
}

function Field({
  value,
  onChange,
  suffix,
  editable,
}: {
  value: string
  onChange: (v: string) => void
  suffix: string
  editable: boolean
}) {
  return (
    <View
      style={{
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        height: 40,
        paddingHorizontal: s.md,
        borderRadius: r.sm,
        backgroundColor: c.surface2,
        borderWidth: 1,
        borderColor: c.line,
      }}
    >
      <TextInput
        value={value}
        onChangeText={onChange}
        editable={editable}
        keyboardType="numeric"
        style={{ flex: 1, color: c.ink, fontSize: 15, fontWeight: '600', padding: 0 }}
        placeholderTextColor={c.inkFaint}
      />
      <Small faint>{suffix}</Small>
    </View>
  )
}

function EffortCard({ onDone }: { onDone: (rpe: number) => void }) {
  const [rpe, setRpe] = useState<number | null>(null)

  return (
    <Card style={{ marginTop: s.xl }}>
      <Label>Como foi o treino?</Label>
      <Small faint style={{ marginTop: 4 }}>
        Esforço percebido, de 1 (muito leve) a 10 (máximo)
      </Small>
      <Row gap={6} style={{ marginTop: s.md, flexWrap: 'wrap' }}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <Pressable
            key={n}
            onPress={() => setRpe(n)}
            style={{
              width: 34,
              height: 40,
              borderRadius: r.sm,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: rpe === n ? c.accent : c.surface2,
              borderWidth: 1,
              borderColor: rpe === n ? c.accent : c.line,
            }}
          >
            <Body style={{ color: rpe === n ? c.bg : c.inkMuted, fontWeight: '600' }}>{n}</Body>
          </Pressable>
        ))}
      </Row>
      <Button
        title="Finalizar"
        variant="primary"
        disabled={rpe === null}
        onPress={() => rpe && onDone(rpe)}
        style={{ marginTop: s.lg }}
      />
    </Card>
  )
}
