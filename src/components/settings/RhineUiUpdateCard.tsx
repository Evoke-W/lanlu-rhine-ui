'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  GitBranch,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useLanguage } from '@/contexts/LanguageContext';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';
import {
  checkLatestRhineRelease,
  formatAssetSize,
  RHINE_UI_RELEASES_URL,
  RHINE_UI_REPO,
  RHINE_UI_REPO_URL,
  RHINE_UI_VERSION,
  type RhineReleaseCheckResult,
} from '@/lib/rhine-release';
import { cn } from '@/lib/utils/utils';

type UpdateCheckStatus = 'idle' | 'checking' | 'up-to-date' | 'update-available' | 'error';

export function RhineUiUpdateCard() {
  const { language } = useLanguage();
  const isZh = language === 'zh';

  const [status, setStatus] = useState<UpdateCheckStatus>('idle');
  const [release, setRelease] = useState<RhineReleaseCheckResult | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const handleCheckUpdate = async () => {
    if (status === 'checking') return;
    playRhineSfx('click');
    setStatus('checking');
    setErrorCode(null);

    try {
      const result = await checkLatestRhineRelease(RHINE_UI_VERSION);
      setRelease(result);
      if (result.hasUpdate) {
        playRhineSfx('confirm');
        setStatus('update-available');
      } else {
        playRhineSfx('confirm');
        setStatus('up-to-date');
      }
    } catch (error) {
      playRhineSfx('alert');
      setStatus('error');
      setErrorCode(error instanceof Error ? error.message : 'NETWORK_ERROR');
    }
  };

  const renderErrorMessage = () => {
    switch (errorCode) {
      case 'RATE_LIMITED':
        return isZh
          ? 'GitHub 匿名查询频率已达上限，请稍后再试或直接打开发布页查看。'
          : 'GitHub API rate limit reached. Try again later or open Releases directly.';
      case 'NO_RELEASE':
        return isZh
          ? '当前仓库尚未发布任何 Release 版本。'
          : 'No releases found in the repository yet.';
      case 'TIMEOUT':
        return isZh
          ? '连接 GitHub 超时（内网环境或网络受限），可稍后重试或手动访问 Releases。'
          : 'Timed out connecting to GitHub. Retry later or open Releases manually.';
      default:
        return isZh
          ? '无法连接 GitHub 检查更新（离线/内网环境不受影响），可手动访问 Releases 查看。'
          : 'Could not reach GitHub to check updates. You can inspect Releases manually.';
    }
  };

  const formattedDate = release?.publishedAt
    ? new Date(release.publishedAt).toLocaleDateString(isZh ? 'zh-CN' : 'en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
    : null;

  return (
    <div
      data-testid="webui-skin-update-card"
      className="rhine-radius-control space-y-3 border border-border/75 bg-card/45 px-3.5 py-3 sm:px-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-rhine-accent" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-foreground">
                {isZh ? '莱茵皮肤版本与更新' : 'Rhine Lab WebUI Updates'}
              </span>
              <Badge variant="outline" className="rhine-field text-[9px] px-1.5 py-0 tabular-nums">
                v{RHINE_UI_VERSION}
              </Badge>
              {status === 'up-to-date' ? (
                <Badge
                  variant="outline"
                  className="rhine-field border-rhine-accent/50 bg-rhine-accent/10 text-rhine-accent text-[9px] px-1.5 py-0"
                >
                  {isZh ? '已是最新' : 'UP TO DATE'}
                </Badge>
              ) : null}
              {status === 'update-available' && release ? (
                <Badge
                  variant="outline"
                  className="rhine-field border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[9px] px-1.5 py-0 tabular-nums"
                >
                  {isZh ? `发现新版 ${release.latestTag}` : `NEW ${release.latestTag}`}
                </Badge>
              ) : null}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {isZh
                ? `GitHub 仓库：${RHINE_UI_REPO}（仅在点击时查询最新版 NAS/Docker 静态部署包，不自动联网）`
                : `Repository: ${RHINE_UI_REPO} (manual check only; fetches latest NAS/Docker static WebUI release)`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            asChild
            className="rhine-radius-control h-8 border-border/80 bg-background/70 px-2.5 text-[11px]"
          >
            <a
              href={RHINE_UI_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => playRhineSfx('click')}
            >
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
              GitHub
            </a>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="check-rhine-ui-update-btn"
            disabled={status === 'checking'}
            onClick={handleCheckUpdate}
            className="rhine-radius-control h-8 border-rhine-accent/55 bg-rhine-accent/10 px-3 text-[11px] font-semibold text-foreground hover:bg-rhine-accent/20"
          >
            <RefreshCw
              className={cn('mr-1.5 h-3.5 w-3.5 text-rhine-accent', status === 'checking' && 'animate-spin')}
            />
            {status === 'checking'
              ? isZh
                ? '检查中...'
                : 'Checking...'
              : isZh
                ? '检查更新'
                : 'Check Updates'}
          </Button>
        </div>
      </div>

      {status === 'up-to-date' && release ? (
        <div
          data-testid="rhine-ui-update-status-latest"
          className="rhine-radius-control flex flex-wrap items-center justify-between gap-2 border border-rhine-accent/35 bg-rhine-accent/5 px-3 py-2 text-[11px]"
        >
          <div className="flex items-center gap-2 text-foreground">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-rhine-accent" />
            <span>
              {isZh
                ? `当前已是最新版本（线上最新：${release.latestTag}${formattedDate ? ` · ${formattedDate}` : ''}）`
                : `You are on the latest version (Latest: ${release.latestTag}${formattedDate ? ` · ${formattedDate}` : ''})`}
            </span>
          </div>
          <a
            href={release.releaseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-rhine-accent hover:underline"
          >
            {isZh ? '查看发布页' : 'View Release'}
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      ) : null}

      {status === 'update-available' && release ? (
        <div
          data-testid="rhine-ui-update-status-available"
          className="rhine-radius-control space-y-2.5 border border-amber-500/45 bg-amber-500/8 p-3 text-[11px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <ArrowUpCircle className="h-4 w-4 shrink-0 text-amber-500" />
              <span className="tabular-nums">
                {isZh
                  ? `发现新版本：v${RHINE_UI_VERSION} → ${release.latestTag}`
                  : `Update available: v${RHINE_UI_VERSION} → ${release.latestTag}`}
              </span>
              {formattedDate ? (
                <span className="rhine-field text-[10px] font-normal text-muted-foreground">
                  {formattedDate}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {release.downloadUrl ? (
                <Button
                  type="button"
                  size="sm"
                  asChild
                  className="rhine-radius-control h-7 bg-rhine-accent px-2.5 text-[11px] font-semibold text-rhine-accent-foreground hover:bg-rhine-accent/90"
                >
                  <a
                    href={release.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => playRhineSfx('click')}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    {isZh ? '下载 NAS 部署包' : 'Download WebUI Zip'}
                    {release.downloadAssetSize ? ` (${formatAssetSize(release.downloadAssetSize)})` : ''}
                  </a>
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                asChild
                className="rhine-radius-control h-7 border-border/80 bg-background/75 px-2.5 text-[11px]"
              >
                <a
                  href={release.releaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => playRhineSfx('click')}
                >
                  <ExternalLink className="mr-1 h-3 w-3" />
                  {isZh ? '发布说明' : 'Release Notes'}
                </a>
              </Button>
            </div>
          </div>

          {release.notes ? (
            <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap break-words rounded border border-border/60 bg-background/60 p-2 font-sans text-[11px] leading-relaxed text-muted-foreground">
              {release.notes}
            </pre>
          ) : null}

          <p className="text-[10.5px] text-muted-foreground">
            {isZh
              ? '更新方法：下载解压后，将新的 rhine-webui/ 文件夹覆盖到 NAS 宿主机对应挂载目录，然后刷新浏览器即可生效。'
              : 'How to update: unzip and replace the rhine-webui/ folder in your NAS Docker mount directory, then refresh the browser.'}
          </p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div
          data-testid="rhine-ui-update-status-error"
          className="rhine-radius-control flex flex-wrap items-center justify-between gap-2 border border-destructive/40 bg-destructive/8 px-3 py-2 text-[11px]"
        >
          <div className="flex items-center gap-2 text-foreground">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-destructive" />
            <span>{renderErrorMessage()}</span>
          </div>
          <a
            href={RHINE_UI_RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-rhine-accent hover:underline"
          >
            {isZh ? '打开发布页' : 'Open Releases'}
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      ) : null}
    </div>
  );
}
