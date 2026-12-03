import { app, BrowserWindow, globalShortcut, nativeTheme } from 'electron'
import { join } from 'path'
import { ConfigStore } from './services/config-store'
import { PythonBridge, PythonEvent } from './services/python-bridge'
import { HotkeyService } from './services/hotkeys'
import { TrayService } from './services/tray'
import { OverlayWindow } from './windows/overlay'
import { CommandCenterWindow } from './windows/command-center'
import { registerIpc } from './ipc/handlers'
import { AssistantState, BackendStatus, ToastEvent } from '../src/lib/types'

app.setAppUserModelId('com.lebot.desktop')
// Keep config, history, and the Vosk model in one predictable folder:
// %APPDATA%\LE Bot on Windows.
app.setPath('userData', join(app.getPath('appData'), 'LE Bot'))
nativeTheme.themeSource = 'dark'

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  bootstrap()
}

function bootstrap(): void {
  let config: ConfigStore
  let bridge: PythonBridge
  let overlay: OverlayWindow
  let commandCenter: CommandCenterWindow
  let tray: TrayService
  let hotkeys: HotkeyService
  let backendStatus: BackendStatus = { connected: false }
  let quitting = false
  let escapeRegistered = false

  const setEscapeActive = (active: boolean): void => {
    if (active && !escapeRegistered) {
      try {
        escapeRegistered = globalShortcut.register('Escape', () => {
          bridge.send('listening.cancel').catch(() => undefined)
          overlay.releaseFocus()
          overlay.send('overlay:collapse')
        })
      } catch {
        escapeRegistered = false
      }
    } else if (!active && escapeRegistered) {
      try {
        globalShortcut.unregister('Escape')
      } catch {
        /* ignore */
      }
      escapeRegistered = false
    }
  }

  const broadcastToast = (toast: ToastEvent): void => {
    overlay?.send('overlay:toast', toast)
    commandCenter?.send('cc:toast', toast)
  }

  const applyHotkey = (): void => {
    const cfg = config.get()
    const result = hotkeys.register(cfg.hotkey.accelerator, [cfg.hotkey.fallbackAccelerator])
    if (!result.registered) {
      broadcastToast({
        id: `hotkey-${Date.now()}`,
        title: 'Global hotkey unavailable',
        description: `Could not register ${result.attempted.join(', ')}. Set a custom shortcut in Command Center.`,
        variant: 'error'
      })
    } else if (result.accelerator !== cfg.hotkey.accelerator) {
      broadcastToast({
        id: `hotkey-${Date.now()}`,
        title: 'Wake hotkey switched',
        description: `${cfg.hotkey.accelerator} is reserved by Windows. Using ${result.accelerator}.`,
        variant: 'default'
      })
    }
  }

  const start = (): void => {
    config = new ConfigStore()
    overlay = new OverlayWindow()
    commandCenter = new CommandCenterWindow(() => undefined)

    bridge = new PythonBridge(() => config.get())
    hotkeys = new HotkeyService(() => {
      overlay.focusForInput()
      overlay.send('overlay:hotkey-wake', { source: 'hotkey' })
      bridge.send('listening.start', { source: 'hotkey' }).catch(() => undefined)
    })

    tray = new TrayService(config.get().glow.enabled, {
      onOpenCommandCenter: () => commandCenter.open(),
      onTestWake: () => {
        overlay.focusForInput()
        bridge.send('wake.test', {}, 15000).catch(() => undefined)
      },
      onToggleGlow: (enabled) => {
        config.update({ glow: { ...config.get().glow, enabled } })
      },
      onQuit: () => app.quit()
    })

    registerIpc({
      config,
      bridge,
      overlay,
      commandCenter,
      hotkeys,
      backendStatus: () => backendStatus,
      applyHotkey,
      broadcastToast
    })

    bridge.on('status', (status: BackendStatus) => {
      backendStatus = { ...backendStatus, ...status }
      commandCenter.send('cc:backend', backendStatus)
    })

    bridge.on('event', (message: PythonEvent) => routePythonEvent(message))

    config.onChange((next, changedKeys) => {
      bridge.syncConfig(next)
      if (changedKeys.some((key) => key.startsWith('hotkey.'))) applyHotkey()
      if (changedKeys.some((key) => key.startsWith('glow.'))) {
        overlay.send('overlay:glow', next.glow)
        tray.setGlow(next.glow.enabled)
      }
      overlay.send('overlay:config', next)
      commandCenter.send('cc:config', next)
    })

    overlay.win.webContents.on('did-finish-load', () => {
      overlay.send('overlay:config', config.get())
      overlay.send('overlay:glow', config.get().glow)
    })

    applyHotkey()
    bridge.start()
  }

  const routePythonEvent = (message: PythonEvent): void => {
    const { event, data } = message
    switch (event) {
      case 'state': {
        const state = (data as { state: AssistantState }).state
        tray.setState(state)
        setEscapeActive(state !== 'IDLE')
        overlay.send('overlay:state', data)
        commandCenter.send('cc:state', data)
        break
      }
      case 'level':
        overlay.send('overlay:level', data)
        commandCenter.send('cc:level', data)
        break
      case 'subtitle':
        overlay.send('overlay:subtitle', data)
        commandCenter.send('cc:subtitle', data)
        break
      case 'toast':
        broadcastToast(data as ToastEvent)
        break
      case 'calibration':
        commandCenter.send('cc:calibration', data)
        break
      case 'backend':
        backendStatus = { ...backendStatus, ...(data as BackendStatus) }
        commandCenter.send('cc:backend', backendStatus)
        break
      case 'history':
        commandCenter.send('cc:history', data)
        break
      case 'overlay.collapse':
        overlay.releaseFocus()
        overlay.send('overlay:collapse', data)
        break
      case 'overlay.expand':
        overlay.setInteractive(true)
        overlay.send('overlay:expand', data)
        break
      case 'config.updated':
        config.update(data as Parameters<ConfigStore['update']>[0])
        break
      default:
        break
    }
  }

  app.on('second-instance', () => commandCenter.open())

  app.whenReady().then(() => {
    start()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) commandCenter.open()
      else commandCenter.open()
    })
  })

  app.on('window-all-closed', () => {
    // LE Bot lives in the tray; do not quit when windows close.
  })

  app.on('before-quit', () => {
    if (quitting) return
    quitting = true
    hotkeys?.dispose()
    bridge?.dispose()
    config?.dispose()
    tray?.destroy()
    overlay?.destroy()
  })
}

export { bootstrap }