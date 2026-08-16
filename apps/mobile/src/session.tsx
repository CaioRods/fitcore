import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { getGym, restore as restoreStore, type Session } from './store'
import { applyPalette } from './theme'

/**
 * Sessão do app.
 *
 * Em produção isto vem do Supabase Auth e o papel sai do `membership`, não do
 * usuário — a mesma pessoa pode ser aluna numa unidade e treinadora em outra
 * (§2.1). O seletor da tela inicial faz o papel do login até lá.
 *
 * A sessão é PERSISTIDA. Sem isso, recarregar a página (web) ou o sistema
 * descarregar o app (celular) derruba o aluno para a tela de entrada — e ele
 * teria que achar o código da matrícula de novo. Ninguém guarda esse papel.
 */
const KEY = 'fitcore.session.v1'

const Ctx = createContext<{
  session: Session | null
  /** Enquanto lê o disco não dá para decidir se manda para o login ou não. */
  loading: boolean
  signIn: (s: Session) => void
  signOut: () => void
}>({ session: null, loading: true, signIn: () => {}, signOut: () => {} })

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  // Restaura a sessão e, junto, a marca da academia — o app precisa abrir já
  // com a cor certa, não piscar em lima e depois virar âmbar.
  useEffect(() => {
    let cancelled = false

    // A ordem importa: o estado da loja tem que voltar ANTES da sessão. Se a
    // sessão for restaurada primeiro, `getGym` procura numa base que ainda é a
    // semente, não acha a academia de quem entrou por código, e o aluno cai na
    // tela de entrada sem entender por quê.
    restoreStore()
      .then(() => AsyncStorage.getItem(KEY))
      .then((raw) => {
        if (cancelled || !raw) return
        const restored = JSON.parse(raw) as Session
        const gym = getGym(restored.gymId)
        if (!gym) return // academia sumiu do estado: melhor pedir login de novo
        applyPalette(gym.paletteId)
        setSession(restored)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const value = useMemo(
    () => ({
      session,
      loading,
      signIn: (s: Session) => {
        setSession(s)
        AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => {})
      },
      signOut: () => {
        setSession(null)
        AsyncStorage.removeItem(KEY).catch(() => {})
      },
    }),
    [session, loading],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSession(): Session {
  const { session } = useContext(Ctx)
  if (!session) throw new Error('Tela protegida renderizada sem sessão')
  return session
}

export function useAuth() {
  return useContext(Ctx)
}
