export type AssistantState = 'IDLE' | 'ARMED' | 'LISTENING' | 'THINKING' | 'SPEAKING'

export interface FileAlias {
  id: string
  alias: string
  path: string
  description?: string
}

export interface LeBotConfig {
  fireworksApiKey: string
  primaryModel: string
  fallbackModel: string
  useFallbackForReasoning: boolean
  temperature: number
  tts: {
    engine: 'edge' | 'sapi'
    voice: string
    rate: string
    volume: number
  }
  wake: {
    phrase: string
    windowSeconds: number
    clapEnabled: boolean
    sensitivity: number
    minClapGapMs: number
    maxClapGapMs: number
    directMode: boolean
    inputDeviceId: number | null
  }
  hotkey: {
    accelerator: string
    fallbackAccelerator: string
  }
  glow: {
    enabled: boolean
    intensity: number
  }
  fileAliases: FileAlias[]
}

export interface AudioDevice {
  id: number
  name: string
  channels: number
  sampleRate: number
  isDefault: boolean
}

export interface HistoryEntry {
  id: number
  timestamp: number
  source: 'voice' | 'typed' | 'test'
  command: string
  tool: string | null
  response: string
  latencyMs: number
  model: string
  inputTokens: number
  outputTokens: number
  costUsd: number
  success: boolean
}

export interface CalibrationResult {
  noiseFloor: number
  suggestedSensitivity: number
  peakRms: number
  clapsDetected: number
  samples: number[]
}

export interface StateEvent {
  state: AssistantState
  detail?: string
}

export interface LevelEvent {
  level: number
  source: 'mic' | 'tts'
}

export interface SubtitleEvent {
  text: string
  delta?: string
  final: boolean
}

export interface ToastEvent {
  id: string
  title: string
  description?: string
  variant?: 'default' | 'success' | 'error'
}

export interface BackendStatus {
  connected: boolean
  pythonVersion?: string
  voskAvailable?: boolean
  voskModelPath?: string | null
  error?: string
}

export const SPRING = { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 } as const

export const VIOLET_STOPS = ['#3B0764', '#6D28D9', '#9333EA', '#C084FC'] as const

export const DEFAULT_CONFIG: LeBotConfig = {
  fireworksApiKey: '',
  primaryModel: 'accounts/fireworks/models/glm-5p3-flash',
  fallbackModel: 'accounts/fireworks/models/deepseek-v4p1-flash',
  useFallbackForReasoning: true,
  temperature: 0.1,
  tts: {
    engine: 'edge',
    voice: 'en-US-AriaNeural',
    rate: '+0%',
    volume: 1.0
  },
  wake: {
    phrase: 'LE Bot',
    windowSeconds: 3.0,
    clapEnabled: true,
    sensitivity: 0.55,
    minClapGapMs: 150,
    maxClapGapMs: 600,
    directMode: false,
    inputDeviceId: null
  },
  hotkey: {
    accelerator: 'Super+W',
    fallbackAccelerator: 'Alt+Space'
  },
  glow: {
    enabled: true,
    intensity: 0.85
  },
  fileAliases: [
    {
      id: 'welcome-diagram',
      alias: 'diagram',
      path: '',
      description: 'Example alias — point it at any local file from the Command Center.'
    }
  ]
}