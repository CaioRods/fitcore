/**
 * Ponte com a nuvem local (apps/cloud).
 *
 * O aluno é cadastrado no balcão, num programa que roda em outra porta e com
 * outro armazenamento. Sem esta ponte o código que a recepcionista entregou na
 * mão dele simplesmente não existe para o aplicativo, e o login falha dizendo
 * "código não encontrado" — como se a pessoa tivesse digitado errado.
 *
 * Tudo aqui degrada em silêncio: sem nuvem no ar, o app continua funcionando
 * com a base local. A academia não pode parar porque um processo auxiliar caiu.
 */
import type { Gym, Invite, Member } from './store'

const BASE = process.env.EXPO_PUBLIC_CLOUD_URL ?? 'http://localhost:5174'

/** Curto de propósito: o aluno está no balcão esperando, não numa fila de rede. */
const TIMEOUT_MS = 2500

export interface RemoteInvite {
  invite: Invite
  member: Member
  gym: Gym | null
}

async function call<T>(path: string, init?: RequestInit): Promise<T | null> {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    const res = await fetch(`${BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    })
    clearTimeout(timer)
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    // Nuvem fora, DNS, CORS, timeout: todos significam a mesma coisa para quem
    // está na tela — seguir pelo caminho local.
    return null
  }
}

/** Procura um convite emitido em qualquer um dos dois aplicativos. */
export async function resolveInvite(rawCode: string): Promise<RemoteInvite | null> {
  const data = await call<{ found: boolean; invite: Invite; member: Member; gym: Gym | null }>(
    `/invites/resolve?code=${encodeURIComponent(rawCode)}`,
  )
  if (!data?.found || !data.member) return null
  return { invite: data.invite, member: data.member, gym: data.gym ?? null }
}

export async function resolveCredentials(
  login: string,
  password: string,
): Promise<RemoteInvite | null> {
  const data = await call<{ found: boolean; invite: Invite; member: Member; gym: Gym | null }>(
    '/invites/login',
    { method: 'POST', body: JSON.stringify({ login, password }) },
  )
  if (!data?.found || !data.member) return null
  return { invite: data.invite, member: data.member, gym: data.gym ?? null }
}

/** Avisa que o convite foi usado — o balcão passa a ver quem já instalou. */
export async function claimInvite(code: string): Promise<void> {
  await call('/invites/claim', { method: 'POST', body: JSON.stringify({ code }) })
}

/**
 * Publica um convite emitido aqui no app do staff.
 *
 * O caminho inverso do login: quem cadastra pelo celular do treinador precisa
 * que aquele código valha no painel do balcão também.
 */
export async function publishInvite(invite: Invite, member: Member, gym: Gym): Promise<void> {
  await call('/gyms', { method: 'POST', body: JSON.stringify(gym) })
  await call('/invites', {
    method: 'POST',
    body: JSON.stringify({ ...invite, membershipId: invite.memberId, member }),
  })
}
