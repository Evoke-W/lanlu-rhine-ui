"use client"

import { useState, useRef, useEffect, useLayoutEffect, useMemo, type ReactNode } from "react"
import { useLanguage } from "@/contexts/LanguageContext"
import { useRhineAppearance } from "@/contexts/RhineAppearanceContext"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Progress } from "@/components/ui/progress"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ArchiveService, DownloadProgressCallback } from "@/lib/services/archive-service"
import { CategoryService, type Category } from "@/lib/services/category-service"
import { Upload, FileText, X, CheckCircle, AlertCircle, Plus, Download, FolderOpen, RefreshCw, GripVertical } from "lucide-react"
import { playRhineSfx } from "@/lib/audio/rhine-sfx"
import { cn } from "@/lib/utils/utils"

const UPLOAD_DRAWER_WIDTH_STORAGE_KEY = "rhine.uploadDrawerWidth"
const UPLOAD_DRAWER_DEFAULT_WIDTH = 520
const UPLOAD_DRAWER_MIN_WIDTH = 390
const UPLOAD_DRAWER_MAX_WIDTH = 960

// YHMX Fig 5 stepped diagonal cut (`bench.css` `.spec-paper`):
// Outer stepped clip carries the accent stripe on upper (0%-29%) & lower (67%-100%) edges,
// while stepping inward across the middle notch (29%-67%) so the nested straight-edge card surface
// clips cleanly with ZERO accent stripe in the recessed middle notch.
const STEPPED_ACCENT_CLIP =
  "polygon(76px 0%, 100% 0%, 100% 100%, 0px 100%, 25px 67%, 37px 65%, 64px 31%, 54px 29%)"
const STEPPED_SURFACE_CLIP =
  "polygon(81px 0%, 100% 0%, 100% 100%, 5px 100%)"

// Exact equal left & right perpendicular margin (24px matches `pr-6` on the right edge)
const DRAWER_SIDE_MARGIN = 24
// Inner visible left card boundary along the recessed diagonal slope (x = 86 - 76 * y/H)
function computeDrawerLeftRail(yPx: number, drawerHeight: number): number {
  const h = Math.max(480, drawerHeight)
  const ratio = Math.min(1, Math.max(0, yPx / h))
  return 86 - 76 * ratio + DRAWER_SIDE_MARGIN
}

interface RhineSlantedFrameProps {
  enabled: boolean
  viewportHeight: number
  scrollContainerRef: React.RefObject<HTMLDivElement | null>
  dashed?: boolean
  highlighted?: boolean
  strokeClassName?: string
  fillClassName?: string
  className?: string
  innerClassName?: string
  children: ReactNode
  onDragOver?: React.DragEventHandler<HTMLDivElement>
  onDragLeave?: React.DragEventHandler<HTMLDivElement>
  onDrop?: React.DragEventHandler<HTMLDivElement>
  testId?: string
}

/**
 * Precision trapezoid container whose left edge tracks the UploadDrawer's exact stepped diagonal cut
 * with the same 24px perpendicular clearance as the right edge (`pr-6`), rendering a razor-sharp
 * SVG dashed or solid slanted border so content never overhangs or collides with the drag handle.
 */
function RhineSlantedFrame({
  enabled,
  viewportHeight,
  scrollContainerRef,
  dashed = false,
  highlighted = false,
  strokeClassName,
  fillClassName,
  className,
  innerClassName,
  children,
  onDragOver,
  onDragLeave,
  onDrop,
  testId,
}: RhineSlantedFrameProps) {
  const { cornerMetrics } = useRhineAppearance()
  const outerRef = useRef<HTMLDivElement | null>(null)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [geom, setGeom] = useState<{ botLeft: number; slant: number; w: number; h: number }>({
    botLeft: 70,
    slant: 16,
    w: 380,
    h: 180,
  })

  useLayoutEffect(() => {
    if (!enabled) return
    const outer = outerRef.current
    const box = boxRef.current
    if (!outer || !box) return

    let rafId = 0
    const measure = () => {
      rafId = 0
      const sheet = scrollContainerRef.current?.closest('[data-radix-dialog-content], [role="dialog"]') as HTMLElement | null
      const sheetRect = sheet ? sheet.getBoundingClientRect() : { top: 0, height: viewportHeight }
      const boxRect = box.getBoundingClientRect()
      if (boxRect.width < 10 || boxRect.height < 10) return

      const drawerH = Math.max(480, sheetRect.height || viewportHeight)
      const yTop = boxRect.top - sheetRect.top
      const yBot = boxRect.bottom - sheetRect.top
      const topLeft = computeDrawerLeftRail(yTop, drawerH)
      const botLeft = computeDrawerLeftRail(yBot, drawerH)
      const slant = Math.max(0, topLeft - botLeft)
      const next = {
        botLeft: Math.round(botLeft),
        slant: Math.round(slant * 10) / 10,
        w: Math.round(boxRect.width),
        h: Math.round(boxRect.height),
      }
      setGeom((prev) =>
        prev.botLeft === next.botLeft &&
        Math.abs(prev.slant - next.slant) < 0.4 &&
        prev.w === next.w &&
        prev.h === next.h
          ? prev
          : next
      )
    }

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(measure)
    }

    measure()
    const ro = new ResizeObserver(schedule)
    ro.observe(outer)
    ro.observe(box)
    const scroller = scrollContainerRef.current
    scroller?.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule, { passive: true })
    return () => {
      ro.disconnect()
      scroller?.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [enabled, scrollContainerRef, viewportHeight])

  if (!enabled) {
    return (
      <div
        data-testid={testId}
        className={cn(
          dashed ? "rhine-radius-card border-2 border-dashed" : "rhine-radius-card border",
          highlighted ? "border-rhine-accent bg-rhine-accent/10" : "border-border",
          innerClassName,
          className
        )}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {children}
      </div>
    )
  }

  const s = geom.slant
  const w = Math.max(40, geom.w)
  const h = Math.max(24, geom.h)
  const inset = dashed ? 1.25 : 0.75
  const isRounded = cornerMetrics.mode === "rounded" && cornerMetrics.cardPx > 0
  const r = isRounded
    ? Math.min(cornerMetrics.cardPx, Math.floor((h - inset * 2) / 2) - 1, Math.floor((w - s - inset * 2) / 2) - 1, 24)
    : 0
  const p0x = s + inset
  const p0y = inset
  const p1x = w - inset
  const p1y = inset
  const p2x = w - inset
  const p2y = h - inset
  const p3x = inset
  const p3y = h - inset
  const edgeLen = Math.max(1, Math.hypot(p0x - p3x, p0y - p3y))
  const ux = (p0x - p3x) / edgeLen
  const uy = (p0y - p3y) / edgeLen
  const roundedPathD =
    r > 0
      ? [
          `M ${(p0x + r).toFixed(1)},${p0y.toFixed(1)}`,
          `L ${(p1x - r).toFixed(1)},${p1y.toFixed(1)}`,
          `Q ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p1x.toFixed(1)},${(p1y + r).toFixed(1)}`,
          `L ${p2x.toFixed(1)},${(p2y - r).toFixed(1)}`,
          `Q ${p2x.toFixed(1)},${p2y.toFixed(1)} ${(p2x - r).toFixed(1)},${p2y.toFixed(1)}`,
          `L ${(p3x + r).toFixed(1)},${p3y.toFixed(1)}`,
          `Q ${p3x.toFixed(1)},${p3y.toFixed(1)} ${(p3x + ux * r).toFixed(1)},${(p3y + uy * r).toFixed(1)}`,
          `L ${(p0x - ux * r).toFixed(1)},${(p0y - uy * r).toFixed(1)}`,
          `Q ${p0x.toFixed(1)},${p0y.toFixed(1)} ${(p0x + r).toFixed(1)},${p0y.toFixed(1)}`,
          "Z",
        ].join(" ")
      : ""
  const polygonPoints = `${p0x.toFixed(1)},${p0y.toFixed(1)} ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)} ${p3x.toFixed(1)},${p3y.toFixed(1)}`
  const clipPoly = `polygon(${s.toFixed(1)}px 0%, 100% 0%, 100% 100%, 0px 100%)`

  return (
    <div
      ref={outerRef}
      style={{ paddingLeft: `${geom.botLeft}px` }}
      className={cn("w-full", className)}
    >
      <div
        ref={boxRef}
        data-testid={testId}
        data-slant-px={s.toFixed(1)}
        data-left-inset={geom.botLeft}
        className="relative w-full"
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {/* Clipped background fill */}
        {!isRounded ? (
          <div
            aria-hidden="true"
            style={{ clipPath: clipPoly }}
            className={cn(
              "pointer-events-none absolute inset-0 transition-colors",
              highlighted ? "bg-rhine-accent/10" : fillClassName || "bg-transparent"
            )}
          />
        ) : null}
        {/* Razor-sharp SVG trapezoid border (mitered at 0%, smoothly rounded corners in rounded mode) */}
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="none"
          className={cn(
            "pointer-events-none absolute inset-0 h-full w-full overflow-visible transition-colors",
            highlighted
              ? "text-rhine-accent"
              : strokeClassName || "text-foreground/28 hover:text-foreground/45"
          )}
        >
          {r > 0 ? (
            <path
              d={roundedPathD}
              fill={highlighted ? "hsl(var(--rhine-accent) / 0.1)" : "none"}
              stroke="currentColor"
              strokeWidth={dashed ? 1.6 : 1.15}
              strokeDasharray={dashed ? "6 4" : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : (
            <polygon
              points={polygonPoints}
              fill="none"
              stroke="currentColor"
              strokeWidth={dashed ? 1.6 : 1.15}
              strokeDasharray={dashed ? "6 4" : undefined}
              strokeLinejoin="miter"
            />
          )}
        </svg>
        {/* Content padded clear of the slanted left edge */}
        <div
          style={{ paddingLeft: `${Math.round(s) + 16}px` }}
          className={cn("relative z-10 pr-4", innerClassName)}
        >
          {children}
        </div>
      </div>
    </div>
  )
}

interface UploadFile {
  id: string
  file: File
  progress: number
  status: "queued" | "uploading" | "success" | "error" | "fileExists"
  error?: string
}

interface DownloadTask {
  id: string
  url: string
  progress: number
  status: "downloading" | "success" | "error"
  error?: string
  message?: string
}

interface UploadDrawerProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onUploadComplete?: (archiveId: string) => void
  trigger?: React.ReactNode
}

export function UploadDrawer({ open: controlledOpen, onOpenChange, onUploadComplete, trigger }: UploadDrawerProps) {
  const { t } = useLanguage()
  const { error: showError } = useToast()
  const [internalOpen, setInternalOpen] = useState(false)
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen
  const setOpen = onOpenChange || setInternalOpen
  const [uploadFiles, setUploadFiles] = useState<UploadFile[]>([])
  const [downloadTasks, setDownloadTasks] = useState<DownloadTask[]>([])
  const [urlInput, setUrlInput] = useState("")
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("")
  const [loadingCategories, setLoadingCategories] = useState(false)
  const [hasCompletedTasks, setHasCompletedTasks] = useState(false)
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({})
  const [drawerWidth, setDrawerWidth] = useState<number>(UPLOAD_DRAWER_DEFAULT_WIDTH)
  const [isResizingDrawer, setIsResizingDrawer] = useState(false)
  const [isDesktopViewport, setIsDesktopViewport] = useState(false)
  const [viewportHeight, setViewportHeight] = useState(900)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const resizeStartRef = useRef<{ startX: number; startWidth: number } | null>(null)
  const selectedCategoryInternalId = categories.find(cat => cat.catid === selectedCategoryId)?.id

  // Exact diagonal cut angle matching STEPPED_ACCENT_CLIP (76px horizontal run over viewportHeight)
  const cutTiltDeg = useMemo(() => {
    const h = Math.max(480, viewportHeight)
    return Math.min(9.5, Math.max(3.5, (Math.atan2(76, h) * 180) / Math.PI))
  }, [viewportHeight])

  useEffect(() => {
    if (typeof window === "undefined") return
    const mql = window.matchMedia("(min-width: 640px)")
    const syncViewport = () => {
      setIsDesktopViewport(mql.matches)
      setViewportHeight(window.innerHeight || 900)
      setDrawerWidth((prev) => {
        const maxAllowed = Math.min(UPLOAD_DRAWER_MAX_WIDTH, Math.max(UPLOAD_DRAWER_MIN_WIDTH, window.innerWidth - 48))
        return Math.min(Math.max(UPLOAD_DRAWER_MIN_WIDTH, prev), maxAllowed)
      })
    }

    const rafId = window.requestAnimationFrame(() => {
      try {
        const saved = Number(window.localStorage.getItem(UPLOAD_DRAWER_WIDTH_STORAGE_KEY))
        if (Number.isFinite(saved) && saved >= UPLOAD_DRAWER_MIN_WIDTH) {
          const maxAllowed = Math.min(UPLOAD_DRAWER_MAX_WIDTH, Math.max(UPLOAD_DRAWER_MIN_WIDTH, window.innerWidth - 48))
          setDrawerWidth(Math.min(saved, maxAllowed))
        }
      } catch {
        // Ignore storage errors
      }
      setIsDesktopViewport(mql.matches)
      setViewportHeight(window.innerHeight || 900)
    })

    mql.addEventListener("change", syncViewport)
    window.addEventListener("resize", syncViewport)
    return () => {
      window.cancelAnimationFrame(rafId)
      mql.removeEventListener("change", syncViewport)
      window.removeEventListener("resize", syncViewport)
    }
  }, [])

  const handleResizePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isDesktopViewport) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    resizeStartRef.current = { startX: event.clientX, startWidth: drawerWidth }
    setIsResizingDrawer(true)
    playRhineSfx("click", { volume: 0.4 })
  }

  const handleResizePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeStartRef.current) return
    const deltaX = resizeStartRef.current.startX - event.clientX
    const maxAllowed = Math.min(
      UPLOAD_DRAWER_MAX_WIDTH,
      Math.max(UPLOAD_DRAWER_MIN_WIDTH, window.innerWidth - 48)
    )
    const nextWidth = Math.round(
      Math.min(maxAllowed, Math.max(UPLOAD_DRAWER_MIN_WIDTH, resizeStartRef.current.startWidth + deltaX))
    )
    setDrawerWidth(nextWidth)
  }

  const handleResizePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeStartRef.current) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    resizeStartRef.current = null
    setIsResizingDrawer(false)
    try {
      window.localStorage.setItem(UPLOAD_DRAWER_WIDTH_STORAGE_KEY, String(drawerWidth))
    } catch {
      // Ignore storage errors
    }
  }

  const supportedFormats = [
    ".zip", ".rar", ".7z", ".tar", ".gz", ".pdf", ".epub", ".mobi", ".cbz", ".cbr",
    // 分卷归档入口文件
    ".001", ".z01", ".part1.rar", ".part01.rar", ".r00",
  ]

  const sortedUploadFiles = useMemo(() => {
    return [...uploadFiles].sort((a, b) => {
      // "fileExists" 需要优先展示，便于用户尽快处理强制覆盖
      if (a.status === "fileExists" && b.status !== "fileExists") {
        return -1
      }
      if (a.status !== "fileExists" && b.status === "fileExists") {
        return 1
      }

      const aIsCompletedOrError = a.status === "success" || a.status === "error"
      const bIsCompletedOrError = b.status === "success" || b.status === "error"

      if (aIsCompletedOrError !== bIsCompletedOrError) {
        return aIsCompletedOrError ? 1 : -1
      }

      if (a.progress !== b.progress) {
        return b.progress - a.progress
      }

      return 0
    })
  }, [uploadFiles])

  const uploadStatusCounts = useMemo(() => {
    return uploadFiles.reduce((counts, file) => {
      if (file.status === "success") {
        counts.success += 1
      }
      if (file.status === "error" || file.status === "fileExists") {
        counts.failed += 1
      }
      counts.total += 1
      return counts
    }, {
      success: 0,
      failed: 0,
      total: 0
    })
  }, [uploadFiles])

  const sortedDownloadTasks = useMemo(() => {
    return [...downloadTasks].sort((a, b) => {
      const aIsCompletedOrError = a.status === "success" || a.status === "error"
      const bIsCompletedOrError = b.status === "success" || b.status === "error"

      if (aIsCompletedOrError !== bIsCompletedOrError) {
        return aIsCompletedOrError ? 1 : -1
      }

      if (a.progress !== b.progress) {
        return b.progress - a.progress
      }

      return 0
    })
  }, [downloadTasks])

  // 加载分类列表
  useEffect(() => {
    const loadCategories = async () => {
      try {
        setLoadingCategories(true)
        const cats = await CategoryService.getAllCategories()
        const enabledCats = cats.filter(cat => cat.enabled)
        setCategories(enabledCats)
        // 如果有可用的分类且当前未选择，自动选择第一个
        if (enabledCats.length > 0) {
          setSelectedCategoryId((prev) => prev || enabledCats[0].catid)
        }
      } catch (error) {
        console.error("Failed to load categories:", error)
      } finally {
        setLoadingCategories(false)
      }
    }

    if (open) {
      loadCategories()
    }
  }, [open])

  const handleFileSelect = (files: FileList | null) => {
    if (!files) return

    // 检查是否已选择分类
    if (!selectedCategoryId) {
      showError("请先选择要上传到的分类")
      return
    }
    if (!selectedCategoryInternalId) {
      showError("分类信息无效，请刷新后重试")
      return
    }

    Array.from(files).forEach(file => {
      const fileName = file.name.toLowerCase()
      // 先用完整文件名后缀匹配（支持多段扩展名如 .zip.part.001）
      const fullMatch = supportedFormats.some(ext => fileName.endsWith(ext))
      // 再用最后一段扩展名匹配（单段如 .zip .rar）
      const lastExt = fileName.split(".").pop() || ""
      const extMatch = supportedFormats.includes("." + lastExt)
      // 分卷后缀（.001-.999, .z01-.z99, .r00-.r99）
      const volumeMatch = /\.(?:\d{2,3}|z\d{2}|r\d{2})$/.test(fileName)
      if (fullMatch || extMatch || volumeMatch) {
        const uploadFile: UploadFile = {
          id: Math.random().toString(36).substr(2, 9),
          file,
          progress: 0,
          status: "queued"
        }
        setUploadFiles(prev => [...prev, uploadFile])
        // 立即开始上传
        startUpload(uploadFile)
      }
    })
  }

  const startUpload = async (uploadFile: UploadFile, overwrite: boolean = false) => {
    try {
      const result = await ArchiveService.uploadArchiveWithChunks(uploadFile.file, {
        title: uploadFile.file.name.replace(/\.[^/.]+$/, ""),
        categoryId: selectedCategoryInternalId,
        overwrite
      }, {
        onProgress: (progress) => {
          setUploadFiles(prev => prev.map(f =>
            f.id === uploadFile.id ? { ...f, progress } : f
          ))
        },
        onStatusChange: (stage) => {
          setUploadFiles(prev => prev.map(f => {
            if (f.id !== uploadFile.id) {
              return f
            }
            if (stage === "queued") {
              return { ...f, status: "queued", progress: 0 }
            }
            return { ...f, status: "uploading" }
          }))
        },
        onChunkComplete: () => {
          // Chunk upload progress callback
        },
        onError: (error, chunkIndex) => {
          console.error(`文件 ${uploadFile.id} 分片上传错误:`, error, chunkIndex)
        }
      })

      setUploadFiles(prev => prev.map(f => {
        if (f.id === uploadFile.id) {
          if (result.success && result.taskId) {
            setHasCompletedTasks(true)
            return { ...f, progress: 100, status: "success" }
          } else if (result.fileExists) {
            // 文件已存在，显示强制上传按钮
            return { ...f, status: "fileExists", error: result.error || "文件已存在" }
          } else {
            return { ...f, status: "error", error: result.error || t("upload.uploadFailed") }
          }
        }
        return f
      }))
    } catch {
      setUploadFiles(prev => prev.map(f =>
        f.id === uploadFile.id ? { ...f, status: "error", error: t("upload.uploadFailed") } : f
      ))
    }
  }

  // 强制上传（覆盖已存在的文件）
  const forceUpload = (uploadFile: UploadFile) => {
    // 重置状态为排队中
    setUploadFiles(prev => prev.map(f =>
      f.id === uploadFile.id ? { ...f, status: "queued", progress: 0, error: undefined } : f
    ))
    // 以 overwrite=true 重新上传
    startUpload(uploadFile, true)
  }

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    handleFileSelect(event.target.files)
    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }
  }

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(true)
  }

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)
    
    handleFileSelect(event.dataTransfer.files)
  }

  const removeFile = (id: string) => {
    setUploadFiles(prev => prev.filter(file => file.id !== id))
  }

  const removeDownloadTask = (id: string) => {
    setDownloadTasks(prev => prev.filter(task => task.id !== id))
  }

  const startDownload = async (url: string) => {
    // 检查是否已选择分类
    if (!selectedCategoryId) {
      showError("请先选择要下载到的分类")
      return
    }
    if (!selectedCategoryInternalId) {
      showError("分类信息无效，请刷新后重试")
      return
    }

    const task: DownloadTask = {
      id: Math.random().toString(36).substr(2, 9),
      url,
      progress: 0,
      status: "downloading"
    }
    setDownloadTasks(prev => [...prev, task])

    try {
      const callbacks: DownloadProgressCallback = {
        onProgress: (progress) => {
          setDownloadTasks(prev => prev.map(t =>
            t.id === task.id ? { ...t, progress } : t
          ))
        },
        onTaskUpdate: (taskUpdate) => {
          setDownloadTasks(prev => prev.map(t =>
            t.id === task.id ? { ...t, message: taskUpdate.message, progress: taskUpdate.progress } : t
          ))
        },
        onComplete: (result) => {
          if (result.success) {
            setDownloadTasks(prev => prev.map(t =>
              t.id === task.id ? { ...t, status: "success", progress: 100 } : t
            ))
            setHasCompletedTasks(true)
          } else {
            setDownloadTasks(prev => prev.map(t =>
              t.id === task.id ? { ...t, status: "error", error: result.error || "下载失败" } : t
            ))
          }
        },
        onError: (error) => {
          setDownloadTasks(prev => prev.map(t =>
            t.id === task.id ? { ...t, status: "error", error } : t
          ))
        }
      }

      await ArchiveService.downloadFromUrl(url, { categoryId: selectedCategoryInternalId }, callbacks)
    } catch {
      setDownloadTasks(prev => prev.map(t =>
        t.id === task.id ? { ...t, status: "error", error: "下载失败" } : t
      ))
    }
  }

  const handleAddDownloadUrls = () => {
    const urlLines = urlInput.split('\n').filter(url => url.trim()).map(url => url.trim())
    urlLines.forEach(url => {
      startDownload(url)
    })
    setUrlInput("")
  }

  const clearAll = () => {
    setUploadFiles([])
    setDownloadTasks([])
    setSelectedCategoryId("")
  }

  const hasActiveTransfers = () => {
    const uploadingFiles = uploadFiles.filter(file => file.status === "uploading" || file.status === "queued")
    const downloadingTasks = downloadTasks.filter(task => task.status === "downloading")
    return uploadingFiles.length > 0 || downloadingTasks.length > 0
  }

  const closeDrawerAndRefresh = () => {
    if (hasCompletedTasks) {
      onUploadComplete?.("")
      setHasCompletedTasks(false)
    }
    setOpen(false)
    clearAll()
  }

  const handleSheetOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      if (hasActiveTransfers()) {
        return
      }
      closeDrawerAndRefresh()
      return
    }
    setOpen(true)
  }

  return (
    <Sheet open={open} onOpenChange={handleSheetOpenChange}>
      {trigger && <SheetTrigger asChild>{trigger}</SheetTrigger>}
      <SheetContent
        side="right"
        overlayClassName={
          isDesktopViewport
            ? "bg-transparent dark:bg-transparent backdrop-blur-none"
            : undefined
        }
        overlayChildren={
          isDesktopViewport ? (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-y-0 right-0 bg-background/42 dark:bg-black/48 backdrop-blur-md"
              style={{
                width: `${drawerWidth + 240}px`,
                maxWidth: "100vw",
                maskImage: `linear-gradient(${(270 + cutTiltDeg).toFixed(2)}deg, #000 0px, #000 ${Math.max(120, drawerWidth - 28)}px, rgba(0,0,0,0.68) ${drawerWidth + 46}px, rgba(0,0,0,0.2) ${drawerWidth + 140}px, transparent ${drawerWidth + 232}px)`,
                WebkitMaskImage: `linear-gradient(${(270 + cutTiltDeg).toFixed(2)}deg, #000 0px, #000 ${Math.max(120, drawerWidth - 28)}px, rgba(0,0,0,0.68) ${drawerWidth + 46}px, rgba(0,0,0,0.2) ${drawerWidth + 140}px, transparent ${drawerWidth + 232}px)`,
              }}
            />
          ) : null
        }
        className={cn(
          "w-full sm:w-auto overflow-visible p-0 flex flex-col",
          isDesktopViewport && "border-0 bg-transparent shadow-none backdrop-blur-none",
          isResizingDrawer && "select-none"
        )}
        style={isDesktopViewport ? { width: `${drawerWidth}px`, maxWidth: "calc(100vw - 32px)" } : undefined}
        onOpenAutoFocus={(e) => {
          // Prevent Radix Dialog from auto-focusing the Category SelectTrigger with a bright orange/black focus ring on open
          e.preventDefault()
        }}
        onInteractOutside={(e) => {
          if (hasActiveTransfers()) {
            e.preventDefault()
          }
        }}
      >
        {/* YHMX-inspired stepped diagonal cut backdrop (desktop >= 640px): top narrow, bottom wide, bare middle notch */}
        {isDesktopViewport ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 drop-shadow-[-10px_0_24px_rgba(0,0,0,0.22)]"
          >
            {/* Outer Rhine accent notched bevel clipping the nested straight-edge card surface */}
            <div
              className="absolute inset-0 bg-rhine-accent"
              style={{ clipPath: STEPPED_ACCENT_CLIP }}
            >
              {/* Inner Rhine Lab card surface: straight diagonal reveals accent ONLY on top & bottom edges */}
              <div
                className="absolute inset-0 bg-card/98"
                style={{ clipPath: STEPPED_SURFACE_CLIP }}
              >
                {/* Subtle halftone dot matrix along the stepped diagonal edge */}
                <div
                  className="absolute inset-0 text-foreground opacity-[0.075]"
                  style={{
                    backgroundImage: "radial-gradient(circle, currentColor 1px, transparent 1.15px)",
                    backgroundSize: "6px 6px",
                    maskImage: "linear-gradient(76deg, #000 0%, rgba(0,0,0,0.45) 26%, transparent 52%)",
                  }}
                />
              </div>
            </div>
          </div>
        ) : null}

        {/* Left-edge interactive resize rail + angled Rhine pull-tab handle aligned strictly along the diagonal cut */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="左右拖动调整上传面板宽度"
          title="左右拖动调整宽度（双击还原默认）"
          data-sfx="none"
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerEnd}
          onPointerCancel={handleResizePointerEnd}
          onDoubleClick={() => {
            setDrawerWidth(UPLOAD_DRAWER_DEFAULT_WIDTH)
            try {
              window.localStorage.setItem(UPLOAD_DRAWER_WIDTH_STORAGE_KEY, String(UPLOAD_DRAWER_DEFAULT_WIDTH))
            } catch {
              // Ignore storage errors
            }
            playRhineSfx("toggle")
          }}
          className={cn(
            "group hidden sm:flex absolute inset-y-0 left-[22px] z-20 w-9 cursor-ew-resize items-center justify-center touch-none"
          )}
        >
          <div
            style={{ transform: `rotate(${cutTiltDeg.toFixed(2)}deg)` }}
            className={cn(
              "rhine-radius-chip relative flex h-16 w-[22px] flex-col items-center justify-center gap-0.5 border border-r-0 border-foreground/35 bg-card/96 text-muted-foreground shadow-md transition-[color,border-color,background-color,box-shadow,border-radius] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
              isResizingDrawer
                ? "border-rhine-accent bg-foreground text-background shadow-lg"
                : "group-hover:border-rhine-accent group-hover:text-foreground"
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "h-1.5 w-1.5 transition-colors",
                isResizingDrawer ? "bg-rhine-accent" : "bg-rhine-accent/90"
              )}
            />
            <GripVertical className="h-3.5 w-3.5" />
          </div>
        </div>

        <div
          ref={scrollContainerRef}
          className="relative z-10 flex h-full min-h-0 w-full flex-col overflow-y-auto py-6 pr-6 pl-6 sm:pl-0"
        >
        <SheetHeader style={isDesktopViewport ? { paddingLeft: `${Math.round(computeDrawerLeftRail(28, viewportHeight))}px` } : undefined}>
          <div className="rhine-eyebrow slash">INGEST // ARCHIVE</div>
          <SheetTitle>{t("upload.title")}</SheetTitle>
        </SheetHeader>

        <div className="flex-1 mt-5 min-h-0">
          <Tabs defaultValue="upload" className="w-full h-full flex flex-col">
            <div style={isDesktopViewport ? { paddingLeft: `${Math.round(computeDrawerLeftRail(104, viewportHeight))}px` } : undefined}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="upload" className="flex items-center space-x-2">
                  <Upload className="h-4 w-4" />
                  <span>{t("upload.tabs.upload") || "上传档案"}</span>
                </TabsTrigger>
                <TabsTrigger value="download" className="flex items-center space-x-2">
                  <Download className="h-4 w-4" />
                  <span>{t("upload.tabs.download") || "在线下载"}</span>
                </TabsTrigger>
              </TabsList>
            </div>

            {/* 上传档案标签页 */}
            <TabsContent value="upload" className="flex-1 mt-5 space-y-5">
              {/* 分类选择（顶部窄区：左距与右侧 pr-6 严格等距，去除聚焦彩框） */}
              <div
                className="space-y-2"
                style={isDesktopViewport ? { paddingLeft: `${Math.round(computeDrawerLeftRail(172, viewportHeight))}px` } : undefined}
              >
                <Label htmlFor="category-select">选择分类 *</Label>
                <Select value={selectedCategoryId} onValueChange={setSelectedCategoryId}>
                  <SelectTrigger
                    id="category-select"
                    className="focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-foreground/45"
                  >
                    <SelectValue placeholder="请选择要上传到的分类" />
                  </SelectTrigger>
                  <SelectContent>
                    {loadingCategories ? (
                      <SelectItem value="loading" disabled>加载中...</SelectItem>
                    ) : categories.length === 0 ? (
                      <SelectItem value="no-categories" disabled>暂无可用分类</SelectItem>
                    ) : (
                      categories.map((category) => (
                        <SelectItem key={category.catid} value={category.catid}>
                          <div className="flex items-center gap-2">
                            <FolderOpen className="h-4 w-4" />
                            <span>{category.name}</span>
                          </div>
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {t("upload.categoryHint") || "请选择要上传档案的目标分类"}
                </p>
              </div>

              {/* File Upload Area — Slanted dashed trapezoid matching drawer diagonal cut with equal 24px left/right clearance */}
              <RhineSlantedFrame
                enabled={isDesktopViewport}
                viewportHeight={viewportHeight}
                scrollContainerRef={scrollContainerRef}
                dashed
                highlighted={isDragging}
                testId="upload-slanted-dropzone"
                innerClassName="py-6 text-center"
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <div className="space-y-2">
                  <Upload className="mx-auto h-11 w-11 text-muted-foreground/80" />
                  <p className="text-base sm:text-lg font-medium">{t("upload.dragOrClick")}</p>
                  <p className="text-xs sm:text-sm text-muted-foreground">
                    {t("upload.supportedFormats")}: {supportedFormats.join(", ")}
                  </p>
                  <Button
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    {t("upload.browse")}
                  </Button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={handleFileInputChange}
                  multiple
                />
              </RhineSlantedFrame>

              {/* Upload List — Each manga card follows the exact slanted left rail & left-aligns */}
              {uploadFiles.length > 0 && (
                <div className="space-y-3.5">
                  <div
                    className="flex items-center justify-between gap-3"
                    style={isDesktopViewport ? { paddingLeft: `${Math.round(computeDrawerLeftRail(500, viewportHeight))}px` } : undefined}
                  >
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold">{t("upload.fileList")}</h3>
                      <span className="text-sm text-muted-foreground whitespace-nowrap">
                        （{uploadStatusCounts.success}/{uploadStatusCounts.failed}/{uploadStatusCounts.total}）
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {uploadFiles.some(file => file.status === "success") && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setUploadFiles(prev => prev.filter(file => file.status !== "success"))
                          }}
                        >
                          {t("upload.clearCompleted")}
                        </Button>
                      )}
                      {uploadFiles.length > 0 && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setUploadFiles([])
                          }}
                        >
                          {t("upload.clearAll")}
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3">
                    {sortedUploadFiles.map((uploadFile) => (
                      <RhineSlantedFrame
                        key={uploadFile.id}
                        enabled={isDesktopViewport}
                        viewportHeight={viewportHeight}
                        scrollContainerRef={scrollContainerRef}
                        strokeClassName="text-foreground/20"
                        fillClassName="bg-background/45"
                        innerClassName="py-3.5 text-left space-y-2.5"
                      >
                        {/* File Header */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center space-x-2 flex-1 min-w-0 text-left">
                            <FileText className="h-5 w-5 text-primary shrink-0" />
                            <span className="font-medium truncate">{uploadFile.file.name}</span>
                            <span className="text-xs text-muted-foreground shrink-0">
                              ({(uploadFile.file.size / 1024 / 1024).toFixed(2)} MB)
                            </span>
                          </div>
                          <div className="flex items-center space-x-2 shrink-0">
                            {uploadFile.status === "success" && (
                              <CheckCircle className="h-5 w-5 text-green-600" />
                            )}
                            {uploadFile.status === "error" && (
                              <AlertCircle className="h-5 w-5 text-red-600" />
                            )}
                            {uploadFile.status === "fileExists" && (
                              <AlertCircle className="h-5 w-5 text-amber-500" />
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => removeFile(uploadFile.id)}
                              disabled={uploadFile.status === "uploading" || uploadFile.status === "queued"}
                              className="h-8 w-8 p-0"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>

                        {/* Progress Bar */}
                        {(uploadFile.status === "uploading" || uploadFile.status === "queued") && (
                          <div className="space-y-2">
                            <div className="flex justify-between text-sm">
                              <span>{uploadFile.status === "queued" ? "排队中" : t("upload.uploading")}</span>
                              <span>{uploadFile.progress}%</span>
                            </div>
                            <Progress value={uploadFile.progress} className="w-full" />
                          </div>
                        )}

                        {/* Error Message */}
                        {uploadFile.status === "error" && uploadFile.error && (
                          <div className="text-sm text-red-600">{uploadFile.error}</div>
                        )}

                        {/* File Exists - 显示强制上传按钮 */}
                        {uploadFile.status === "fileExists" && (
                          <div className="flex items-center justify-between">
                            <div className="text-sm text-amber-600">{uploadFile.error}</div>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => forceUpload(uploadFile)}
                              className="ml-2"
                            >
                              <RefreshCw className="mr-1 h-3 w-3" />
                              强制覆盖
                            </Button>
                          </div>
                        )}
                      </RhineSlantedFrame>
                    ))}
                  </div>
                </div>
              )}
            </TabsContent>

            {/* 在线下载标签页 */}
            <TabsContent value="download" className="flex-1 mt-5 space-y-5">
              {/* 分类选择 */}
              <div
                className="space-y-2"
                style={isDesktopViewport ? { paddingLeft: `${Math.round(computeDrawerLeftRail(172, viewportHeight))}px` } : undefined}
              >
                <Label htmlFor="download-category-select">选择分类 *</Label>
                <Select value={selectedCategoryId} onValueChange={setSelectedCategoryId}>
                  <SelectTrigger
                    id="download-category-select"
                    className="focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-foreground/45"
                  >
                    <SelectValue placeholder="请选择要下载到的分类" />
                  </SelectTrigger>
                  <SelectContent>
                    {loadingCategories ? (
                      <SelectItem value="loading" disabled>加载中...</SelectItem>
                    ) : categories.length === 0 ? (
                      <SelectItem value="no-categories" disabled>暂无可用分类</SelectItem>
                    ) : (
                      categories.map((category) => (
                        <SelectItem key={category.catid} value={category.catid}>
                          <div className="flex items-center gap-2">
                            <FolderOpen className="h-4 w-4" />
                            <span>{category.name}</span>
                          </div>
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {t("download.categoryHint") || "请选择要下载档案的目标分类"}
                </p>
              </div>

              <div className="space-y-3">
                <div style={isDesktopViewport ? { paddingLeft: `${Math.round(computeDrawerLeftRail(262, viewportHeight))}px` } : undefined}>
                  <Label htmlFor="url-input">{t("download.urlInput") || "下载链接（每行一个）"}</Label>
                </div>
                <RhineSlantedFrame
                  enabled={isDesktopViewport}
                  viewportHeight={viewportHeight}
                  scrollContainerRef={scrollContainerRef}
                  testId="download-slanted-textarea"
                  strokeClassName="text-foreground/25 focus-within:text-foreground/55"
                  fillClassName="bg-background/55"
                  innerClassName="py-1.5"
                >
                  <Textarea
                    id="url-input"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder={t("download.urlPlaceholder") || "请输入下载链接，每行一个URL..."}
                    rows={6}
                    className="border-0 bg-transparent px-0 py-1.5 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 resize-none"
                  />
                </RhineSlantedFrame>
                <div style={isDesktopViewport ? { paddingLeft: `${Math.round(computeDrawerLeftRail(475, viewportHeight))}px` } : undefined}>
                  <Button
                    onClick={() => {
                      handleAddDownloadUrls()
                    }}
                    disabled={!urlInput.trim() || !selectedCategoryId}
                    className="w-full"
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    {t("download.addUrls") || "添加下载任务"}
                  </Button>
                </div>
              </div>

              {/* Download List */}
              {downloadTasks.length > 0 && (
                <div className="space-y-3.5">
                  <h3
                    className="text-base font-semibold"
                    style={isDesktopViewport ? { paddingLeft: `${Math.round(computeDrawerLeftRail(540, viewportHeight))}px` } : undefined}
                  >
                    {t("download.taskList") || "下载任务列表"}
                  </h3>

                  <div className="space-y-3">
                    {sortedDownloadTasks.map((task) => {
                      const logFull = task.message || ''
                      const logLines = logFull ? logFull.split('\n') : []
                      const recentLogLines = logLines.slice(-80)
                      const hiddenLineCount = Math.max(0, logLines.length - recentLogLines.length)
                      const logPreview = recentLogLines.join('\n').trim()
                      const lastLogLine = [...logLines].reverse().find(l => l.trim().length > 0) ?? logLines[logLines.length - 1] ?? ''
                      const isLogExpanded = expandedLogs[task.id] ?? false

                      return (
                      <RhineSlantedFrame
                        key={task.id}
                        enabled={isDesktopViewport}
                        viewportHeight={viewportHeight}
                        scrollContainerRef={scrollContainerRef}
                        strokeClassName="text-foreground/20"
                        fillClassName="bg-background/45"
                        innerClassName="py-3.5 text-left space-y-2.5"
                      >
                        {/* Task Header */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center space-x-2 flex-1 min-w-0 text-left">
                            <Download className="h-5 w-5 text-primary shrink-0" />
                            <span className="font-medium truncate">{task.url}</span>
                          </div>
                          <div className="flex items-center space-x-2 shrink-0">
                            {task.status === "success" && (
                              <CheckCircle className="h-5 w-5 text-green-600" />
                            )}
                            {task.status === "error" && (
                              <AlertCircle className="h-5 w-5 text-red-600" />
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => removeDownloadTask(task.id)}
                              disabled={task.status === "downloading"}
                              className="h-8 w-8 p-0"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>

                        {/* Progress Bar */}
                        {task.status === "downloading" && (
                          <div className="space-y-2">
                            <div className="flex justify-between text-sm">
                              <span>{t("download.downloading") || "下载中"}</span>
                              <span>{task.progress}%</span>
                            </div>
                            <Progress value={task.progress} className="w-full" />
                          </div>
                        )}

                        {/* Latest Log */}
                        {!!task.message && (
                          <div className="text-sm text-muted-foreground">
                            <strong>{t("settings.taskManagement.latestLog") || "最新日志"}:</strong> {lastLogLine.length > 160 ? `${lastLogLine.slice(0, 160)}…` : lastLogLine}
                            <div className="mt-1 p-2 bg-gray-50 dark:bg-gray-800 rounded text-xs max-h-28 overflow-y-auto whitespace-pre-wrap">
                              {isLogExpanded ? logFull : logPreview}
                            </div>
                            {hiddenLineCount > 0 && (
                              <div className="mt-2">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 px-2 text-xs"
                                  onClick={() => setExpandedLogs(prev => ({ ...prev, [task.id]: !isLogExpanded }))}
                                >
                                  {isLogExpanded
                                    ? (t("common.collapse") || "收起")
                                    : `${t("common.expand") || "展开"} (${hiddenLineCount} lines hidden)`}
                                </Button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Error Message */}
                        {task.status === "error" && task.error && (
                          <div className="text-sm text-red-600">{task.error}</div>
                        )}
                      </RhineSlantedFrame>
                      )
                    })}
                  </div>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
