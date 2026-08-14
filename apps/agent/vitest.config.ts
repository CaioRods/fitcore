import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // O agente roda em Node, nunca em navegador. `pool: forks` executa os
    // testes num processo Node real, onde `node:sqlite` existe — o pool padrão
    // usa workers que o Vite tenta transformar, e aí ele some.
    environment: 'node',
    pool: 'forks',
    server: { deps: { external: [/^node:/] } },
  },
})
