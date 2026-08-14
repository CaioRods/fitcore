import { useState } from 'react'
import { Pressable, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useSession } from '../../src/session'
import { getMember, useVersion, visibleInvoices } from '../../src/store'
import { brl, date, daysUntil } from '../../src/format'
import { Badge, Body, Button, Card, H1, Label, Row, Screen, Small } from '../../src/ui'
import { c, r, s } from '../../src/theme'

export default function Financeiro() {
  useVersion()
  const session = useSession()
  const member = getMember(session.membershipId)!
  const invoices = visibleInvoices(session, session.membershipId)
  const open = invoices.find((i) => i.status !== 'paid')
  const paid = invoices.filter((i) => i.status === 'paid')

  return (
    <Screen>
      <H1 style={{ paddingTop: s.lg, paddingBottom: s.md }}>Pagamento</H1>

      <Card style={{ marginBottom: s.md }}>
        <Label>Seu plano</Label>
        <Body style={{ marginTop: s.sm, fontSize: 20, fontWeight: '700' }}>{member.planName}</Body>
        <Row gap={s.lg} style={{ marginTop: s.md }}>
          <View>
            <Small faint>Valor</Small>
            <Body style={{ fontWeight: '600' }}>{brl(member.planPriceCents)}</Body>
          </View>
          <View>
            <Small faint>Vencimento</Small>
            <Body style={{ fontWeight: '600' }}>todo dia {member.dueDay}</Body>
          </View>
          <View>
            <Small faint>Válido até</Small>
            <Body style={{ fontWeight: '600' }}>{date(member.contractEndDate)}</Body>
          </View>
        </Row>
      </Card>

      {open && <OpenInvoice invoice={open} />}

      <Label>Histórico</Label>
      <View style={{ gap: s.sm, marginTop: s.sm }}>
        {paid.map((i) => (
          <Card key={i.id} style={{ paddingVertical: s.md }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Body>{i.description}</Body>
                <Small faint style={{ marginTop: 2 }}>
                  pago · venceu {date(i.dueDate)}
                </Small>
              </View>
              <Row gap={s.sm}>
                <Body style={{ fontWeight: '600' }}>{brl(i.totalCents)}</Body>
                <Ionicons name="download-outline" size={18} color={c.inkFaint} />
              </Row>
            </Row>
          </Card>
        ))}
        {paid.length === 0 && <Small faint>Nenhum pagamento registrado ainda.</Small>}
      </View>
    </Screen>
  )
}

function OpenInvoice({
  invoice,
}: {
  invoice: { description: string; totalCents: number; dueDate: string; pixCode: string | null }
}) {
  const [copied, setCopied] = useState(false)
  const days = daysUntil(invoice.dueDate)
  const late = days < 0

  return (
    <Card tone={late ? 'danger' : 'warn'} style={{ marginBottom: s.lg }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Label>Em aberto</Label>
        <Badge tone={late ? 'danger' : 'warn'}>
          {late ? `${Math.abs(days)} dias em atraso` : `vence em ${days} dias`}
        </Badge>
      </Row>

      <Body style={{ marginTop: s.sm }}>{invoice.description}</Body>
      <Body style={{ fontSize: 30, fontWeight: '700', marginTop: s.xs }}>
        {brl(invoice.totalCents)}
      </Body>

      {/* PIX copia-e-cola na tela, não escondido atrás de dois toques (§5.4).
          É o que o aluno abre o app para fazer. */}
      {invoice.pixCode && (
        <>
          <Pressable
            onPress={() => setCopied(true)}
            style={{
              marginTop: s.lg,
              padding: s.md,
              borderRadius: r.md,
              backgroundColor: c.surface2,
              borderWidth: 1,
              borderColor: c.line,
            }}
          >
            <Row style={{ justifyContent: 'space-between' }}>
              <Small faint>PIX copia e cola</Small>
              <Ionicons
                name={copied ? 'checkmark-circle' : 'copy-outline'}
                size={16}
                color={copied ? c.ok : c.inkFaint}
              />
            </Row>
            <Small style={{ marginTop: 6 }} numberOfLines={2}>
              {invoice.pixCode}
            </Small>
          </Pressable>

          <Button
            title={copied ? 'Código copiado' : 'Copiar código PIX'}
            variant="primary"
            onPress={() => setCopied(true)}
            style={{ marginTop: s.md }}
          />
          <Small faint style={{ marginTop: s.sm, textAlign: 'center' }}>
            A liberação na catraca é automática assim que o pagamento cai.
          </Small>
        </>
      )}
    </Card>
  )
}
