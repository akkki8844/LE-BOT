import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { SPRING_SNAPPY } from '@/lib/motion'

interface WaveformProps {
  level: number
  active: boolean
  bars?: number
  className?: string
}

export function Waveform({ level, active, bars = 26, className = '' }: WaveformProps): React.ReactElement {
  const history = useRef<number[]>(Array(bars).fill(0))
  const lastLevel = useRef(0)

  if (Math.abs(level - lastLevel.current) > 0.0001) {
    lastLevel.current = level
    history.current = [...history.current.slice(1), level]
  }

  useEffect(() => {
    if (!active) {
      history.current = Array(bars).fill(0)
      lastLevel.current = 0
    }
  }, [active, bars])

  return (
    <div className={`flex h-6 items-center gap-[2.5px] ${className}`} aria-hidden>
      {history.current.map((sample, index) => {
        const center = 1 - Math.abs(index - (bars - 1) / 2) / ((bars - 1) / 2)
        const envelope = 0.35 + center * 0.65
        const magnitude = active ? Math.min(1, sample * 3.1) * envelope : 0
        const height = 2.5 + magnitude * 20
        return (
          <motion.span
            key={index}
            className="w-[2px] rounded-full bg-gradient-to-t from-violet-600 via-violet-400 to-violet-200"
            animate={{ height, opacity: active ? 0.55 + magnitude * 0.45 : 0.25 }}
            transition={SPRING_SNAPPY}
            style={{ height: 2.5 }}
          />
        )
      })}
    </div>
  )
}

export function ThinkingDots(): React.ReactElement {
  return (
    <div className="flex items-center gap-1" aria-hidden>
      {[0, 1, 2].map((index) => (
        <motion.span
          key={index}
          className="h-1 w-1 rounded-full bg-violet-300"
          animate={{ opacity: [0.25, 1, 0.25], y: [0, -2, 0] }}
          transition={{ duration: 1.1, repeat: Infinity, delay: index * 0.16, ease: 'easeInOut' }}
        />
      ))}
    </div>
  )
}