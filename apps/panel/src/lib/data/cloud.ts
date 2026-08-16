/**
 * Publicação do convite na nuvem local (apps/cloud).
 *
 * O aluno é cadastrado aqui, no balcão, mas quem usa o código é o aplicativo
 * dele — outro processo, outra porta, outro armazenamento. Sem publicar, o
 * código sai impresso no papel e não abre nada.
 *
 * Falhar aqui não pode derrubar o cadastro: o aluno já está matriculado, já tem
 * fatura e já pode passar na catraca. A publicação é o que faz o aplicativo
 * dele funcionar, não o que faz a matrícula existir.
 */
import type { Invite, Member } from '../types'

const BASE = import.meta.env.VITE_CLOUD_URL ?? 'http://localhost:5174'
const TIMEOUT_MS = 2500

async function post(path: string, body: unknown): Promise<boolean> {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    const res = await fetch(`${BASE}${path}`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    clearTimeout(timer)
    return res.ok
  } catch {
    return false
  }
}

/**
 * Traduz o aluno do painel para o formato que o aplicativo entende.
 *
 * Os dois modelos divergiram por bons motivos — o painel precisa de semáforo de
 * pagamento, o app precisa de bio e foto. A tradução mora aqui, num lugar só,
 * em vez de os dois lados fingirem falar a mesma língua.
 */
function toAppMember(m: Member, gymId: string) {
  return {
    id: m.id,
    gymId,
    name: m.fullName,
    code: m.memberCode,
    role: 'member' as const,
    phone: m.phone,
    birthDate: m.birthDate,
    joinedAt: m.joinedAt,
    planName: m.planName,
    planPriceCents: m.planPriceCents,
    dueDay: Number(m.contractEndDate.slice(8, 10)) || 10,
    contractEndDate: m.contractEndDate,
    status: m.status === 'suspended' ? ('frozen' as const) : (m.status as 'active' | 'frozen' | 'cancelled'),
    assignedTrainerId: null,
    heightCm: null,
    hideBodyNumbers: false,
    conditions: [],
    injuries: [],
    medicalClearanceRequired: false,
    visitsLast30: m.visitsLast30,
    weeklyBaseline: m.weeklyBaseline,
    daysSinceLastVisit: m.daysSinceLastVisit,
    streakWeeks: 0,
    avatarUri: m.avatarUrl,
    bio: '',
    trainingSince: null,
    // Entra no ranking por padrão, e desliga no perfil se não quiser. O §8.2
    // pede consentimento; quem cadastra no balcão não tem como dar esse
    // consentimento pelo aluno, então o app pergunta na primeira abertura.
    rankingOptIn: true,
  }
}

export async function publishInvite(
  invite: Invite,
  member: Member,
  unit: { id: string; name: string; capacityMax: number },
): Promise<boolean> {
  await post('/gyms', {
    id: unit.id,
    name: unit.name,
    logo: '⚡',
    logoUri: null,
    paletteId: 'lime',
    capacityMax: unit.capacityMax,
    createdAt: new Date().toISOString().slice(0, 10),
  })

  return post('/invites', {
    ...invite,
    gymId: unit.id,
    memberId: invite.membershipId,
    member: toAppMember(member, unit.id),
  })
}
