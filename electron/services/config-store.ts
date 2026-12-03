import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, watch, writeFileSync, renameSync, FSWatcher } from 'fs'
import { dirname, join } from 'path'
import { DEFAULT_CONFIG, LeBotConfig, FileAlias } from '../../src/lib/types'

type Listener = (config: LeBotConfig, changedKeys: string[]) => void

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function deepMerge<T>(base: T, patch: Partial<T>): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) return (patch as T) ?? base
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue
    const current = out[key]
    out[key] = isPlainObject(current) && isPlainObject(value) ? deepMerge(current, value) : value
  }
  return out as T
}

function diffKeys(prev: LeBotConfig, next: LeBotConfig, prefix = ''): string[] {
  const keys: string[] = []
  const a = prev as unknown as Record<string, unknown>
  const b = next as unknown as Record<string, unknown>
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const path = prefix ? `${prefix}.${key}` : key
    if (isPlainObject(a[key]) && isPlainObject(b[key])) {
      keys.push(
          ...diffKeys(
            a[key] as unknown as LeBotConfig,
            b[key] as unknown as LeBotConfig,
            path
          )
        )
    } else if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) {
      keys.push(path)
    }
  }
  return keys
}

export class ConfigStore {
  readonly path: string
  private config: LeBotConfig
  private listeners = new Set<Listener>()
  private watcher: FSWatcher | null = null
  private writeTimer: NodeJS.Timeout | null = null
  private selfWrite = false

  constructor(filePath?: string) {
    this.path = filePath ?? join(app.getPath('userData'), 'config.json')
    this.config = this.load()
    this.startWatching()
  }

  /** Optional key shipped next to the app (resources/config.local.json) — never in git. */
  private readBundledKey(): string {
    const candidates = app.isPackaged
      ? [join(process.resourcesPath, 'config.local.json')]
      : [join(app.getAppPath(), 'resources', 'config.local.json')]
    for (const file of candidates) {
      try {
        if (!existsSync(file)) continue
        const parsed = JSON.parse(readFileSync(file, 'utf-8')) as { fireworksApiKey?: unknown }
        const key = typeof parsed.fireworksApiKey === 'string' ? parsed.fireworksApiKey.trim() : ''
        if (key) return key
      } catch (error) {
        console.error('[config] failed to read bundled key:', error)
      }
    }
    return ''
  }

  private load(): LeBotConfig {
    try {
      if (!existsSync(this.path)) {
        const initial = structuredClone(DEFAULT_CONFIG)
        const bundledKey = this.readBundledKey()
        if (bundledKey) initial.fireworksApiKey = bundledKey
        const withEnv = this.applyEnvOverrides(initial)
        this.persist(withEnv)
        return withEnv
      }
      const raw = JSON.parse(readFileSync(this.path, 'utf-8')) as Partial<LeBotConfig>
      const merged = deepMerge(structuredClone(DEFAULT_CONFIG), raw)
      return this.applyEnvOverrides(merged)
    } catch (error) {
      console.error('[config] failed to load, using defaults:', error)
      return this.applyEnvOverrides(structuredClone(DEFAULT_CONFIG))
    }
  }

  private applyEnvOverrides(config: LeBotConfig): LeBotConfig {
    const envKey = process.env.FIREWORKS_API_KEY
    if (envKey && envKey.trim().length > 0) config.fireworksApiKey = envKey.trim()
    return config
  }

  private persist(config: LeBotConfig): void {
    try {
      mkdirSync(dirname(this.path), { recursive: true })
      this.selfWrite = true
      const tmp = `${this.path}.tmp`
      writeFileSync(tmp, JSON.stringify(config, null, 2), 'utf-8')
      renameSync(tmp, this.path)
      setTimeout(() => (this.selfWrite = false), 250)
    } catch (error) {
      console.error('[config] failed to persist:', error)
    }
  }

  private startWatching(): void {
    try {
      mkdirSync(dirname(this.path), { recursive: true })
      this.watcher = watch(this.path, { persistent: false }, () => {
        if (this.selfWrite) return
        if (this.writeTimer) clearTimeout(this.writeTimer)
        this.writeTimer = setTimeout(() => {
          const prev = this.config
          const next = this.load()
          const changed = diffKeys(prev, next)
          if (changed.length > 0) {
            this.config = next
            this.emit(next, changed)
          }
        }, 180)
      })
    } catch (error) {
      console.error('[config] watcher unavailable:', error)
    }
  }

  get(): LeBotConfig {
    return this.config
  }

  update(patch: Partial<LeBotConfig>): LeBotConfig {
    const prev = this.config
    const next = this.applyEnvOverrides(deepMerge(prev, patch))
    this.config = next
    this.persist(next)
    const changed = diffKeys(prev, next)
    if (changed.length > 0) this.emit(next, changed)
    return next
  }

  setAliases(aliases: FileAlias[]): LeBotConfig {
    return this.update({ fileAliases: aliases })
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(config: LeBotConfig, changedKeys: string[]): void {
    for (const listener of this.listeners) {
      try {
        listener(config, changedKeys)
      } catch (error) {
        console.error('[config] listener error:', error)
      }
    }
  }

  dispose(): void {
    this.watcher?.close()
    if (this.writeTimer) clearTimeout(this.writeTimer)
  }
}