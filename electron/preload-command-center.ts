import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api = {
  getConfig: () => ipcRenderer.invoke('config:get'),
  updateConfig: (patch: unknown) => ipcRenderer.invoke('config:update', patch),
  setAliases: (aliases: unknown) => ipcRenderer.invoke('config:set-aliases', aliases),
  browseFile: (defaultPath?: string) => ipcRenderer.invoke('files:browse', { defaultPath }),
  openAlias: (alias: string) => ipcRenderer.invoke('files:open', alias),
  audioDevices: () => ipcRenderer.invoke('audio:devices'),
  calibrateStart: (seconds: number) => ipcRenderer.invoke('audio:calibrate:start', seconds),
  calibrateStop: () => ipcRenderer.invoke('audio:calibrate:stop'),
  testWake: () => ipcRenderer.invoke('wake:test'),
  startListening: (source = 'typed') => ipcRenderer.invoke('listening:start', source),
  cancelListening: () => ipcRenderer.invoke('listening:cancel'),
  sendCommand: (text: string) => ipcRenderer.invoke('command:send', text),
  stopSpeaking: () => ipcRenderer.invoke('tts:stop'),
  listVoices: () => ipcRenderer.invoke('models:voices'),
  testApiKey: () => ipcRenderer.invoke('models:test'),
  historyList: (query = '') => ipcRenderer.invoke('history:list', query),
  historyClear: () => ipcRenderer.invoke('history:clear'),
  applyHotkey: () => ipcRenderer.invoke('hotkey:apply'),
  currentHotkey: () => ipcRenderer.invoke('hotkey:current'),
  backendStatus: () => ipcRenderer.invoke('backend:status'),
  restartBackend: () => ipcRenderer.invoke('backend:restart'),
  quit: () => ipcRenderer.invoke('app:quit'),
  onConfig: (cb: (payload: unknown) => void) => subscribe('cc:config', cb),
  onState: (cb: (payload: unknown) => void) => subscribe('cc:state', cb),
  onLevel: (cb: (payload: unknown) => void) => subscribe('cc:level', cb),
  onSubtitle: (cb: (payload: unknown) => void) => subscribe('cc:subtitle', cb),
  onToast: (cb: (payload: unknown) => void) => subscribe('cc:toast', cb),
  onCalibration: (cb: (payload: unknown) => void) => subscribe('cc:calibration', cb),
  onHistory: (cb: (payload: unknown) => void) => subscribe('cc:history', cb),
  onBackend: (cb: (payload: unknown) => void) => subscribe('cc:backend', cb)
}

contextBridge.exposeInMainWorld('lebot', api)

export type LeBotCommandCenterApi = typeof api