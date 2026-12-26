"use client"

import * as React from "react"
import * as SwitchPrimitives from "@radix-ui/react-switch"

import { cn } from "@/lib/utils/utils"

const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    data-rhine-switch="root"
    className={cn(
      "peer inline-flex h-[25px] w-[48px] shrink-0 cursor-pointer items-center rounded-none border border-foreground/85 p-[2px] transition-[background-color,border-color,transform,border-radius] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.95] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-40 data-[state=checked]:bg-foreground data-[state=unchecked]:bg-transparent",
      className
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      data-rhine-switch="thumb"
      className={cn(
        "pointer-events-none block h-[19px] w-[14px] rounded-none shadow-none ring-0 transition-[transform,translate,background-color,border-radius] duration-[180ms] ease-[cubic-bezier(0.23,1,0.32,1)] data-[state=checked]:translate-x-[var(--rhine-switch-shift,28px)] data-[state=checked]:bg-rhine-accent data-[state=unchecked]:translate-x-0 data-[state=unchecked]:bg-foreground"
      )}
    />
  </SwitchPrimitives.Root>
))
Switch.displayName = SwitchPrimitives.Root.displayName

export { Switch }