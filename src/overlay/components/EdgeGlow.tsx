import { motion } from 'framer-motion'
import { AssistantState } from '@/lib/types'
import { SPRING } from '@/lib/motion'

interface EdgeGlowProps {
  level: number
  state: AssistantState
  enabled: boolean
  intensity: number
}

const VIOLET = {
  deep: '59, 7, 100',
  mid: '109, 40, 217',
  bright: '147, 51, 234',
  soft: '192, 132, 252'
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

export function EdgeGlow({ level, state, enabled, intensity }: EdgeGlowProps): React.ReactElement | null {
  if (!enabled) return null

  const active = state !== 'IDLE'
  const stateGain =
    state === 'SPEAKING' ? 1.25 : state === 'LISTENING' ? 1.1 : state === 'THINKING' ? 0.95 : state === 'ARMED' ? 0.8 : 0.5
  const energy = clamp01(level * 2.4)
  const master = clamp01((0.3 + energy * 0.7) * intensity * stateGain)
  const edgeOpacity = 0.28 + master * 0.72
  const innerOpacity = 0.12 + master * 0.5

  const topGradient = `linear-gradient(180deg,
    rgba(${VIOLET.deep}, ${0.62 * intensity}) 0%,
    rgba(${VIOLET.mid}, ${0.4 * intensity}) 32%,
    rgba(${VIOLET.bright}, ${0.16 * intensity}) 64%,
    rgba(${VIOLET.bright}, 0) 100%)`
  const bottomGradient = `linear-gradient(0deg,
    rgba(${VIOLET.deep}, ${0.45 * intensity}) 0%,
    rgba(${VIOLET.mid}, ${0.25 * intensity}) 45%,
    rgba(${VIOLET.bright}, 0) 100%)`
  const leftGradient = `linear-gradient(90deg,
    rgba(${VIOLET.deep}, ${0.5 * intensity}) 0%,
    rgba(${VIOLET.mid}, ${0.24 * intensity}) 45%,
    rgba(${VIOLET.bright}, 0) 100%)`
  const rightGradient = `linear-gradient(270deg,
    rgba(${VIOLET.deep}, ${0.5 * intensity}) 0%,
    rgba(${VIOLET.mid}, ${0.24 * intensity}) 45%,
    rgba(${VIOLET.bright}, 0) 100%)`

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden">
      {/* Ambient breathing core — slow, subtle, always violet */}
      <motion.div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(120% 80% at 50% 0%, rgba(${VIOLET.mid}, 0.16) 0%, rgba(${VIOLET.deep}, 0.06) 42%, transparent 72%)`
        }}
        animate={{ opacity: active ? [0.55, 0.8, 0.55] : [0.28, 0.42, 0.28] }}
        transition={{ duration: active ? 3.4 : 6.5, repeat: Infinity, ease: 'easeInOut' }}
      />

      <motion.div
        className="absolute inset-x-0 top-0 h-[150px]"
        style={{ background: topGradient }}
        animate={{ opacity: edgeOpacity, scaleY: 1 + energy * 0.16 }}
        transition={SPRING}
      />
      <motion.div
        className="absolute inset-x-0 bottom-0 h-[100px]"
        style={{ background: bottomGradient }}
        animate={{ opacity: edgeOpacity * 0.8, scaleY: 1 + energy * 0.12 }}
        transition={SPRING}
      />
      <motion.div
        className="absolute inset-y-0 left-0 w-[120px]"
        style={{ background: leftGradient }}
        animate={{ opacity: edgeOpacity * 0.85, scaleX: 1 + energy * 0.14 }}
        transition={SPRING}
      />
      <motion.div
        className="absolute inset-y-0 right-0 w-[120px]"
        style={{ background: rightGradient }}
        animate={{ opacity: edgeOpacity * 0.85, scaleX: 1 + energy * 0.14 }}
        transition={SPRING}
      />

      {/* Crisp inner perimeter line + inner glow body */}
      <motion.div
        className="absolute inset-0"
        animate={{ opacity: innerOpacity }}
        transition={SPRING}
        style={{
          boxShadow: `inset 0 0 ${90 + energy * 90}px ${12 + energy * 26}px rgba(${VIOLET.mid}, ${0.2 * intensity}),
                      inset 0 0 0 1px rgba(${VIOLET.soft}, ${0.14 * intensity})`
        }}
      />

      {/* Corner blooms keep the perimeter continuous */}
      {[
        'left-0 top-0',
        'right-0 top-0',
        'left-0 bottom-0',
        'right-0 bottom-0'
      ].map((position) => (
        <motion.div
          key={position}
          className={`absolute h-[240px] w-[240px] ${position}`}
          style={{
            background: `radial-gradient(circle at ${position.includes('left') ? '0% ' : '100% '}${
              position.includes('top') ? '0%' : '100%'
            }, rgba(${VIOLET.bright}, ${0.2 * intensity}) 0%, transparent 68%)`
          }}
          animate={{ opacity: 0.35 + master * 0.65, scale: 1 + energy * 0.08 }}
          transition={SPRING}
        />
      ))}
    </div>
  )
}