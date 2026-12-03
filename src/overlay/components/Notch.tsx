import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUp, Command, Settings2 } from 'lucide-react'
import { AssistantState } from '@/lib/types'
import { SPRING, SPRING_SNAPPY, fadeSlide } from '@/lib/motion'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ThinkingDots, Waveform } from './Waveform'

interface NotchProps {
  state: AssistantState
  level: number
  subtitle: string
  expanded: boolean
  focusSignal: number
  hotkeyLabel: string
  wakeWindowSeconds: number
  onHoverChange: (hovered: boolean) => void
  onInputFocusChange: (focused: boolean) => void
  onSubmit: (text: string) => void
  onDismiss: () => void
  onOpenCommandCenter: () => void
}

const STATUS: Record<AssistantState, { label: string; hint: string; dot: string }> = {
  IDLE: { label: 'LE Bot', hint: 'Ready', dot: 'bg-white/50' },
  ARMED: { label: 'Armed', hint: 'Say “LE Bot”', dot: 'bg-violet-300' },
  LISTENING: { label: 'Listening', hint: 'Speak your command', dot: 'bg-violet-300' },
  THINKING: { label: 'Thinking', hint: 'Routing through Fireworks', dot: 'bg-violet-500' },
  SPEAKING: { label: 'Speaking', hint: 'Tap Esc to stop', dot: 'bg-fuchsia-200' }
}

export function Notch({
  state,
  level,
  subtitle,
  expanded,
  focusSignal,
  hotkeyLabel,
  wakeWindowSeconds,
  onHoverChange,
  onInputFocusChange,
  onSubmit,
  onDismiss,
  onOpenCommandCenter
}: NotchProps): React.ReactElement {
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const subtitleRef = useRef<HTMLParagraphElement>(null)
  const status = STATUS[state]
  const showWaveform = state === 'LISTENING' || state === 'SPEAKING'

  useEffect(() => {
    const node = subtitleRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [subtitle])

  useEffect(() => {
    if (focusSignal > 0 && expanded) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 60)
      return () => window.clearTimeout(id)
    }
    return undefined
  }, [focusSignal, expanded])

  const submit = (): void => {
    const text = value.trim()
    if (!text) return
    onSubmit(text)
    setValue('')
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex flex-col items-center pt-[7px]">
      <motion.div
        layout
        transition={SPRING}
        onMouseEnter={() => onHoverChange(true)}
        onMouseLeave={() => onHoverChange(false)}
        className={`pointer-events-auto relative ${
          expanded
            ? 'w-[min(620px,86vw)] overflow-hidden rounded-[22px] border border-white/[0.1] bg-[#08070c]/95 shadow-[0_18px_70px_-12px_rgba(0,0,0,0.85),0_0_45px_-12px_rgba(147,51,234,0.35)] backdrop-blur-2xl'
            : 'h-[3px] w-[132px] overflow-visible rounded-full border border-white/[0.06] bg-gradient-to-r from-[#150b20] via-[#3B0764] to-[#6D28D9] shadow-[0_0_14px_rgba(109,40,217,0.35)]'
        }`}
        style={{ transformOrigin: 'top center' }}
      >
        {!expanded ? (
          <>
            {/* Invisible hit target: the visible pill stays 3px, but hovering is forgiving. */}
            <span className="absolute -inset-x-3 -inset-y-3" aria-hidden />
            <motion.span
              layoutId="notch-glint"
              className="absolute inset-y-0 left-1/2 w-8 -translate-x-1/2 rounded-full bg-violet-300/40 blur-[3px]"
              transition={SPRING}
            />
          </>
        ) : null}

        <AnimatePresence mode="popLayout" initial={false}>
          {expanded ? (
            <motion.div
              key="expanded"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={SPRING}
              className="flex flex-col"
            >
              <div className="flex items-center gap-3 px-4 pb-2 pt-3">
                <motion.span
                  layoutId="notch-glint"
                  className={`relative h-2 w-2 shrink-0 rounded-full ${status.dot}`}
                  transition={SPRING_SNAPPY}
                >
                  {state !== 'IDLE' ? (
                    <motion.span
                      className={`absolute inset-0 rounded-full ${status.dot}`}
                      animate={{ scale: [1, 2.1], opacity: [0.55, 0] }}
                      transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
                    />
                  ) : null}
                </motion.span>

                <div className="flex min-w-0 flex-1 items-baseline gap-2">
                  <span className="text-[13px] font-semibold tracking-tight text-white/95">{status.label}</span>
                  <span className="truncate text-[11px] text-white/40">{status.hint}</span>
                </div>

                <div className="flex h-6 items-center">
                  {showWaveform ? <Waveform level={level} active bars={22} /> : null}
                  {state === 'THINKING' ? <ThinkingDots /> : null}
                  {state === 'ARMED' ? (
                    <motion.div
                      className="h-[3px] w-16 overflow-hidden rounded-full bg-white/[0.08]"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                    >
                      <motion.div
                        className="h-full rounded-full bg-gradient-to-r from-violet-600 to-violet-300"
                        initial={{ width: '100%' }}
                        animate={{ width: '0%' }}
                        transition={{ duration: wakeWindowSeconds, ease: 'linear' }}
                      />
                    </motion.div>
                  ) : null}
                </div>
              </div>

              <AnimatePresence initial={false}>
                {subtitle ? (
                  <motion.div
                    key="subtitle"
                    variants={fadeSlide}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    className="px-4 pb-1"
                  >
                    <p
                      ref={subtitleRef}
                      className="max-h-[76px] overflow-y-auto pr-1 text-[13px] leading-relaxed text-white/75 [scrollbar-width:none]"
                    >
                      {subtitle}
                    </p>
                  </motion.div>
                ) : null}
              </AnimatePresence>

              <div className="flex items-center gap-2 px-3 pb-3 pt-1.5">
                <div className="relative flex-1">
                  <Command className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/30" />
                  <Input
                    ref={inputRef}
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        submit()
                      } else if (event.key === 'Escape') {
                        event.preventDefault()
                        onDismiss()
                      }
                    }}
                    placeholder="Type a command silently…"
                    className="h-8 border-white/[0.07] bg-white/[0.035] pl-8 text-[13px] placeholder:text-white/25"
                    spellCheck={false}
                    autoComplete="off"
                    onFocus={() => onInputFocusChange(true)}
                    onBlur={() => onInputFocusChange(false)}
                  />
                </div>
                <Button
                  size="icon"
                  className="h-8 w-8 shrink-0 rounded-lg"
                  onClick={submit}
                  disabled={!value.trim()}
                  aria-label="Send command"
                >
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 shrink-0 rounded-lg text-white/45 hover:text-white"
                  onClick={onOpenCommandCenter}
                  aria-label="Open Command Center"
                >
                  <Settings2 className="h-4 w-4" />
                </Button>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </motion.div>

      <AnimatePresence>
        {expanded ? (
          <motion.div
            key="caption"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={SPRING}
            className="pointer-events-none mt-2 flex items-center gap-1.5 text-[10px] font-medium tracking-wide text-white/30"
          >
            <span className="rounded border border-white/10 bg-black/30 px-1.5 py-0.5">{hotkeyLabel}</span>
            <span>to wake</span>
            <span className="text-white/15">·</span>
            <span>Esc to dismiss</span>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}