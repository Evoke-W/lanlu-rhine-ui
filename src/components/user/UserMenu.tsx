/**
 * UserMenu组件 - 头像位于顶栏最右侧；点击头像向左位移 3 图标单位，右侧平滑滑入 [语言、设置、退出]
 * @module UserMenu
 */

"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useLanguage } from "@/contexts/LanguageContext"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { LanguageButton } from "@/components/language/LanguageButton"
import { AudioToggleButton } from "@/components/audio/AudioToggleButton"
import { Upload, User, Settings, LogOut, BookOpen } from "lucide-react"
import { UploadDrawer } from "@/components/upload/UploadDrawer"
import { useAuth } from "@/contexts/AuthContext"
import { useUnlockTransition } from "@/contexts/UnlockTransitionContext"
import { dispatchRhineVaultBootNavigation } from "@/components/navigation/RhineRouteTransition"
import { playRhineSfx } from "@/lib/audio/rhine-sfx"
import { appEvents, AppEvents } from "@/lib/utils/events"
import { cn } from "@/lib/utils/utils"

interface UserMenuProps {
  /** Icons displayed immediately to the left of the Avatar (e.g. HomeViewMenu, ThemeToggle) */
  middleActions?: ReactNode
}

export function UserMenu({ middleActions }: UserMenuProps) {
  const { t } = useLanguage()
  const router = useRouter()
  const pathname = usePathname() ?? ""
  const { token, user, logout } = useAuth()
  const { startLogoutTransition } = useUnlockTransition()
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false)
  const [trayOpen, setTrayOpen] = useState(false)
  const clusterRef = useRef<HTMLDivElement | null>(null)

  const handleUploadComplete = (archiveId: string) => {
    appEvents.emit(AppEvents.UPLOAD_COMPLETED, archiveId)
  }

  // Click outside collapses the 3-icon avatar tray back off-screen right
  useEffect(() => {
    if (!trayOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (clusterRef.current && !clusterRef.current.contains(event.target as Node)) {
        setTrayOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTrayOpen(false)
    }
    window.addEventListener("pointerdown", onPointerDown)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("pointerdown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [trayOpen])

  // Close tray cleanly on route change
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setTrayOpen(false))
    return () => window.cancelAnimationFrame(raf)
  }, [pathname])

  // 未登录时直接展示通用图标（视图/主题/语言/音效）
  if (!token) {
    return (
      <div className="flex items-center gap-0.5 sm:gap-1">
        {middleActions}
        <LanguageButton />
        <AudioToggleButton />
      </div>
    )
  }

  const isLibraryActive = pathname === "/library" || pathname.startsWith("/library/")
  const isSettingsActive = pathname === "/settings" || pathname.startsWith("/settings/")
  const userLabel = `${user?.username || t("user.menu")} · ${t("user.loggedIn")}`
  const trayCurve = trayOpen
    ? "cubic-bezier(0.16, 1, 0.3, 1)"
    : "cubic-bezier(0.7, 0, 0.2, 1)"

  return (
    <>
      <div
        ref={clusterRef}
        className="flex items-center gap-0.5 sm:gap-1"
        data-testid="header-user-actions"
      >
        {/* Leading icons to the left of the Avatar: Upload, Library, ViewSwitch, Theme */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setUploadDialogOpen(true)}
          className="h-7 w-7 shrink-0 rounded-xs border border-transparent text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground sm:h-9 sm:w-9"
          title={t("upload.title")}
          aria-label={t("upload.title")}
        >
          <Upload className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => router.push("/library?tab=favorites")}
          className={cn(
            "h-7 w-7 shrink-0 rounded-xs border transition-colors sm:h-9 sm:w-9",
            isLibraryActive
              ? "border-border border-b-2 border-b-rhine-accent bg-accent/80 text-foreground"
              : "border-transparent text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground"
          )}
          title={t("navigation.library")}
          aria-label={t("navigation.library")}
          aria-current={isLibraryActive ? "page" : undefined}
        >
          <BookOpen className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </Button>

        {middleActions}

        {/* Rightmost Avatar Trigger: clicking pushes left icons & avatar left by 3 icon units */}
        <button
          type="button"
          data-sfx="none"
          data-testid="header-avatar-toggle"
          aria-expanded={trayOpen}
          title={userLabel}
          aria-label={userLabel}
          onClick={() => {
            setTrayOpen((prev) => {
              playRhineSfx(prev ? "panel-close" : "panel-open")
              return !prev
            })
          }}
          className={cn(
            "relative flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rhine-radius-control border bg-card/75 transition-colors sm:h-9 sm:w-9",
            trayOpen
              ? "border-rhine-accent ring-1 ring-rhine-accent/50"
              : "border-border/80 hover:border-foreground/60"
          )}
        >
          <Avatar className="h-6 w-6 rhine-radius-chip sm:h-8 sm:w-8">
            <AvatarImage
              src={user?.avatarAssetId ? `/api/assets/${user.avatarAssetId}` : ""}
              alt={user?.username || t("user.menu")}
              className="object-cover"
            />
            <AvatarFallback className="rhine-radius-chip bg-muted">
              <User className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </AvatarFallback>
          </Avatar>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 border border-card bg-rhine-accent sm:h-2 sm:w-2"
          />
        </button>

        {/* Collapsible 4-Icon Tray sliding in from off-screen right: [Language, Audio, Settings, Logout] */}
        <div
          data-testid="avatar-action-tray"
          data-expanded={trayOpen ? "true" : "false"}
          className={cn(
            "grid overflow-hidden transition-[grid-template-columns,opacity] duration-[360ms]",
            trayOpen ? "grid-cols-[1fr] opacity-100" : "grid-cols-[0fr] opacity-0 pointer-events-none"
          )}
          style={{ transitionTimingFunction: trayCurve }}
        >
          <div className="min-w-0 overflow-hidden">
            <div
              className={cn(
                "flex items-center gap-0.5 pl-0.5 transition-transform duration-[360ms] sm:gap-1 sm:pl-1",
                trayOpen ? "translate-x-0" : "translate-x-6"
              )}
              style={{ transitionTimingFunction: trayCurve }}
            >
              {/* 1. Language */}
              <LanguageButton />

              {/* 2. Audio SFX Toggle */}
              <AudioToggleButton />

              {/* 3. Settings */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setTrayOpen(false)
                  if (!isSettingsActive && dispatchRhineVaultBootNavigation("/settings", "to-settings")) {
                    return
                  }
                  router.push("/settings")
                }}
                className={cn(
                  "h-7 w-7 shrink-0 rhine-radius-control border transition-colors sm:h-9 sm:w-9",
                  isSettingsActive
                    ? "border-border border-b-2 border-b-rhine-accent bg-accent/80 text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground"
                )}
                title={t("user.settings")}
                aria-label={t("user.settings")}
                aria-current={isSettingsActive ? "page" : undefined}
              >
                <Settings className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </Button>

              {/* 3. Logout */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setTrayOpen(false)
                  startLogoutTransition(async () => {
                    await logout({ skipRedirect: true })
                    router.replace("/login")
                  })
                }}
                className="h-7 w-7 shrink-0 rhine-radius-control border border-transparent text-rhine-orange/90 hover:border-rhine-orange/50 hover:bg-rhine-orange/15 hover:text-rhine-orange sm:h-9 sm:w-9"
                title={t("user.logout")}
                aria-label={t("user.logout")}
              >
                <LogOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      <UploadDrawer
        open={uploadDialogOpen}
        onOpenChange={setUploadDialogOpen}
        onUploadComplete={handleUploadComplete}
      />
    </>
  )
}
