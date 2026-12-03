import { app, Menu, nativeImage, Tray } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { AssistantState } from '../../src/lib/types'

export interface TrayHandlers {
  onOpenCommandCenter: () => void
  onTestWake: () => void
  onToggleGlow: (enabled: boolean) => void
  onQuit: () => void
}

const STATE_LABELS: Record<AssistantState, string> = {
  IDLE: '●  Idle — listening for double clap',
  ARMED: '●  Armed — say "LE Bot"',
  LISTENING: '●  Listening…',
  THINKING: '●  Thinking…',
  SPEAKING: '●  Speaking…'
}

function resolveTrayIcon(): Electron.NativeImage {
  const candidates = [
    join(process.resourcesPath ?? '', 'tray.png'),
    join(app.getAppPath(), 'resources', 'tray.png'),
    join(app.getAppPath(), 'build', 'tray.png'),
    join(__dirname, '../../resources/tray.png')
  ]
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      const image = nativeImage.createFromPath(candidate)
      if (!image.isEmpty()) return image.resize({ width: 16, height: 16 })
    }
  }
  // 1x1 transparent fallback; keeps the app functional even without assets.
  return nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAHklEQVR42mNkYPhfz0AEYBxVSF+FjAwMDAwMDAAA' +
      'A0QEAX2m7nQAAAAASUVORK5CYII='
  )
}

export class TrayService {
  private tray: Tray
  private state: AssistantState = 'IDLE'
  private glowEnabled: boolean
  private handlers: TrayHandlers

  constructor(glowEnabled: boolean, handlers: TrayHandlers) {
    this.glowEnabled = glowEnabled
    this.handlers = handlers
    this.tray = new Tray(resolveTrayIcon())
    this.tray.setToolTip('LE Bot — double-clap or press your wake hotkey')
    this.tray.on('click', () => this.handlers.onOpenCommandCenter())
    this.rebuild()
  }

  setState(state: AssistantState): void {
    if (this.state === state) return
    this.state = state
    this.rebuild()
  }

  setGlow(enabled: boolean): void {
    this.glowEnabled = enabled
    this.rebuild()
  }

  private rebuild(): void {
    const menu = Menu.buildFromTemplate([
      { label: 'LE Bot', enabled: false },
      { label: STATE_LABELS[this.state], enabled: false },
      { type: 'separator' },
      { label: 'Open Command Center', click: () => this.handlers.onOpenCommandCenter() },
      { label: 'Test Wake', click: () => this.handlers.onTestWake() },
      { type: 'separator' },
      {
        label: 'Screen-edge Glow',
        type: 'checkbox',
        checked: this.glowEnabled,
        click: (item) => {
          this.glowEnabled = item.checked
          this.handlers.onToggleGlow(item.checked)
        }
      },
      {
        label: 'Launch at Windows Login',
        type: 'checkbox',
        checked: app.getLoginItemSettings().openAtLogin,
        click: (item) => {
          app.setLoginItemSettings({ openAtLogin: item.checked, path: process.execPath })
        }
      },
      { type: 'separator' },
      { label: 'Quit LE Bot', click: () => this.handlers.onQuit() }
    ])
    this.tray.setContextMenu(menu)
  }

  destroy(): void {
    this.tray.destroy()
  }
}