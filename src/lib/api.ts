import type {
  AssistantState,
  AudioDevice,
  BackendStatus,
  CalibrationResult,
  HistoryEntry,
  LeBotConfig,
  LevelEvent,
  StateEvent,
  SubtitleEvent,
  ToastEvent
} from './types'

export interface OverlayApi {
  getConfig: () => Promise<LeBotConfig>
  updateConfig: (patch: Partial<LeBotConfig>) => Promise<LeBotConfig>
  sendCommand: (text: string) => Promise<{ accepted: boolean }>
  startListening: (source?: string) => Promise<unknown>
  cancelListening: () => Promise<unknown>
  stopSpeaking: () => Promise<unknown>
  setInteractive: (interactive: boolean) => Promise<boolean>
  releaseFocus: () => Promise<boolean>
  expand: () => Promise<boolean>
  openCommandCenter: () => Promise<boolean>
  onState: (cb: (payload: StateEvent) => void) => () => void
  onLevel: (cb: (payload: LevelEvent) => void) => () => void
  onSubtitle: (cb: (payload: SubtitleEvent) => void) => () => void
  onToast: (cb: (payload: ToastEvent) => void) => () => void
  onConfig: (cb: (payload: LeBotConfig) => void) => () => void
  onGlow: (cb: (payload: LeBotConfig['glow']) => void) => () => void
  onHotkeyWake: (cb: (payload: { source: string }) => void) => () => void
  onCollapse: (cb: (payload?: unknown) => void) => () => void
  onExpand: (cb: (payload?: unknown) => void) => () => void
  onFocusInput: (cb: () => void) => () => void
}

export interface CommandCenterApi {
  getConfig: () => Promise<LeBotConfig>
  updateConfig: (patch: Partial<LeBotConfig>) => Promise<LeBotConfig>
  setAliases: (aliases: LeBotConfig['fileAliases']) => Promise<LeBotConfig>
  browseFile: (defaultPath?: string) => Promise<string | null>
  openAlias: (alias: string) => Promise<{ opened: boolean; message: string }>
  audioDevices: () => Promise<AudioDevice[]>
  calibrateStart: (seconds: number) => Promise<CalibrationResult>
  calibrateStop: () => Promise<unknown>
  testWake: () => Promise<{ started: boolean }>
  startListening: (source?: string) => Promise<unknown>
  cancelListening: () => Promise<unknown>
  sendCommand: (text: string) => Promise<{ accepted: boolean }>
  stopSpeaking: () => Promise<unknown>
  listVoices: () => Promise<Array<{ name: string; shortName: string; gender: string; locale: string }>>
  testApiKey: () => Promise<{ ok: boolean; message: string }>
  historyList: (query?: string) => Promise<HistoryEntry[]>
  historyClear: () => Promise<unknown>
  applyHotkey: () => Promise<string | null>
  currentHotkey: () => Promise<string | null>
  backendStatus: () => Promise<BackendStatus>
  restartBackend: () => Promise<boolean>
  quit: () => Promise<boolean>
  onConfig: (cb: (payload: LeBotConfig) => void) => () => void
  onState: (cb: (payload: StateEvent) => void) => () => void
  onLevel: (cb: (payload: LevelEvent) => void) => () => void
  onSubtitle: (cb: (payload: SubtitleEvent) => void) => () => void
  onToast: (cb: (payload: ToastEvent) => void) => () => void
  onCalibration: (cb: (payload: CalibrationResult & { progress?: number; done?: boolean }) => void) => () => void
  onHistory: (cb: (payload: HistoryEntry) => void) => () => void
  onBackend: (cb: (payload: BackendStatus) => void) => () => void
}

declare global {
  interface Window {
    lebot: OverlayApi & CommandCenterApi
  }
}

export const api = window.lebot

export type { AssistantState }