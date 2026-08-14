/**
 * Ponte entre o painel e o agente.
 *
 * `contextIsolation` fica ligado e o Node não é exposto ao renderer: o painel é
 * a MESMA base de código que roda no navegador, e código de navegador não pode
 * ganhar acesso ao sistema de arquivos só porque hoje está dentro do Electron.
 *
 * Só o que está listado aqui atravessa.
 */
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('fitcore', {
  /** Indica ao painel que ele está rodando no programa, não no navegador. */
  isDesktop: true,

  agentStatus: () => ipcRenderer.invoke('agent:status'),

  /** Giro manual: a recepção libera alguém sem passar na catraca. */
  simulateTurnstile: (externalRef, direction) =>
    ipcRenderer.invoke('turnstile:simulate', externalRef, direction),

  /** Cada giro chega aqui em tempo real, para a tela reagir na hora. */
  onTurnstileEvent: (callback) => {
    const handler = (_event, payload) => callback(payload)
    ipcRenderer.on('turnstile:event', handler)
    return () => ipcRenderer.off('turnstile:event', handler)
  },
})
