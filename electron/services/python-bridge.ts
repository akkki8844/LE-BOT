import { app } from 'electron'
import { ChildProcessWithoutNullStreams, spawn } from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'
import { EventEmitter } from 'events'
import { LeBotConfig } from '../../src/lib/types'

interface PendingCall {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

export interface PythonEvent {
  event: string
  data: unknown
}

export class PythonBridge extends EventEmitter {
  private child: ChildProcessWithoutNullStreams | null = null
  private buffer = ''
  private nextId = 1
  private pending = new Map<number, PendingCall>()
  private restarting = false
  private disposed = false
  private restartTimer: NodeJS.Timeout | null = null
  private configProvider: () => LeBotConfig

  constructor(configProvider: () => LeBotConfig) {
    super()
    this.configProvider = configProvider
  }

  private resolvePythonCommand(): { command: string; args: string[] } {
    const fromEnv = process.env.LEBOT_PYTHON
    if (fromEnv && existsSync(fromEnv)) return { command: fromEnv, args: [] }

    const backendDir = this.resolveBackendDir()

    // Self-contained runtime shipped inside the installer (CPython embeddable +
    // the audio/AI wheels). This is what the packaged app uses so that end users
    // never have to install Python themselves.
    const bundledRuntime =
      process.platform === 'win32'
        ? join(backendDir, 'runtime', 'python.exe')
        : join(backendDir, 'runtime', 'bin', 'python3')
    if (existsSync(bundledRuntime)) return { command: bundledRuntime, args: [] }

    const venvPython =
      process.platform === 'win32'
        ? join(backendDir, '.venv', 'Scripts', 'python.exe')
        : join(backendDir, '.venv', 'bin', 'python')
    if (existsSync(venvPython)) return { command: venvPython, args: [] }

    if (process.platform === 'win32') {
      const local = join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Python', 'Python311', 'python.exe')
      if (existsSync(local)) return { command: local, args: [] }
      const pathDirs = (process.env.PATH ?? '').split(';').filter(Boolean)
      if (pathDirs.some((dir) => existsSync(join(dir, 'python.exe')))) {
        return { command: 'python', args: [] }
      }
      if (pathDirs.some((dir) => existsSync(join(dir, 'py.exe')))) {
        return { command: 'py', args: ['-3'] }
      }
      return { command: 'python', args: [] }
    }
    return { command: 'python3', args: [] }
  }

  private resolveBackendDir(): string {
    if (app.isPackaged) return join(process.resourcesPath, 'python')
    return join(app.getAppPath(), 'python')
  }

  start(): void {
    if (this.child || this.disposed) return
    const backendDir = this.resolveBackendDir()
    const python = this.resolvePythonCommand()
    const config = this.configProvider()

    const env = {
      ...process.env,
      PYTHONUNBUFFERED: '1',
      PYTHONIOENCODING: 'utf-8',
      LEBOT_USER_DATA: app.getPath('userData'),
      LEBOT_RESOURCES: app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources')
    }

    try {
      this.child = spawn(python.command, [...python.args, '-u', '-m', 'lebot.main'], {
        cwd: backendDir,
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true
      })
    } catch (error) {
      this.emit('status', { connected: false, error: `Failed to start Python: ${String(error)}` })
      return
    }

    this.child.stdout.setEncoding('utf-8')
    this.child.stderr.setEncoding('utf-8')
    this.child.stdout.on('data', (chunk: string) => this.onStdout(chunk))
    this.child.stderr.on('data', (chunk: string) => {
      const text = chunk.trim()
      if (text) {
        console.error('[python]', text)
        this.emit('log', text)
      }
    })
    this.child.on('error', (error) => {
      this.emit('status', { connected: false, error: String(error) })
      // ENOENT (Python not on PATH) emits "error" without a reliable "exit".
      if (!this.disposed && !this.restarting && !this.restartTimer) {
        this.child = null
        this.restartTimer = setTimeout(() => {
          this.restartTimer = null
          this.start()
        }, 3000)
      }
    })
    this.child.on('exit', (code, signal) => {
      this.child = null
      this.rejectAll(new Error(`Python backend exited (${code ?? signal})`))
      this.emit('status', { connected: false, error: `Backend exited (${code ?? signal})` })
      if (!this.disposed && !this.restarting && !this.restartTimer) {
        this.restartTimer = setTimeout(() => {
          this.restartTimer = null
          this.start()
        }, 2000)
      }
    })

    this.emit('status', { connected: true })
    this.send('config.sync', { config }).catch(() => undefined)
    void this.refreshStatus()
  }

  private async refreshStatus(): Promise<void> {
    try {
      const info = await this.send('backend.info', {})
      this.emit('status', { connected: true, ...(info as object) })
    } catch {
      /* backend may still be booting; status event above is enough */
    }
  }

  private onStdout(chunk: string): void {
    this.buffer += chunk
    let index = this.buffer.indexOf('\n')
    while (index >= 0) {
      const line = this.buffer.slice(0, index).trim()
      this.buffer = this.buffer.slice(index + 1)
      if (line) this.handleLine(line)
      index = this.buffer.indexOf('\n')
    }
  }

  private handleLine(line: string): void {
    let message: Record<string, unknown>
    try {
      message = JSON.parse(line)
    } catch {
      console.error('[python] non-JSON output:', line.slice(0, 300))
      return
    }

    if (typeof message.id === 'number') {
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      clearTimeout(pending.timer)
      if (message.error) pending.reject(new Error(String(message.error)))
      else pending.resolve(message.result)
      return
    }

    if (typeof message.event === 'string') {
      this.emit('event', { event: message.event, data: message.data } as PythonEvent)
    }
  }

  send<T = unknown>(method: string, params: Record<string, unknown> = {}, timeoutMs = 60000): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (!this.child || !this.child.stdin.writable) {
        reject(new Error('Python backend is not running'))
        return
      }
      const id = this.nextId++
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`Python call timed out: ${method}`))
      }, timeoutMs)
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer
      })
      const payload = JSON.stringify({ id, method, params })
      this.child.stdin.write(`${payload}\n`, (error) => {
        if (error) {
          const pending = this.pending.get(id)
          if (pending) {
            clearTimeout(pending.timer)
            this.pending.delete(id)
            reject(error)
          }
        }
      })
    })
  }

  notify(method: string, params: Record<string, unknown> = {}): void {
    if (!this.child || !this.child.stdin.writable) return
    this.child.stdin.write(`${JSON.stringify({ method, params })}\n`)
  }

  syncConfig(config: LeBotConfig): void {
    this.notify('config.sync', { config })
  }

  private rejectAll(error: Error): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer)
      pending.reject(error)
      this.pending.delete(id)
    }
  }

  restart(): void {
    this.restarting = true
    if (this.restartTimer) {
      clearTimeout(this.restartTimer)
      this.restartTimer = null
    }
    this.child?.kill()
    this.child = null
    setTimeout(() => {
      this.restarting = false
      this.start()
    }, 400)
  }

  dispose(): void {
    this.disposed = true
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.rejectAll(new Error('Application shutting down'))
    try {
      this.notify('shutdown')
      this.child?.kill()
    } catch {
      /* ignore */
    }
    this.child = null
  }
}