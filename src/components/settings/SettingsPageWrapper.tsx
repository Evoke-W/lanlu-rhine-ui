'use client';

import { ReactNode, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';

interface SettingsPageWrapperProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  loading?: boolean;
  requireAuth?: boolean;
  requireAdmin?: boolean;
  children: ReactNode;
  actions?: ReactNode;
  empty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIcon?: ReactNode;
  /** Pin the page header (and optional stickySubHeader) above the scrolling content area */
  stickyHeader?: boolean;
  stickySubHeader?: ReactNode;
  /** Optional inline telemetry/visual slot rendered immediately to the right of the page title block */
  titleExtra?: ReactNode;
}

export function SettingsPageWrapper({
  title,
  description,
  icon,
  loading = false,
  requireAuth = true,
  requireAdmin = false,
  children,
  actions,
  empty = false,
  emptyTitle,
  emptyDescription,
  emptyIcon,
  stickyHeader = false,
  stickySubHeader,
  titleExtra,
}: SettingsPageWrapperProps) {
  const { t } = useLanguage();
  const { isAuthenticated, user, userStatus, ensureMe } = useAuth();

  useEffect(() => {
    if (!requireAdmin || !isAuthenticated) {
      return;
    }
    if (userStatus === 'loading' || userStatus === 'error') {
      void ensureMe().catch(() => {});
    }
  }, [ensureMe, isAuthenticated, requireAdmin, userStatus]);

  // 未登录且需要认证
  if (requireAuth && !isAuthenticated) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            {icon}
            {title}
          </h2>
          {description && <p className="text-sm text-muted-foreground">{t('auth.loginToManageTokens')}</p>}
        </div>
        <Card>
          <CardContent className="pt-6 space-y-4">
            <div className="text-center text-muted-foreground">
              {t('common.unauthorized')}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (requireAdmin && (userStatus === 'loading')) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            {icon}
            {title}
          </h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col items-center justify-center gap-2.5 h-64">
              <Spinner size="lg" />
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // 需要管理员权限但用户不是管理员
  if (requireAdmin && !user?.isAdmin) {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            {icon}
            {title}
          </h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        <Card>
          <CardContent className="pt-6">
            <div className="text-center text-muted-foreground">
              {t('common.accessDenied')}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // 加载中
  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold flex items-center gap-2">
              {icon}
              {title}
            </h2>
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions}
        </div>
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col items-center justify-center gap-2.5 h-64">
              <Spinner size="lg" />
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // 空状态
  if (empty) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold flex items-center gap-2">
              {icon}
              {title}
            </h2>
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions}
        </div>
        <Card>
          <CardContent className="pt-6">
            <div className="text-center py-12">
              {emptyIcon}
              {emptyTitle && <p className="mt-4 text-muted-foreground">{emptyTitle}</p>}
              {emptyDescription && <p className="text-sm text-muted-foreground mt-2">{emptyDescription}</p>}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (stickyHeader) {
    return (
      <div
        data-rhine-split-scroll="true"
        className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
      >
        {/* Fixed top header + sub-header band: scrolled content clips cleanly at this divider line with zero bleed-through */}
        <div className="shrink-0 border-b border-foreground/18 px-5 pb-3 pt-5 sm:px-7">
          <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-border/75 pb-3">
            <span aria-hidden="true" className="rhine-rule-draw pointer-events-none absolute inset-x-0 bottom-[-1px] h-[1px] bg-rhine-accent/55" />
            <div className="flex items-center gap-4 min-w-0">
              <div className="flex items-start gap-2.5 min-w-0">
                <span aria-hidden="true" className="mt-1 h-5 w-1 shrink-0 bg-rhine-accent" />
                <div className="space-y-0.5 min-w-0">
                  <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
                    {icon}
                    <span className="truncate">{title}</span>
                  </h2>
                  {description && <p className="text-xs font-mono tracking-wide text-muted-foreground">{description}</p>}
                </div>
              </div>
              {titleExtra ? <div className="shrink-0 flex items-center">{titleExtra}</div> : null}
            </div>
            {actions}
          </div>
          {stickySubHeader ? <div className="mt-3">{stickySubHeader}</div> : null}
        </div>

        {/* Independently scrollable body strictly below header line */}
        <div
          data-testid="settings-split-scroll-body"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-7"
        >
          {children}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-border/75 pb-3">
        <span aria-hidden="true" className="rhine-rule-draw pointer-events-none absolute inset-x-0 bottom-[-1px] h-[1px] bg-rhine-accent/55" />
        <div className="flex items-start gap-2.5 min-w-0">
          <span aria-hidden="true" className="mt-1 h-5 w-1 shrink-0 bg-rhine-accent" />
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
              {icon}
              <span className="truncate">{title}</span>
            </h2>
            {description && <p className="text-xs font-mono tracking-wide text-muted-foreground">{description}</p>}
          </div>
        </div>
        {actions}
      </div>
      {stickySubHeader}
      {children}
    </div>
  );
}
