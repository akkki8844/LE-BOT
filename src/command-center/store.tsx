import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import {
  AssistantState,
  BackendStatus,
  CalibrationResult,
  LeBotConfig,
  LevelEvent,
  SubtitleEvent
} from '@/lib/types'

interface StoreValue {
  config: LeBotConfig | null
  state: AssistantState
  level: LevelEvent
  subtitle: string
  backend: BackendStatus
  calibration: (CalibrationResult & { progress?: number; done?: boolean }) | null
  updateConfig: (patch: Partial<LeBotConfig>) => Promise<void>
  refreshConfig: () => Promise<void>
}

const StoreContext = createContext<StoreValue | null>(null)

export function StoreProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [config, setConfig] = useState<LeBotConfig | null>(null)
  const [state, setState] = useState<AssistantState>('IDLE')
  const [level, setLevel] = useState<LevelEvent>({ level: 0, source: 'mic' })
  const [subtitle, setSubtitle] = useState('')
  const [backend, setBackend] = useState<BackendStatus>({ connected: false })
  const [calibration, setCalibration] = useState<StoreValue['calibration']>(null)

  const refreshConfig = useCallback(async () => {
    const next = await api.getConfig()
    setConfig(next)
  }, [])

  useEffect(() => {
    void refreshConfig()
    void api.backendStatus().then(setBackend)
    const unsubscribers = [
      api.onConfig(setConfig),
      api.onState((event) => setState(event.state)),
      api.onLevel(setLevel),
      api.onSubtitle((event: SubtitleEvent) => setSubtitle(event.text)),
      api.onBackend((status) => setBackend((previous) => ({ ...previous, ...status }))),
      api.onCalibration(setCalibration),
      api.onToast((event) => {
        const fn = event.variant === 'error' ? toast.error : event.variant === 'success' ? toast.success : toast
        fn(event.title, { description: event.description })
      })
    ]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [refreshConfig])

  const updateConfig = useCallback(async (patch: Partial<LeBotConfig>) => {
    const next = await api.updateConfig(patch)
    setConfig(next)
  }, [])

  const value = useMemo(
    () => ({ config, state, level, subtitle, backend, calibration, updateConfig, refreshConfig }),
    [config, state, level, subtitle, backend, calibration, updateConfig, refreshConfig]
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore must be used inside StoreProvider')
  return value
}

export type { StoreValue }