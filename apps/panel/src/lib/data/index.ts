/**
 * Fronteira de dados do painel.
 *
 * Tudo que a UI consome passa por aqui. Hoje o adaptador é `mock`; quando o
 * Supabase subir, troca-se a implementação deste arquivo por chamadas ao
 * client — nenhum componente muda. É o mesmo motivo pelo qual o agente da
 * catraca esconde o fabricante atrás de um driver (§2.3 do briefing): o que
 * varia fica isolado num lugar só.
 */
import * as store from './store'
import type {
  AccessEvent,
  DashboardSnapshot,
  Device,
  Equipment,
  HealthSummary,
  Invite,
  Invoice,
  LedgerEntry,
  Member,
  MembershipStatus,
  WorkoutAdherence,
} from '../types'

const mockDb = store.db

/** Latência de rede fingida — a UI precisa ser projetada com estado de carga. */
const delay = (ms = 180) => new Promise((r) => setTimeout(r, ms))

export const api = {
  async getDashboard(): Promise<DashboardSnapshot> {
    await delay()
    return mockDb.snapshot
  },

  async listMembers(): Promise<Member[]> {
    await delay()
    return mockDb.members
  },

  async getMember(id: string): Promise<Member | undefined> {
    await delay(120)
    return mockDb.members.find((m) => m.id === id)
  },

  async getInvoices(membershipId: string): Promise<Invoice[]> {
    await delay(120)
    return mockDb.invoices[membershipId] ?? []
  },

  async getLedger(membershipId: string): Promise<LedgerEntry[]> {
    await delay(120)
    return mockDb.ledger[membershipId] ?? []
  },

  async getAccessEvents(membershipId: string): Promise<AccessEvent[]> {
    await delay(120)
    return mockDb.access[membershipId] ?? []
  },

  async getAdherence(membershipId: string): Promise<WorkoutAdherence | undefined> {
    await delay(120)
    return mockDb.adherence[membershipId]
  },

  async getHealth(membershipId: string): Promise<HealthSummary | undefined> {
    await delay(120)
    return mockDb.health[membershipId]
  },

  async listDevices(): Promise<Device[]> {
    await delay(100)
    return mockDb.devices
  },

  async listEquipment(): Promise<Equipment[]> {
    await delay(140)
    return mockDb.equipment
  },

  async getInvite(membershipId: string): Promise<Invite | undefined> {
    await delay(80)
    return store.inviteFor(membershipId)
  },

  async listInvoicesAll(): Promise<Invoice[]> {
    await delay(140)
    return Object.values(mockDb.invoices).flat()
  },

  // ---------------------------------------------------------------------------
  // Escrita
  //
  // Toda mutação avisa os assinantes (ver `store.subscribe`), e o `main.tsx`
  // traduz isso em invalidação do cache. É por isso que cadastrar um aluno
  // atualiza a lista, o dashboard e os alertas de uma vez, sem cada tela
  // precisar lembrar de recarregar o que mudou.
  // ---------------------------------------------------------------------------
  lookupCpf: store.lookupCpf,

  async createMember(input: store.NewMemberInput) {
    await delay(220)
    return store.createMember(input)
  },

  async updateMember(id: string, patch: Partial<Member>) {
    await delay(140)
    store.updateMember(id, patch)
  },

  async setMemberStatus(id: string, status: MembershipStatus, freezeDays = 0) {
    await delay(160)
    store.setMemberStatus(id, status, freezeDays)
  },

  async renewContract(id: string, months: number) {
    await delay(200)
    return store.renewContract(id, months)
  },

  async regenerateInvite(membershipId: string) {
    await delay(160)
    return store.regenerateInvite(membershipId)
  },

  async openInvoice(membershipId: string, input: { description: string; amountCents: number; dueDate: string }) {
    await delay(180)
    return store.openInvoice(membershipId, input)
  },

  async settleInvoice(invoiceId: string, membershipId: string, method: string) {
    await delay(200)
    return store.settleInvoice(invoiceId, membershipId, method)
  },

  async adjustInvoice(invoiceId: string, membershipId: string, discountCents: number, reason: string) {
    await delay(180)
    store.adjustInvoice(invoiceId, membershipId, discountCents, reason)
  },

  async createEquipment(input: { name: string; category: string; muscleGroups: string[]; locationTag: string }) {
    await delay(180)
    return store.createEquipment(input)
  },

  async setEquipmentStatus(id: string, status: Equipment['status'], note?: string) {
    await delay(150)
    store.setEquipmentStatus(id, status, note)
  },

  async deleteEquipment(id: string) {
    await delay(150)
    store.deleteEquipment(id)
  },

  async approveReplacements() {
    await delay(240)
    return store.approveReplacements()
  },

  suggestReplacements: store.suggestReplacements,

  async manualRelease(membershipId: string, deviceName: string) {
    await delay(120)
    return store.manualRelease(membershipId, deviceName)
  },

  async checkOut(membershipId: string) {
    await delay(120)
    store.checkOut(membershipId)
  },
}

export { qrPayload, downloadCsv, subscribe, restore, resetToSeed } from './store'
export type { NewMemberInput } from './store'
