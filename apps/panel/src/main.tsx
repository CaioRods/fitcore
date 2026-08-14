import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Shell } from '@/components/Shell'
import { ToastProvider } from '@/components/Toast'
import { Dashboard } from '@/pages/Dashboard'
import { Members } from '@/pages/Members'
import { MemberDetail } from '@/pages/MemberDetail'
import { NewMember } from '@/pages/NewMember'
import { Finance } from '@/pages/Finance'
import { Equipment } from '@/pages/Equipment'
import { Access } from '@/pages/Access'
import { Turnstile } from '@/pages/Turnstile'
import { Settings } from '@/pages/Settings'
import { restore, subscribe } from '@/lib/data'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: false },
  },
})

// Estado salvo da sessão anterior antes do primeiro render: quem cadastrou um
// aluno e recarregou a página espera encontrá-lo lá.
restore()

/**
 * Uma mutação em qualquer lugar reflete em toda a tela.
 *
 * Invalidar tudo é grosseiro, e de propósito: as consultas do painel são
 * locais e baratas, enquanto errar a lista de chaves a invalidar produz o pior
 * dos defeitos — a tela que mostra um número velho e parece certa. Quando o
 * Supabase entrar, isto vira invalidação por chave, com o custo de rede
 * justificando o cuidado.
 */
subscribe(() => queryClient.invalidateQueries())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <Shell>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/alunos" element={<Members />} />
              <Route path="/alunos/novo" element={<NewMember />} />
              <Route path="/alunos/:id" element={<MemberDetail />} />
              <Route path="/financeiro" element={<Finance />} />
              <Route path="/equipamentos" element={<Equipment />} />
              <Route path="/acessos" element={<Access />} />
              <Route path="/catraca" element={<Turnstile />} />
              <Route path="/configuracoes" element={<Settings />} />
            </Routes>
          </Shell>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)
