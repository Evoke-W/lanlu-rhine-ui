"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { playRhineSfx } from "@/lib/audio/rhine-sfx"
import { cn } from "@/lib/utils/utils"

interface DialogProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
}

type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | 'fluid'

type DialogContextValue = {
  open: boolean
  onOpenChange?: (open: boolean) => void
  titleId?: string
  descriptionId?: string
}

const DialogContext = React.createContext<DialogContextValue | null>(null)

function useDialogContext() {
  const ctx = React.useContext(DialogContext)
  if (!ctx) throw new Error("Dialog components must be used within <Dialog />")
  return ctx
}

const emptySubscribe = () => () => {}

function useIsClient(): boolean {
  return React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )
}

const Dialog: React.FC<DialogProps> = ({ open = false, onOpenChange, children }) => {
  const mounted = useIsClient()
  const titleId = React.useId()
  const descriptionId = React.useId()

  return (
    <DialogContext.Provider value={{ open: !!open, onOpenChange, titleId, descriptionId }}>
      {mounted ? children : null}
    </DialogContext.Provider>
  )
}

const DialogHeader: React.FC<{ className?: string; children: React.ReactNode }> = ({
  className,
  children
}) => (
  <div className={cn("shrink-0 flex flex-col gap-1.5 text-center sm:text-left px-4 sm:px-6 pt-4 sm:pt-6 pb-4", className)}>
    {children}
  </div>
)

const DialogTitle: React.FC<{ className?: string; children: React.ReactNode }> = ({ 
  className, 
  children 
}) => {
  const { titleId } = useDialogContext()
  return (
    <h2 id={titleId} className={cn("text-lg font-semibold leading-none tracking-tight", className)}>
      {children}
    </h2>
  )
}

const DialogDescription: React.FC<{ className?: string; children: React.ReactNode }> = ({ 
  className, 
  children 
}) => {
  const { descriptionId } = useDialogContext()
  return (
    <p id={descriptionId} className={cn("text-sm text-muted-foreground", className)}>
      {children}
    </p>
  )
}

const DialogContent: React.FC<{
  className?: string
  children: React.ReactNode
  size?: DialogSize
  overlayClassName?: string
  showOverlay?: boolean
  instantPosition?: boolean
  style?: React.CSSProperties
}> = ({ className, children, size = 'md', overlayClassName, showOverlay = true, instantPosition = false, style }) => {
  const { open, onOpenChange, titleId, descriptionId } = useDialogContext()
  const mounted = useIsClient()
  const [isMobile, setIsMobile] = React.useState(false)
  const [prevOpen, setPrevOpen] = React.useState(open)
  const [exiting, setExiting] = React.useState(false)
  const [active, setActive] = React.useState(false)

  // Synchronously hold portal mounted when `open` flips true -> false so the close animation NEVER unmounts on frame 0
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (!open && prevOpen) {
      setExiting(true)
      setActive(false)
    } else if (open) {
      setExiting(false)
    }
  }

  const present = open || exiting

  React.useEffect(() => {
    if (!mounted) return
    const mql = window.matchMedia("(max-width: 639px)")
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches)
    setIsMobile(mql.matches)
    mql.addEventListener("change", onChange)
    return () => mql.removeEventListener("change", onChange)
  }, [mounted])

  // Drive frame-1 open glide and clean post-animation unmount on close
  React.useEffect(() => {
    if (!mounted) return
    if (open) {
      playRhineSfx('panel-open')
      let raf2 = 0
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setActive(true)
        })
      })
      return () => {
        window.cancelAnimationFrame(raf1)
        if (raf2) window.cancelAnimationFrame(raf2)
      }
    }

    if (!exiting) return
    playRhineSfx('panel-close')
    const t = window.setTimeout(() => setExiting(false), 210)
    return () => {
      window.clearTimeout(t)
    }
  }, [exiting, mounted, open])

  React.useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange?.(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, onOpenChange])

  // 在未挂载时不渲染任何内容，避免水合不匹配
  if (!mounted || !present) return null

  // 尺寸映射
  const sizeClasses = {
    sm: 'max-w-modal-sm',
    md: 'max-w-modal-md',
    lg: 'max-w-modal-lg',
    xl: 'max-w-modal-xl',
    fluid: 'w-[92vw] max-w-modal-xl'
  }

  // Portal to body so nested dialogs still cover the full viewport.
  const content = (
    <div
      className={cn(
        "fixed inset-0 h-dvh z-modal-overlay flex motion-reduce:transition-none",
        isMobile
          ? "items-end justify-center px-2.5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]"
          : "items-center justify-center p-4 sm:p-6"
      )}
      onWheel={(e) => e.stopPropagation()}
    >
      {showOverlay ? (
        <div
          className={cn(
            "fixed inset-0 bg-black/35 dark:bg-black/60 backdrop-blur-sm transition-opacity ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            active ? "duration-[220ms] opacity-100" : "duration-[180ms] opacity-0 pointer-events-none",
            overlayClassName
          )}
          onClick={() => onOpenChange?.(false)}
          onWheel={(e) => e.stopPropagation()}
        />
      ) : null}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        style={{
          ...style,
          transformOrigin: isMobile ? 'bottom center' : 'center center',
          transform: active
            ? 'translate3d(0, 0, 0) scale(1)'
            : open && instantPosition
              ? 'translate3d(0, 0, 0) scale(1)'
              : isMobile
                ? 'translate3d(0, 24px, 0) scale(0.96)'
                : 'translate3d(0, 10px, 0) scale(0.95)',
          opacity: active ? 1 : 0,
          transition: active
            ? `transform ${isMobile ? 280 : 240}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${isMobile ? 220 : 200}ms cubic-bezier(0.22, 1, 0.36, 1)`
            : 'transform 185ms cubic-bezier(0.32, 0.72, 0, 1), opacity 165ms cubic-bezier(0.32, 0.72, 0, 1)',
        }}
        className={cn(
          "rhine-glass-overlay rhine-radius-dialog relative z-modal-content w-full border border-border/85 border-t-2 border-t-rhine-accent overflow-hidden flex flex-col will-change-transform motion-reduce:transition-none",
          !active && "pointer-events-none",
          isMobile
            ? "max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-2.5rem)]"
            : cn("max-h-[min(86dvh,calc(100dvh-3rem))]", sizeClasses[size]),
          className
        )}
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        {isMobile && <div className="mx-auto mt-2 h-1.5 w-12 shrink-0 rounded-full bg-muted" />}
        {children}
      </div>
    </div>
  )

  if (typeof document === "undefined") return null
  return createPortal(content, document.body)
}

const DialogBody: React.FC<{ className?: string; children: React.ReactNode }> = ({
  className,
  children
}) => (
  <div className={cn("flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-5", className)}>
    {children}
  </div>
)

const DialogFooter: React.FC<{ className?: string; children: React.ReactNode }> = ({
  className,
  children
}) => (
  <div className={cn(
    "mt-auto shrink-0 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end px-4 sm:px-6 pt-4 pb-6 border-t",
    className
  )}>
    {children}
  </div>
)

const DialogTrigger: React.FC<{
  className?: string
  children: React.ReactNode
  asChild?: boolean
}> = ({ className, children, asChild }) => {
  const { onOpenChange } = useDialogContext()

  if (asChild && React.isValidElement(children)) {
    const child = children as React.ReactElement<{
      className?: string
      onClick?: React.MouseEventHandler<HTMLElement>
    }>
    return React.cloneElement(child, {
      className: cn(child.props.className, className),
      onClick: (e: React.MouseEvent<HTMLElement>) => {
        child.props.onClick?.(e)
        if (!e?.defaultPrevented) onOpenChange?.(true)
      },
    })
  }

  return (
    <button type="button" className={cn(className)} onClick={() => onOpenChange?.(true)}>
      {children}
    </button>
  )
}

export {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogContent,
  DialogBody,
  DialogFooter,
  DialogTrigger,
}
