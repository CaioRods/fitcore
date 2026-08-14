import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Building2, Cpu, Database, Palette, RotateCcw, Download } from 'lucide-react'
import { api, downloadCsv, resetToSeed } from '@/lib/data'
import { isDesktop } from '@/lib/desktop'
import { useToast } from '@/components/Toast'
import { Modal } from '@/components/Modal'
import { Badge, Button, Card, CardHeader, Dot, Label } from '@/components/ui'

/**
 * Configurações da unidade.
 *
 * O botão de "Configurações" existia na barra lateral sem destino desde o
 * primeiro dia. Aqui ele passa a levar a algum lugar — e o lugar mostra
 * exatamente as coisas que a academia precisa conferir quando algo não
 * funciona: qual unidade, quais dispositivos, onde o dado mora.
 */
export function Settings() {
  const toast = useToast()
  const [confirmReset, setConfirmReset] = useState(false)
  const { data: dash } = useQuery({ queryKey: ['dashboard'], queryFn: api.getDashboard })
  const { data: devices } = useQuery({ queryKey: ['devices'], queryFn: api.listDevices })
  const { data: members } = useQuery({ queryKey: ['members'], queryFn: api.listMembers })

  function exportEverything() {
    if (!members?.length) return
    downloadCsv(
      `fitcore-alunos-${new Date().toISOString().slice(0, 10)}.csv`,
      members.map((m) => ({
        codigo: m.memberCode,
        nome: m.fullName,
        telefone: m.phone,
        email: m.email,
        nascimento: m.birthDate,
        matricula: m.joinedAt,
        situacao: m.status,
        plano: m.planName,
        // Reais com vírgula: o destino é o Excel em português.
        mensalidade: (m.planPriceCents / 100).toFixed(2).replace('.', ','),
        contrato_ate: m.contractEndDate,
        pagamento: m.paymentHealth,
        treinador: m.assignedTrainerName ?? '',
        visitas_30d: m.visitsLast30,
      })),
    )
    toast('ok', 'Base exportada', `${members.length} alunos em CSV.`)
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Configurações</h1>
        <p className="mt-0.5 text-sm text-ink-faint">Unidade, equipamento de acesso e dados.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Unidade" icon={<Building2 size={14} />} />
          <div className="space-y-3 px-5 pb-5">
            <Line label="Nome" value={dash?.unit.name ?? '—'} />
            <Line label="Capacidade máxima" value={`${dash?.unit.capacityMax ?? 0} pessoas`} />
            <Line label="Fuso horário" value={dash?.unit.timezone ?? '—'} />
            <Line label="Alunos ativos" value={String(members?.length ?? 0)} />
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Identidade visual"
            hint="Definida pelo dono na criação da academia"
            icon={<Palette size={14} />}
          />
          <div className="space-y-3 px-5 pb-5">
            <p className="text-sm leading-relaxed text-ink-muted">
              O nome, o logo e a combinação de cores escolhidos aqui são os mesmos que o app do
              aluno veste ao entrar pelo código. É o que separa uma academia da outra na tela de
              quem treina nas duas.
            </p>
            <div className="flex items-center gap-2">
              <span className="h-7 w-7 rounded-lg bg-accent" />
              <span className="h-7 w-7 rounded-lg bg-surface-0 ring-1 ring-line-strong" />
              <span className="ml-2 text-xs text-ink-faint">verde e preto fosco (atual)</span>
            </div>
            <p className="text-xs text-ink-faint">
              A troca de paleta é feita no app do dono, em “criar/editar academia”.
            </p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Dispositivos de acesso" icon={<Cpu size={14} />} />
          <div className="space-y-2 px-5 pb-5">
            {devices?.map((d) => (
              <div
                key={d.id}
                className="flex items-center gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2"
              >
                <Dot tone={d.status === 'online' ? 'ok' : 'danger'} live={d.status === 'online'} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{d.name}</p>
                  <p className="text-2xs text-ink-faint">{d.vendor}</p>
                </div>
                <Badge tone={d.status === 'online' ? 'ok' : 'danger'}>{d.status}</Badge>
              </div>
            ))}
            <p className="pt-1 text-xs leading-relaxed text-ink-muted">
              {isDesktop()
                ? 'Este computador é quem fala com a catraca. Fechar a janela mantém o agente na bandeja; encerrar pelo menu derruba o acesso.'
                : 'Você está no navegador. O vínculo com a catraca só existe no programa instalado no PC da academia.'}
            </p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Dados" icon={<Database size={14} />} />
          <div className="space-y-3 px-5 pb-5">
            <p className="text-sm leading-relaxed text-ink-muted">
              Esta instalação roda com dados de demonstração guardados neste navegador. Exporte
              antes de restaurar — restaurar apaga tudo que foi cadastrado aqui.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={exportEverything} disabled={!members?.length}>
                <Download size={15} />
                Exportar base em CSV
              </Button>
              <Button variant="danger" onClick={() => setConfirmReset(true)}>
                <RotateCcw size={15} />
                Restaurar demonstração
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {confirmReset && (
        <Modal
          title="Restaurar dados de demonstração"
          hint="Não dá para desfazer"
          onClose={() => setConfirmReset(false)}
          footer={
            <>
              <Button onClick={() => setConfirmReset(false)}>Cancelar</Button>
              <Button variant="danger" onClick={resetToSeed}>
                Apagar e restaurar
              </Button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-ink-muted">
            Todos os alunos cadastrados, baixas de pagamento, máquinas e liberações manuais feitas
            nesta sessão serão apagados, e a academia volta ao estado de fábrica.
          </p>
        </Modal>
      )}
    </div>
  )
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <Label>{label}</Label>
      <span className="truncate text-sm">{value}</span>
    </div>
  )
}
