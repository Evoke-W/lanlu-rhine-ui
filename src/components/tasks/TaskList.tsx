'use client';

import { memo, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Task } from '@/types/task';
import { TaskPoolService } from '@/lib/services/taskpool-service';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Spinner } from '@/components/ui/spinner';
import { Pagination } from '@/components/ui/pagination';
import { useSearchParams } from 'next/navigation';
import { useVaultSubTab } from '@/components/rhine-vault/VaultSubTabContext';
import { RhineSubTabBar } from '@/components/rhine-vault/RhineSubTabBar';
import { cn } from '@/lib/utils/utils';
import {
  Play,
  Square,
  Clock,
  CheckCircle,
  XCircle,
  PauseCircle,
  RefreshCw,
  ListTodo,
} from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useConfirmContext } from '@/contexts/ConfirmProvider';
import { useToast } from '@/hooks/use-toast';

const ALLOWED_FILTERS = ['all', 'pending', 'running', 'waiting', 'completed', 'failed'] as const;
type AllowedFilter = (typeof ALLOWED_FILTERS)[number];

const LOG_PREVIEW_RECENT_LINES = 80;
const LOG_PREVIEW_LAST_LINE_MAX = 160;

type TranslateFn = (
  key: string,
  options?: Record<string, string | number | boolean | null | undefined>
) => string;

function normalizeFilter(value: string | null): AllowedFilter {
  if (!value) return 'all';
  return (ALLOWED_FILTERS as readonly string[]).includes(value) ? (value as AllowedFilter) : 'all';
}

function normalizePageIndex(value: string | null): number {
  if (!value) return 0;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 0;
  return parsed - 1;
}

function formatTimestamp(value?: string): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString();
}

function readTaskParamText(params: Record<string, unknown> | null, key: string): string | undefined {
  if (!params) return undefined;

  const value = params[key];
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  return undefined;
}

function readTaskParamNumber(params: Record<string, unknown> | null, key: string): number | undefined {
  if (!params) return undefined;

  const value = params[key];
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return undefined;
}

function getStatusIcon(status: string) {
  switch (status.toLowerCase()) {
    case 'pending':
      return <Clock className="w-4 h-4" />;
    case 'running':
      return <RefreshCw className="w-4 h-4 animate-spin" />;
    case 'waiting':
      return <PauseCircle className="w-4 h-4" />;
    case 'completed':
      return <CheckCircle className="w-4 h-4" />;
    case 'failed':
      return <XCircle className="w-4 h-4" />;
    case 'stopped':
      return <PauseCircle className="w-4 h-4" />;
    default:
      return <Clock className="w-4 h-4" />;
  }
}

function deriveLogModel(message: string): {
  full: string;
  preview: string;
  lastLine: string;
  hiddenLineCount: number;
  isTruncated: boolean;
} {
  const full = message || '';
  if (!full) {
    return {
      full: '',
      preview: '',
      lastLine: '',
      hiddenLineCount: 0,
      isTruncated: false,
    };
  }

  const lines = full.split('\n');
  const recentLines = lines.slice(-LOG_PREVIEW_RECENT_LINES);
  const hiddenLineCount = Math.max(0, lines.length - recentLines.length);
  const preview = recentLines.join('\n').trim();
  const lastLineRaw = [...lines].reverse().find((line) => line.trim().length > 0) ?? lines[lines.length - 1] ?? '';
  const lastLine =
    lastLineRaw.length > LOG_PREVIEW_LAST_LINE_MAX
      ? `${lastLineRaw.slice(0, LOG_PREVIEW_LAST_LINE_MAX)}…`
      : lastLineRaw;

  return {
    full,
    preview,
    lastLine,
    hiddenLineCount,
    isTruncated: hiddenLineCount > 0,
  };
}

function prettyPrintResult(result: string): string {
  if (!result) return '';
  try {
    return JSON.stringify(JSON.parse(result), null, 2);
  } catch {
    return result;
  }
}

interface TaskCardProps {
  task: Task;
  t: TranslateFn;
  onCancelTask: (taskId: number) => void;
  onRetryTask: (taskId: number) => void;
}

const TaskCard = memo(function TaskCard({ task, t, onCancelTask, onRetryTask }: TaskCardProps) {
  const [logExpanded, setLogExpanded] = useState(false);

  useEffect(() => {
    setLogExpanded(false);
  }, [task.id]);

  const logModel = useMemo(() => deriveLogModel(task.message || ''), [task.message]);
  const formattedCreatedAt = useMemo(() => formatTimestamp(task.createdAt), [task.createdAt]);
  const formattedStartedAt = useMemo(() => formatTimestamp(task.startedAt), [task.startedAt]);
  const formattedCompletedAt = useMemo(() => formatTimestamp(task.completedAt), [task.completedAt]);
  const formattedTimeoutAt = useMemo(() => formatTimestamp(task.timeoutAt), [task.timeoutAt]);
  const formattedResult = useMemo(() => prettyPrintResult(task.result), [task.result]);

  const taskParams = useMemo(() => {
    if (!['upload', 'asset_upload', 'upload_process', 'asset_upload_process', 'download_url'].includes(task.taskType)) {
      return null;
    }
    return TaskPoolService.parseTaskParameters(task.parameters);
  }, [task.parameters, task.taskType]);
  const taskUrl = readTaskParamText(taskParams, 'url');
  const taskFilename = readTaskParamText(taskParams, 'filename');
  const taskFileSize = readTaskParamNumber(taskParams, 'filesize');
  const taskTotalChunks = readTaskParamNumber(taskParams, 'total_chunks');
  const taskChunkSize = readTaskParamNumber(taskParams, 'chunk_size');
  const taskTitle = readTaskParamText(taskParams, 'title');
  const taskTags = readTaskParamText(taskParams, 'tags');
  const taskSummary = readTaskParamText(taskParams, 'summary');
  const taskCategory = readTaskParamText(taskParams, 'category_id') ?? readTaskParamText(taskParams, 'categoryId');

  const statusAction = useMemo(() => {
    switch (task.status.toLowerCase()) {
      case 'pending':
      case 'running':
      case 'waiting':
        return (
          <Button
            size="sm"
            variant="outline"
            onClick={() => onCancelTask(task.id)}
            className="flex items-center space-x-1 text-red-600 hover:text-red-700"
          >
            <Square className="w-3 h-3" />
            <span>{t('settings.taskManagement.cancel')}</span>
          </Button>
        );
      case 'failed':
      case 'stopped':
        return (
          <Button
            size="sm"
            variant="outline"
            onClick={() => onRetryTask(task.id)}
            className="flex items-center space-x-1 text-blue-600 hover:text-blue-700"
          >
            <Play className="w-3 h-3" />
            <span>{t('settings.taskManagement.retry')}</span>
          </Button>
        );
      default:
        return null;
    }
  }, [onCancelTask, onRetryTask, t, task.id, task.status]);

  return (
    <Card className="w-full min-w-0 overflow-hidden">
      <CardHeader className="pb-3 min-w-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <CardTitle className="text-base truncate min-w-0">{task.name}</CardTitle>
            <Badge className={TaskPoolService.getStatusColor(task.status)} variant="secondary">
              <div className="flex items-center gap-1 whitespace-nowrap">
                {getStatusIcon(task.status)}
                <span>{TaskPoolService.getStatusLabel(task.status, t)}</span>
              </div>
            </Badge>
            {task.phase && (
              <Badge variant="outline" className="whitespace-nowrap">
                {task.phase}
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <Badge variant="outline" className="font-mono text-xs whitespace-nowrap">
              Job #{task.id}
            </Badge>
            <Badge className={TaskPoolService.getPriorityColor(task.priority)} title={`P${task.priority}`}>
              P{task.priority}
            </Badge>
            <Badge className={TaskPoolService.getTaskTypeColor(task.taskType)} variant="secondary">
              {TaskPoolService.getTaskTypeLabel(task.taskType)}
            </Badge>
            {task.triggerSource && (
              <Badge variant="outline" className="whitespace-nowrap">
                {TaskPoolService.getTriggerSourceLabel(task.triggerSource)}
              </Badge>
            )}
            {statusAction}
          </div>
        </div>
        {task.groupId && (
          <div className="mt-2 min-w-0">
            <Badge variant="secondary" className="max-w-full whitespace-normal break-all text-xs">
              Group: {task.groupId}
            </Badge>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-3 min-w-0">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span>{t('settings.taskManagement.progress')}</span>
            <span>{task.progress}%</span>
          </div>
          <Progress value={task.progress} className="w-full" />
        </div>

        {!!task.message && (
          <div className="min-w-0 text-sm text-muted-foreground break-words [overflow-wrap:anywhere]">
            <strong>{t('settings.taskManagement.latestLog')}:</strong>{' '}
            <span className="break-all [overflow-wrap:anywhere]">{logModel.lastLine}</span>
            {task.waitingReason && (
              <div className="mt-1 text-xs break-words [overflow-wrap:anywhere]">
                Waiting: {task.waitingReason}
              </div>
            )}
            <div className="mt-1 p-2 bg-gray-50 dark:bg-gray-800 rounded text-xs max-h-28 overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-all [overflow-wrap:anywhere]">
              {logExpanded ? logModel.full : logModel.preview}
            </div>
            {logModel.isTruncated && (
              <div className="mt-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-xs"
                  onClick={() => setLogExpanded((prev) => !prev)}
                >
                  {logExpanded
                    ? t('common.collapse')
                    : `${t('common.expand')} (${logModel.hiddenLineCount} lines hidden)`}
                </Button>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm text-muted-foreground">
          <div>
            <strong>{t('settings.taskManagement.createdAt')}:</strong>
            <br />
            {formattedCreatedAt}
          </div>
          {task.startedAt && (
            <div>
              <strong>{t('settings.taskManagement.startedAt')}:</strong>
              <br />
              {formattedStartedAt}
            </div>
          )}
          {task.completedAt && (
            <div>
              <strong>{t('settings.taskManagement.completedAt')}:</strong>
              <br />
              {formattedCompletedAt}
            </div>
          )}
          {task.timeoutAt && (
            <div className="md:col-span-3">
              <strong>{t('settings.taskManagement.timeoutAt')}:</strong>
              <br />
              {formattedTimeoutAt}
            </div>
          )}
        </div>

        {task.pluginNamespace && (
          <div className="text-sm break-all [overflow-wrap:anywhere]">
            <strong>{t('settings.taskManagement.plugin')}:</strong> {task.pluginNamespace}
          </div>
        )}

        {(task.status === 'completed' || task.status === 'failed') && task.result && (
          <div className="min-w-0 text-sm">
            <strong>{t('settings.taskManagement.result')}:</strong>
            <div className="mt-1 p-2 bg-gray-50 dark:bg-gray-800 rounded text-xs max-h-20 overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-all [overflow-wrap:anywhere] font-mono">
              {formattedResult}
            </div>
          </div>
        )}

        {taskParams && (
          <div className="min-w-0 text-sm border-t pt-3">
            <strong>{t('settings.taskManagement.taskDetails')}:</strong>
            <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {taskUrl && (
                <div className="md:col-span-2 break-all [overflow-wrap:anywhere]">
                  <strong>{t('settings.taskManagement.url')}:</strong> {taskUrl}
                </div>
              )}
              {taskFilename && (
                <div className="md:col-span-2 break-all [overflow-wrap:anywhere]">
                  <strong>{t('settings.taskManagement.filename')}:</strong> {taskFilename}
                </div>
              )}
              {taskFileSize !== undefined && (
                <div>
                  <strong>{t('settings.taskManagement.fileSize')}:</strong> {TaskPoolService.formatFileSize(taskFileSize)}
                </div>
              )}
              {taskTotalChunks !== undefined && (
                <div>
                  <strong>{t('settings.taskManagement.chunkCount')}:</strong> {taskTotalChunks}
                </div>
              )}
              {taskChunkSize !== undefined && (
                <div>
                  <strong>{t('settings.taskManagement.chunkSize')}:</strong> {TaskPoolService.formatFileSize(taskChunkSize)}
                </div>
              )}
              {taskTitle && taskTitle !== taskFilename && (
                <div className="md:col-span-2">
                  <strong>{t('settings.taskManagement.title')}:</strong> {taskTitle}
                </div>
              )}
              {taskTags && (
                <div className="md:col-span-2">
                  <strong>{t('settings.taskManagement.tags')}:</strong> {taskTags}
                </div>
              )}
              {taskSummary && (
                <div className="md:col-span-2">
                  <strong>{t('settings.taskManagement.summary')}:</strong> {taskSummary}
                </div>
              )}
              {taskCategory && (
                <div className="md:col-span-2">
                  <strong>{t('settings.taskManagement.category')}:</strong> {taskCategory}
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}, (prev, next) => {
  return (
    prev.task === next.task &&
    prev.t === next.t &&
    prev.onCancelTask === next.onCancelTask &&
    prev.onRetryTask === next.onRetryTask
  );
});

export interface TaskListStatusMeta {
  activeFilter: AllowedFilter;
  total: number;
  totalAll: number | null;
  hasActiveTasks: boolean;
  updating: boolean;
  refreshing: boolean;
}

interface TaskListProps {
  className?: string;
  refreshToken?: number;
  /** Hide the inline filter bar when rendered inside a pinned SettingsPageWrapper stickySubHeader */
  hideFilterBar?: boolean;
  /** Notify parent page of live task counts, filter state, and running activity */
  onStatusMetaChange?: (meta: TaskListStatusMeta) => void;
  /** Optional external filter selection trigger */
  externalFilterRequest?: { filter: AllowedFilter; seq: number } | null;
}

export function TaskList({
  className,
  refreshToken,
  hideFilterBar = false,
  onStatusMetaChange,
  externalFilterRequest,
}: TaskListProps) {
  const { t } = useLanguage();
  const { confirm } = useConfirmContext();
  const { success: showSuccess } = useToast();
  const searchParams = useSearchParams();
  const { getSubTab, getDirection, setSubTab } = useVaultSubTab();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedOnceRef = useRef(false);
  const previousStreamStateRef = useRef<{ filter: AllowedFilter; page: number; refreshKey: string } | null>(null);
  const cacheByFilterRef = useRef<Record<string, { tasks: Task[]; total: number; totalPages: number }>>({});
  const [localRefreshKey, setLocalRefreshKey] = useState(0);

  const [pageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(0);
  const [total, setTotal] = useState(0);
  const [totalAll, setTotalAll] = useState<number | null>(null);
  const [runningCount, setRunningCount] = useState(0);
  const [pageByFilter, setPageByFilter] = useState<Record<string, number>>(() => ({
    [normalizeFilter(searchParams?.get('tab') ?? null)]: normalizePageIndex(searchParams?.get('page') ?? null),
  }));

  const vaultSubTab = normalizeFilter(getSubTab('tasks'));
  const activeFilter = vaultSubTab;
  const slideDir = getDirection('tasks');
  const currentPage = pageByFilter[activeFilter] ?? 0;

  const refreshKey = useMemo(
    () => `${refreshToken ?? 0}:${localRefreshKey}`,
    [localRefreshKey, refreshToken]
  );

  const updateUrl = useCallback(
    (nextFilter: AllowedFilter, nextPageIndex: number) => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      params.set('tab', nextFilter);
      params.set('page', String(nextPageIndex + 1));
      window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
    },
    []
  );

  useEffect(() => {
    const previousStreamState = previousStreamStateRef.current;
    const isInitialLoad = !hasLoadedOnceRef.current;
    const isQueryChange =
      previousStreamState !== null &&
      (previousStreamState.filter !== activeFilter || previousStreamState.page !== currentPage);
    const isManualRefresh =
      previousStreamState !== null && !isQueryChange && previousStreamState.refreshKey !== refreshKey;
    previousStreamStateRef.current = { filter: activeFilter, page: currentPage, refreshKey };

    setError(null);
    const cacheKey = `${activeFilter}:${currentPage}`;
    const cached = cacheByFilterRef.current[cacheKey];
    if (cached && !isManualRefresh) {
      setTasks(cached.tasks);
      setTotal(cached.total);
      setTotalPages(cached.totalPages);
      setLoading(false);
      setUpdating(false);
    } else if (isInitialLoad && !hasLoadedOnceRef.current) {
      setLoading(true);
    } else if (isManualRefresh) {
      setRefreshing(true);
    } else if (isQueryChange) {
      // Keep existing list in view softly without blocking spinner
      setUpdating(true);
    }

    let closed = false;
    const unsubscribe = TaskPoolService.subscribeTaskList(
      {
        page: currentPage + 1,
        pageSize,
        status: activeFilter !== 'all' ? activeFilter : undefined,
      },
      {
        onTasks: (result) => {
          if (closed) return;

          hasLoadedOnceRef.current = true;
          const nextTasks = Array.isArray(result.tasks) ? result.tasks : [];
          const nextTotal = typeof result.total === 'number' ? result.total : 0;
          const nextTotalPages = typeof result.totalPages === 'number' ? result.totalPages : 0;
          cacheByFilterRef.current[`${activeFilter}:${currentPage}`] = {
            tasks: nextTasks,
            total: nextTotal,
            totalPages: nextTotalPages,
          };
          setError(null);
          setTasks(nextTasks);
          setTotal(nextTotal);
          setTotalAll(typeof result.totalAll === 'number' ? result.totalAll : null);
          setTotalPages(nextTotalPages);
          setLoading(false);
          setRefreshing(false);
          setUpdating(false);

          if (nextTotalPages > 0 && currentPage > nextTotalPages - 1) {
            setPageByFilter((prev) => ({ ...prev, [activeFilter]: nextTotalPages - 1 }));
            updateUrl(activeFilter, nextTotalPages - 1);
            return;
          }

          if (nextTotalPages === 0 && currentPage !== 0) {
            setPageByFilter((prev) => ({ ...prev, [activeFilter]: 0 }));
            updateUrl(activeFilter, 0);
          }
        },
        onError: (streamError) => {
          if (closed) return;
          console.warn('Task list stream error:', streamError);

          if (!hasLoadedOnceRef.current) {
            setError(streamError.message || 'Failed to connect task stream');
            setLoading(false);
            setRefreshing(false);
            setUpdating(false);
          }
        },
      }
    );

    return () => {
      closed = true;
      unsubscribe();
    };
  }, [activeFilter, currentPage, pageSize, refreshKey, updateUrl]);

  const handleRefresh = useCallback(() => {
    setLocalRefreshKey((prev) => prev + 1);
  }, []);

  const handleCancelTask = useCallback(
    async (taskId: number) => {
      const confirmed = await confirm({
        title: t('settings.taskManagement.confirmCancel'),
        description: '',
        confirmText: t('common.yes'),
        cancelText: t('common.no'),
        variant: 'destructive',
      });

      if (!confirmed) return;

      try {
        const ok = await TaskPoolService.cancelTask(taskId);
        if (ok) {
          handleRefresh();
          showSuccess(t('settings.taskManagement.canceled'));
        } else {
          setError(t('settings.taskManagement.failedToCancel'));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t('settings.taskManagement.failedToCancel'));
      }
    },
    [confirm, handleRefresh, showSuccess, t]
  );

  const handleRetryTask = useCallback(
    async (taskId: number) => {
      try {
        const result = await TaskPoolService.retryTask(taskId);
        if (result.success) {
          handleRefresh();
        } else {
          setError(t('settings.taskManagement.failedToRetry'));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t('settings.taskManagement.failedToRetry'));
      }
    },
    [handleRefresh, t]
  );

  // Lightweight live subscription strictly tracking running task count across all filter tabs
  useEffect(() => {
    let closed = false;
    const unsub = TaskPoolService.subscribeTaskList(
      { page: 1, pageSize: 1, status: 'running' },
      {
        onTasks: (result) => {
          if (closed) return;
          setRunningCount(typeof result.total === 'number' ? result.total : 0);
        },
        onError: () => {},
      }
    );
    return () => {
      closed = true;
      unsub();
    };
  }, [refreshKey]);

  const hasActiveTasks = useMemo(
    () =>
      runningCount > 0 ||
      tasks.some((task) => {
        const st = task.status.toLowerCase();
        return st === 'running';
      }),
    [runningCount, tasks]
  );

  useEffect(() => {
    onStatusMetaChange?.({
      activeFilter,
      total,
      totalAll,
      hasActiveTasks,
      updating,
      refreshing,
    });
  }, [activeFilter, hasActiveTasks, onStatusMetaChange, refreshing, total, totalAll, updating]);

  const handleFilterChange = useCallback(
    (value: string) => {
      const nextFilter = normalizeFilter(value);
      if (nextFilter === activeFilter && currentPage === 0) return;
      setSubTab('tasks', nextFilter);
      setPageByFilter((prev) => ({ ...prev, [nextFilter]: 0 }));
      updateUrl(nextFilter, 0);
    },
    [activeFilter, currentPage, setSubTab, updateUrl]
  );

  useEffect(() => {
    if (!externalFilterRequest) return;
    handleFilterChange(externalFilterRequest.filter);
  }, [externalFilterRequest, handleFilterChange]);

  const handlePageChange = (page: number) => {
    if (page === currentPage) return;
    setPageByFilter((prev) => ({ ...prev, [activeFilter]: page }));
    updateUrl(activeFilter, page);
  };

  if (loading && tasks.length === 0) {
    return (
      <div className="flex items-center justify-center py-8">
        <Spinner size="lg" />
        <span className="ml-2">{t('common.loading')}</span>
      </div>
    );
  }

  return (
    <div className={`space-y-6 ${className || ''}`}>
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md">
          <p className="text-sm">{error}</p>
        </div>
      )}

      {!hideFilterBar ? (
        <div className="flex items-center justify-between gap-3">
          <RhineSubTabBar
            value={activeFilter}
            onChange={handleFilterChange}
            className="flex-1 min-w-0"
            items={[
              { id: 'all', label: t('settings.taskManagement.all'), badgeCount: totalAll ?? total },
              { id: 'pending', label: t('settings.taskManagement.pending'), icon: <Clock className="w-3.5 h-3.5" /> },
              { id: 'running', label: t('settings.taskManagement.running'), icon: <RefreshCw className="w-3.5 h-3.5" /> },
              { id: 'waiting', label: '等待中', icon: <PauseCircle className="w-3.5 h-3.5" /> },
              { id: 'completed', label: t('settings.taskManagement.completed'), icon: <CheckCircle className="w-3.5 h-3.5" /> },
              { id: 'failed', label: t('settings.taskManagement.failed'), icon: <XCircle className="w-3.5 h-3.5" /> },
            ]}
          />

          {(updating || refreshing) && (
            <div className="shrink-0 flex items-center text-muted-foreground" aria-hidden="true">
              <Spinner size="sm" />
            </div>
          )}
        </div>
      ) : null}

      <div
        key={`tasks-slide-${activeFilter}-${currentPage}`}
        className={cn(
          'min-w-0',
          slideDir >= 0 ? 'rhine-tab-slide-right' : 'rhine-tab-slide-left'
        )}
      >
      {tasks.length > 0 ? (
        <div className="space-y-4">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              t={t as TranslateFn}
              onCancelTask={handleCancelTask}
              onRetryTask={handleRetryTask}
            />
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="py-12">
            <div className="text-center">
              <ListTodo className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-muted-foreground mb-2">
                {t('settings.taskManagement.noTasks')}
              </h3>
              <p className="text-sm text-muted-foreground">
                {activeFilter === 'all' ? t('settings.taskManagement.noTasksAll') : t('settings.taskManagement.noTasksFiltered')}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {totalPages > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
          <p className="text-sm text-muted-foreground">{t('settings.taskManagement.totalTasks', { count: total })}</p>
          <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={handlePageChange} />
        </div>
      )}
      </div>
    </div>
  );
}
