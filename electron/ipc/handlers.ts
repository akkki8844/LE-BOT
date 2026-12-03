import { app, dialog, ipcMain } from 'electron'
import { ConfigStore } from '../services/config-store'
import { PythonBridge } from '../services/python-bridge'
import { OverlayWindow } from '../windows/overlay'
import { CommandCenterWindow } from '../windows/command-center'
import { HotkeyService } from '../services/hotkeys'
import { BackendStatus, FileAlias, HistoryEntry, ToastEvent } from '../../src/lib/types'

export interface IpcContext {
  config: ConfigStore
  bridge: PythonBridge
  overlay: OverlayWindow
  commandCenter: CommandCenterWindow
  hotkeys: HotkeyService
  backendStatus: () => BackendStatus
  applyHotkey: () => void
  broadcastToast: (toast: ToastEvent) => void
}

export function registerIpc(ctx: IpcContext): void {
  const { config, bridge, overlay, commandCenter } = ctx

  ipcMain.handle('config:get', () => config.get())

  ipcMain.handle('config:update', (_event, patch) => {
    const next = config.update(patch)
    return next
  })

  ipcMain.handle('config:set-aliases', (_event, aliases: FileAlias[]) => {
    return config.setAliases(aliases)
  })

  ipcMain.handle('files:browse', async (_event, options?: { defaultPath?: string }) => {
    const dialogOptions = {
      title: 'Choose a file for LE Bot',
      defaultPath: options?.defaultPath || undefined,
      properties: ['openFile' as const]
    }
    const result = commandCenter.win
      ? await dialog.showOpenDialog(commandCenter.win, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions)
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle('files:open', async (_event, alias: string) => {
    return bridge.send('files.open', { alias })
  })

  ipcMain.handle('audio:devices', async () => {
    try {
      return await bridge.send('audio.devices')
    } catch (error) {
      ctx.broadcastToast({
        id: `devices-${Date.now()}`,
        title: 'Audio unavailable',
        description: String(error),
        variant: 'error'
      })
      return []
    }
  })

  ipcMain.handle('audio:calibrate:start', async (_event, seconds: number) => {
    return bridge.send('audio.calibrate.start', { seconds: seconds ?? 10 }, (seconds ?? 10) * 1000 + 10000)
  })

  ipcMain.handle('audio:calibrate:stop', async () => {
    return bridge.send('audio.calibrate.stop')
  })

  ipcMain.handle('wake:test', async () => {
    return bridge.send('wake.test', {}, 15000)
  })

  ipcMain.handle('listening:start', async (_event, source: string) => {
    overlay.focusForInput()
    return bridge.send('listening.start', { source: source ?? 'typed' }, 15000)
  })

  ipcMain.handle('listening:cancel', async () => {
    overlay.releaseFocus()
    return bridge.send('listening.cancel')
  })

  ipcMain.handle('command:send', async (_event, text: string) => {
    if (!text || !text.trim()) return { accepted: false }
    return bridge.send('command.text', { text: text.trim() }, 120000)
  })

  ipcMain.handle('tts:stop', async () => {
    return bridge.send('tts.stop')
  })

  ipcMain.handle('history:list', async (_event, query?: string) => {
    try {
      return (await bridge.send('history.list', { query: query ?? '' })) as HistoryEntry[]
    } catch {
      return []
    }
  })

  ipcMain.handle('history:clear', async () => {
    return bridge.send('history.clear')
  })

  ipcMain.handle('models:voices', async () => {
    try {
      return await bridge.send('models.voices', {}, 20000)
    } catch {
      return []
    }
  })

  ipcMain.handle('models:test', async () => {
    try {
      return await bridge.send('models.test', {}, 30000)
    } catch (error) {
      return { ok: false, message: String(error) }
    }
  })

  ipcMain.handle('backend:status', () => ctx.backendStatus())
  ipcMain.handle('backend:restart', () => {
    bridge.restart()
    return true
  })

  ipcMain.handle('hotkey:apply', () => {
    ctx.applyHotkey()
    return ctx.hotkeys.accelerator
  })

  ipcMain.handle('hotkey:current', () => ctx.hotkeys.accelerator)

  ipcMain.handle('overlay:set-interactive', (_event, interactive: boolean) => {
    overlay.setInteractive(Boolean(interactive))
    return true
  })

  ipcMain.handle('overlay:release-focus', () => {
    overlay.releaseFocus()
    return true
  })

  ipcMain.handle('overlay:expand', () => {
    overlay.setInteractive(true)
    return true
  })

  ipcMain.handle('command-center:open', () => {
    commandCenter.open()
    return true
  })

  ipcMain.handle('app:quit', () => {
    app.quit()
    return true
  })
}