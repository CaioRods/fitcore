import { useState } from 'react'
import { router } from 'expo-router'
import { Pressable, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import QRCode from 'react-native-qrcode-svg'
import { useSession } from '../../src/session'
import {
  can,
  createMember,
  getGym,
  PermissionError,
  qrPayload,
  useVersion,
  type Invite,
  type Member,
} from '../../src/store'
import { brl } from '../../src/format'
import {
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
import { Input } from './maquinas'
import { c, glow, r, s } from '../../src/theme'

const PLANS = [
  { name: 'Mensal Full', priceCents: 15900 },
  { name: 'Mensal Manhã', priceCents: 11900 },
  { name: 'Trimestral', priceCents: 41900 },
  { name: 'Semestral', priceCents: 79900 },
  { name: 'Anual', priceCents: 149000 },
]

/**
 * Cadastro em uma tela só (§4.3).
 *
 * O balcão tem fila; cada passo a mais é um aluno esperando. No fim sai o
 * código de acesso e o QR — é com eles que a pessoa abre o app pela primeira
 * vez e cai já dentro desta academia, com esta marca.
 */
export default function NovoAluno() {
  useVersion()
  useTheme()
  const session = useSession()
  const allowed = can(session, 'member.write')

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [birth, setBirth] = useState('')
  const [plan, setPlan] = useState(PLANS[0]!)
  const [dueDay, setDueDay] = useState('10')
  const [password, setPassword] = useState('')
  const [assign, setAssign] = useState(session.role === 'trainer')
  const [created, setCreated] = useState<{ member: Member; invite: Invite } | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!allowed) {
    return (
      <Screen>
        <H1 style={{ paddingTop: s.lg }}>Cadastrar</H1>
        <Card tone="info" style={{ marginTop: s.lg }}>
          <Body>Seu perfil não pode cadastrar alunos.</Body>
        </Card>
      </Screen>
    )
  }

  function submit() {
    try {
      const result = createMember(session, {
        name,
        phone,
        birthDate: normalizeDate(birth),
        planName: plan.name,
        planPriceCents: plan.priceCents,
        dueDay: Number(dueDay) || 10,
        assignToMe: assign,
        password,
      })
      setCreated(result)
      setError(null)
      setName('')
      setPhone('')
      setBirth('')
      setPassword('')
    } catch (e) {
      setError(e instanceof PermissionError ? e.message : 'Não foi possível cadastrar.')
    }
  }

  if (created) return <AccessCard created={created} onClose={() => setCreated(null)} />

  return (
    <Screen>
      <H1 style={{ paddingTop: s.lg, paddingBottom: s.md }}>Novo aluno</H1>

      <Card>
        <Label>Dados</Label>
        <View style={{ gap: s.sm, marginTop: s.md }}>
          <Input value={name} onChange={setName} placeholder="Nome completo" />
          <Input value={phone} onChange={setPhone} placeholder="Telefone" keyboardType="phone-pad" />
          <Input value={birth} onChange={setBirth} placeholder="Nascimento (dd/mm/aaaa)" />
        </View>
      </Card>

      <Card style={{ marginTop: s.md }}>
        <Label>Plano</Label>
        <View style={{ gap: s.sm, marginTop: s.md }}>
          {PLANS.map((p) => (
            <Pressable
              key={p.name}
              onPress={() => setPlan(p)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: s.md,
                borderRadius: r.md,
                backgroundColor: plan.name === p.name ? c.accentGhost : c.surface2,
                borderWidth: 1,
                borderColor: plan.name === p.name ? c.accent : c.line,
              }}
            >
              <Body style={{ color: plan.name === p.name ? c.accent : c.ink }}>{p.name}</Body>
              <Body style={{ fontWeight: '600', color: plan.name === p.name ? c.accent : c.inkMuted }}>
                {brl(p.priceCents)}
              </Body>
            </Pressable>
          ))}
        </View>

        <Label>Dia do vencimento</Label>
        <Row gap={s.sm} style={{ marginTop: s.sm, flexWrap: 'wrap' }}>
          {['5', '10', '15', '20', '25'].map((d) => (
            <Pressable
              key={d}
              onPress={() => setDueDay(d)}
              style={{
                width: 46,
                height: 42,
                borderRadius: r.sm,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: dueDay === d ? c.accent : c.surface2,
                borderWidth: 1,
                borderColor: dueDay === d ? c.accent : c.line,
              }}
            >
              <Body style={{ color: dueDay === d ? c.bg : c.inkMuted, fontWeight: '600' }}>{d}</Body>
            </Pressable>
          ))}
        </Row>
      </Card>

      <Card style={{ marginTop: s.md }}>
        <Label>Acesso ao app</Label>
        <Small faint style={{ marginTop: 4, lineHeight: 18 }}>
          O código e o QR saem prontos ao cadastrar. A senha é opcional — serve
          para quem prefere entrar por login.
        </Small>
        <View style={{ marginTop: s.md }}>
          <Input value={password} onChange={setPassword} placeholder="Senha (opcional)" />
        </View>
      </Card>

      {session.role === 'trainer' && (
        <Pressable onPress={() => setAssign((v) => !v)}>
          <Card style={{ marginTop: s.md }}>
            <Row gap={s.md}>
              <Ionicons
                name={assign ? 'checkbox' : 'square-outline'}
                size={20}
                color={assign ? c.accent : c.inkFaint}
              />
              <Body style={{ flex: 1 }}>Atribuir a mim como treinador</Body>
            </Row>
          </Card>
        </Pressable>
      )}

      {error && (
        <Card tone="danger" style={{ marginTop: s.md }}>
          <Body style={{ color: c.danger }}>{error}</Body>
        </Card>
      )}

      <Button
        title="Cadastrar aluno"
        variant="primary"
        disabled={!name.trim()}
        onPress={submit}
        style={{ marginTop: s.lg }}
      />
    </Screen>
  )
}

/**
 * A tela que a recepcionista vira para o aluno.
 *
 * QR grande o suficiente para ler do outro lado do balcão, e o código escrito
 * por extenso embaixo — porque sempre tem alguém com a câmera quebrada.
 */
function AccessCard({
  created,
  onClose,
}: {
  created: { member: Member; invite: Invite }
  onClose: () => void
}) {
  const { member, invite } = created
  const gym = getGym(member.gymId)

  return (
    <Screen>
      <Card tone="ok" style={{ marginTop: s.xl }}>
        <Row gap={s.sm}>
          <Ionicons name="checkmark-circle" size={22} color={c.ok} />
          <Body style={{ fontWeight: '600', flex: 1 }}>{member.name} cadastrado</Body>
        </Row>
      </Card>

      <Card neon style={{ marginTop: s.md, alignItems: 'center' }}>
        {gym && (
          <Row gap={s.sm} style={{ marginBottom: s.lg }}>
            <GymLogo logo={gym.logo} uri={gym.logoUri} size={28} />
            <Body style={{ fontWeight: '600' }}>{gym.name}</Body>
          </Row>
        )}

        {/* Fundo claro atrás do QR: leitor de celular precisa de contraste, e
            QR claro sobre preto falha em boa parte dos aparelhos. */}
        <View style={[{ padding: s.md, borderRadius: r.md, backgroundColor: '#ffffff' }, glow(c.accent, 26, 0.35)]}>
          <QRCode value={qrPayload(invite)} size={188} backgroundColor="#ffffff" color="#000000" />
        </View>

        <Label>Código da matrícula</Label>
        <Body
          style={{
            fontSize: 26,
            fontWeight: '800',
            letterSpacing: 3,
            color: c.accent,
            marginTop: s.xs,
          }}
        >
          {invite.code}
        </Body>

        <Small faint style={{ marginTop: s.lg, textAlign: 'center', lineHeight: 19 }}>
          O aluno abre o FitCore, escolhe “Tenho um código ou QR” e pronto — já
          entra na {gym?.name ?? 'academia'} com a marca e as cores de vocês.
        </Small>
      </Card>

      <Card style={{ marginTop: s.md }}>
        <Label>Ou por login e senha</Label>
        <Row style={{ marginTop: s.md, justifyContent: 'space-between' }}>
          <Small faint>login</Small>
          <Body style={{ fontWeight: '600' }}>{invite.login}</Body>
        </Row>
        <Row style={{ marginTop: s.sm, justifyContent: 'space-between' }}>
          <Small faint>senha</Small>
          <Body style={{ fontWeight: '600' }}>{invite.password}</Body>
        </Row>
      </Card>

      <Card style={{ marginTop: s.md }}>
        <Row gap={s.sm}>
          <Badge tone="info">próximos passos</Badge>
          <Small faint style={{ flex: 1 }}>
            biometria na catraca · aceite do PAR-Q · foto
          </Small>
        </Row>
      </Card>

      <Button
        title="Abrir ficha do aluno"
        variant="primary"
        style={{ marginTop: s.lg }}
        onPress={() => {
          onClose()
          router.push(`/(staff)/aluno/${member.id}`)
        }}
      />
      <Button title="Cadastrar outro" style={{ marginTop: s.sm }} onPress={onClose} />
    </Screen>
  )
}

function normalizeDate(input: string): string {
  const m = input.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return '1990-01-01'
  return `${m[3]}-${m[2]}-${m[1]}`
}
