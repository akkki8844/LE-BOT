import { motion } from 'framer-motion'
import { Badge } from '@/components/ui/badge'
import { AssistantState } from '@/lib/types'
import { SPRING } from '@/lib/motion'

const CONFIG: Record<AssistantState, { label: string; variant: 'default' | 'secondary' | 'success' | 'warning'; dot: string }> = {
  IDLE: { label: 'IDLE', variant: 'secondary', dot: 'bg-white/40' },
  ARMED: { label: 'ARMED', variant: 'warning', dot: 'bg-amber-300' },
  LISTENING: { label: 'LISTENING', variant: 'default', dot: 'bg-violet-300' },
  THINKING: { label: 'THINKING', variant: 'default', dot: 'bg-violet-400' },
  SPEAKING: { label: 'SPEAKING', variant: 'success', dot: 'bg-fuchsia-300' }
}

export function StateBadge({ state, className = '' }: { state: AssistantState; className?: string }): React.ReactElement {
  const config = CONFIG[state]
  return (
    <Badge variant={config.variant} className={`gap-2 px-3 py-1 text-[11px] ${className}`}>
      <motion.span
        className={`h-1.5 w-1.5 rounded-full ${config.dot}`}
        animate={state === 'IDLE' ? { opacity: 0.6 } : { opacity: [0.45, 1, 0.45], scale: [1, 1.2, 1] }}
        transition={state === 'IDLE' ? SPRING : { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
      />
      {config.label}
    </Badge>
  )
}