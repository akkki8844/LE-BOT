import { BrowserWindow, screen, shell } from 'electron'
import { join } from 'path'

export function rendererUrl(page: 'overlay' | 'command-center'): string {
  const devBase = process.env['ELECTRON_RENDERER_URL']
  if (devBase) {
    return `${devBase}/${page === 'overlay' ? 'overlay' : 'command-center'}/index.html`
  }
  return join(__dirname, `../renderer/${page === 'overlay' ? 'overlay' : 'command-center'}/index.html`)
}

export class OverlayWindow {
  win: BrowserWindow
  private interactive = false

  constructor() {
    const display = screen.getPrimaryDisplay()
    this.win = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      transparent: true,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      show: false,
      focusable: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: join(__dirname, '../preload/overlay.js'),
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false
      }
    })

    this.win.setAlwaysOnTop(true, 'screen-saver')
    this.win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    this.win.setIgnoreMouseEvents(true, { forward: true })
    this.win.on('blur', () => {
      this.interactive = false
      this.win.setIgnoreMouseEvents(true, { forward: true })
      this.win.setFocusable(false)
    })
    this.win.webContents.setWindowOpenHandler(({ url }) => {
      void shell.openExternal(url)
      return { action: 'deny' }
    })

    const url = rendererUrl('overlay')
    if (url.startsWith('http')) void this.win.loadURL(url)
    else void this.win.loadFile(url)

    this.win.once('ready-to-show', () => {
      this.win.showInactive()
    })

    screen.on('display-metrics-changed', () => this.reposition())
    screen.on('display-added', () => this.reposition())
    screen.on('display-removed', () => this.reposition())
  }

  reposition(): void {
    if (this.win.isDestroyed()) return
    const display = screen.getPrimaryDisplay()
    this.win.setBounds({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height
    })
  }

  setInteractive(interactive: boolean): void {
    if (this.win.isDestroyed()) return
    this.interactive = interactive
    if (interactive) {
      // The overlay becomes clickable/focusable only while the cursor is
      // actually over the notch; otherwise it stays strictly click-through.
      this.win.setFocusable(true)
      this.win.setIgnoreMouseEvents(false)
    } else {
      this.win.setIgnoreMouseEvents(true, { forward: true })
      if (!this.win.isFocused()) this.win.setFocusable(false)
    }
  }

  focusForInput(): void {
    if (this.win.isDestroyed()) return
    this.interactive = true
    this.win.setIgnoreMouseEvents(false)
    this.win.setFocusable(true)
    this.win.showInactive()
    this.win.focus()
    this.win.webContents.send('overlay:focus-input')
  }

  releaseFocus(): void {
    if (this.win.isDestroyed()) return
    this.interactive = false
    this.win.setIgnoreMouseEvents(true, { forward: true })
    this.win.setFocusable(false)
    if (this.win.isFocused()) this.win.blur()
  }

  send(channel: string, payload?: unknown): void {
    if (!this.win.isDestroyed()) this.win.webContents.send(channel, payload)
  }

  destroy(): void {
    if (!this.win.isDestroyed()) this.win.destroy()
  }
}