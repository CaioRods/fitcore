import { useState } from 'react'
import { router } from 'expo-router'
import { Pressable, TextInput, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as ImagePicker from 'expo-image-picker'
import { useAuth } from '../src/session'
import { createGym } from '../src/store'
import {
  Badge,
  Body,
  Button,
  Card,
  GymLogo,
  H1,
  Halo,
  Label,
  Row,
  Screen,
  Small,
  useTheme,
} from '../src/ui'
import { applyPalette, c, glow, PALETTES, r, rgba, s, type PaletteId } from '../src/theme'

const EMOJIS = ['⚡', '💪', '🔥', '🏋️', '🥊', '🦍', '🐺', '⛰️', '🎯', '🧿']

/**
 * Criação da academia.
 *
 * A escolha de cor não é enfeite: é o que faz o aluno abrir o app e reconhecer
 * "a minha academia". O preview aplica a paleta em tempo real — o dono decide
 * vendo o resultado, não imaginando.
 */
export default function CriarAcademia() {
  useTheme()
  const { signIn } = useAuth()

  const [name, setName] = useState('')
  const [ownerName, setOwnerName] = useState('')
  const [logo, setLogo] = useState('⚡')
  const [logoUri, setLogoUri] = useState<string | null>(null)
  const [paletteId, setPaletteId] = useState<PaletteId>('lime')
  const [capacity, setCapacity] = useState('60')

  async function pickLogo() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    })
    if (!result.canceled && result.assets[0]) setLogoUri(result.assets[0].uri)
  }

  function preview(id: PaletteId) {
    setPaletteId(id)
    applyPalette(id)
  }

  function submit() {
    const { gym, ownerMembership } = createGym({
      name,
      logo,
      logoUri,
      paletteId,
      capacityMax: Number(capacity) || 60,
      ownerName,
    })
    signIn({
      membershipId: ownerMembership.id,
      profileName: ownerMembership.name,
      role: 'owner',
      gymId: gym.id,
    })
    router.replace('/(staff)')
  }

  return (
    <Screen>
      <Halo size={320} style={{ top: -140, right: -120 }} />

      <Pressable onPress={() => router.back()} style={{ paddingTop: s.lg }}>
        <Row gap={6}>
          <Ionicons name="chevron-back" size={18} color={c.inkMuted} />
          <Small>Voltar</Small>
        </Row>
      </Pressable>

      <View style={{ paddingTop: s.lg, paddingBottom: s.lg }}>
        <H1>Criar academia</H1>
        <Small faint style={{ marginTop: 4 }}>
          Nome, marca e cores. É isso que os seus alunos vão ver no app.
        </Small>
      </View>

      {/* Prévia ao vivo — o mesmo cartão que o aluno verá no topo do app. */}
      <Card neon style={{ marginBottom: s.lg }}>
        <Label>Prévia</Label>
        <Row gap={s.md} style={{ marginTop: s.md }}>
          <GymLogo logo={logo} uri={logoUri} size={52} />
          <View style={{ flex: 1 }}>
            <Body style={{ fontSize: 17, fontWeight: '700' }}>{name || 'Nome da academia'}</Body>
            <Row gap={s.sm} style={{ marginTop: 4 }}>
              <Badge tone="accent" neon>
                aluno
              </Badge>
              <Small faint>{capacity || 60} lugares</Small>
            </Row>
          </View>
        </Row>
      </Card>

      <Card style={{ marginBottom: s.md }}>
        <Label>Identificação</Label>
        <View style={{ gap: s.sm, marginTop: s.md }}>
          <Field value={name} onChange={setName} placeholder="Nome da academia" />
          <Field value={ownerName} onChange={setOwnerName} placeholder="Seu nome (dono)" />
          <Field
            value={capacity}
            onChange={setCapacity}
            placeholder="Capacidade máxima"
            keyboardType="numeric"
          />
        </View>
      </Card>

      <Card style={{ marginBottom: s.md }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Label>Logo</Label>
          {logoUri && (
            <Pressable onPress={() => setLogoUri(null)}>
              <Small>usar emoji</Small>
            </Pressable>
          )}
        </Row>

        <Button title="Enviar imagem" style={{ marginTop: s.md }} onPress={pickLogo} />

        <Small faint style={{ marginTop: s.md }}>
          ou escolha um símbolo
        </Small>
        <Row gap={s.sm} style={{ marginTop: s.sm, flexWrap: 'wrap' }}>
          {EMOJIS.map((e) => {
            const active = !logoUri && logo === e
            return (
              <Pressable
                key={e}
                onPress={() => {
                  setLogo(e)
                  setLogoUri(null)
                }}
                style={[
                  {
                    width: 46,
                    height: 46,
                    borderRadius: r.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? c.accentGhost : c.surface2,
                    borderWidth: 1,
                    borderColor: active ? c.accent : c.line,
                  },
                  active ? glow(c.accent, 14, 0.3) : {},
                ]}
              >
                <Body style={{ fontSize: 22 }}>{e}</Body>
              </Pressable>
            )
          })}
        </Row>
      </Card>

      <Card style={{ marginBottom: s.lg }}>
        <Label>Cor do sistema</Label>
        <Small faint style={{ marginTop: 4, lineHeight: 18 }}>
          Todas as combinações são sobre preto fosco — fundo claro com neon fica
          ilegível na academia, que é escura por natureza.
        </Small>

        <View style={{ gap: s.sm, marginTop: s.md }}>
          {PALETTES.map((p) => {
            const active = paletteId === p.id
            return (
              <Pressable
                key={p.id}
                onPress={() => preview(p.id)}
                style={[
                  {
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: s.md,
                    padding: s.md,
                    borderRadius: r.md,
                    backgroundColor: p.surface,
                    borderWidth: 1,
                    borderColor: active ? p.accent : p.line,
                  },
                  active ? glow(p.accent, 18, 0.3) : {},
                ]}
              >
                <View
                  style={[
                    { width: 30, height: 30, borderRadius: 15, backgroundColor: p.accent },
                    glow(p.accent, 12, 0.6),
                  ]}
                />
                <View style={{ flex: 1 }}>
                  <Body style={{ fontWeight: '600' }}>{p.name}</Body>
                  <Small faint>
                    {p.accent.toUpperCase()} sobre preto fosco
                  </Small>
                </View>
                {active && <Ionicons name="checkmark-circle" size={20} color={p.accent} />}
              </Pressable>
            )
          })}
        </View>
      </Card>

      <Button
        title="Criar academia"
        variant="primary"
        disabled={!name.trim() || !ownerName.trim()}
        onPress={submit}
      />
      <Small faint style={{ marginTop: s.md, lineHeight: 18 }}>
        Você poderá mudar marca e cores depois, em Conta → Academia.
      </Small>
    </Screen>
  )
}

function Field({
  value,
  onChange,
  placeholder,
  keyboardType,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  keyboardType?: 'default' | 'numeric'
}) {
  return (
    <View
      style={{
        height: 48,
        borderRadius: r.sm,
        backgroundColor: c.surface2,
        borderWidth: 1,
        borderColor: rgba(c.lineStrong, 0.8),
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
