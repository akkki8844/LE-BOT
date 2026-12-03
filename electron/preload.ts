import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron'

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api = {
  getConfig: () => ipcRenderer.invoke('config:get'),
  updateConfig: (patch: unknown) => ipcRenderer.invoke('config:update', patch),
  sendCommand: (text: string) => ipcRenderer.invoke('command:send', text),
  startListening: (source = 'typed') => ipcRenderer.invoke('listening:start', source),
  cancelListening: () => ipcRenderer.invoke('listening:cancel'),
  stopSpeaking: () => ipcRenderer.invoke('tts:stop'),
  setInteractive: (interactive: boolean) => ipcRenderer.invoke('overlay:set-interactive', interactive),
  releaseFocus: () => ipcRenderer.invoke('overlay:release-focus'),
  expand: () => ipcRenderer.invoke('overlay:expand'),
  openCommandCenter: () => ipcRenderer.invoke('command-center:open'),
  currentHotkey: () => ipcRenderer.invoke('hotkey:current'),
  onState: (cb: (payload: unknown) => void) => subscribe('overlay:state', cb),
  onLevel: (cb: (payload: unknown) => void) => subscribe('overlay:level', cb),
  onSubtitle: (cb: (payload: unknown) => void) => subscribe('overlay:subtitle', cb),
  onToast: (cb: (payload: unknown) => void) => subscribe('overlay:toast', cb),
  onConfig: (cb: (payload: unknown) => void) => subscribe('overlay:config', cb),
  onGlow: (cb: (payload: unknown) => void) => subscribe('overlay:glow', cb),
  onHotkeyWake: (cb: (payload: unknown) => void) => subscribe('overlay:hotkey-wake', cb),
  onCollapse: (cb: (payload: unknown) => void) => subscribe('overlay:collapse', cb),
  onExpand: (cb: (payload: unknown) => void) => subscribe('overlay:expand', cb),
  onFocusInput: (cb: () => void) => subscribe('overlay:focus-input', () => cb())
}

contextBridge.exposeInMainWorld('lebot', api)

export type LeBotOverlayApi = typeof api