import * as React from 'react'
import * as SwitchPrimitives from '@radix-ui/react-switch'
import { cn } from '@/lib/utils'

export const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      'peer inline-flex h-[22px] w-[40px] shrink-0 cursor-pointer items-center rounded-full border border-white/[0.1] transition-colors',
      'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-violet-500/70 disabled:cursor-not-allowed disabled:opacity-50',
      'data-[state=checked]:bg-violet-600 data-[state=unchecked]:bg-white/[0.07]',
      className
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        'pointer-events-none block h-[17px] w-[17px] rounded-full bg-white shadow-lg ring-0 transition-transform',
        'data-[state=checked]:translate-x-[19px] data-[state=unchecked]:translate-x-[2px]'
      )}
    />
  </SwitchPrimitives.Root>
))
Switch.displayName = SwitchPrimitives.Root.displayName