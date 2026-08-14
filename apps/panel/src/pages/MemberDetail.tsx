import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  Ban,
  CalendarClock,
  Check,
  Download,
  EyeOff,
  FileText,
  Info,
  MoreHorizontal,
  Paperclip,
  Phone,
  QrCode,
  Receipt,
  RefreshCw,
  Snowflake,
  TriangleAlert,
} from 'lucide-react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { api, downloadCsv, qrPayload } from '@/lib/data'
import { brl, date, dateLong, daysUntil, time, trendline } from '@/lib/format'
import { cn } from '@/lib/cn'
import { useToast } from '@/components/Toast'
import { Modal } from '@/components/Modal'
import { QrWithActions } from '@/components/Qr'
import { Avatar, Badge, Button, Card, CardHeader, Empty, Label, Skeleton } from '@/components/ui'
import type { HealthSummary, Invoice, Member } from '@/lib/types'

const TABS = [
  'Resumo',
  'Financeiro',
  'Contratos',
  'Acessos',
  'Treino',
  'Saúde',
  'Comunicação',
] as const
type Tab = (typeof TABS)[number]

export function MemberDetail() {
  const { id = '' } = useParams()
  const [tab, setTab] = useState<Tab>('Resumo')
  const { data: member, isLoading } = useQuery({
    queryKey: ['member', id],
    queryFn: () => api.getMember(id),
  })

  if (isLoading) return <Skeleton className="h-96" />
  if (!member) return <Empty>Aluno não encontrado.</Empty>

  return (
    <div className="space-y-4">
      <Link
        to="/alunos"
        className="inline-flex items-center gap-1.5 text-sm text-ink-faint transition-colors hover:text-ink"
      >
        <ArrowLeft size={14} />
        Alunos
      </Link>

      <MemberHeader member={member} />

      <div className="flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors',
              tab === t
                ? 'border-accent text-ink'
                : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="animate-fade-up">
        {tab === 'Resumo' && <SummaryTab member={member} />}
        {tab === 'Financeiro' && <FinanceTab member={member} />}
        {tab === 'Contratos' && <ContractsTab member={member} />}
        {tab === 'Acessos' && <AccessTab member={member} />}
        {tab === 'Treino' && <WorkoutTab member={member} />}
        {tab === 'Saúde' && <HealthTab member={member} />}
        {tab === 'Comunicação' && <CommsTab member={member} />}
      </div>
    </div>
  )
}

// -----------------------------------------------------------------------------
// Cabeçalho fixo: foto, plano, semáforo de pagamento e ação rápida (§4.2)
// -----------------------------------------------------------------------------
function MemberHeader({ member: m }: { member: Member }) {
  const days = daysUntil(m.contractEndDate)
  const tone = m.paymentHealth === 'overdue' ? 'danger' : m.paymentHealth === 'due_soon' ? 'warn' : 'ok'

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start gap-4">
        <Avatar name={m.fullName} size="lg" tone={tone} />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight">{m.fullName}</h1>
            <span className="tnum text-xs text-ink-faint">#{m.memberCode}</span>
            {m.status === 'frozen' && (
              <Badge tone="info">
                <Snowflake size={11} /> congelado
              </Badge>
            )}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
            <span>{m.planName}</span>
            <span className="tnum">{brl(m.planPriceCents)}/mês</span>
            <span className="flex items-center gap-1.5">
              <CalendarClock size={13} />
              {days < 0 ? (
                <span className="text-danger">venceu há {Math.abs(days)} dias</span>
              ) : (
                <span className={days <= 7 ? 'text-warn' : ''}>
                  vence em {days} dias · {date(m.contractEndDate)}
                </span>
              )}
            </span>
            <span className="flex items-center gap-1.5">
              <Phone size={13} />
              {m.phone}
            </span>
          </div>
        </div>

        <MemberActions member={m} />
      </div>
    </Card>
  )
}

/**
 * Ações do cabeçalho.
 *
 * As duas que a recepção usa o dia inteiro ficam expostas; o resto vai para o
 * menu. Cancelar vínculo é a única destrutiva, e por isso pede confirmação
 * escrita — clicar por engano num item de menu não pode encerrar o contrato de
 * alguém.
 */
function MemberActions({ member: m }: { member: Member }) {
  const toast = useToast()
  const [menuOpen, setMenuOpen] = useState(false)
  const [dialog, setDialog] = useState<
    null | 'renew' | 'freeze' | 'charge' | 'cancel' | 'suspend' | 'invite'
  >(null)

  const overdue = m.paymentHealth === 'overdue'

  const reactivate = useMutation({
    mutationFn: () => api.setMemberStatus(m.id, 'active'),
    onSuccess: () => toast('ok', `${m.fullName.split(' ')[0]} reativado`),
  })

  // Fecha o menu ao clicar em qualquer outro lugar. Menu que fica aberto atrás
  // de um diálogo é o tipo de sujeira que faz a tela parecer travada.
  useEffect(() => {
    if (!menuOpen) return
    const close = () => setMenuOpen(false)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [menuOpen])

  return (
    <div className="flex flex-wrap gap-2">
      {overdue ? (
        <Button variant="primary" onClick={() => setDialog('charge')}>
          <Receipt size={15} />
          Gerar cobrança
        </Button>
      ) : (
        <Button variant="primary" onClick={() => setDialog('renew')}>
          <Check size={15} />
          Renovar plano
        </Button>
      )}

      {m.status === 'frozen' ? (
        <Button onClick={() => reactivate.mutate()} disabled={reactivate.isPending}>
          <Snowflake size={15} />
          Descongelar
        </Button>
      ) : (
        <Button onClick={() => setDialog('freeze')} disabled={m.status === 'cancelled'}>
          Congelar
        </Button>
      )}

      <div className="relative">
        <Button
          variant="ghost"
          aria-label="Mais ações"
          aria-expanded={menuOpen}
          onClick={(e) => {
            e.stopPropagation()
            setMenuOpen((v) => !v)
          }}
        >
          <MoreHorizontal size={16} />
        </Button>

        {menuOpen && (
          <div className="absolute right-0 top-10 z-30 w-56 animate-fade-up overflow-hidden rounded-xl border border-line-strong bg-surface-1 py-1 shadow-pop">
            <MenuItem icon={<QrCode size={14} />} onClick={() => setDialog('invite')}>
              Código e QR de acesso
            </MenuItem>
            <MenuItem icon={<Receipt size={14} />} onClick={() => setDialog('charge')}>
              Cobrança avulsa
            </MenuItem>
            {m.status === 'active' && (
              <MenuItem icon={<Ban size={14} />} onClick={() => setDialog('suspend')}>
                Suspender vínculo
              </MenuItem>
            )}
            {m.status !== 'active' && m.status !== 'cancelled' && (
              <MenuItem icon={<Check size={14} />} onClick={() => reactivate.mutate()}>
                Reativar vínculo
              </MenuItem>
            )}
            <div className="my-1 border-t border-line" />
            <MenuItem
              icon={<TriangleAlert size={14} />}
              tone="danger"
              onClick={() => setDialog('cancel')}
              disabled={m.status === 'cancelled'}
            >
              Cancelar matrícula
            </MenuItem>
          </div>
        )}
      </div>

      {dialog === 'renew' && <RenewDialog member={m} onClose={() => setDialog(null)} />}
      {dialog === 'freeze' && <FreezeDialog member={m} onClose={() => setDialog(null)} />}
      {dialog === 'charge' && <ChargeDialog member={m} onClose={() => setDialog(null)} />}
      {dialog === 'invite' && <InviteDialog member={m} onClose={() => setDialog(null)} />}
      {(dialog === 'cancel' || dialog === 'suspend') && (
        <StatusDialog
          member={m}
          status={dialog === 'cancel' ? 'cancelled' : 'suspended'}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}

function MenuItem({
  icon,
  children,
  onClick,
  tone,
  disabled,
}: {
  icon: React.ReactNode
  children: React.ReactNode
  onClick: () => void
  tone?: 'danger'
  disabled?: boolean
}) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors disabled:pointer-events-none disabled:opacity-40',
        tone === 'danger'
          ? 'text-danger hover:bg-danger/10'
          : 'text-ink-muted hover:bg-surface-2 hover:text-ink',
      )}
    >
      <span className="shrink-0">{icon}</span>
      {children}
    </button>
  )
}

const RENEW_OPTIONS = [
  { months: 1, label: '1 mês' },
  { months: 3, label: '3 meses' },
  { months: 6, label: '6 meses' },
  { months: 12, label: '12 meses' },
]

function RenewDialog({ member: m, onClose }: { member: Member; onClose: () => void }) {
  const toast = useToast()
  const [months, setMonths] = useState(1)

  const renew = useMutation({
    mutationFn: () => api.renewContract(m.id, months),
    onSuccess: () => {
      toast('ok', 'Plano renovado', `Fatura de ${brl(m.planPriceCents * months)} gerada.`)
      onClose()
    },
    onError: (e: Error) => toast('danger', 'Não deu para renovar', e.message),
  })

  return (
    <Modal
      title="Renovar plano"
      hint={`${m.fullName} · ${m.planName}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => renew.mutate()} disabled={renew.isPending}>
            Renovar e cobrar {brl(m.planPriceCents * months)}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-4 gap-2">
          {RENEW_OPTIONS.map((o) => (
            <button
              key={o.months}
              onClick={() => setMonths(o.months)}
              className={cn(
                'rounded-xl border px-2 py-2.5 text-sm transition-colors',
                months === o.months
                  ? 'border-accent bg-accent-ghost text-accent'
                  : 'border-line bg-surface-2 text-ink-muted hover:border-line-strong',
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        {/* O aluno não pode perder os dias que ainda tem por renovar cedo. */}
        <p className="text-xs leading-relaxed text-ink-muted">
          O período novo começa no fim do contrato atual ({date(m.contractEndDate)}), não hoje —
          quem renova adiantado não perde os dias que ainda tem.
        </p>
      </div>
    </Modal>
  )
}

const FREEZE_OPTIONS = [15, 30, 60, 90]

function FreezeDialog({ member: m, onClose }: { member: Member; onClose: () => void }) {
  const toast = useToast()
  const [days, setDays] = useState(30)

  const freeze = useMutation({
    mutationFn: () => api.setMemberStatus(m.id, 'frozen', days),
    onSuccess: () => {
      toast('ok', 'Plano congelado', `Contrato estendido em ${days} dias.`)
      onClose()
    },
  })

  return (
    <Modal
      title="Congelar plano"
      hint={m.fullName}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => freeze.mutate()} disabled={freeze.isPending}>
            Congelar por {days} dias
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-4 gap-2">
          {FREEZE_OPTIONS.map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={cn(
                'tnum rounded-xl border px-2 py-2.5 text-sm transition-colors',
                days === d
                  ? 'border-accent bg-accent-ghost text-accent'
                  : 'border-line bg-surface-2 text-ink-muted hover:border-line-strong',
              )}
            >
              {d}d
            </button>
          ))}
        </div>
        {/* Congelar não é parar de cobrar: é empurrar o fim do contrato. */}
        <p className="text-xs leading-relaxed text-ink-muted">
          Durante o congelamento a catraca não libera e não há cobrança. O contrato vai de{' '}
          {date(m.contractEndDate)} para {date(addDays(m.contractEndDate, days))} — quem pausa 30
          dias volta com 30 dias a mais, e não perde o que pagou.
        </p>
      </div>
    </Modal>
  )
}

function StatusDialog({
  member: m,
  status,
  onClose,
}: {
  member: Member
  status: 'cancelled' | 'suspended'
  onClose: () => void
}) {
  const toast = useToast()
  const [typed, setTyped] = useState('')
  const isCancel = status === 'cancelled'

  const apply = useMutation({
    mutationFn: () => api.setMemberStatus(m.id, status),
    onSuccess: () => {
      toast(isCancel ? 'danger' : 'ok', isCancel ? 'Matrícula cancelada' : 'Vínculo suspenso')
      onClose()
    },
  })

  // Cancelar exige digitar o nome. Uma matrícula encerrada por engano custa uma
  // ligação constrangida e um cliente irritado — a fricção aqui é o ponto.
  const confirmed = !isCancel || typed.trim().toLowerCase() === m.fullName.trim().toLowerCase()

  return (
    <Modal
      title={isCancel ? 'Cancelar matrícula' : 'Suspender vínculo'}
      hint={m.fullName}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Voltar</Button>
          <Button
            variant="danger"
            disabled={!confirmed || apply.isPending}
            onClick={() => apply.mutate()}
          >
            {isCancel ? 'Cancelar matrícula' : 'Suspender'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-ink-muted">
          {isCancel
            ? 'A catraca deixa de liberar, as cobranças futuras param e o vínculo sai da lista de ativos. O histórico de treino e o financeiro permanecem — nada é apagado.'
            : 'A catraca deixa de liberar até alguém reativar. As cobranças seguem normalmente.'}
        </p>
        {isCancel && (
          <div>
            <Label>Digite o nome completo para confirmar</Label>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={m.fullName}
              className="mt-1.5 h-9 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm outline-none focus:border-danger"
            />
          </div>
        )}
      </div>
    </Modal>
  )
}

function ChargeDialog({ member: m, onClose }: { member: Member; onClose: () => void }) {
  const toast = useToast()
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')

  const amountCents = Math.round(parseFloat(amount.replace(',', '.') || '0') * 100)

  const create = useMutation({
    mutationFn: () =>
      api.openInvoice(m.id, {
        description: description.trim() || 'Cobrança avulsa',
        amountCents,
        dueDate: new Date().toISOString().slice(0, 10),
      }),
    onSuccess: () => {
      toast('ok', 'Cobrança gerada', `${brl(amountCents)} em aberto.`)
      onClose()
    },
  })

  return (
    <Modal
      title="Cobrança avulsa"
      hint={`${m.fullName} · avaliação física, day-use, produto, taxa`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            disabled={amountCents <= 0 || create.isPending}
            onClick={() => create.mutate()}
          >
            Gerar cobrança
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <Label>Descrição</Label>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Avaliação física"
            className="mt-1.5 h-9 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm outline-none focus:border-line-strong"
          />
        </div>
        <div>
          <Label>Valor (R$)</Label>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
            placeholder="80,00"
            inputMode="decimal"
            className="tnum mt-1.5 h-9 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm outline-none focus:border-line-strong"
          />
        </div>
      </div>
    </Modal>
  )
}

/**
 * Segunda via do acesso ao app.
 *
 * Metade das ligações da recepção é "perdi o papel". Gerar de novo invalida o
 * anterior — código velho circulando é porta aberta para quem não deveria
 * entrar.
 */
function InviteDialog({ member: m, onClose }: { member: Member; onClose: () => void }) {
  const toast = useToast()
  const { data: invite, isLoading } = useQuery({
    queryKey: ['invite', m.id],
    queryFn: () => api.getInvite(m.id),
  })

  const regenerate = useMutation({
    mutationFn: () => api.regenerateInvite(m.id),
    onSuccess: (fresh) => toast('ok', 'Novo código gerado', `${fresh.code} — o anterior deixou de valer.`),
  })

  return (
    <Modal
      title="Acesso ao app"
      hint={m.fullName}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Fechar</Button>
          <Button onClick={() => regenerate.mutate()} disabled={regenerate.isPending}>
            <RefreshCw size={14} />
            Gerar segunda via
          </Button>
        </>
      }
    >
      {isLoading ? (
        <Skeleton className="h-64" />
      ) : invite ? (
        <div className="flex flex-col items-center gap-4">
          <QrWithActions
            value={qrPayload(invite)}
            filename={`fitcore-${invite.code}`}
            caption={invite.code}
          />
          <p className="tnum text-2xl font-bold tracking-[0.2em] text-accent">{invite.code}</p>
          <div className="w-full space-y-1.5 rounded-lg border border-line bg-surface-2 p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-ink-faint">Login</span>
              <code>{invite.login}</code>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-faint">Senha</span>
              <code>{invite.password}</code>
            </div>
          </div>
          {invite.usedAt && (
            <p className="text-xs text-ink-faint">
              Já usado em {date(invite.usedAt)} — o aluno está com o app instalado.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3 text-center">
          <p className="text-sm text-ink-muted">
            Este aluno é da base de demonstração e ainda não tem convite emitido.
          </p>
          <Button variant="primary" onClick={() => regenerate.mutate()}>
            Emitir código de acesso
          </Button>
        </div>
      )}
    </Modal>
  )
}

const SETTLE_METHODS = ['pix', 'dinheiro', 'cartão', 'boleto', 'transferência']

/**
 * Baixa de pagamento.
 *
 * Quem estava vencido volta a passar na catraca no mesmo instante — a pessoa
 * está no balcão, pagou, e não pode ficar parada esperando um job noturno
 * liberar o acesso dela.
 */
function SettleDialog({
  member: m,
  invoice,
  onClose,
}: {
  member: Member
  invoice: Invoice
  onClose: () => void
}) {
  const toast = useToast()
  const [method, setMethod] = useState('pix')

  const settle = useMutation({
    mutationFn: () => api.settleInvoice(invoice.id, m.id, method),
    onSuccess: (result) => {
      if (result === 'already_paid') {
        toast('info', 'Essa fatura já estava paga', 'Nada foi lançado em duplicidade.')
      } else {
        toast('ok', `${brl(invoice.totalCents)} recebido`, 'A catraca já libera este aluno.')
      }
      onClose()
    },
  })

  return (
    <Modal
      title="Dar baixa"
      hint={`${invoice.description} · ${m.fullName}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => settle.mutate()} disabled={settle.isPending}>
            Confirmar {brl(invoice.totalCents)}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="rounded-xl border border-line bg-surface-2 p-3">
          <p className="tnum text-2xl font-semibold text-accent">{brl(invoice.totalCents)}</p>
          <p className="mt-0.5 text-xs text-ink-muted">
            Vencimento {date(invoice.dueDate)}
            {invoice.fineCents + invoice.interestCents > 0 &&
              ` · inclui ${brl(invoice.fineCents + invoice.interestCents)} de multa e juros`}
          </p>
        </div>
        <div>
          <Label>Forma de pagamento</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {SETTLE_METHODS.map((mm) => (
              <button
                key={mm}
                onClick={() => setMethod(mm)}
                className={cn(
                  'rounded-lg border px-3 py-1.5 text-sm transition-colors',
                  method === mm
                    ? 'border-accent bg-accent-ghost text-accent'
                    : 'border-line bg-surface-2 text-ink-muted hover:border-line-strong',
                )}
              >
                {mm}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  )
}

function addDays(isoDay: string, days: number): string {
  const d = new Date(`${isoDay}T12:00:00`)
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

// -----------------------------------------------------------------------------
function SummaryTab({ member: m }: { member: Member }) {
  const { data: health } = useQuery({
    queryKey: ['health', m.id],
    queryFn: () => api.getHealth(m.id),
  })

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title="Dados pessoais" />
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 pb-5 sm:grid-cols-3">
          <Field label="Nascimento" value={dateLong(m.birthDate)} />
          <Field label="Telefone" value={m.phone} />
          <Field label="E-mail" value={m.email} />
          <Field label="Aluno desde" value={dateLong(m.joinedAt)} />
          <Field label="Treinador" value={m.assignedTrainerName ?? 'sem treinador atribuído'} />
          <Field
            label="Último check-in"
            value={
              m.daysSinceLastVisit === 0
                ? 'hoje'
                : m.daysSinceLastVisit === null
                  ? 'nunca apareceu'
                  : `há ${m.daysSinceLastVisit} dias`
            }
          />
          <div className="col-span-2 sm:col-span-3">
            <dt className="text-2xs uppercase tracking-wider text-ink-faint">
              Contato de emergência
            </dt>
            <dd className="mt-1 text-sm">
              {m.emergencyContact ? (
                <>
                  {m.emergencyContact.name} · {m.emergencyContact.phone}{' '}
                  <span className="text-ink-faint">({m.emergencyContact.relation})</span>
                </>
              ) : (
                <span className="flex items-center gap-1.5 text-warn">
                  <TriangleAlert size={13} />
                  não cadastrado — pedir no próximo atendimento
                </span>
              )}
            </dd>
          </div>
        </dl>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader title="Frequência" hint="Últimos 30 dias" />
          <div className="px-5 pb-5">
            <div className="flex items-end gap-2">
              <span className="tnum text-3xl font-semibold">{m.visitsLast30}</span>
              <span className="pb-1 text-sm text-ink-faint">
                treinos · base {m.weeklyBaseline}×/sem
              </span>
            </div>
          </div>
        </Card>

        {health && (health.injuries.length > 0 || health.medicalClearanceRequired) && (
          <Card className="border-warn/25 bg-warn/5">
            <CardHeader title="Atenção do treinador" icon={<TriangleAlert size={14} />} />
            <ul className="space-y-1.5 px-5 pb-5 text-sm">
              {health.medicalClearanceRequired && (
                <li className="text-warn">Liberação médica pendente</li>
              )}
              {health.injuries.map((i) => (
                <li key={i.region}>
                  <span className="text-ink">{i.region}</span>
                  <span className="text-ink-faint"> — {i.restriction}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-2xs uppercase tracking-wider text-ink-faint">{label}</dt>
      <dd className="mt-1 text-sm">{value}</dd>
    </div>
  )
}

// -----------------------------------------------------------------------------
function FinanceTab({ member: m }: { member: Member }) {
  const toast = useToast()
  const [charging, setCharging] = useState(false)
  const [settling, setSettling] = useState<Invoice | null>(null)
  const { data: invoices = [] } = useQuery({
    queryKey: ['invoices', m.id],
    queryFn: () => api.getInvoices(m.id),
  })
  const { data: ledger = [] } = useQuery({
    queryKey: ['ledger', m.id],
    queryFn: () => api.getLedger(m.id),
  })

  const ltv = invoices.filter((i) => i.status === 'paid').reduce((s, i) => s + i.totalCents, 0)

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader
          title="Faturas"
          action={
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="ghost"
                disabled={invoices.length === 0}
                onClick={() => {
                  downloadCsv(
                    `fitcore-faturas-${m.memberCode}.csv`,
                    invoices.map((i) => ({
                      descricao: i.description,
                      vencimento: i.dueDate,
                      valor: (i.totalCents / 100).toFixed(2).replace('.', ','),
                      status: i.status,
                      pago_em: i.paidAt ?? '',
                      forma: i.paymentMethod ?? '',
                    })),
                  )
                  toast('ok', 'Faturas exportadas')
                }}
              >
                <Download size={14} />
                CSV
              </Button>
              <Button size="sm" onClick={() => setCharging(true)}>
                <Receipt size={14} />
                Cobrança avulsa
              </Button>
            </div>
          }
        />
        <table className="w-full">
          <thead>
            <tr className="border-y border-line text-left text-2xs uppercase tracking-wider text-ink-faint">
              <th className="px-5 py-2 font-medium">Descrição</th>
              <th className="px-5 py-2 font-medium">Vencimento</th>
              <th className="px-5 py-2 text-right font-medium">Valor</th>
              <th className="px-5 py-2 font-medium">Status</th>
              <th className="px-5 py-2" />
            </tr>
          </thead>
          <tbody>
            {invoices.map((i) => (
              <tr key={i.id} className="border-b border-line/50 last:border-0">
                <td className="px-5 py-2.5 text-sm">
                  {i.description}
                  {(i.fineCents > 0 || i.interestCents > 0) && (
                    <span className="tnum ml-2 text-2xs text-danger">
                      + {brl(i.fineCents + i.interestCents)} multa e juros
                    </span>
                  )}
                  {i.discountCents > 0 && (
                    <span className="tnum ml-2 text-2xs text-ok">
                      − {brl(i.discountCents)} desconto
                    </span>
                  )}
                </td>
                <td className="tnum px-5 py-2.5 text-sm text-ink-muted">{date(i.dueDate)}</td>
                <td className="tnum px-5 py-2.5 text-right text-sm">{brl(i.totalCents)}</td>
                <td className="px-5 py-2.5">
                  {i.status === 'paid' && <Badge tone="ok">pago {i.paymentMethod}</Badge>}
                  {i.status === 'open' && <Badge tone="warn">em aberto</Badge>}
                  {i.status === 'overdue' && <Badge tone="danger">vencido</Badge>}
                </td>
                <td className="px-5 py-2.5 text-right">
                  {i.status !== 'paid' && (
                    <Button size="sm" onClick={() => setSettling(i)}>
                      Dar baixa
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {invoices.length === 0 && <Empty>Sem faturas registradas.</Empty>}
      </Card>

      {charging && <ChargeDialog member={m} onClose={() => setCharging(false)} />}
      {settling && (
        <SettleDialog member={m} invoice={settling} onClose={() => setSettling(null)} />
      )}

      <div className="space-y-4">
        <Card>
          <CardHeader title="Valor acumulado" hint="Total já pago por este aluno" />
          <p className="tnum px-5 pb-5 text-2xl font-semibold">{brl(ltv)}</p>
        </Card>

        <Card>
          <CardHeader
            title="Livro-razão"
            hint="Imutável — responde 'esse aluno pagou' em segundos"
          />
          <div className="border-t border-line">
            {ledger.map((e) => (
              <div key={e.id} className="border-b border-line/50 px-5 py-2.5 last:border-0">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs uppercase tracking-wider text-ink-faint">
                    {e.entryType}
                  </span>
                  <span
                    className={cn(
                      'tnum text-sm',
                      e.amountCents < 0 ? 'text-danger' : 'text-ok',
                    )}
                  >
                    {e.amountCents < 0 ? '−' : '+'}
                    {brl(Math.abs(e.amountCents))}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-ink-muted">{e.reason}</p>
                <p className="text-2xs text-ink-faint">
                  {date(e.occurredAt)} · {e.actorName}
                </p>
              </div>
            ))}
            {ledger.length === 0 && <Empty>Sem lançamentos.</Empty>}
          </div>
        </Card>
      </div>
    </div>
  )
}

// -----------------------------------------------------------------------------
function ContractsTab({ member: m }: { member: Member }) {
  return (
    <Card>
      <CardHeader title="Histórico de contratos" />
      <div className="border-t border-line px-5 py-4">
        <div className="flex items-start gap-4">
          <span className="mt-1 grid h-8 w-8 place-items-center rounded-lg bg-accent-ghost text-accent">
            <FileText size={15} />
          </span>
          <div className="flex-1">
            <p className="text-sm font-medium">{m.planName}</p>
            <p className="tnum mt-0.5 text-xs text-ink-faint">
              {brl(m.planPriceCents)} · preço congelado na venda · vence {date(m.contractEndDate)}
            </p>
            <div className="mt-2 flex gap-2">
              <Badge tone="ok">ativo</Badge>
              <Badge tone="neutral">sem fidelidade</Badge>
            </div>
          </div>
          <Button size="sm" variant="ghost" onClick={() => printContract(m)}>
            <FileText size={14} />
            PDF assinado
          </Button>
        </div>
      </div>
    </Card>
  )
}

/**
 * Contrato para impressão.
 *
 * Abre a janela de impressão do navegador, que em qualquer sistema oferece
 * "Salvar como PDF". Gerar PDF por biblioteca aqui seria trocar uma dependência
 * pesada por um resultado pior de tipografia — e ninguém imprime contrato sem
 * conferir na tela antes.
 */
function printContract(m: Member) {
  const w = window.open('', '_blank', 'width=800,height=900')
  if (!w) return
  const esc = (s: string) => s.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]!)
  w.document.write(`
    <html><head><title>Contrato — ${esc(m.fullName)}</title>
    <style>
      body { font-family: ui-serif, Georgia, serif; max-width: 700px; margin: 0 auto;
             padding: 56px 40px; color: #111; line-height: 1.65; font-size: 14px; }
      h1 { font-size: 19px; letter-spacing: -0.2px; }
      table { width: 100%; border-collapse: collapse; margin: 22px 0; font-size: 13px; }
      td { padding: 7px 0; border-bottom: 1px solid #e4e4e4; }
      td:first-child { color: #666; width: 42%; }
      .sig { margin-top: 64px; display: flex; gap: 40px; }
      .sig div { flex: 1; border-top: 1px solid #111; padding-top: 7px;
                 font-size: 11px; color: #555; text-align: center; }
      small { color: #666; font-size: 11px; }
    </style></head>
    <body onload="window.print()">
      <h1>Contrato de prestação de serviços — Volt Vila Madalena</h1>
      <table>
        <tr><td>Aluno</td><td>${esc(m.fullName)}</td></tr>
        <tr><td>Matrícula</td><td>#${esc(m.memberCode)}</td></tr>
        <tr><td>Telefone</td><td>${esc(m.phone)}</td></tr>
        <tr><td>Plano</td><td>${esc(m.planName)}</td></tr>
        <tr><td>Mensalidade</td><td>${brl(m.planPriceCents)}</td></tr>
        <tr><td>Início</td><td>${date(m.joinedAt)}</td></tr>
        <tr><td>Vigência até</td><td>${date(m.contractEndDate)}</td></tr>
        <tr><td>Fidelidade</td><td>Não há</td></tr>
      </table>
      <p>O valor da mensalidade fica congelado durante toda a vigência deste contrato.
      O cancelamento pode ser solicitado a qualquer momento, sem multa, com efeito ao fim
      do período já pago.</p>
      <p>O aluno declara ter respondido à triagem PAR-Q+ e se compromete a informar
      qualquer alteração no seu estado de saúde.</p>
      <div class="sig"><div>${esc(m.fullName)}</div><div>Volt Vila Madalena</div></div>
      <p style="margin-top:40px"><small>Documento gerado pelo FitCore em
      ${new Date().toLocaleString('pt-BR')}.</small></p>
    </body></html>
  `)
  w.document.close()
}

// -----------------------------------------------------------------------------
const RESULT_LABEL: Record<string, { label: string; tone: 'ok' | 'danger' | 'warn' }> = {
  granted: { label: 'liberado', tone: 'ok' },
  denied_overdue: { label: 'negado — inadimplente', tone: 'danger' },
  denied_expired: { label: 'negado — plano vencido', tone: 'danger' },
  denied_no_credential: { label: 'negado — sem credencial', tone: 'danger' },
  denied_outside_hours: { label: 'negado — fora do horário', tone: 'danger' },
  denied_suspended: { label: 'negado — suspenso', tone: 'danger' },
  manual_override: { label: 'liberação manual', tone: 'warn' },
  tailgating_suspected: { label: 'suspeita de carona', tone: 'warn' },
}

function AccessTab({ member: m }: { member: Member }) {
  const toast = useToast()
  const { data: events = [] } = useQuery({
    queryKey: ['access', m.id],
    queryFn: () => api.getAccessEvents(m.id),
  })

  function exportEvents() {
    downloadCsv(
      `fitcore-acessos-${m.memberCode}.csv`,
      events.map((e) => ({
        data_hora: e.occurredAt,
        dispositivo: e.deviceName,
        sentido: e.direction,
        resultado: e.result,
        // A marca de decisão offline é o que separa auditoria de teatro: sem
        // ela ninguém sabe se a nuvem estava fora quando a porta abriu.
        decidido_offline: e.decidedOffline ? 'sim' : 'não',
      })),
    )
    toast('ok', 'Acessos exportados', `${events.length} eventos.`)
  }

  return (
    <Card>
      <CardHeader
        title="Linha do tempo de acessos"
        hint="Inclui as tentativas negadas e o motivo — é registro de auditoria"
        action={
          <Button size="sm" variant="ghost" onClick={exportEvents} disabled={events.length === 0}>
            <Download size={14} />
            Exportar CSV
          </Button>
        }
      />
      <div className="border-t border-line">
        {events.map((e) => {
          const r = RESULT_LABEL[e.result] ?? { label: e.result, tone: 'warn' as const }
          return (
            <div key={e.id} className="flex items-center gap-4 border-b border-line/50 px-5 py-3 last:border-0">
              <span className="tnum w-28 shrink-0 text-xs text-ink-faint">
                {date(e.occurredAt)} {time(e.occurredAt)}
              </span>
              <Badge tone={r.tone}>{r.label}</Badge>
              <span className="text-sm text-ink-muted">
                {e.direction === 'in' ? 'entrada' : e.direction === 'out' ? 'saída' : '—'} ·{' '}
                {e.deviceName}
              </span>
              {/* Decidido offline importa: significa que a nuvem estava fora e o
                  agente decidiu sozinho. Sem essa marca, a auditoria mente. */}
              {e.decidedOffline && (
                <Badge tone="info" className="ml-auto">
                  decidido offline
                </Badge>
              )}
            </div>
          )
        })}
        {events.length === 0 && <Empty>Sem eventos no período.</Empty>}
      </div>
    </Card>
  )
}

// -----------------------------------------------------------------------------
function WorkoutTab({ member: m }: { member: Member }) {
  const { data: a } = useQuery({
    queryKey: ['adherence', m.id],
    queryFn: () => api.getAdherence(m.id),
  })

  if (!a) {
    return (
      <Card>
        <Empty>Nenhum programa de treino ativo. Atribuir um treinador?</Empty>
      </Card>
    )
  }

  const pct = Math.round((a.doneLast4Weeks / a.expectedLast4Weeks) * 100)

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader title={a.programName} hint={`${a.goal} · ${a.splitType}`} />
        <div className="px-5 pb-5">
          <div className="flex items-end gap-3">
            <span className="tnum text-3xl font-semibold">{pct}%</span>
            <span className="pb-1 text-sm text-ink-faint">
              de aderência · {a.doneLast4Weeks} de {a.expectedLast4Weeks} treinos em 4 semanas
            </span>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3">
            <div
              className={cn(
                'h-full rounded-full',
                pct >= 80 ? 'bg-accent' : pct >= 50 ? 'bg-warn' : 'bg-danger',
              )}
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </div>

          {/* O dado que quase nenhum app coleta e que o treinador mais usa. */}
          {a.mostSkipped && (
            <div className="mt-4 flex items-start gap-3 rounded-xl border border-line bg-surface-2 p-3">
              <Info size={15} className="mt-0.5 shrink-0 text-info" />
              <p className="text-sm text-ink-muted">
                Pula <span className="text-ink">{a.mostSkipped.exercise}</span> com frequência —{' '}
                {a.mostSkipped.times}× no período, motivo mais comum{' '}
                <span className="text-ink">“{a.mostSkipped.reason}”</span>.
                {a.mostSkipped.reason === 'dor'
                  ? ' Vale conversar antes de insistir na prescrição.'
                  : ' Considere substituir por um equipamento menos disputado.'}
              </p>
            </div>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Evolução de carga" hint="O indicador que mais motiva" />
        <div className="space-y-3 px-5 pb-5">
          {a.loadProgress.map((l) => {
            const gain = Math.round(((l.to - l.from) / l.from) * 100)
            return (
              <div key={l.exercise}>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-ink-muted">{l.exercise}</span>
                  <span className="tnum">
                    {l.from} → <span className="text-ink">{l.to} kg</span>
                    <span className={cn('ml-2 text-2xs', gain > 0 ? 'text-accent' : 'text-ink-faint')}>
                      {gain > 0 ? `+${gain}%` : 'estável'}
                    </span>
                  </span>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className="h-full rounded-full bg-accent/70"
                    style={{ width: `${Math.min(100, Math.max(6, gain * 3))}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}

// -----------------------------------------------------------------------------
// SAÚDE — §7 do briefing. A seção em que o tom não é detalhe estético.
// -----------------------------------------------------------------------------
function HealthTab({ member: m }: { member: Member }) {
  const { data: h } = useQuery({ queryKey: ['health', m.id], queryFn: () => api.getHealth(m.id) })

  if (!h) {
    return (
      <Card>
        <Empty>Sem triagem de saúde registrada. Aplicar o PAR-Q no próximo atendimento.</Empty>
      </Card>
    )
  }

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <BodyChart health={h} memberName={m.fullName} />
      </div>
      <div className="space-y-4">
        <ParqCard health={h} />
        <Guardrails health={h} />
      </div>
    </div>
  )
}

function BodyChart({ health: h, memberName }: { health: HealthSummary; memberName: string }) {
  if (h.isMinor) {
    // Menor de 18: sem composição corporal, sem metas de peso, sem foto de
    // progresso (§7.3). O banco também recusa — a UI não tenta.
    return (
      <Card>
        <CardHeader title="Composição corporal" />
        <div className="flex items-start gap-3 px-5 pb-5">
          <Ban size={16} className="mt-0.5 shrink-0 text-ink-faint" />
          <p className="text-sm text-ink-muted">
            {memberName.split(' ')[0]} é menor de 18 anos. O sistema não registra composição
            corporal, metas de peso nem fotos de progresso — acompanhamento aqui é por desempenho
            e constância.
          </p>
        </div>
      </Card>
    )
  }

  if (h.points.length === 0) {
    return (
      <Card>
        <Empty>Nenhuma medição registrada ainda.</Empty>
      </Card>
    )
  }

  const weights = h.points.map((p) => p.weightKg)
  const trend = trendline(weights)
  const chart = h.points.map((p, i) => ({
    date: date(p.date).slice(0, 5),
    peso: p.weightKg,
    tendência: trend[i],
  }))

  const first = trend[0] ?? 0
  const last = trend[trend.length - 1] ?? 0
  const deltaPct = first > 0 ? ((last - first) / first) * 100 : 0

  return (
    <Card>
      <CardHeader
        title="Evolução"
        hint="A linha grossa é a tendência; os pontos claros são as pesagens"
        action={
          h.hideBodyNumbers ? (
            <Badge tone="info">
              <EyeOff size={11} /> números ocultos
            </Badge>
          ) : undefined
        }
      />

      <div className="px-5 pb-5">
        {/* Modo "ocultar números" (§7.3): para quem tem histórico de transtorno
            alimentar, a diferença entre usar e não usar o app. Custa pouco. */}
        {h.hideBodyNumbers ? (
          <p className="mb-3 text-sm text-ink-muted">
            Esta aluna pediu para não ver números absolutos. Mostramos apenas a direção da
            tendência — respeite isso também na conversa presencial.
          </p>
        ) : (
          <div className="mb-3 flex items-end gap-4">
            <div>
              <p className="text-2xs uppercase tracking-wider text-ink-faint">Peso atual</p>
              <p className="tnum text-2xl font-semibold">
                {weights[weights.length - 1]} <span className="text-sm text-ink-faint">kg</span>
              </p>
            </div>
            <div className="pb-1">
              <p className="text-2xs uppercase tracking-wider text-ink-faint">
                Tendência 6 meses
              </p>
              <p className="tnum text-sm text-ink-muted">
                {deltaPct >= 0 ? '+' : ''}
                {deltaPct.toFixed(1)}%
              </p>
            </div>
          </div>
        )}

        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chart} margin={{ top: 4, right: 4, bottom: 0, left: -8 }}>
              <defs>
                <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#c7f94a" stopOpacity={0.18} />
                  <stop offset="100%" stopColor="#c7f94a" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#242932" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fill: '#5f6775', fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                interval={4}
              />
              <YAxis
                // Domínio arredondado: 63,9994 kg no eixo é ruído, não precisão.
                domain={[
                  (min: number) => Math.floor(min - 1),
                  (max: number) => Math.ceil(max + 1),
                ]}
                allowDecimals={false}
                tick={h.hideBodyNumbers ? false : { fill: '#5f6775', fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              {!h.hideBodyNumbers && (
                <Tooltip
                  contentStyle={{
                    background: '#161920',
                    border: '1px solid #333a47',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                  labelStyle={{ color: '#98a0ae' }}
                />
              )}
              {/* A pesagem crua fica de fundo, discreta; a tendência é o que
                  o olho segue. Inverter isso é o erro que gera ansiedade. */}
              <Area
                type="monotone"
                dataKey="peso"
                stroke="#4a5261"
                strokeWidth={1}
                strokeDasharray="3 3"
                fill="url(#g)"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="tendência"
                stroke="#c7f94a"
                strokeWidth={2.5}
                dot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </Card>
  )
}

function ParqCard({ health: h }: { health: HealthSummary }) {
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [attached, setAttached] = useState<string | null>(h.medicalClearanceUrl)
  const expired = h.parqExpiresAt ? daysUntil(h.parqExpiresAt) < 0 : true
  const tone = h.parqRiskLevel === 'high' ? 'danger' : h.parqRiskLevel === 'moderate' ? 'warn' : 'ok'

  return (
    <Card>
      <CardHeader title="Triagem PAR-Q+" />
      <div className="space-y-3 px-5 pb-5">
        <div className="flex items-center gap-2">
          <Badge tone={tone}>risco {h.parqRiskLevel === 'low' ? 'baixo' : h.parqRiskLevel === 'moderate' ? 'moderado' : 'alto'}</Badge>
          {expired && <Badge tone="warn">revalidar</Badge>}
        </div>

        {h.medicalClearanceRequired && (
          <div className="rounded-xl border border-warn/25 bg-warn/5 p-3">
            <p className="text-sm text-warn">Liberação médica exigida</p>
            <p className="mt-1 text-xs text-ink-muted">
              Treino de alta intensidade fica bloqueado até o atestado ser anexado. Treino leve e
              acompanhado segue liberado.
            </p>
            {attached ? (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-ok">
                <Check size={13} />
                {attached} anexado
              </p>
            ) : (
              <Button size="sm" className="mt-2" onClick={() => fileRef.current?.click()}>
                <Paperclip size={14} />
                Anexar liberação
              </Button>
            )}
            {/* Documento de saúde não vira anexo público: o nome fica registrado
                aqui e o arquivo segue para o armazenamento restrito quando o
                Supabase entrar. */}
            <input
              ref={fileRef}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (!file) return
                setAttached(file.name)
                toast('ok', 'Liberação anexada', `${file.name} — treino intenso desbloqueado.`)
              }}
            />
          </div>
        )}

        {h.conditions.length > 0 && (
          <div>
            <p className="text-2xs uppercase tracking-wider text-ink-faint">Condições</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {h.conditions.map((c) => (
                <Badge key={c} tone="neutral">{c}</Badge>
              ))}
            </div>
          </div>
        )}

        {h.injuries.length > 0 && (
          <div>
            <p className="text-2xs uppercase tracking-wider text-ink-faint">Lesões e restrições</p>
            <ul className="mt-1.5 space-y-1 text-sm">
              {h.injuries.map((i) => (
                <li key={i.region}>
                  {i.region} <span className="text-ink-faint">— {i.restriction}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  )
}

/**
 * O bloco de IMC.
 *
 * Aqui mora a diferença entre motivar e afastar (§7.2). Sem vermelho alarmista,
 * sem nomear doença, sem "seu peso ideal é X". Faixa de referência, o limite da
 * medida dito em voz alta, e um próximo passo pequeno e alcançável.
 */
function Guardrails({ health: h }: { health: HealthSummary }) {
  if (h.isMinor || h.bmi === null || h.hideBodyNumbers) return null

  const high = h.bmi >= 30
  const target5 = h.points.length > 0 ? (h.points[h.points.length - 1]!.weightKg * 0.05).toFixed(0) : null
  const target10 = h.points.length > 0 ? (h.points[h.points.length - 1]!.weightKg * 0.1).toFixed(0) : null

  return (
    <Card>
      <CardHeader title="Onde está hoje" />
      <div className="space-y-3 px-5 pb-5 text-sm">
        <p className="tnum text-ink-muted">
          Altura {(h.heightCm / 100).toFixed(2)}m · IMC{' '}
          <span className="text-ink">{h.bmi.toFixed(1)}</span>
        </p>

        <p className="leading-relaxed text-ink-muted">
          {high ? (
            <>
              O IMC está acima da faixa de referência da OMS (18,5–24,9). O IMC é uma medida
              simples e tem limitações — não distingue massa muscular de gordura. Nessa faixa vale
              uma conversa com médico antes de intensificar, não para impedir o treino, e sim para
              montar um plano seguro.
            </>
          ) : (
            <>
              O IMC está dentro da faixa de referência da OMS (18,5–24,9). É uma medida
              populacional e tem limitações; onde houver bioimpedância, prefira a composição
              corporal para acompanhar.
            </>
          )}
        </p>

        {high && target5 && (
          <div className="rounded-xl border border-line bg-surface-2 p-3">
            <p className="text-2xs uppercase tracking-wider text-ink-faint">Próximo passo</p>
            <p className="mt-1 text-ink">3 treinos por semana durante 4 semanas.</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Perder 5–10% do peso já traz benefício comprovado em pressão, glicemia e
              articulações — no caso, {target5} a {target10} kg. Sem pressa: o que sustenta o
              resultado é a constância, não a velocidade.
            </p>
          </div>
        )}
      </div>
    </Card>
  )
}

// -----------------------------------------------------------------------------
function CommsTab({ member: m }: { member: Member }) {
  return (
    <Card>
      <CardHeader title="Histórico de contato" hint="WhatsApp, push, e-mail e recados do balcão" />
      <div className="border-t border-line">
        <div className="border-b border-line/50 px-5 py-3">
          <div className="flex items-center gap-2">
            <Badge tone="ok">WhatsApp</Badge>
            <span className="text-2xs text-ink-faint">há 3 dias · automação D-5</span>
          </div>
          <p className="mt-1.5 text-sm text-ink-muted">
            “Oi {m.fullName.split(' ')[0]}! Seu plano vence em 5 dias. Quer renovar pelo app?”
          </p>
        </div>
        <div className="px-5 py-3">
          <div className="flex items-center gap-2">
            <Badge tone="neutral">recepção</Badge>
            <span className="text-2xs text-ink-faint">há 12 dias · Rita</span>
          </div>
          <p className="mt-1.5 text-sm text-ink-muted">
            Comentou que vai viajar em outubro e perguntou sobre congelamento.
          </p>
        </div>
      </div>
    </Card>
  )
}
