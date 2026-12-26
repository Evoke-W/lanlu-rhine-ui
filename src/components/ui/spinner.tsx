'use client';

import { RhineMobius2DLogo } from "@/components/rhine-ui/RhineMobiusLogos"
import { cn } from "@/lib/utils/utils"

interface SpinnerProps {
  className?: string
  size?: "sm" | "md" | "lg"
}

const SIZE_WIDTHS: Record<NonNullable<SpinnerProps["size"]>, number> = {
  sm: 36,
  md: 54,
  lg: 76,
}

export function Spinner({ className, size = "md" }: SpinnerProps) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cn("inline-flex shrink-0 items-center justify-center align-middle", className)}
    >
      <RhineMobius2DLogo width={SIZE_WIDTHS[size]} surface="auto" accent="orange" active />
    </span>
  )
}