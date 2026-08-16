import { useState } from 'react'
import { router } from 'expo-router'
import { Platform, Pressable, TextInput, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { useAuth } from '../src/session'
import { joinByCodeRemote, joinByCredentialsRemote, type JoinResult } from '../src/store'
import {
  Badge,
  Body,
  Button,
  Card,
  GymLogo,
  H1,
  H2,
  Halo,
  Label,
  Row,
  Screen,
  Small,
  useTheme,
} from '../src/ui'
import { c, glow, r, s } from '../src/theme'

type Mode = 'scan' | 'code' | 'login'

/**
 * Primeira abertura do app do aluno.
 *
 * Ele não "cria conta": o vínculo já existe, criado pela academia no cadastro.
 * Aqui ele só reivindica esse vínculo — por QR, por código digitado ou por
 * login e senha. Os três caminhos chegam no mesmo lugar, e a partir daí o app
 * inteiro veste a marca daquela academia.
 */
export default function Entrar() {
  useTheme()
  const { signIn } = useAuth()
  const [mode, setMode] = useState<Mode>('code')
  const [code, setCode] = useState('')
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [joined, setJoined] = useState<Extract<JoinResult, { ok: true }> | null>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const [checking, setChecking] = useState(false)

  /**
   * O código pode estar na base local ou ter sido emitido no balcão. Quem
   * digita não sabe a diferença, e não deveria: os dois caminhos entram pela
   * mesma porta, e a consulta remota só acontece se a local não achar.
   */
  async function attempt(run: () => Promise<JoinResult>) {
    setChecking(true)
    setError(null)
    try {
      const result = await run()
      if (!result.ok) setError(result.reason)
      else setJoined(result)
    } finally {
      setChecking(false)
    }
  }

  function enter() {
    if (!joined) return
    signIn(joined.session)
    router.replace(joined.session.role === 'member' ? '/(aluno)' : '/(staff)')
  }

  // Encontrou a academia: mostra a marca ANTES de entrar, para a pessoa
  // confirmar que é a certa. Entrar na academia errada por código trocado é
  // um erro caro de desfazer.
  if (joined) {
    return (
      <Screen>
        <Halo size={340} style={{ top: -120, left: -110 }} />
        <View style={{ paddingTop: 100, alignItems: 'center' }}>
          <GymLogo logo={joined.gym.logo} uri={joined.gym.logoUri} size={80} />
          <H1 style={{ marginTop: s.lg, textAlign: 'center' }}>{joined.gym.name}</H1>
          <Small faint style={{ marginTop: s.sm }}>
            Encontramos sua matrícula
          </Small>

          <Card style={{ marginTop: s.xl, width: '100%' }} neon>
            <Row gap={s.md}>
              <View style={{ flex: 1 }}>
                <Body style={{ fontWeight: '600' }}>{joined.member.name}</Body>
                <Small faint style={{ marginTop: 2 }}>
                  #{joined.member.code} · {joined.member.planName}
                </Small>
              </View>
              <Badge tone="accent" neon>
                aluno
              </Badge>
            </Row>
          </Card>

          <Button title="Entrar" variant="primary" style={{ marginTop: s.lg, width: '100%' }} onPress={enter} />
          <Button
            title="Não sou eu"
            variant="ghost"
            style={{ marginTop: s.sm }}
            onPress={() => setJoined(null)}
          />
        </View>
      </Screen>
    )
  }

  return (
    <Screen>
      <Halo size={320} style={{ top: -140, left: -120 }} />

      <View style={{ paddingTop: s.xxl * 1.5, paddingBottom: s.lg }}>
        <H1>Entrar na sua academia</H1>
        <Small faint style={{ marginTop: 6, lineHeight: 19 }}>
          Use o QR ou o código que a recepção te passou. Se preferir, entre com
          login e senha.
        </Small>
      </View>

      <Row gap={s.sm} style={{ marginBottom: s.lg }}>
        {(
          [
            { key: 'scan', label: 'Ler QR', icon: 'qr-code-outline' },
            { key: 'code', label: 'Código', icon: 'keypad-outline' },
            { key: 'login', label: 'Login', icon: 'person-outline' },
          ] as const
        ).map((tab) => {
          const active = mode === tab.key
          return (
            <Pressable
              key={tab.key}
              onPress={() => {
                setMode(tab.key)
                setError(null)
              }}
              style={[
                {
                  flex: 1,
                  paddingVertical: s.md,
                  borderRadius: r.md,
                  alignItems: 'center',
                  gap: 4,
                  backgroundColor: active ? c.accentGhost : c.surface,
                  borderWidth: 1,
                  borderColor: active ? c.accent : c.line,
                },
                active ? glow(c.accent, 14, 0.25) : {},
              ]}
            >
              <Ionicons name={tab.icon} size={18} color={active ? c.accent : c.inkFaint} />
              <Small style={{ color: active ? c.accent : c.inkFaint }}>{tab.label}</Small>
            </Pressable>
          )
        })}
      </Row>

      {mode === 'scan' && (
        <Card>
          <Label>Aponte para o QR</Label>
          {!permission?.granted ? (
            <>
              <Small style={{ marginTop: s.sm, lineHeight: 19 }}>
                {Platform.OS === 'web'
                  ? 'A leitura por câmera funciona melhor no aplicativo instalado. No navegador, use o código.'
                  : 'Precisamos da câmera só para ler o QR da sua matrícula.'}
              </Small>
              <Button
                title="Permitir câmera"
                variant="primary"
                style={{ marginTop: s.md }}
                onPress={requestPermission}
              />
            </>
          ) : (
            <View
              style={{
                marginTop: s.md,
                height: 280,
                borderRadius: r.lg,
                overflow: 'hidden',
                borderWidth: 1,
                borderColor: c.accent,
              }}
            >
              <CameraView
                style={{ flex: 1 }}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => {
                  // A câmera dispara em rajada enquanto o QR está enquadrado:
                  // sem esta guarda, o mesmo código entraria dezenas de vezes.
                  if (joined || checking) return
                  void attempt(() => joinByCodeRemote(data))
                }}
              />
            </View>
          )}
        </Card>
      )}

      {mode === 'code' && (
        <Card>
          <Label>Código da matrícula</Label>
          <Small faint style={{ marginTop: 4 }}>
            Algo como VOLT-K7M2P
          </Small>
          <Input
            value={code}
            onChange={(v) => setCode(v.toUpperCase())}
            placeholder="CÓDIGO"
            autoCapitalize="characters"
          />
          <Button
            title={checking ? 'Procurando…' : 'Entrar'}
            variant="primary"
            style={{ marginTop: s.md }}
            disabled={code.trim().length < 4 || checking}
            onPress={() => void attempt(() => joinByCodeRemote(code))}
          />
        </Card>
      )}

      {mode === 'login' && (
        <Card>
          <Label>Login e senha</Label>
          <Input value={login} onChange={setLogin} placeholder="login" autoCapitalize="none" />
          <Input value={password} onChange={setPassword} placeholder="senha" secure />
          <Button
            title={checking ? 'Verificando…' : 'Entrar'}
            variant="primary"
            style={{ marginTop: s.md }}
            disabled={!login.trim() || !password || checking}
            onPress={() => void attempt(() => joinByCredentialsRemote(login, password))}
          />
        </Card>
      )}

      {error && (
        <Card tone="danger" style={{ marginTop: s.md }}>
          <Row gap={s.sm}>
            <Ionicons name="alert-circle-outline" size={18} color={c.danger} />
            <Small style={{ flex: 1, color: c.danger }}>{error}</Small>
          </Row>
        </Card>
      )}

      <View style={{ marginTop: s.xl }}>
        <H2>Ainda não tem academia?</H2>
        <Small faint style={{ marginTop: 4, lineHeight: 19 }}>
          Se você é dono de academia, comece criando a sua.
        </Small>
        <Button
          title="Criar minha academia"
          style={{ marginTop: s.md }}
          onPress={() => router.push('/criar-academia')}
        />
      </View>
    </Screen>
  )
}

function Input({
  value,
  onChange,
  placeholder,
  secure,
  autoCapitalize,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  secure?: boolean
  autoCapitalize?: 'none' | 'characters'
}) {
  return (
    <View
      style={{
        height: 50,
        marginTop: s.md,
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
        secureTextEntry={secure}
        autoCapitalize={autoCapitalize ?? 'sentences'}
        autoCorrect={false}
        style={{ color: c.ink, fontSize: 16, letterSpacing: autoCapitalize === 'characters' ? 2 : 0, padding: 0 }}
      />
    </View>
  )
}
