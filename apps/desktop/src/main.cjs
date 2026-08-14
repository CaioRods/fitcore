/**
 * FitCore para PC.
 *
 * Um instalador, duas peças que vivem juntas na máquina da recepção:
 *
 *   • O AGENTE — decide o acesso, fala com a catraca, sincroniza com a nuvem.
 *     Roda no processo principal, sempre, mesmo com a janela fechada.
 *   • O PAINEL — a janela que o dono abre para gerenciar. Fechar não derruba
 *     nada; o ícone na bandeja segura o serviço de pé.
 *
 * Essa separação é a razão de existir deste arquivo. Se o controle de acesso
 * dependesse da janela estar aberta, a academia abriria às 6h com a catraca
 * morta porque alguém clicou no X ontem à noite. Fechar a janela precisa ser
 * inofensivo — e é.
 */
const { app, BrowserWindow, Menu, Tray, ipcMain, dialog, nativeImage } = require('electron')
const path = require('node:path')

const DEV = !app.isPackaged
const PANEL_DEV_URL = 'http://localhost:5173'

let window = null
let tray = null
let agent = null
let quitting = false

// -----------------------------------------------------------------------------
// O agente
// -----------------------------------------------------------------------------
/**
 * Sobe o agente dentro do processo principal.
 *
 * Não é processo separado de propósito: um filho que morre em silêncio é a
 * falha mais difícil de diagnosticar num PC de recepção, onde ninguém olha log.
 * Aqui, se o agente cair, a janela mostra na hora.
 */
async function startAgent() {
  try {
    // Importa do BUILD do agente, não do TypeScript: o Electron roda o
    // mesmo JavaScript que vai para o instalador, sem transpilação em runtime.
    const { Agent, VirtualDriver, EventQueue, Replica } = await import('@fitcore/agent')

    // Os dados ficam na pasta do usuário, não junto do executável: em Windows,
    // "Program Files" é somente leitura para usuário comum, e o SQLite falharia
    // com um erro que ninguém na recepção sabe interpretar.
    const dataDir = app.getPath('userData')

    const driver = new VirtualDriver()
    const replica = new Replica(path.join(dataDir, 'replica.db'))
    const queue = new EventQueue(path.join(dataDir, 'queue.db'))

    await driver.connect({
      id: 'principal',
      name: 'Catraca principal',
      host: process.env.FITCORE_DEVICE_HOST ?? '127.0.0.1',
      port: Number(process.env.FITCORE_DEVICE_PORT ?? 80),
      direction: 'bidirectional',
    })

    const instance = new Agent(
      {
        unitId: process.env.FITCORE_UNIT_ID ?? 'local',
        capacityMax: null,
        offlineGraceHours: 72,
        offlineFallback: 'keep_last_list',
        timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
      },
      { driver, replica, queue },
    )

    driver.onAccessEvent((event) => {
      const result = instance.handleEvent(event)
      // A janela, se aberta, mostra o giro na hora. Se estiver fechada, o
      // evento já está na fila — a interface é espectadora, não participante.
      window?.webContents.send('turnstile:event', {
        externalRef: event.externalRef,
        result: result.decision.result,
        display: result.decision.display,
        allowed: result.decision.allowed,
      })
      updateTray(instance)
    })

    agent = { instance, driver, replica, queue }
    updateTray(instance)
    return true
  } catch (error) {
    // Falhar aqui é grave: sem agente não há controle de acesso. O dono precisa
    // saber agora, não quando a fila da catraca reclamar.
    dialog.showErrorBox(
      'FitCore não conseguiu iniciar o controle de acesso',
      `A catraca não será liberada até isto ser resolvido.\n\n${String(error)}`,
    )
    return false
  }
}

function stopAgent() {
  if (!agent) return
  try {
    agent.driver.disconnect()
    agent.queue.close()
    agent.replica.close()
  } catch {
    // Desligamento não pode travar o fechamento do programa.
  }
  agent = null
}

// -----------------------------------------------------------------------------
// Bandeja
// -----------------------------------------------------------------------------
function updateTray(instance) {
  if (!tray) return
  const inside = instance?.currentOccupancy() ?? 0
  const offline = instance?.isOffline() ?? false

  tray.setToolTip(
    `FitCore — ${inside} na academia${offline ? ' · sem conexão com a nuvem' : ''}`,
  )

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `${inside} pessoas na academia`, enabled: false },
      { label: offline ? 'Sem conexão — decidindo local' : 'Conectado', enabled: false },
      { type: 'separator' },
      { label: 'Abrir painel', click: showWindow },
      { type: 'separator' },
      {
        // O texto é explícito de propósito: "sair" precisa deixar claro que a
        // catraca para. Quem fecha por engano não pode descobrir amanhã.
        label: 'Encerrar (a catraca deixa de funcionar)',
        click: () => {
          quitting = true
          app.quit()
        },
      },
    ]),
  )
}

function createTray() {
  // Ícone mínimo embutido: sem arquivo externo, o instalador não tem como
  // perder o asset e aparecer um quadrado vazio na bandeja.
  const icon = nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWklEQVR42mNgGAWjYBSMglEwCkbBKBgFo2AUjIJRMApGwSgYBaNgFIyCUTAKRsEoGAWjYBSMglEwCkbBKBgFo2AUjIJRMApGwSgYBaNgFIyCUTAKRsEIAQBpAAG5FQ0lAAAAAElFTkSuQmCC',
  )
  tray = new Tray(icon)
  tray.on('click', showWindow)
  updateTray(agent?.instance)
}

// -----------------------------------------------------------------------------
// Janela
// -----------------------------------------------------------------------------
function showWindow() {
  if (window) {
    window.show()
    window.focus()
    return
  }

  window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    backgroundColor: '#0a0b0d',
    title: 'FitCore',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (DEV) {
    // Rota inicial configurável: em desenvolvimento a gente abre direto na
    // tela que está sendo trabalhada, sem clicar até lá a cada reinício.
    window.loadURL(PANEL_DEV_URL + (process.env.FITCORE_START_ROUTE ?? ''))
  } else {
    window.loadFile(path.join(__dirname, '../panel/index.html'))
  }

  // Fechar a janela NÃO encerra o programa: o agente continua, a bandeja segura.
  window.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    window.hide()
  })

  window.on('closed', () => {
    window = null
  })
}

// -----------------------------------------------------------------------------
// Ciclo de vida
// -----------------------------------------------------------------------------
// Uma instância só. Duas cópias disputando a mesma catraca e o mesmo SQLite
// produzem giros duplicados e banco travado.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showWindow)

  app.whenReady().then(async () => {
    createTray()
    await startAgent()
    showWindow()
  })

  // No macOS o padrão é continuar vivo sem janela; aqui isso vale para todos os
  // sistemas, porque o agente é o produto.
  app.on('window-all-closed', () => {})

  app.on('before-quit', () => {
    quitting = true
    stopAgent()
  })
}

// -----------------------------------------------------------------------------
// Ponte com a interface
// -----------------------------------------------------------------------------
ipcMain.handle('agent:status', () => ({
  running: agent !== null,
  occupancy: agent?.instance.currentOccupancy() ?? 0,
  offline: agent?.instance.isOffline() ?? true,
  pendingEvents: agent?.queue.pendingCount() ?? 0,
  authorized: agent?.replica.count() ?? 0,
}))

/** Giro manual pelo painel — a recepção libera alguém sem catraca. */
ipcMain.handle('turnstile:simulate', (_event, externalRef, direction) => {
  agent?.driver.simulatePresentation(externalRef, direction ?? 'in')
  return true
})
