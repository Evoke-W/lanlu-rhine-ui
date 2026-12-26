/**
 * MediaCardActions组件 - 桌面端右键 & 移动端 3D-Touch 统一悬浮紧凑菜单
 * @module media-card-actions
 */

"use client"

import { BookOpen, CheckCircle, Download, Edit, Heart, RotateCcw, Square, Trash2 } from 'lucide-react'
import type { MenuItem } from '@/components/ui/unified-menu'
import {
  RhineContextPopover,
  type RhineContextMorphSource,
  type RhineContextPopoverItem,
} from '@/components/ui/rhine-context-popover'
import type { BaseMediaCardType } from '@/components/ui/base-media-card.types'

type MediaCardActionsProps = {
  canDelete: boolean
  canDownload?: boolean
  canEdit: boolean
  canToggleFavorite: boolean
  deleting: boolean
  extraMenuItems?: MenuItem[]
  favoriteLoading: boolean
  isFavorite: boolean
  isNew: boolean
  isNewStatusLoading: boolean
  menuOpen: boolean
  menuPosition: { x: number; y: number }
  menuMorphSource?: RhineContextMorphSource | null
  onDelete: () => Promise<void>
  onDownload: () => void
  onOpenChange: (open: boolean) => void
  onOpenEdit: (menuRect?: { left: number; top: number; width: number; height: number }) => void
  onToggleFavorite: () => Promise<void>
  onToggleReadStatus: () => Promise<void>
  onUseMultiSelect: () => void
  onStartReading: () => void
  readStatusText: string
  readerTargetId: string
  selectable: boolean
  selectionMode: boolean
  showDeleteAction?: boolean
  showEditAction?: boolean
  showFavoriteAction?: boolean
  showReadStatusAction?: boolean
  t: (key: string) => string
  type: BaseMediaCardType
}

export function MediaCardActions({
  canDelete,
  canDownload,
  canEdit,
  canToggleFavorite,
  deleting,
  extraMenuItems,
  favoriteLoading,
  isFavorite,
  isNew,
  isNewStatusLoading,
  menuOpen,
  menuPosition,
  menuMorphSource = null,
  onDelete,
  onDownload,
  onOpenChange,
  onOpenEdit,
  onToggleFavorite,
  onToggleReadStatus,
  onUseMultiSelect,
  onStartReading,
  readStatusText,
  readerTargetId,
  selectable,
  selectionMode,
  showDeleteAction = true,
  showEditAction = true,
  showFavoriteAction = true,
  showReadStatusAction = true,
  t,
  type,
}: MediaCardActionsProps) {
  const menuActionDisabled = deleting

  const popoverItems: RhineContextPopoverItem[] = [
    ...(selectable && !selectionMode
      ? [
          {
            id: 'use-multi-select',
            label: t('home.useMultiSelect'),
            icon: Square,
            onSelect: onUseMultiSelect,
          },
        ]
      : []),
    {
      id: 'start-reading',
      label: t('archive.startReading'),
      icon: BookOpen,
      disabled: !readerTargetId,
      onSelect: onStartReading,
    },
    ...(type === 'archive' || canDownload
      ? [
          {
            id: 'download',
            label: t('archive.download'),
            icon: Download,
            disabled: !canDownload,
            onSelect: onDownload,
          },
        ]
      : []),
    ...(type === 'archive' && showReadStatusAction
      ? [
          {
            id: 'toggle-read-status',
            label: readStatusText,
            icon: isNew ? CheckCircle : RotateCcw,
            disabled: menuActionDisabled || isNewStatusLoading,
            onSelect: () => onToggleReadStatus(),
          },
        ]
      : []),
    ...(showFavoriteAction
      ? [
          {
            id: 'toggle-favorite',
            label: favoriteLoading
              ? t('common.loading')
              : isFavorite
                ? t('common.unfavorite')
                : t('common.favorite'),
            icon: Heart,
            iconClassName: isFavorite ? 'fill-current text-red-500' : undefined,
            disabled: menuActionDisabled || favoriteLoading || !canToggleFavorite,
            onSelect: () => onToggleFavorite(),
          },
        ]
      : []),
    ...(showEditAction
      ? [
          {
            id: 'edit',
            label: t('common.edit'),
            icon: Edit,
            disabled: menuActionDisabled || !canEdit,
            morphHandoff: true,
            onSelect: (menuRect?: { left: number; top: number; width: number; height: number }) => onOpenEdit(menuRect),
          },
        ]
      : []),
    ...(extraMenuItems ?? []).map((item) => ({
      id: item.id,
      label: item.label,
      icon: item.icon,
      danger: item.danger,
      disabled: item.disabled,
      onSelect: () => item.onClick?.(),
    })),
    ...(showDeleteAction
      ? [
          {
            id: 'delete',
            label: deleting ? t('common.loading') : t('common.delete'),
            icon: Trash2,
            danger: true,
            disabled: menuActionDisabled || !canDelete,
            onSelect: () => onDelete(),
          },
        ]
      : []),
  ]

  return (
    <RhineContextPopover
      open={menuOpen}
      onOpenChange={onOpenChange}
      position={menuPosition}
      items={popoverItems}
      morphSource={menuMorphSource}
    />
  )
}
