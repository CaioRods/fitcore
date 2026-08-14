import { useState } from 'react'
import { router, useLocalSearchParams } from 'expo-router'
import { Pressable, useWindowDimensions, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSession } from '../../../src/session'
import {
  adherence,
  ageOf,
  can,
  canAccessMember,
  getMember,
  injuryConflict,
  measurementsFor,
  prescribeExercise,
  programFor,
  removeExercise,
  snapshot,
  updateMember,
  useVersion,
} from '../../../src/store'
import { dateFull, trendline } from '../../../src/format'
import {
  Avatar,
  Badge,
  Body,
  Button,
  Card,
  Divider,
  H1,
  H2,
  Label,
  Progress,
  Row,
  Screen,
  Small,
  TrendChart,
} from '../../../src/ui'
import { Input } from '../maquinas'
import { c, r, s } from '../../../src/theme'

export default function AlunoDetalhe() {
  useVersion()
  const { id } = useLocalSearchParams<{ id: string }>()
  const session = useSession()
  const { width } = useWindowDimensions()
  const member = getMember(id ?? '')

  // O recorte do treinador: ele tem member.read na unidade, mas só alcança os
  // alunos atribuídos a ele. Mesma regra de app.can_access_membership no banco.
  if (!member || !canAccessMember(session, member.id)) {
    return (
      <Screen>
        <BackBar />
        <Card tone="info" style={{ marginTop: s.lg }}>
          <Body style={{ fontWeight: '600' }}>Aluno fora da sua carteira</Body>
          <Small style={{ marginTop: s.sm, lineHeight: 19 }}>
            Você enxerga apenas os alunos atribuídos a você. Peça ao gestor da unidade para
            transferir, se for o caso.
          </Small>
        </Card>
      </Screen>
    )
  }

  const adh = adherence(member.id)
  const points = measurementsFor(member.id)
  const program = programFor(member.id)

  return (
    <Screen>
      <BackBar />

      <Row gap={s.md} style={{ paddingTop: s.md }}>
        <Avatar name={member.name} size={54} />
        <View style={{ flex: 1 }}>
          <H1 style={{ fontSize: 21 }}>{member.name}</H1>
          <Small faint style={{ marginTop: 2 }}>
            #{member.code} · {ageOf(member)} anos · {member.planName}
          </Small>
        </View>
      </Row>

      {/* Antes de qualquer prescrição: o que limita esta pessoa. */}
      {(member.injuries.length > 0 || member.medicalClearanceRequired || member.conditions.length > 0) && (
        <Card tone="warn" style={{ marginTop: s.md }}>
          <Row gap={s.sm}>
            <Ionicons name="medical-outline" size={18} color={c.warn} />
            <Body style={{ fontWeight: '600', flex: 1 }}>Antes de prescrever</Body>
          </Row>
          <View style={{ marginTop: s.sm, gap: 4 }}>
            {member.medicalClearanceRequired && (
              <Small style={{ color: c.warn }}>Liberação médica pendente — sem alta intensidade.</Small>
            )}
            {member.conditions.map((cond) => (
              <Small key={cond}>Condição registrada: {cond}</Small>
            ))}
            {member.injuries.map((inj) => (
              <Small key={inj.region}>
                {inj.region} — {inj.restriction}
              </Small>
            ))}
          </View>
        </Card>
      )}

      <Card style={{ marginTop: s.md }}>
        <Label>Aderência</Label>
        <Row gap={s.sm} style={{ marginTop: s.sm, alignItems: 'flex-end' }}>
          <Body style={{ fontSize: 28, fontWeight: '700' }}>{adh.pct}%</Body>
          <Small faint style={{ paddingBottom: 5 }}>
            {adh.done} de {adh.expected} treinos em 4 semanas
          </Small>
        </Row>
        <View style={{ marginTop: s.md }}>
          <Progress value={adh.done / adh.expected} tone={adh.pct >= 80 ? 'accent' : adh.pct >= 50 ? 'warn' : 'danger'} />
        </View>
        <Small faint style={{ marginTop: s.sm }}>
          Último check-in:{' '}
          {member.daysSinceLastVisit === 0
            ? 'hoje'
            : member.daysSinceLastVisit === null
              ? 'nunca'
              : `há ${member.daysSinceLastVisit} dias`}{' '}
          · aluno desde {dateFull(member.joinedAt)}
        </Small>
      </Card>

      {/* Peso: o treinador vê tendência. Se a aluna ativou "ocultar números",
          o respeito vale aqui também — a conversa presencial é a mesma. */}
      {can(session, 'health.read') && points.length > 1 && (
        <Card style={{ marginTop: s.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Label>Tendência de peso</Label>
            {member.hideBodyNumbers && <Badge tone="info">números ocultos pelo aluno</Badge>}
          </Row>
          <View style={{ marginTop: s.md }}>
            <TrendChart
              raw={points.map((p) => p.weightKg)}
              trend={trendline(points.map((p) => p.weightKg))}
              width={width - s.lg * 4}
              height={110}
              hideValues={member.hideBodyNumbers}
            />
          </View>
        </Card>
      )}

      {program && <ProgramEditor memberId={member.id} />}

      {can(session, 'member.write') && (
        <Card style={{ marginTop: s.md }}>
          <Label>Situação do aluno</Label>
          <Row gap={s.sm} style={{ marginTop: s.md, flexWrap: 'wrap' }}>
            {(['active', 'frozen', 'cancelled'] as const).map((k) => (
              <Pressable
                key={k}
                onPress={() => updateMember(session, member.id, { status: k })}
                style={{
                  paddingHorizontal: s.md,
                  paddingVertical: s.sm,
                  borderRadius: r.sm,
                  backgroundColor: member.status === k ? c.accent : c.surface2,
                  borderWidth: 1,
                  borderColor: member.status === k ? c.accent : c.lineStrong,
                }}
              >
                <Body style={{ color: member.status === k ? c.bg : c.inkMuted, fontSize: 13 }}>
                  {k === 'active' ? 'ativo' : k === 'frozen' ? 'congelado' : 'cancelado'}
                </Body>
              </Pressable>
            ))}
          </Row>
          <Button
            title={member.medicalClearanceRequired ? 'Registrar liberação médica' : 'Exigir liberação médica'}
            style={{ marginTop: s.md }}
            onPress={() =>
              updateMember(session, member.id, {
                medicalClearanceRequired: !member.medicalClearanceRequired,
              })
            }
          />
        </Card>
      )}
    </Screen>
  )
}

function BackBar() {
  return (
    <Pressable onPress={() => router.back()} style={{ paddingTop: s.lg, paddingBottom: s.xs }}>
      <Row gap={6}>
        <Ionicons name="chevron-back" size={18} color={c.inkMuted} />
        <Small>Alunos</Small>
      </Row>
    </Pressable>
  )
}

/**
 * Montagem de treino — o fluxo que decide se o treinador adota ou abandona o
 * sistema (§6.2). Precisa ser rápido, e precisa avisar quando o exercício
 * conflita com uma lesão registrada. Avisa, não bloqueia: quem decide é o
 * profissional.
 */
function ProgramEditor({ memberId }: { memberId: string }) {
  const session = useSession()
  const member = getMember(memberId)!
  const program = programFor(memberId)!
  const [dayId, setDayId] = useState(program.days[0]!.id)
  const [adding, setAdding] = useState(false)
  const day = program.days.find((d) => d.id === dayId)!
  const writable = can(session, 'workout.write')

  return (
    <Card style={{ marginTop: s.md }}>
      <Label>Programa</Label>
      <H2 style={{ marginTop: 4 }}>{program.name}</H2>
      <Small faint style={{ marginTop: 2 }}>
        {program.goal} · {program.splitType} · {program.perWeek}×/semana
      </Small>

      <Row gap={s.sm} style={{ marginTop: s.md }}>
        {program.days.map((d) => (
          <Pressable
            key={d.id}
            onPress={() => setDayId(d.id)}
            style={{
              width: 40,
              height: 40,
              borderRadius: r.sm,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: dayId === d.id ? c.accent : c.surface2,
              borderWidth: 1,
              borderColor: dayId === d.id ? c.accent : c.line,
            }}
          >
            <Body style={{ color: dayId === d.id ? c.bg : c.inkMuted, fontWeight: '700' }}>
              {d.label}
            </Body>
          </Pressable>
        ))}
      </Row>

      <Small faint style={{ marginTop: s.sm }}>{day.name}</Small>

      <View style={{ marginTop: s.md, gap: s.sm }}>
        {day.exercises.map((ex) => {
          const conflict = injuryConflict(member, ex.name, ex.muscle)
          const equipment = snapshot().equipment.find((e) => e.id === ex.equipmentId)
          const down = equipment && equipment.status !== 'available'
          return (
            <View key={ex.id}>
              <Divider />
              <Row style={{ marginTop: s.sm }}>
                <View style={{ flex: 1 }}>
                  <Body style={{ fontWeight: '600' }}>{ex.name}</Body>
                  <Small faint style={{ marginTop: 2 }}>
                    {ex.sets} × {ex.repsTarget}
                    {ex.loadKg ? ` · ${ex.loadKg} kg` : ''} · {ex.restSeconds}s
                  </Small>
                </View>
                {writable && (
                  <Pressable onPress={() => removeExercise(session, memberId, dayId, ex.id)}>
                    <Ionicons name="trash-outline" size={17} color={c.inkFaint} />
                  </Pressable>
                )}
              </Row>

              {down && (
                <Small style={{ color: c.warn, marginTop: 4 }}>
                  {equipment.name} indisponível — o aluno já vê a substituição sugerida.
                </Small>
              )}

              {conflict && (
                <Row gap={6} style={{ marginTop: 6 }}>
                  <Ionicons name="warning-outline" size={14} color={c.warn} />
                  <Small style={{ color: c.warn, flex: 1 }}>{conflict}</Small>
                </Row>
              )}
            </View>
          )
        })}
      </View>

      {writable &&
        (adding ? (
          <AddExercise memberId={memberId} dayId={dayId} onDone={() => setAdding(false)} />
        ) : (
          <Button title="+ Adicionar exercício" style={{ marginTop: s.md }} onPress={() => setAdding(true)} />
        ))}
    </Card>
  )
}

function AddExercise({
  memberId,
  dayId,
  onDone,
}: {
  memberId: string
  dayId: string
  onDone: () => void
}) {
  const session = useSession()
  const member = getMember(memberId)!
  const [name, setName] = useState('')
  const [sets, setSets] = useState('3')
  const [reps, setReps] = useState('12')
  const [load, setLoad] = useState('')

  // Só máquinas disponíveis aparecem — as em manutenção não são selecionáveis
  // (§6.2 item 3). Prescrever no que está quebrado é frustração garantida.
  const available = snapshot().equipment.filter((e) => e.status === 'available')
  const [equipmentId, setEquipmentId] = useState<string | null>(null)
  const equipment = available.find((e) => e.id === equipmentId)
  const muscle = equipment?.muscleGroups[0] ?? ''
  const conflict = name ? injuryConflict(member, name, muscle) : null

  return (
    <View style={{ marginTop: s.md, gap: s.sm }}>
      <Divider />
      <Label>Novo exercício</Label>
      <Input value={name} onChange={setName} placeholder="Nome do exercício" />

      <Small faint>Equipamento disponível</Small>
      <Row gap={s.sm} style={{ flexWrap: 'wrap' }}>
        {available.map((e) => (
          <Pressable
            key={e.id}
            onPress={() => {
              setEquipmentId(e.id)
              if (!name) setName(e.name)
            }}
            style={{
              paddingHorizontal: s.md,
              paddingVertical: s.sm,
              borderRadius: r.sm,
              backgroundColor: equipmentId === e.id ? c.accentGhost : c.surface2,
              borderWidth: 1,
              borderColor: equipmentId === e.id ? c.accent : c.line,
            }}
          >
            <Body style={{ fontSize: 13, color: equipmentId === e.id ? c.accent : c.inkMuted }}>
              {e.name}
            </Body>
          </Pressable>
        ))}
      </Row>

      <Row gap={s.sm}>
        <View style={{ flex: 1 }}>
          <Input value={sets} onChange={setSets} placeholder="séries" keyboardType="numeric" />
        </View>
        <View style={{ flex: 1 }}>
          <Input value={reps} onChange={setReps} placeholder="reps" />
        </View>
        <View style={{ flex: 1 }}>
          <Input value={load} onChange={setLoad} placeholder="kg" keyboardType="numeric" />
        </View>
      </Row>

      {conflict && (
        <Card tone="warn">
          <Row gap={s.sm}>
            <Ionicons name="warning-outline" size={16} color={c.warn} />
            <Small style={{ flex: 1, color: c.warn }}>{conflict}</Small>
          </Row>
          <Small faint style={{ marginTop: 4 }}>
            Você pode prescrever mesmo assim — a decisão é sua, o registro fica.
          </Small>
        </Card>
      )}

      <Row gap={s.sm}>
        <Button title="Cancelar" variant="ghost" style={{ flex: 1 }} onPress={onDone} />
        <Button
          title="Adicionar"
          variant="primary"
          style={{ flex: 1 }}
          disabled={!name.trim()}
          onPress={() => {
            prescribeExercise(session, memberId, dayId, {
              name,
              equipmentId,
              muscle,
              sets: Number(sets) || 3,
              repsTarget: reps || '12',
              loadKg: Number(load) || null,
              restSeconds: 60,
              note: null,
            })
            onDone()
          }}
        />
      </Row>
    </View>
  )
}
