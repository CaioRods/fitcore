import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import {
  ArrowLeft,
  Camera,
  Check,
  Copy,
  CreditCard,
  Fingerprint,
  KeyRound,
  Loader2,
  QrCode,
  Search,
  UserPlus,
  X,
} from 'lucide-react'
import {
  cents,
  contractEndDate,
  formatBRL,
  nextDueDate,
  proRataAmount,
  type BillingPeriod,
} from '@fitcore/core'
import { api, qrPayload } from '@/lib/data'
import { cn } from '@/lib/cn'
import { useToast } from '@/components/Toast'
import { QrWithActions } from '@/components/Qr'
import { Badge, Button, Card, CardHeader, Label } from '@/components/ui'
import type { Invite, Member } from '@/lib/types'

/**
 * Cadastro de aluno — o fluxo de 90 segundos (§4.3).
 *
 * Passo único, sem assistente longo. A recepcionista atende com fila na frente:
 * cada tela a mais é um aluno esperando, e um motivo a mais para ela voltar
 * para a planilha.
 *
 * Os valores são calculados por `@fitcore/core` — a mesma função que o job
 * noturno usa para gerar a fatura. Se a tela mostrasse uma conta própria, o
 * aluno veria um valor no balcão e outro no boleto, e ninguém saberia qual está
 * certo.
 */

const PLANS: { name: string; priceCents: number; period: BillingPeriod }[] = [
  { name: 'Mensal Full', priceCents: 15900, period: 'monthly' },
  { name: 'Mensal Manhã', priceCents: 11900, period: 'monthly' },
  { name: 'Trimestral', priceCents: 41900, period: 'quarterly' },
  { name: 'Semestral', priceCents: 79900, period: 'semiannual' },
  { name: 'Anual', priceCents: 149000, period: 'annual' },
]

const DUE_DAYS = [5, 10, 15, 20, 25]

const METHODS = [
  { id: 'pix', label: 'PIX', hint: 'QR na hora' },
  { id: 'boleto', label: 'Boleto', hint: 'vence no dia' },
  { id: 'recurring_card', label: 'Cartão recorrente', hint: 'cobra sozinho' },
  { id: 'cash', label: 'Dinheiro', hint: 'baixa manual' },
] as const

export function NewMember() {
  const navigate = useNavigate()
  const toast = useToast()
  const nameRef = useRef<HTMLInputElement>(null)

  const [cpf, setCpf] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [birth, setBirth] = useState('')
  const [plan, setPlan] = useState(PLANS[0]!)
  const [dueDay, setDueDay] = useState(10)
  const [method, setMethod] = useState<(typeof METHODS)[number]['id']>('pix')
  const [password, setPassword] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [existing, setExisting] = useState<{ name: string; unit: string } | null>(null)
  const [done, setDone] = useState<{ member: Member; invite: Invite } | null>(null)

  useEffect(() => nameRef.current?.focus(), [])

  /**
   * Prévia ao vivo do que o aluno vai pagar.
   *
   * Calculada pelo núcleo, não aqui: proporcional pelos dias reais do mês, data
   * final que é o último dia de vigência (não o primeiro sem acesso), e o
   * vencimento respeitando mês curto.
   */
  const preview = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10)
    const firstDue = nextDueDate(today, dueDay)
    const proRata = proRataAmount(cents(plan.priceCents), today, firstDue)
    return {
      firstDue,
      proRata,
      isProRata: proRata !== plan.priceCents && proRata > 0,
      endDate: contractEndDate(today, plan.period),
    }
  }, [plan, dueDay])

  /**
   * Consulta de CPF.
   *
   * A pessoa é global na plataforma (§2.1): quem já treina em outra unidade da
   * rede não é cadastrado de novo — o vínculo novo aproveita o histórico de
   * treino e a triagem de saúde que já existem.
   */
  function lookupCpf() {
    const found = api.lookupCpf(cpf)
    if (!found) {
      setExisting(null)
      if (cpf.replace(/\D/g, '').length !== 11) {
        toast('info', 'CPF incompleto', 'Precisa dos 11 dígitos para consultar a rede.')
      } else {
        toast('info', 'Ninguém encontrado com esse CPF', 'Segue como cadastro novo.')
      }
      return
    }
    setExisting({ name: found.name, unit: found.unit })
    setName(found.name)
    setPhone(found.phone)
    setBirth(found.birthDate.split('-').reverse().join('/'))
  }

  const create = useMutation({
    mutationFn: () =>
      api.createMember({
        fullName: name,
        cpf,
        phone,
        email,
        birthDate: toIsoDate(birth),
        planName: plan.name,
        planPriceCents: plan.priceCents,
        dueDay,
        paymentMethod: method,
        firstChargeCents: preview.proRata,
        firstDueDate: preview.firstDue,
        contractEndDate: preview.endDate,
        avatarUrl: photo,
        password,
      }),
    onSuccess: (result) => {
      setDone(result)
      toast('ok', `${result.member.fullName} cadastrado`, `Código ${result.invite.code} gerado.`)
    },
    onError: (e: Error) => toast('danger', 'Não deu para cadastrar', e.message),
  })

  if (done) {
    return (
      <Success
        member={done.member}
        invite={done.invite}
        onOpenMember={() => navigate(`/alunos/${done.member.id}`)}
        onAnother={() => {
          // Zera os campos em vez de recarregar a página: recarregar perderia o
          // cache e devolveria a recepcionista para uma tela em branco piscando.
          setDone(null)
          setCpf('')
          setName('')
          setPhone('')
          setEmail('')
          setBirth('')
          setPassword('')
          setPhoto(null)
          setExisting(null)
          create.reset()
          nameRef.current?.focus()
        }}
      />
    )
  }

  return (
    <div className="space-y-4">
      <button
        onClick={() => navigate('/alunos')}
        className="inline-flex items-center gap-1.5 text-sm text-ink-faint transition-colors hover:text-ink"
      >
        <ArrowLeft size={14} />
        Alunos
      </button>

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Novo aluno</h1>
          <p className="mt-0.5 text-sm text-ink-faint">
            Tudo numa tela. <kbd className="rounded border border-line-strong bg-surface-3 px-1 font-mono text-2xs">Enter</kbd>{' '}
            avança, <kbd className="rounded border border-line-strong bg-surface-3 px-1 font-mono text-2xs">Tab</kbd> percorre.
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader
              title="Quem é"
              hint="O CPF encontra quem já treina em outra unidade da rede"
            />
            <div className="space-y-3 px-5 pb-5">
              <div className="flex gap-2">
                <Field
                  label="CPF"
                  value={cpf}
                  onChange={setCpf}
                  onEnter={lookupCpf}
                  placeholder="000.000.000-00"
                  className="flex-1"
                />
                <Button className="mt-auto" onClick={lookupCpf}>
                  <Search size={15} />
                  Consultar
                </Button>
              </div>

              {/* Reaproveitar o cadastro não é economia de digitação: é o que
                  preserva histórico de treino e triagem de saúde de quem migra
                  de unidade. */}
              {existing && (
                <div className="flex items-start gap-3 rounded-xl border border-info/25 bg-info/5 p-3">
                  <Check size={16} className="mt-0.5 shrink-0 text-info" />
                  <p className="text-sm text-ink-muted">
                    <span className="text-ink">{existing.name}</span> já treina na{' '}
                    {existing.unit}. O vínculo novo mantém o histórico de treino e a triagem
                    PAR-Q dela — nada é recadastrado.
                  </p>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nome completo" value={name} onChange={setName} inputRef={nameRef} />
                <Field label="Telefone" value={phone} onChange={setPhone} placeholder="(11) 90000-0000" />
                <Field label="Nascimento" value={birth} onChange={setBirth} placeholder="dd/mm/aaaa" />
                <Field label="E-mail" value={email} onChange={setEmail} placeholder="nome@email.com" />
              </div>

              <div className="flex items-center gap-3">
                {photo ? (
                  <>
                    <img
                      src={photo}
                      alt="Foto do aluno"
                      className="h-16 w-16 rounded-xl border border-line-strong object-cover"
                    />
                    <Button size="sm" onClick={() => setPhoto(null)}>
                      <X size={14} />
                      Remover foto
                    </Button>
                  </>
                ) : (
                  <Button onClick={() => setCameraOpen(true)}>
                    <Camera size={15} />
                    Foto pela webcam
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Plano" />
            <div className="space-y-3 px-5 pb-5">
              <div className="grid gap-2 sm:grid-cols-2">
                {PLANS.map((p) => (
                  <button
                    key={p.name}
                    onClick={() => setPlan(p)}
                    className={cn(
                      'flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors',
                      plan.name === p.name
                        ? 'border-accent bg-accent-ghost'
                        : 'border-line bg-surface-2 hover:border-line-strong',
                    )}
                  >
                    <span className={cn('text-sm', plan.name === p.name && 'text-accent')}>
                      {p.name}
                    </span>
                    <span className="tnum text-sm font-medium">{formatBRL(cents(p.priceCents))}</span>
                  </button>
                ))}
              </div>

              <div>
                <Label>Dia do vencimento</Label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DUE_DAYS.map((d) => (
                    <button
                      key={d}
                      onClick={() => setDueDay(d)}
                      className={cn(
                        'tnum h-9 w-11 rounded-lg border text-sm transition-colors',
                        dueDay === d
                          ? 'border-accent bg-accent text-surface-0'
                          : 'border-line bg-surface-2 text-ink-muted hover:border-line-strong',
                      )}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Como vai pagar" />
            <div className="grid gap-2 px-5 pb-5 sm:grid-cols-4">
              {METHODS.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMethod(m.id)}
                  className={cn(
                    'rounded-xl border px-3 py-2.5 text-left transition-colors',
                    method === m.id
                      ? 'border-accent bg-accent-ghost'
                      : 'border-line bg-surface-2 hover:border-line-strong',
                  )}
                >
                  <p className={cn('text-sm', method === m.id && 'text-accent')}>{m.label}</p>
                  <p className="mt-0.5 text-2xs text-ink-faint">{m.hint}</p>
                </button>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Acesso ao app"
              hint="A senha é opcional — sem ela o aluno entra pelo QR ou pelo código"
            />
            <div className="px-5 pb-5">
              <Field
                label="Senha (opcional)"
                value={password}
                onChange={setPassword}
                placeholder="deixe em branco para gerar uma"
                className="max-w-xs"
              />
            </div>
          </Card>
        </div>

        {/* A prévia fica fixa à direita: a recepcionista precisa dizer o valor
            em voz alta enquanto digita, sem rolar a tela para conferir. */}
        <div className="space-y-4">
          <Card className="sticky top-4">
            <CardHeader title="O que ele vai pagar" hint="Calculado ao vivo" />
            <div className="space-y-4 px-5 pb-5">
              <div>
                <Label>Primeira cobrança</Label>
                <p className="tnum mt-1 text-3xl font-semibold text-accent">
                  {formatBRL(preview.proRata)}
                </p>
                {preview.isProRata && (
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    Proporcional aos dias até o vencimento. O mês cheio de{' '}
                    {formatBRL(cents(plan.priceCents))} começa na cobrança seguinte.
                  </p>
                )}
              </div>

              <div className="space-y-2 border-t border-line pt-4">
                <Row label="Vence em" value={formatDate(preview.firstDue)} />
                <Row label="Depois, todo dia" value={String(dueDay)} />
                <Row label="Mensalidade" value={formatBRL(cents(plan.priceCents))} />
                <Row label="Contrato até" value={formatDate(preview.endDate)} />
              </div>

              <Button
                variant="primary"
                className="w-full"
                disabled={!name.trim() || create.isPending}
                onClick={() => create.mutate()}
              >
                {create.isPending ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <UserPlus size={15} />
                )}
                {create.isPending ? 'Cadastrando…' : 'Cadastrar'}
              </Button>

              <div className="space-y-1.5 border-t border-line pt-3">
                <p className="text-2xs uppercase tracking-wider text-ink-faint">Depois do cadastro</p>
                <Step icon={<Fingerprint size={13} />} text="Biometria na catraca" />
                <Step icon={<QrCode size={13} />} text="Código de acesso ao app" />
                <Step icon={<CreditCard size={13} />} text="Aceite do contrato e PAR-Q" />
              </div>
            </div>
          </Card>
        </div>
      </div>

      {cameraOpen && (
        <WebcamCapture
          onCapture={(dataUrl) => {
            setPhoto(dataUrl)
            setCameraOpen(false)
            toast('ok', 'Foto capturada')
          }}
          onClose={() => setCameraOpen(false)}
          onError={(msg) => {
            setCameraOpen(false)
            toast('danger', 'Câmera indisponível', msg)
          }}
        />
      )}
    </div>
  )
}

/**
 * Captura pela webcam.
 *
 * A foto vale para a recepção reconhecer quem chega no balcão — não é
 * biometria. O template biométrico é outra coisa, fica na catraca, e exige
 * consentimento separado (§ LGPD). Imagem crua de rosto nunca sai daqui como
 * credencial.
 */
function WebcamCapture({
  onCapture,
  onClose,
  onError,
}: {
  onCapture: (dataUrl: string) => void
  onClose: () => void
  onError: (message: string) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false

    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 } })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          setReady(true)
        }
      })
      .catch((e: Error) =>
        onError(
          e.name === 'NotAllowedError'
            ? 'O navegador bloqueou a câmera. Libere nas permissões do site.'
            : 'Nenhuma câmera encontrada neste computador.',
        ),
      )

    // Desligar a câmera ao fechar não é detalhe: a luz acesa depois que a tela
    // sumiu é o tipo de coisa que faz a academia desinstalar o sistema.
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [onError])

  function shoot() {
    const video = videoRef.current
    if (!video) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')?.drawImage(video, 0, 0)
    onCapture(canvas.toDataURL('image/jpeg', 0.85))
  }

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-lg animate-fade-up overflow-hidden rounded-2xl border border-line-strong bg-surface-1 shadow-pop"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-sm font-medium">Foto do aluno</h2>
          <button onClick={onClose} aria-label="Fechar" className="text-ink-faint hover:text-ink">
            <X size={16} />
          </button>
        </div>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="aspect-[4/3] w-full bg-surface-0 object-cover"
        />
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!ready} onClick={shoot}>
            <Camera size={15} />
            Capturar
          </Button>
        </div>
      </div>
    </div>
  )
}

function Success({
  member,
  invite,
  onOpenMember,
  onAnother,
}: {
  member: Member
  invite: Invite
  onOpenMember: () => void
  onAnother: () => void
}) {
  const toast = useToast()

  function copy(text: string, what: string) {
    navigator.clipboard
      ?.writeText(text)
      .then(() => toast('ok', `${what} copiado`))
      .catch(() => toast('danger', 'O navegador bloqueou a área de transferência'))
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 pt-8">
      <Card className="border-ok/25 bg-ok/5">
        <div className="flex items-center gap-3 p-5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ok/10 text-ok">
            <Check size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">{member.fullName} cadastrado</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              Matrícula #{member.memberCode} · {member.planName}
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex flex-col items-center gap-4 p-6">
          <Label>Código de acesso ao app</Label>
          <QrWithActions
            value={qrPayload(invite)}
            filename={`fitcore-${invite.code}`}
            caption={invite.code}
          />
          {/* Grande e espaçado: este número é ditado em voz alta por telefone
              quando o aluno perde o papel. */}
          <button
            onClick={() => copy(invite.code, 'Código')}
            className="tnum group flex items-center gap-2 text-3xl font-bold tracking-[0.2em] text-accent"
            title="Copiar código"
          >
            {invite.code}
            <Copy size={16} className="text-ink-faint opacity-0 transition-opacity group-hover:opacity-100" />
          </button>
          <p className="max-w-sm text-center text-sm leading-relaxed text-ink-muted">
            O aluno abre o FitCore, escolhe “Tenho um código ou QR” e já entra na sua academia,
            com a sua marca.
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Login e senha"
          hint="Caminho alternativo, para quem não usa a câmera"
          icon={<KeyRound size={14} />}
        />
        <div className="space-y-2 px-5 pb-5">
          <Credential label="Login" value={invite.login} onCopy={() => copy(invite.login, 'Login')} />
          <Credential
            label="Senha"
            value={invite.password}
            onCopy={() => copy(invite.password, 'Senha')}
          />
          <p className="pt-1 text-xs leading-relaxed text-ink-muted">
            Anote ou mande agora: a senha não volta a aparecer nesta tela. Se perder, gere uma
            segunda via na ficha do aluno.
          </p>
        </div>
      </Card>

      <div className="flex gap-2">
        <Button variant="primary" className="flex-1" onClick={onOpenMember}>
          Ver ficha do aluno
        </Button>
        <Button className="flex-1" onClick={onAnother}>
          Cadastrar outro
        </Button>
      </div>
    </div>
  )
}

function Credential({
  label,
  value,
  onCopy,
}: {
  label: string
  value: string
  onCopy: () => void
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2">
      <span className="text-xs text-ink-faint">{label}</span>
      <span className="flex items-center gap-2">
        <code className="text-sm text-ink">{value}</code>
        <button onClick={onCopy} title={`Copiar ${label.toLowerCase()}`} className="text-ink-faint hover:text-ink">
          <Copy size={13} />
        </button>
      </span>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between">
      <span className="text-sm text-ink-muted">{label}</span>
      <span className="tnum text-sm">{value}</span>
    </div>
  )
}

function Step({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-2 text-xs text-ink-muted">
      <span className="text-ink-faint">{icon}</span>
      {text}
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  className,
  inputRef,
  onEnter,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
  inputRef?: React.Ref<HTMLInputElement>
  onEnter?: () => void
}) {
  return (
    <div className={className}>
      <Label>{label}</Label>
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && onEnter?.()}
        placeholder={placeholder}
        className="mt-1.5 h-9 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm outline-none transition-colors placeholder:text-ink-faint focus:border-line-strong"
      />
    </div>
  )
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** `dd/mm/aaaa` do balcão para o `aaaa-mm-dd` do banco. */
function toIsoDate(br: string): string {
  const m = br.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!m) return '1990-01-01'
  return `${m[3]}-${m[2]}-${m[1]}`
}

export { Badge }
