/**
 * Nuvem falsa para exercitar o agente ponta a ponta.
 *
 * Responde ao delta com um aluno autorizado e registra os eventos recebidos,
 * para conferir que a fila realmente sobe.
 */
import { createServer } from 'node:http'

const received = []
let pulls = 0

const server = createServer((req, res) => {
  let body = ''
  req.on('data', (chunk) => (body += chunk))
  req.on('end', () => {
    res.setHeader('content-type', 'application/json')

    if (req.url === '/agent-sync') {
      pulls++
      // Só manda o aluno na primeira rodada; depois o delta é vazio, que é o
      // comportamento normal de quem já está sincronizado.
      res.end(
        JSON.stringify({
          changed:
            pulls === 1
              ? [
                  {
                    membershipId: 'm-1',
                    externalRef: 'cartao-123',
                    name: 'Beatriz Almeida',
                    status: 'active',
                    validUntil: '2030-12-31',
                    hasActiveCredential: true,
                    blockAfterDaysOverdue: 7,
                    daysOverdue: 0,
                    allowedDays: [],
                    allowedWindows: [],
                    updatedAt: new Date().toISOString(),
                  },
                ]
              : [],
          removed: [],
          cursor: new Date().toISOString(),
          config: { capacityMax: 90, offlineGraceHours: 72, offlineFallback: 'keep_last_list' },
        }),
      )
      return
    }

    if (req.url === '/agent-events') {
      const parsed = JSON.parse(body || '{}')
      received.push(...(parsed.events ?? []))
      console.log(`[nuvem] recebeu ${parsed.events?.length ?? 0} evento(s); total ${received.length}`)
      for (const e of parsed.events ?? []) {
        console.log(`[nuvem]   ${e.result} · ref=${e.externalRef} · offline=${e.decidedOffline}`)
      }
      res.end('{}')
      return
    }

    if (req.url === '/agent-heartbeat') {
      const parsed = JSON.parse(body || '{}')
      console.log(`[nuvem] heartbeat: lotação ${parsed.occupancy}, fila ${parsed.pendingEvents}`)
      res.end('{}')
      return
    }

    res.statusCode = 404
    res.end('{}')
  })
})

server.listen(9999, () => console.log('[nuvem] escutando em 9999'))
