import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-wide transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-violet-500/15 text-violet-200 border border-violet-400/25',
        secondary: 'bg-white/[0.05] text-muted-foreground border border-white/[0.08]',
        success: 'bg-emerald-500/10 text-emerald-300 border border-emerald-400/25',
        warning: 'bg-amber-500/10 text-amber-200 border border-amber-400/25',
        destructive: 'bg-red-500/10 text-red-300 border border-red-400/25',
        outline: 'border border-white/[0.12] text-foreground'
      }
    },
    defaultVariants: { variant: 'default' }
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps): React.ReactElement {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { badgeVariants }