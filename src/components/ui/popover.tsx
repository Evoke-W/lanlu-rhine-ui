"use client"

import * as React from "react"
import * as PopoverPrimitive from "@radix-ui/react-popover"

import { cn } from "@/lib/utils/utils"
import { playRhineSfx } from "@/lib/audio/rhine-sfx"

const Popover: React.FC<React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Root>> = ({
  onOpenChange,
  ...props
}) => (
  <PopoverPrimitive.Root
    onOpenChange={(nextOpen) => {
      playRhineSfx(nextOpen ? "panel-open" : "panel-close")
      onOpenChange?.(nextOpen)
    }}
    {...props}
  />
)

const PopoverTrigger = PopoverPrimitive.Trigger

const PopoverAnchor = PopoverPrimitive.Anchor

const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = "center", sideOffset = 4, ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      className={cn(
        // Use a z-index above our custom dialog overlay/content so Popover menus work inside modals.
        "rhine-apple-popover rhine-glass-overlay rhine-radius-panel z-tooltip w-72 border border-border/85 p-4 text-popover-foreground outline-hidden origin-(--radix-popover-content-transform-origin)",
        className
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
))
PopoverContent.displayName = PopoverPrimitive.Content.displayName

export { Popover, PopoverTrigger, PopoverAnchor, PopoverContent }
