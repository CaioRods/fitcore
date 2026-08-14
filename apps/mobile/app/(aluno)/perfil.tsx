import { useState } from 'react'
import { router } from 'expo-router'
import { Pressable, Switch, TextInput, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as ImagePicker from 'expo-image-picker'
import { useAuth, useSession } from '../../src/session'
import {
  getGym,
  getMember,
  inviteFor,
  scoreOf,
  updateOwnProfile,
  useVersion,
} from '../../src/store'
import { dateFull } from '../../src/format'
import {
  Avatar,
  Badge,
  Body,
  Button,
  Card,
  Divider,
  GymLogo,
  H1,
  Label,
  Row,
  Screen,
  Small,
  useTheme,
} from '../../src/ui'
import { c, glow, r, s } from '../../src/theme'

export default function Perfil() {
  useVersion()
  useTheme()
  const session = useSession()
  const { signOut } = useAuth()
  const member = getMember(session.membershipId)!
  const gym = getGym(session.gymId)
  const invite = inviteFor(member.id)
  const score = scoreOf(member.id)

  const [editing, setEditing] = useState(false)
  const [bio, setBio] = useState(member.bio)
  const [since, setSince] = useState(member.trainingSince ?? '')

  async function pickPhoto() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    })
    if (!result.canceled && result.assets[0]) {
      updateOwnProfile(session, { avatarUri: result.assets[0].uri })
    }
  }

  return (
    <Screen>
      <H1 style={{ paddingTop: s.lg, paddingBottom: s.md }}>Perfil</H1>

      <Card style={{ marginBottom: s.md }}>
        <Row gap={s.md}>
          <Pressable onPress={pickPhoto}>
            <Avatar name={member.name} uri={member.avatarUri} size={64} tone="accent" />
            {/* Botãozinho de câmera sobre a foto: descoberta sem instrução. */}
            <View
              style={[
                {
                  position: 'absolute',
                  right: -2,
                  bottom: -2,
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  backgroundColor: c.accent,
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                glow(c.accent, 12, 0.5),
              ]}
            >
              <Ionicons name="camera" size={13} color={c.bg} />
            </View>
          </Pressable>

          <View style={{ flex: 1 }}>
            <Body style={{ fontSize: 17, fontWeight: '600' }}>{member.name}</Body>
            <Small faint style={{ marginTop: 2 }}>
              #{member.code} · desde {dateFull(member.joinedAt)}
            </Small>
            {member.trainingSince && (
              <Badge tone="accent">{trainingFor(member.trainingSince)} treinando</Badge>
            )}
          </View>
        </Row>

        {!editing ? (
          <>
            {member.bio ? (
              <Small style={{ marginTop: s.md, lineHeight: 20 }}>{member.bio}</Small>
            ) : (
              <Small faint style={{ marginTop: s.md }}>
                Sem bio ainda. Conte em uma linha o que te traz aqui.
              </Small>
            )}
            <Button title="Editar perfil" style={{ marginTop: s.md }} onPress={() => setEditing(true)} />
          </>
        ) : (
          <View style={{ marginTop: s.md, gap: s.sm }}>
            <Label>Bio</Label>
            <View
              style={{
                minHeight: 84,
                borderRadius: r.sm,
                backgroundColor: c.surface2,
                borderWidth: 1,
                borderColor: c.line,
                padding: s.md,
              }}
            >
              <TextInput
                value={bio}
                onChangeText={setBio}
                multiline
                maxLength={160}
                placeholder="Ex: foco em hipertrofia, treino cedo antes do trabalho"
                placeholderTextColor={c.inkFaint}
                style={{ color: c.ink, fontSize: 15, padding: 0, minHeight: 60 }}
              />
            </View>
            <Small faint>{bio.length}/160</Small>

            <Label>Treina desde</Label>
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
                value={since}
                onChangeText={setSince}
                placeholder="aaaa-mm-dd"
                placeholderTextColor={c.inkFaint}
                style={{ color: c.ink, fontSize: 15, padding: 0 }}
              />
            </View>
            <Small faint>
              Pode ser antes de entrar nesta academia — o tempo de treino é seu, não da
              matrícula.
            </Small>

            <Row gap={s.sm} style={{ marginTop: s.sm }}>
              <Button title="Cancelar" variant="ghost" style={{ flex: 1 }} onPress={() => setEditing(false)} />
              <Button
                title="Salvar"
                variant="primary"
                style={{ flex: 1 }}
                onPress={() => {
                  updateOwnProfile(session, { bio, trainingSince: since || null })
                  setEditing(false)
                }}
              />
            </Row>
          </View>
        )}
      </Card>

      <Card style={{ marginBottom: s.md }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Label>Pontuação</Label>
          <Badge tone="accent" neon>
            {score.total} pts
          </Badge>
        </Row>
        <Row gap={s.lg} style={{ marginTop: s.md }}>
          <View>
            <Body style={{ fontWeight: '700' }}>{score.checkIns30d}</Body>
            <Small faint>check-ins 30d</Small>
          </View>
          <View>
            <Body style={{ fontWeight: '700' }}>{score.currentStreakDays}</Body>
            <Small faint>dias seguidos</Small>
          </View>
        </Row>

        <Divider />
        <Row style={{ marginTop: s.md, justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: s.md }}>
            <Body style={{ fontWeight: '600' }}>Participar do ranking</Body>
            <Small faint style={{ marginTop: 4, lineHeight: 18 }}>
              Aparece para os outros alunos com sua frequência. Nunca com peso ou medidas.
            </Small>
          </View>
          <Switch
            value={member.rankingOptIn}
            onValueChange={(v) => updateOwnProfile(session, { rankingOptIn: v })}
            trackColor={{ false: c.surface3, true: c.accentDim }}
            thumbColor={member.rankingOptIn ? c.accent : c.inkFaint}
          />
        </Row>
      </Card>

      {/* Modo "ocultar números" (§7.3). */}
      <Card style={{ marginBottom: s.md }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: s.md }}>
            <Body style={{ fontWeight: '600' }}>Ocultar números do corpo</Body>
            <Small faint style={{ marginTop: 4, lineHeight: 18 }}>
              Mostra só a tendência e as conquistas de desempenho, sem peso absoluto.
            </Small>
          </View>
          <Switch
            value={member.hideBodyNumbers}
            onValueChange={(v) => updateOwnProfile(session, { hideBodyNumbers: v })}
            trackColor={{ false: c.surface3, true: c.accentDim }}
            thumbColor={member.hideBodyNumbers ? c.accent : c.inkFaint}
          />
        </Row>
      </Card>

      {gym && (
        <Card style={{ marginBottom: s.md }}>
          <Label>Sua academia</Label>
          <Row gap={s.md} style={{ marginTop: s.md }}>
            <GymLogo logo={gym.logo} uri={gym.logoUri} size={38} />
            <View style={{ flex: 1 }}>
              <Body style={{ fontWeight: '600' }}>{gym.name}</Body>
              {invite && <Small faint>matrícula {invite.code}</Small>}
            </View>
          </Row>
        </Card>
      )}

      <Card style={{ marginBottom: s.md, paddingVertical: s.xs }}>
        <MenuItem
          icon="card-outline"
          label="Pagamento"
          onPress={() => router.push('/(aluno)/financeiro')}
        />
        <Divider />
        <MenuItem icon="finger-print-outline" label="Biometria e acesso" hint="cartão" />
        <Divider />
        <MenuItem icon="call-outline" label="Contato de emergência" />
        <Divider />
        <MenuItem icon="clipboard-outline" label="Triagem PAR-Q" hint="válida" />
      </Card>

      {/* LGPD não é rodapé de termo: são botões (§9). */}
      <Card style={{ marginBottom: s.md, paddingVertical: s.xs }}>
        <MenuItem icon="download-outline" label="Exportar meus dados" />
        <Divider />
        <MenuItem icon="shield-outline" label="Revogar consentimento biométrico" />
        <Divider />
        <MenuItem icon="trash-outline" label="Excluir minha conta" danger />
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

/** "6 anos", "8 meses" — tempo de treino em linguagem de gente. */
function trainingFor(since: string): string {
  const months = Math.max(
    0,
    Math.round((Date.now() - new Date(since).getTime()) / (30.44 * 86_400_000)),
  )
  if (months < 12) return `${months} ${months === 1 ? 'mês' : 'meses'}`
  const years = Math.floor(months / 12)
  return `${years} ${years === 1 ? 'ano' : 'anos'}`
}

function MenuItem({
  icon,
  label,
  hint,
  danger,
  onPress,
}: {
  icon: string
  label: string
  hint?: string
  danger?: boolean
  onPress?: () => void
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, paddingVertical: s.md })}
    >
      <Row gap={s.md}>
        <Ionicons name={icon as never} size={19} color={danger ? c.danger : c.inkMuted} />
        <Body style={{ flex: 1, color: danger ? c.danger : c.ink }}>{label}</Body>
        {hint && <Badge tone="neutral">{hint}</Badge>}
        <Ionicons name="chevron-forward" size={16} color={c.inkFaint} />
      </Row>
    </Pressable>
  )
}
