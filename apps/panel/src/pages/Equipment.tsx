import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowRight, Plus, QrCode, Trash2, Wrench } from 'lucide-react'
import { api } from '@/lib/data'
import { cn } from '@/lib/cn'
import { useToast } from '@/components/Toast'
import { Modal } from '@/components/Modal'
import { QrWithActions } from '@/components/Qr'
import { Badge, Button, Card, Label, Skeleton } from '@/components/ui'
import type { Equipment as EquipmentType } from '@/lib/types'

const STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' }> = {
  available: { label: 'disponível', tone: 'ok' },
  maintenance: { label: 'em manutenção', tone: 'warn' },
  broken: { label: 'quebrada', tone: 'danger' },
  retired: { label: 'desativada', tone: 'neutral' },
}

const STATUSES: EquipmentType['status'][] = ['available', 'maintenance', 'broken', 'retired']

const CATEGORIES = [
  { id: 'machine', label: 'Máquina' },
  { id: 'free_weight', label: 'Peso livre' },
  { id: 'cardio', label: 'Cardio' },
  { id: 'functional', label: 'Funcional' },
]

const MUSCLES = [
  'peitoral',
  'dorsal',
  'quadríceps',
  'posterior',
  'glúteos',
  'ombros',
  'bíceps',
  'tríceps',
  'abdômen',
  'panturrilha',
  'cardio',
]

export function Equipment() {
  const { data: items, isLoading } = useQuery({ queryKey: ['equipment'], queryFn: api.listEquipment })
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<EquipmentType | null>(null)
  const [qrFor, setQrFor] = useState<EquipmentType | null>(null)
  const [reviewing, setReviewing] = useState(false)

  if (isLoading || !items) return <Skeleton className="h-96" />

  const down = items.filter((e) => e.status === 'maintenance' || e.status === 'broken')
  const affected = down.reduce((s, e) => s + e.affectedMembers, 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Equipamentos</h1>
          <p className="mt-0.5 text-sm text-ink-faint">
            {items.length} máquinas · {down.length} fora de operação
          </p>
        </div>
        <Button variant="primary" className="ml-auto" onClick={() => setCreating(true)}>
          <Plus size={15} />
          Nova máquina
        </Button>
      </div>

      {/* O detalhe que mais impressiona em demonstração (§4.5): quando uma
          máquina cai, o sistema já sabe quantos treinos ela derruba e propõe a
          troca — em lote, para o treinador aprovar de uma vez. */}
      {down.length > 0 && (
        <Card className="border-warn/25 bg-warn/5">
          <div className="flex flex-wrap items-center gap-4 p-5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-warn/10 text-warn">
              <Wrench size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {affected} treinos ativos usam máquinas fora de operação
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                O sistema já escolheu substituições do mesmo grupo muscular entre os equipamentos
                disponíveis. O treinador aprova em lote e o aluno vê a troca no app.
              </p>
            </div>
            <Button variant="primary" onClick={() => setReviewing(true)}>
              Revisar substituições
            </Button>
          </div>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((e) => {
          const s = STATUS[e.status]!
          return (
            <Card key={e.id} className={cn('p-4', e.status !== 'available' && 'border-warn/20')}>
              <div className="flex items-start justify-between gap-3">
                <button
                  onClick={() => setEditing(e)}
                  className="min-w-0 text-left transition-colors hover:text-accent"
                  title="Editar máquina"
                >
                  <p className="truncate text-sm font-medium">{e.name}</p>
                  <p className="mt-0.5 text-2xs text-ink-faint">{e.locationTag}</p>
                </button>
                <Badge tone={s.tone}>{s.label}</Badge>
              </div>

              <div className="mt-3 flex flex-wrap gap-1">
                {e.muscleGroups.map((g) => (
                  <span
                    key={g}
                    className="rounded-md bg-surface-2 px-1.5 py-0.5 text-2xs text-ink-muted"
                  >
                    {g}
                  </span>
                ))}
              </div>

              {e.maintenanceNote && (
                <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-ink-muted">
                  {e.maintenanceNote}
                </p>
              )}

              <div className="mt-3 flex items-center justify-between">
                <span className="text-2xs text-ink-faint">
                  {e.affectedMembers > 0 ? `${e.affectedMembers} alunos afetados` : ' '}
                </span>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(e)}>
                    Estado
                  </Button>
                  <button
                    onClick={() => setQrFor(e)}
                    className="text-ink-faint transition-colors hover:text-ink"
                    title="QR code para colar na máquina"
                    aria-label={`QR de ${e.name}`}
                  >
                    <QrCode size={15} />
                  </button>
                </div>
              </div>
            </Card>
          )
        })}
      </div>

      {creating && <CreateDialog onClose={() => setCreating(false)} />}
      {editing && <EditDialog equipment={editing} onClose={() => setEditing(null)} />}
      {qrFor && <QrDialog equipment={qrFor} onClose={() => setQrFor(null)} />}
      {reviewing && <ReplacementsDialog onClose={() => setReviewing(false)} />}
    </div>
  )
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [category, setCategory] = useState('machine')
  const [locationTag, setLocationTag] = useState('')
  const [muscles, setMuscles] = useState<string[]>([])

  const create = useMutation({
    mutationFn: () => api.createEquipment({ name, category, muscleGroups: muscles, locationTag }),
    onSuccess: (eq) => {
      toast('ok', `${eq.name} cadastrada`, 'Já disponível para prescrição de treino.')
      onClose()
    },
  })

  return (
    <Modal
      title="Nova máquina"
      hint="O grupo muscular é o que permite sugerir substituição quando ela quebrar"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            disabled={!name.trim() || muscles.length === 0 || create.isPending}
            onClick={() => create.mutate()}
          >
            Cadastrar
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <Label>Nome</Label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Leg Press 45°"
            className="mt-1.5 h-9 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm outline-none focus:border-line-strong"
          />
        </div>

        <div>
          <Label>Onde fica</Label>
          <input
            value={locationTag}
            onChange={(e) => setLocationTag(e.target.value)}
            placeholder="Sala 2, fila B"
            className="mt-1.5 h-9 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm outline-none focus:border-line-strong"
          />
        </div>

        <div>
          <Label>Categoria</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setCategory(cat.id)}
                className={cn(
                  'rounded-lg border px-3 py-1.5 text-sm transition-colors',
                  category === cat.id
                    ? 'border-accent bg-accent-ghost text-accent'
                    : 'border-line bg-surface-2 text-ink-muted hover:border-line-strong',
                )}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <Label>Grupos musculares</Label>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {MUSCLES.map((g) => (
              <button
                key={g}
                onClick={() =>
                  setMuscles((list) =>
                    list.includes(g) ? list.filter((x) => x !== g) : [...list, g],
                  )
                }
                className={cn(
                  'rounded-md border px-2 py-1 text-2xs transition-colors',
                  muscles.includes(g)
                    ? 'border-accent bg-accent-ghost text-accent'
                    : 'border-line bg-surface-2 text-ink-muted hover:border-line-strong',
                )}
              >
                {g}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  )
}

function EditDialog({ equipment: e, onClose }: { equipment: EquipmentType; onClose: () => void }) {
  const toast = useToast()
  const [status, setStatus] = useState(e.status)
  const [note, setNote] = useState(e.maintenanceNote ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const save = useMutation({
    mutationFn: () => api.setEquipmentStatus(e.id, status, note),
    onSuccess: () => {
      toast('ok', `${e.name} atualizada`, STATUS[status]!.label)
      onClose()
    },
  })

  const remove = useMutation({
    mutationFn: () => api.deleteEquipment(e.id),
    onSuccess: () => {
      toast('ok', `${e.name} removida do inventário`)
      onClose()
    },
  })

  return (
    <Modal
      title={e.name}
      hint={e.locationTag}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={14} />
            Remover
          </Button>
          <span className="flex-1" />
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <Label>Estado</Label>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {STATUSES.map((st) => (
              <button
                key={st}
                onClick={() => setStatus(st)}
                className={cn(
                  'rounded-lg border px-3 py-2 text-sm transition-colors',
                  status === st
                    ? 'border-accent bg-accent-ghost text-accent'
                    : 'border-line bg-surface-2 text-ink-muted hover:border-line-strong',
                )}
              >
                {STATUS[st]!.label}
              </button>
            ))}
          </div>
        </div>

        {status !== 'available' && (
          <div>
            <Label>O que houve</Label>
            <textarea
              value={note}
              onChange={(ev) => setNote(ev.target.value)}
              rows={3}
              placeholder="Cabo de aço com desgaste — peça encomendada"
              className="mt-1.5 w-full resize-none rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm outline-none focus:border-line-strong"
            />
            {/* A nota aparece no app do aluno. Sem ela, quem chega na máquina
                quebrada acha que o sistema não sabe. */}
            <p className="mt-1 text-2xs text-ink-faint">
              Esta observação aparece para o aluno no app e para o treinador na prescrição.
            </p>
          </div>
        )}

        {confirmDelete && (
          <div className="rounded-xl border border-danger/25 bg-danger/5 p-3">
            <p className="text-sm text-danger">Remover {e.name} do inventário?</p>
            <p className="mt-1 text-xs text-ink-muted">
              Se ela só está parada, prefira marcar como “desativada” — remover apaga o histórico
              de uso dela nos treinos.
            </p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={() => setConfirmDelete(false)}>
                Voltar
              </Button>
              <Button size="sm" variant="danger" onClick={() => remove.mutate()}>
                Remover mesmo assim
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

/**
 * QR colado na máquina.
 *
 * O aluno aponta a câmera e o app abre direto no exercício daquele
 * equipamento — sem procurar numa lista de 60 itens com o halter na mão.
 */
function QrDialog({ equipment: e, onClose }: { equipment: EquipmentType; onClose: () => void }) {
  return (
    <Modal title="QR da máquina" hint={`${e.name} · ${e.locationTag}`} onClose={onClose}>
      <div className="flex flex-col items-center gap-4">
        <QrWithActions
          value={`fitcore://equipment?id=${e.id}`}
          filename={`fitcore-maquina-${e.id}`}
          caption={e.name}
        />
        <p className="max-w-sm text-center text-sm leading-relaxed text-ink-muted">
          Imprima e cole na máquina. O aluno aponta a câmera e o app abre direto no exercício
          dela, com a carga da última sessão.
        </p>
      </div>
    </Modal>
  )
}

function ReplacementsDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const pairs = api.suggestReplacements()

  const approve = useMutation({
    mutationFn: () => api.approveReplacements(),
    onSuccess: (count) => {
      toast('ok', `${count} ${count === 1 ? 'substituição aplicada' : 'substituições aplicadas'}`, 'Os alunos já veem a troca no app.')
      onClose()
    },
  })

  const withReplacement = pairs.filter((p) => p.replacement)

  return (
    <Modal
      title="Substituições sugeridas"
      hint="Mesmo grupo muscular, disponível agora"
      wide
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Fechar</Button>
          <Button
            variant="primary"
            disabled={withReplacement.length === 0 || approve.isPending}
            onClick={() => approve.mutate()}
          >
            Aprovar {withReplacement.length} em lote
          </Button>
        </>
      }
    >
      <div className="space-y-2">
        {pairs.map(({ down, replacement }) => (
          <div
            key={down.id}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-2 p-3"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{down.name}</p>
              <p className="text-2xs text-ink-faint">
                {down.affectedMembers} alunos · {down.muscleGroups.join(', ')}
              </p>
            </div>
            <ArrowRight size={15} className="shrink-0 text-ink-faint" />
            <div className="min-w-0 flex-1">
              {replacement ? (
                <>
                  <p className="truncate text-sm text-accent">{replacement.name}</p>
                  <p className="text-2xs text-ink-faint">{replacement.locationTag}</p>
                </>
              ) : (
                // Sem alternativa, o honesto é dizer. Sugerir qualquer máquina
                // "parecida" mandaria o aluno treinar outro músculo sem saber.
                <p className="text-sm text-warn">
                  Nenhuma disponível para esse grupo — o treinador precisa refazer o treino à mão.
                </p>
              )}
            </div>
          </div>
        ))}
        {pairs.length === 0 && (
          <p className="py-6 text-center text-sm text-ink-faint">
            Nenhuma máquina fora de operação.
          </p>
        )}
      </div>
    </Modal>
  )
}
