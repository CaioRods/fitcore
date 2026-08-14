import { useState } from 'react'
import { router } from 'expo-router'
import { Pressable, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as ImagePicker from 'expo-image-picker'
import { useAuth, useSession } from '../../src/session'
import { can, getGym, getMember, updateGym, useVersion, visibleMembers } from '../../src/store'
import {
  Avatar,
  Badge,
  Body,
  Button,
  Card,
  GymLogo,
  H1,
  Label,
  Row,
  Screen,
  Small,
  useTheme,
} from '../../src/ui'
import { applyPalette, c, glow, PALETTES, r, s } from '../../src/theme'

const LABEL: Record<string, string> = {
  'member.read': 'Ver alunos',
  'member.write': 'Cadastrar e editar alunos',
  'member.delete': 'Remover alunos',
  'workout.write': 'Montar e alterar treinos',
  'health.read': 'Ver dados de saúde',
  'health.write': 'Registrar avaliação física',
  'equipment.write': 'Cadastrar máquinas e mudar estado',
  'finance.read': 'Ver faturas de aluno',
  'finance.report': 'Ver faturamento consolidado',
  'staff.write': 'Gerenciar equipe',
}

/**
 * Conta e permissões.
 *
 * A tela existe porque "por que não consigo fazer X?" é a dúvida nº 1 de quem
 * usa sistema com papéis. Mostrar o mapa evita o chamado.
 */
export default function Conta() {
  useVersion()
  useTheme()
  const session = useSession()
  const { signOut } = useAuth()
  const me = getMember(session.membershipId)!
  const students = visibleMembers(session)

  const permissions = Object.keys(LABEL)

  return (
    <Screen>
      <H1 style={{ paddingTop: s.lg, paddingBottom: s.md }}>Conta</H1>

      <Card style={{ marginBottom: s.md }}>
        <Row gap={s.md}>
          <Avatar name={me.name} size={54} tone="info" />
          <View style={{ flex: 1 }}>
            <Body style={{ fontSize: 17, fontWeight: '600' }}>{me.name}</Body>
            <Row gap={s.sm} style={{ marginTop: 4 }}>
              <Badge tone="info">{session.role === 'owner' ? 'dono' : 'treinador'}</Badge>
              <Small faint>Volt — Vila Madalena</Small>
            </Row>
          </View>
        </Row>
        <Small faint style={{ marginTop: s.md }}>
          {students.length} alunos ao seu alcance
          {session.role === 'trainer' ? ' (os atribuídos a você)' : ' (todos da unidade)'}
        </Small>
      </Card>

      {can(session, 'unit.write') && <GymBranding />}

      <Card style={{ marginBottom: s.md }}>
        <Label>O que seu perfil permite</Label>
        <View style={{ marginTop: s.md, gap: s.sm }}>
          {permissions.map((p) => {
            const allowed = can(session, p)
            return (
              <Row key={p} gap={s.sm}>
                <Ionicons
                  name={allowed ? 'checkmark-circle' : 'close-circle-outline'}
                  size={17}
                  color={allowed ? c.ok : c.inkFaint}
                />
                <Body style={{ flex: 1, color: allowed ? c.ink : c.inkFaint }}>{LABEL[p]}</Body>
              </Row>
            )
          })}
        </View>
        <Small faint style={{ marginTop: s.md, lineHeight: 18 }}>
          Permissão vem do vínculo com a unidade, não da pessoa. A mesma conta pode ser aluno
          numa unidade e treinador em outra.
        </Small>
      </Card>

      <Button
        title="Sair"
        variant="ghost"
        onPress={() => {
          signOut()
          router.replace('/')
        }}
      />
    </Screen>
  )
}


/**
 * Marca da academia, editável a qualquer momento.
 *
 * A troca de paleta aplica na hora e vale para o app de todos os alunos daquela
 * academia — é a mesma tela de escolha da criação, agora como manutenção.
 */
function GymBranding() {
  const session = useSession()
  const gym = getGym(session.gymId)
  const [open, setOpen] = useState(false)

  if (!gym) return null

  async function pickLogo() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    })
    if (!result.canceled && result.assets[0]) {
      updateGym(session, { logoUri: result.assets[0].uri })
    }
  }

  return (
    <Card style={{ marginBottom: s.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Label>Academia</Label>
        <Pressable onPress={() => setOpen((v) => !v)}>
          <Small>{open ? 'fechar' : 'editar'}</Small>
        </Pressable>
      </Row>

      <Row gap={s.md} style={{ marginTop: s.md }}>
        <GymLogo logo={gym.logo} uri={gym.logoUri} size={44} />
        <View style={{ flex: 1 }}>
          <Body style={{ fontWeight: '600' }}>{gym.name}</Body>
          <Small faint>
            {gym.capacityMax} lugares · tema {PALETTES.find((p) => p.id === gym.paletteId)?.name}
          </Small>
        </View>
      </Row>

      {open && (
        <View style={{ marginTop: s.lg }}>
          <Label>Cor do sistema</Label>
          <Row gap={s.sm} style={{ marginTop: s.md, flexWrap: 'wrap' }}>
            {PALETTES.map((p) => {
              const active = gym.paletteId === p.id
              return (
                <Pressable
                  key={p.id}
                  onPress={() => {
                    applyPalette(p.id)
                    updateGym(session, { paletteId: p.id })
                  }}
                  style={[
                    {
                      width: 44,
                      height: 44,
                      borderRadius: r.md,
                      backgroundColor: p.surface,
                      borderWidth: 2,
                      borderColor: active ? p.accent : p.line,
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    active ? glow(p.accent, 14, 0.5) : {},
                  ]}
                >
                  <View
                    style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: p.accent }}
                  />
                </Pressable>
              )
            })}
          </Row>

          <Button title="Trocar logo" style={{ marginTop: s.md }} onPress={pickLogo} />
          <Small faint style={{ marginTop: s.sm, lineHeight: 18 }}>
            Marca e cores valem para o app de todos os seus alunos. A mudança aparece na
            próxima vez que eles abrirem.
          </Small>
        </View>
      )}
    </Card>
  )
}
