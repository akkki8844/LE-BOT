import { globalShortcut } from 'electron'

export interface HotkeyResult {
  accelerator: string
  registered: boolean
  attempted: string[]
}

export class HotkeyService {
  private current: string | null = null
  private handler: () => void

  constructor(handler: () => void) {
    this.handler = handler
  }

  register(preferred: string, fallbacks: string[] = []): HotkeyResult {
    this.unregister()
    const attempted: string[] = []
    const candidates = [preferred, ...fallbacks, 'Ctrl+Shift+Space'].filter(
      (value, index, all) => value && all.indexOf(value) === index
    )

    for (const accelerator of candidates) {
      attempted.push(accelerator)
      try {
        if (globalShortcut.isRegistered(accelerator)) continue
        const ok = globalShortcut.register(accelerator, () => this.handler())
        if (ok) {
          this.current = accelerator
          return { accelerator, registered: true, attempted }
        }
      } catch (error) {
        console.error(`[hotkey] failed to register ${accelerator}:`, error)
      }
    }
    this.current = null
    return { accelerator: preferred, registered: false, attempted }
  }

  unregister(): void {
    if (this.current) {
      try {
        globalShortcut.unregister(this.current)
      } catch {
        /* ignore */
      }
      this.current = null
    }
  }

  get accelerator(): string | null {
    return this.current
  }

  dispose(): void {
    this.unregister()
    globalShortcut.unregisterAll()
  }
}