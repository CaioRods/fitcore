import { useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSession } from '../../src/session'
import {
  can,
  createEquipment,
  equipmentOf,
  getGym,
  membersAffectedBy,
  setEquipmentStatus,
  suggestReplacement,
  useVersion,
  type Equipment,
} from '../../src/store'
import {
  Badge,
  Body,
  Button,
  Card,
  H1,
  Label,
  Row,
  Screen,
  Small,
  useTheme,
  type Tone,
} from '../../src/ui'
import { c, r, s } from '../../src/theme'

const STATUS: Record<Equipment['status'], { label: string; tone: Tone }> = {
  available: { label: 'disponível', tone: 'ok' },
  maintenance: { label: 'em manutenção', tone: 'warn' },
  broken: { label: 'quebrada', tone: 'danger' },
  retired: { label: 'desativada', tone: 'neutral' },
}

export default function Maquinas() {
  useVersion()
  useTheme()
  const session = useSession()
  const equipment = equipmentOf(session.gymId)
  const [creating, setCreating] = useState(false)
  const writable = can(session, 'equipment.write')

  const down = equipment.filter((e) => e.status === 'maintenance' || e.status === 'broken')

  return (
    <Screen>
      <View style={{ paddingTop: s.lg, paddingBottom: s.md }}>
        <Small faint>{getGym(session.gymId)?.name}</Small>
        <H1 style={{ marginTop: 2 }}>{equipment.length} máquinas</H1>
      </View>

      {down.length > 0 && (
        <Card tone="warn" style={{ marginBottom: s.md }}>
          <Row gap={s.sm}>
            <Ionicons name="construct-outline" size={18} color={c.warn} />
            <Body style={{ fontWeight: '600', flex: 1 }}>
              {down.length} fora de operação
            </Body>
          </Row>
          <Small style={{ marginTop: s.sm, lineHeight: 19 }}>
            Os alunos com treino ativo nessas máquinas já veem a substituição sugerida no app.
          </Small>
        </Card>
      )}

      {writable &&
        (creating ? (
          <NewEquipment onDone={() => setCreating(false)} />
        ) : (
          <Button
            title="+ Cadastrar máquina"
            variant="primary"
            onPress={() => setCreating(true)}
            style={{ marginBottom: s.md }}
          />
        ))}

      <View style={{ gap: s.sm }}>
        {equipment.map((e) => (
          <EquipmentCard key={e.id} equipment={e} writable={writable} />
        ))}
      </View>
    </Screen>
  )
}

function EquipmentCard({ equipment: e, writable }: { equipment: Equipment; writable: boolean }) {
  const session = useSession()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState(e.maintenanceNote ?? '')
  const affected = membersAffectedBy(e.id)
  const st = STATUS[e.status]

  return (
    <Card>
      <Pressable onPress={() => writable && setOpen((v) => !v)}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Body style={{ fontWeight: '600' }}>{e.name}</Body>
            <Small faint style={{ marginTop: 2 }}>
              {e.locationTag} · {e.muscleGroups.join(', ')}
            </Small>
          </View>
          <Badge tone={st.tone}>{st.label}</Badge>
        </Row>
      </Pressable>

      {e.maintenanceNote && (
        <Small style={{ marginTop: s.sm }}>{e.maintenanceNote}</Small>
      )}

      {/* A conta que transforma "quebrou" em consequência concreta (§4.5). */}
      {e.status !== 'available' && affected.length > 0 && (
        <View
          style={{
            marginTop: s.md,
            padding: s.md,
            borderRadius: r.md,
            backgroundColor: c.surface2,
          }}
        >
          <Small style={{ lineHeight: 19 }}>
            {affected.length} {affected.length === 1 ? 'aluno tem' : 'alunos têm'} treino ativo com
            esta máquina: {affected.map((m) => m.name.split(' ')[0]).join(', ')}.
          </Small>
          <Substitution equipment={e} />
        </View>
      )}

      {open && writable && (
        <View style={{ marginTop: s.md, gap: s.sm }}>
          <Label>Alterar estado</Label>
          <Row gap={s.sm} style={{ flexWrap: 'wrap' }}>
            {(['available', 'maintenance', 'broken', 'retired'] as const).map((k) => (
              <Pressable
                key={k}
                onPress={() => {
                  setEquipmentStatus(session, e.id, k, note)
                  setOpen(false)
                }}
                style={{
                  paddingHorizontal: s.md,
                  paddingVertical: s.sm,
                  borderRadius: r.sm,
                  backgroundColor: e.status === k ? c.accent : c.surface2,
                  borderWidth: 1,
                  borderColor: e.status === k ? c.accent : c.lineStrong,
                }}
              >
                <Body style={{ color: e.status === k ? c.bg : c.inkMuted, fontSize: 13 }}>
                  {STATUS[k].label}
                </Body>
              </Pressable>
            ))}
          </Row>
          <Input value={note} onChange={setNote} placeholder="Observação da manutenção" />
        </View>
      )}
    </Card>
  )
}

function Substitution({ equipment }: { equipment: Equipment }) {
  const muscle = equipment.muscleGroups[0] ?? ''
  const replacement = suggestReplacement({
    id: '',
    name: equipment.name,
    equipmentId: null,
    muscle,
    sets: 0,
    repsTarget: '',
    loadKg: null,
    restSeconds: 0,
    note: null,
  })
  if (!replacement) return null
  return (
    <Small faint style={{ marginTop: s.sm }}>
      Substituição sugerida: {replacement.name} ({replacement.locationTag})
    </Small>
  )
}

function NewEquipment({ onDone }: { onDone: () => void }) {
  const session = useSession()
  const [name, setName] = useState('')
  const [groups, setGroups] = useState('')
  const [location, setLocation] = useState('')
  const [category, setCategory] = useState<Equipment['category']>('machine')

  return (
    <Card style={{ marginBottom: s.md }}>
      <Label>Nova máquina</Label>
      <View style={{ gap: s.sm, marginTop: s.md }}>
        <Input value={name} onChange={setName} placeholder="Nome (ex: Cadeira flexora)" />
        <Input value={groups} onChange={setGroups} placeholder="Grupos musculares, separados por vírgula" />
        <Input value={location} onChange={setLocation} placeholder="Localização (ex: Sala 2, fila A)" />

        <Row gap={s.sm} style={{ flexWrap: 'wrap' }}>
          {(['machine', 'free_weight', 'cardio', 'functional'] as const).map((k) => (
            <Pressable
              key={k}
              onPress={() => setCategory(k)}
              style={{
                paddingHorizontal: s.md,
                paddingVertical: s.sm,
                borderRadius: r.sm,
                backgroundColor: category === k ? c.accentGhost : c.surface2,
                borderWidth: 1,
                borderColor: category === k ? c.accent : c.line,
              }}
            >
              <Body style={{ color: category === k ? c.accent : c.inkMuted, fontSize: 13 }}>
                {k === 'machine' ? 'máquina' : k === 'free_weight' ? 'peso livre' : k === 'cardio' ? 'cardio' : 'funcional'}
              </Body>
            </Pressable>
          ))}
        </Row>

        <Row gap={s.sm}>
          <Button title="Cancelar" variant="ghost" onPress={onDone} style={{ flex: 1 }} />
          <Button
            title="Cadastrar"
            variant="primary"
            style={{ flex: 1 }}
            disabled={!name.trim()}
            onPress={() => {
              createEquipment(session, {
                name,
                category,
                muscleGroups: groups.split(',').map((g) => g.trim()).filter(Boolean),
                locationTag: location || 'sem local definido',
              })
              onDone()
            }}
          />
        </Row>
      </View>
    </Card>
  )
}

export function Input({
  value,
  onChange,
  placeholder,
  keyboardType,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  keyboardType?: 'default' | 'numeric' | 'phone-pad'
}) {
  return (
    <View
      style={{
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
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.inkFaint}
        keyboardType={keyboardType ?? 'default'}
        style={{ color: c.ink, fontSize: 15, padding: 0 }}
      />
    </View>
  )
}
