import { BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { rendererUrl } from './overlay'

export class CommandCenterWindow {
  win: BrowserWindow | null = null
  private onClose: () => void

  constructor(onClose: () => void) {
    this.onClose = onClose
  }

  open(): void {
    if (this.win && !this.win.isDestroyed()) {
      if (this.win.isMinimized()) this.win.restore()
      this.win.show()
      this.win.focus()
      return
    }

    this.win = new BrowserWindow({
      width: 1180,
      height: 800,
      minWidth: 960,
      minHeight: 640,
      show: false,
      backgroundColor: '#050507',
      title: 'LE Bot — Command Center',
      autoHideMenuBar: true,
      webPreferences: {
        preload: join(__dirname, '../preload/command-center.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    })

    this.win.webContents.setWindowOpenHandler(({ url }) => {
      void shell.openExternal(url)
      return { action: 'deny' }
    })

    const url = rendererUrl('command-center')
    if (url.startsWith('http')) void this.win.loadURL(url)
    else void this.win.loadFile(url)

    this.win.once('ready-to-show', () => this.win?.show())
    this.win.on('closed', () => {
      this.win = null
      this.onClose()
    })
  }

  send(channel: string, payload?: unknown): void {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send(channel, payload)
  }

  isOpen(): boolean {
    return Boolean(this.win && !this.win.isDestroyed())
  }
}