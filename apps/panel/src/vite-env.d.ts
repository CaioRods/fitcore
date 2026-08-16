/// <reference types="vite/client" />

/**
 * Variáveis de ambiente do painel.
 *
 * Declaradas para que trocar a URL da nuvem seja um erro de compilação quando
 * o nome estiver errado, e não uma requisição silenciosa para `undefined`.
 */
interface ImportMetaEnv {
  /** Onde vive a nuvem local. Em produção, a URL do projeto Supabase. */
  readonly VITE_CLOUD_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
