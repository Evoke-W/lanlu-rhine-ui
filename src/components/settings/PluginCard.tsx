'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Plugin, PluginCheckUpdateResult } from '@/lib/services/plugin-service';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { HtmlRenderer } from '@/components/ui/html-renderer';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/lib/utils/utils';
import { Settings as SettingsIcon, Package, User, Calendar, Shield, Trash2, RefreshCw, Search } from 'lucide-react';
import Image from 'next/image';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const ACTION_EXPAND_HYSTERESIS_PX = 6;

interface PluginCardProps {
  plugin: Plugin;
  checkUpdateResult?: PluginCheckUpdateResult | null;
  checkingUpdate?: boolean;
  onToggleStatus: (namespace: string, enabled: boolean) => void;
  onOpenConfig: (plugin: Plugin) => void;
  onDelete: (plugin: Plugin) => void;
  onUpdate: (plugin: Plugin) => void;
  onCheckUpdate: (plugin: Plugin) => void;
  getPluginTypeColor: (type: string) => string;
  getPluginTypeLabel: (type: string) => string;
}

export function PluginCard({
  plugin,
  checkUpdateResult,
  checkingUpdate,
  onToggleStatus,
  onOpenConfig,
  onDelete,
  onUpdate,
  onCheckUpdate,
  getPluginTypeColor,
  getPluginTypeLabel
}: PluginCardProps) {
  const { t } = useLanguage();
  const hasUpdateActions = Boolean(plugin.update_url?.trim());
  const configureLabel = t('settings.configure');
  const footerRef = useRef<HTMLDivElement | null>(null);
  const expandedMeasureRef = useRef<HTMLDivElement | null>(null);
  const [compactActions, setCompactActions] = useState(false);

  useIsomorphicLayoutEffect(() => {
    const footerEl = footerRef.current;
    const measureEl = expandedMeasureRef.current;
    if (!footerEl || !measureEl) {
      return;
    }

    const updateCompactState = () => {
      const availableWidth = footerEl.clientWidth;
      const requiredWidth = Math.ceil(Math.max(measureEl.offsetWidth, measureEl.scrollWidth));
      if (availableWidth <= 0 || requiredWidth <= 0) {
        return;
      }

      setCompactActions((prev) => {
        if (prev) {
          return availableWidth < requiredWidth + ACTION_EXPAND_HYSTERESIS_PX;
        }
        return availableWidth < requiredWidth;
      });
    };

    updateCompactState();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        updateCompactState();
      });
      observer.observe(footerEl);
      observer.observe(measureEl);
    } else {
      window.addEventListener('resize', updateCompactState);
    }

    let cancelled = false;
    if (typeof document !== 'undefined' && 'fonts' in document && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) {
          updateCompactState();
        }
      });
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      if (!observer) {
        window.removeEventListener('resize', updateCompactState);
      }
    };
  }, [hasUpdateActions, configureLabel]);

  return (
    <Card className="h-full min-w-0 overflow-hidden flex flex-col rounded-none border-border/85 bg-card/90">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <CardTitle className="text-base sm:text-lg font-semibold flex items-center gap-2 min-w-0">
              {plugin.icon ? (
                <div className="relative w-5 h-5 shrink-0">
                  <Image
                    src={plugin.icon}
                    alt={plugin.name}
                    fill
                    className="object-contain rounded"
                    onError={() => {
                      // 如果图标加载失败，显示默认图标
                      const imgElement = document.querySelector(`img[alt="${plugin.name}"]`) as HTMLElement;
                      if (imgElement) {
                        imgElement.style.display = 'none';
                        const parent = imgElement.closest('.relative');
                        if (parent && !parent.querySelector('.fallback-icon')) {
                          const fallback = document.createElement('div');
                          fallback.className = 'fallback-icon w-5 h-5 text-primary shrink-0';
                          fallback.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>';
                          parent.insertBefore(fallback, imgElement);
                        }
                      }
                    }}
                  />
                </div>
              ) : (
                <Package className="w-5 h-5 text-primary shrink-0" />
              )}
              <span className="truncate">{plugin.name}</span>
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm mt-1 break-all">
              {t('settings.pluginNamespace')}: {plugin.namespace}
            </CardDescription>
          </div>
          <div className="flex shrink-0 flex-col items-end space-y-2">
            <Badge className={getPluginTypeColor(plugin.plugin_type)}>
              {getPluginTypeLabel(plugin.plugin_type)}
            </Badge>
            <div className="flex items-center space-x-2">
              <span className="text-sm text-muted-foreground">
                {plugin.enabled ? t('settings.enabled') : t('settings.disabled')}
              </span>
              <Switch
                checked={plugin.enabled}
                onCheckedChange={(enabled) => onToggleStatus(plugin.namespace, enabled)}
                disabled={!plugin.installed}
              />
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col min-w-0">
        <div className="space-y-3 flex-1">
          <div className="flex items-center space-x-2 text-sm text-muted-foreground">
            <User className="w-4 h-4" />
            <span>{t('settings.pluginAuthor')}: {plugin.author}</span>
          </div>

          <div className="flex items-center space-x-2 text-sm text-muted-foreground">
            <Calendar className="w-4 h-4" />
            <span>{t('settings.pluginVersion')}: {plugin.version}</span>
          </div>

          <div className="text-sm">
            <p className="font-medium text-foreground mb-1">{t('settings.pluginDescription')}:</p>
            <HtmlRenderer
              html={plugin.description}
              className="text-muted-foreground line-clamp-2 [&_br]:block [&_i]:inline-block [&_.fa-exclamation-circle]:text-yellow-500"
            />
          </div>

          {plugin.tags && (
            <div className="text-sm">
              <p className="font-medium text-foreground mb-1">{t('archive.tags')}:</p>
              <div className="flex flex-wrap gap-1">
                {plugin.tags.split(',').map((tag, index) => (
                  <Badge
                    key={index}
                    variant="outline"
                    className="text-xs border-border/60 bg-muted/40 hover:bg-muted/60 text-foreground font-medium"
                  >
                    {tag.trim()}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {plugin.permissions && plugin.permissions.length > 0 && (
            <div className="text-sm">
              <p className="font-medium text-foreground mb-1 flex items-center space-x-1">
                <Shield className="w-3 h-3" />
                <span>权限:</span>
              </p>
              <div className="max-h-[104px] overflow-y-auto pr-1 flex flex-wrap content-start gap-1">
                {plugin.permissions.map((permission, index) => (
                  <Badge
                    key={index}
                    variant="secondary"
                    className="max-w-full break-all text-xs bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-950 dark:hover:bg-blue-900 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                  >
                    {permission.trim()}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>

        {checkUpdateResult?.success ? (
          <div className="pt-3 border-t border-border mt-4 text-sm">
            <p className="text-muted-foreground">
              {checkUpdateResult.has_update
                ? t('settings.pluginUpdateAvailable', {
                    old: checkUpdateResult.old_version || plugin.version,
                    new: checkUpdateResult.new_version || '',
                  })
                : t('settings.pluginUpToDate')}
            </p>
            {checkUpdateResult.reason ? (
              <p className="text-xs text-muted-foreground mt-1">
                {t('settings.pluginUpdateReason')}: {checkUpdateResult.reason}
                {checkUpdateResult.clear_parameters ? ` (${t('settings.pluginUpdateWillClearParameters')})` : ''}
              </p>
            ) : null}
          </div>
        ) : null}

        <div
          ref={footerRef}
          data-actions-layout={compactActions ? 'compact' : 'expanded'}
          className="relative min-w-0 pt-4 border-t border-border mt-4"
        >
          {/* Off-flow probe matching the expanded action bar so narrow/wide transitions never oscillate */}
          <div
            ref={expandedMeasureRef}
            aria-hidden="true"
            data-testid="plugin-actions-measure"
            className="pointer-events-none invisible absolute left-0 top-0 inline-flex w-max items-center gap-3 whitespace-nowrap"
          >
            <div className="flex items-center space-x-2 shrink-0">
              {hasUpdateActions ? (
                <>
                  <span className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                    <Search className="w-4 h-4" />
                  </span>
                  <span className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                    <RefreshCw className="w-4 h-4" />
                  </span>
                </>
              ) : null}
              <span className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                <Trash2 className="w-4 h-4" />
              </span>
            </div>
            <span
              className={cn(
                buttonVariants({
                  variant: 'outline',
                  size: 'sm',
                  className: 'flex items-center space-x-2 shrink-0',
                })
              )}
            >
              <SettingsIcon className="w-4 h-4" />
              <span>{configureLabel}</span>
            </span>
          </div>

          <div
            className={cn(
              'flex items-center min-w-0',
              compactActions ? 'justify-evenly' : 'justify-between gap-2'
            )}
          >
            <div className={compactActions ? 'contents' : 'flex items-center space-x-2 shrink-0'}>
              {hasUpdateActions ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onCheckUpdate(plugin)}
                    disabled={!!checkingUpdate}
                    className={cn(
                      'text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950',
                      compactActions && 'w-9 px-0 shrink-0'
                    )}
                    title={t('settings.pluginCheckUpdate')}
                    aria-label={t('settings.pluginCheckUpdate')}
                  >
                    <Search className={`w-4 h-4 ${checkingUpdate ? 'animate-pulse' : ''}`} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onUpdate(plugin)}
                    className={cn(
                      'text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950',
                      compactActions && 'w-9 px-0 shrink-0'
                    )}
                    title={t('settings.pluginUpdate')}
                    aria-label={t('settings.pluginUpdate')}
                  >
                    <RefreshCw className="w-4 h-4" />
                  </Button>
                </>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onDelete(plugin)}
                className={cn(
                  'text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950',
                  compactActions && 'w-9 px-0 shrink-0'
                )}
                title={t('settings.pluginDelete')}
                aria-label={t('settings.pluginDelete')}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>

            <Button
              variant={compactActions ? 'ghost' : 'outline'}
              size="sm"
              onClick={() => onOpenConfig(plugin)}
              disabled={!plugin.installed}
              className={cn(
                'shrink-0',
                compactActions ? 'w-9 px-0' : 'flex items-center space-x-2'
              )}
              title={compactActions ? configureLabel : undefined}
              aria-label={configureLabel}
            >
              <SettingsIcon className="w-4 h-4" />
              {compactActions ? null : <span>{configureLabel}</span>}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
