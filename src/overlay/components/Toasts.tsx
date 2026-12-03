import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { ToastEvent } from '@/lib/types'
import { SPRING } from '@/lib/motion'
import { Button } from '@/components/ui/button'

interface ToastsProps {
  toasts: ToastEvent[]
  onDismiss: (id: string) => void
}

function ToastItem({ toast, onDismiss }: { toast: ToastEvent; onDismiss: (id: string) => void }): React.ReactElement {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), 4500)
    return () => window.clearTimeout(timer)
  }, [toast.id, onDismiss])

  const Icon = toast.variant === 'error' ? AlertCircle : toast.variant === 'success' ? CheckCircle2 : Info
  const iconColor =
    toast.variant === 'error' ? 'text-red-300' : toast.variant === 'success' ? 'text-emerald-300' : 'text-violet-300'

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 24, scale: 0.97, filter: 'blur(6px)' }}
      animate={{ opacity: 1, x: 0, scale: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, x: 16, scale: 0.98, filter: 'blur(4px)' }}
      transition={SPRING}
      className="pointer-events-auto flex w-[340px] items-start gap-3 rounded-xl border border-white/[0.09] bg-[#0a0a0e]/95 p-3.5 shadow-2xl backdrop-blur-xl"
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium tracking-tight text-white/90">{toast.title}</p>
        {toast.description ? <p className="mt-0.5 text-[12px] leading-relaxed text-white/45">{toast.description}</p> : null}
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="-mr-1 -mt-1 h-6 w-6 text-white/30 hover:text-white"
        onClick={() => onDismiss(toast.id)}
      >
        <X className="h-3.5 w-3.5" />
      </Button>
    </motion.div>
  )
}

export function Toasts({ toasts, onDismiss }: ToastsProps): React.ReactElement {
  return (
    <div className="pointer-events-none fixed bottom-6 right-6 z-[60] flex flex-col gap-2.5">
      <AnimatePresence mode="popLayout" initial={false}>
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>
  )
}