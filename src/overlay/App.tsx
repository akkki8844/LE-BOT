import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { AssistantState, LeBotConfig, ToastEvent } from '@/lib/types'
import { EdgeGlow } from './components/EdgeGlow'
import { Notch } from './components/Notch'
import { Toasts } from './components/Toasts'

export default function App(): React.ReactElement {
  const [state, setState] = useState<AssistantState>('IDLE')
  const [level, setLevel] = useState(0)
  const [subtitle, setSubtitle] = useState('')
  const [toasts, setToasts] = useState<ToastEvent[]>([])
  const [config, setConfig] = useState<LeBotConfig | null>(null)
  const [glow, setGlow] = useState<LeBotConfig['glow']>({ enabled: true, intensity: 0.85 })
  const [hovered, setHovered] = useState(false)
  const [inputFocused, setInputFocused] = useState(false)
  const [manualExpanded, setManualExpanded] = useState(false)
  const [focusSignal, setFocusSignal] = useState(0)
  const [hotkeyLabel, setHotkeyLabel] = useState('Win+W')

  const pushToast = useCallback((toast: ToastEvent) => {
    setToasts((prev) => [...prev.filter((item) => item.id !== toast.id), toast].slice(-4))
  }, [])

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id))
  }, [])

  useEffect(() => {
    void api.getConfig().then((initial) => {
      setConfig(initial)
      setGlow(initial.glow)
    })
    const unsubscribers = [
      api.onConfig((next) => setConfig(next)),
      api.onGlow((next) => setGlow(next)),
      api.onState((event) => setState(event.state)),
      api.onLevel((event) => setLevel(Math.min(1, Math.max(0, event.level)))),
      api.onSubtitle((event) => {
        if (event.final) setSubtitle(event.text)
        else setSubtitle(event.text ?? '')
      }),
      api.onToast((toast) => pushToast(toast)),
      api.onHotkeyWake(() => {
        setManualExpanded(true)
        setFocusSignal((value) => value + 1)
      }),
      api.onFocusInput(() => {
        setManualExpanded(true)
        setFocusSignal((value) => value + 1)
      }),
      api.onExpand(() => setManualExpanded(true)),
      api.onCollapse(() => {
        setManualExpanded(false)
        setHovered(false)
        setSubtitle('')
      })
    ]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [pushToast])

  useEffect(() => {
    if (state !== 'IDLE') return undefined
    setManualExpanded(false)
    const timer = window.setTimeout(() => setSubtitle(''), 5000)
    if (!hovered && !inputFocused) void api.setInteractive(false)
    return () => window.clearTimeout(timer)
  }, [state, hovered, inputFocused])

  useEffect(() => {
    void api.currentHotkey().then((accelerator) => {
      if (accelerator) setHotkeyLabel(accelerator.replace('Super', 'Win').replace('CommandOrControl', 'Ctrl'))
    })
  }, [config])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      void api.cancelListening().catch(() => undefined)
      void api.stopSpeaking().catch(() => undefined)
      setManualExpanded(false)
      setHovered(false)
      setSubtitle('')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const expanded = state !== 'IDLE' || hovered || manualExpanded || inputFocused

  const handleHoverChange = useCallback(
    (next: boolean) => {
      setHovered(next)
      if (next) void api.setInteractive(true)
      else if (!inputFocused && state === 'IDLE') void api.setInteractive(false)
    },
    [inputFocused, state]
  )

  const handleInputFocus = useCallback(
    (focused: boolean) => {
      setInputFocused(focused)
      if (focused) {
        setManualExpanded(true)
        void api.setInteractive(true)
      } else if (!hovered && state === 'IDLE') {
        void api.setInteractive(false)
      }
    },
    [hovered, state]
  )

  const handleSubmit = useCallback(
    async (text: string) => {
      setManualExpanded(true)
      setSubtitle('')
      try {
        const result = await api.sendCommand(text)
        if (result && result.accepted === false) {
          pushToast({
            id: `command-${Date.now()}`,
            title: 'Command not accepted',
            description: 'The assistant is busy. Try again in a moment.',
            variant: 'error'
          })
        }
      } catch (error) {
        pushToast({
          id: `command-${Date.now()}`,
          title: 'Backend unavailable',
          description: String(error),
          variant: 'error'
        })
      }
    },
    [pushToast]
  )

  const handleDismiss = useCallback(() => {
    void api.cancelListening().catch(() => undefined)
    void api.stopSpeaking().catch(() => undefined)
    setManualExpanded(false)
    setHovered(false)
    setSubtitle('')
  }, [])

  const glowState = useMemo(() => glow ?? config?.glow ?? { enabled: true, intensity: 0.85 }, [glow, config])

  return (
    <div className="fixed inset-0 overflow-hidden">
      <EdgeGlow level={level} state={state} enabled={glowState.enabled} intensity={glowState.intensity} />
      <Notch
        state={state}
        level={level}
        subtitle={subtitle}
        expanded={expanded}
        focusSignal={focusSignal}
        hotkeyLabel={hotkeyLabel}
        wakeWindowSeconds={config?.wake.windowSeconds ?? 3}
        onHoverChange={handleHoverChange}
        onInputFocusChange={handleInputFocus}
        onSubmit={(text) => void handleSubmit(text)}
        onDismiss={handleDismiss}
        onOpenCommandCenter={() => void api.openCommandCenter()}
      />
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}