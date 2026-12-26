'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Pencil, Trash2, Clock, CheckCircle, XCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { CronService, ScheduledTask } from '@/lib/services/cron-service';
import { useToast } from '@/hooks/use-toast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface ScheduledTaskListProps {
  refreshToken?: number;
  onEdit: (taskId: number) => void;
  onStatusChange?: () => void;
  onRefresh?: () => void;
}

export function ScheduledTaskList({
  refreshToken = 0,
  onEdit,
  onStatusChange,
  onRefresh,
}: ScheduledTaskListProps) {
  const { t } = useLanguage();
  const { success, error: toastError } = useToast();
  const [tasks, setTasks] = useState<ScheduledTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTaskId, setDeleteTaskId] = useState<number | null>(null);
  const [togglingTaskIds, setTogglingTaskIds] = useState<Record<number, boolean>>({});
  const hasLoadedOnceRef = useRef(false);

  const notifyStatusChange = useCallback(() => {
    if (onStatusChange) {
      onStatusChange();
    } else {
      onRefresh?.();
    }
  }, [onRefresh, onStatusChange]);

  const fetchTasks = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent === true || hasLoadedOnceRef.current;
    if (!silent) {
      setLoading(true);
    }
    try {
      const result = await CronService.getTasks(1, 100);
      setTasks(result.tasks);
      hasLoadedOnceRef.current = true;
    } catch (e) {
      console.error('Failed to fetch scheduled tasks:', e);
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchTasks({ silent: hasLoadedOnceRef.current });
  }, [fetchTasks, refreshToken]);

  const handleTrigger = async (taskId: number) => {
    const result = await CronService.triggerTask(taskId);
    if (result) {
      success(t('settings.cronManagement.triggerSuccess'));
      // 静默刷新任务列表以更新上次执行时间，避免列表卸载导致滚动条跳回顶部
      void fetchTasks({ silent: true });
    } else {
      toastError(t('settings.cronManagement.triggerFailed'));
    }
  };

  const handleToggleEnabled = async (task: ScheduledTask) => {
    if (togglingTaskIds[task.id]) return;

    const nextEnabled = !task.enabled;
    setTogglingTaskIds((prev) => ({ ...prev, [task.id]: true }));
    // Optimistically update in place so the list stays mounted and scroll position never jumps
    setTasks((prev) =>
      prev.map((item) => (item.id === task.id ? { ...item, enabled: nextEnabled } : item))
    );

    try {
      const result = nextEnabled
        ? await CronService.enableTask(task.id)
        : await CronService.disableTask(task.id);

      if (result) {
        success(
          nextEnabled
            ? t('settings.cronManagement.enableSuccess')
            : t('settings.cronManagement.disableSuccess')
        );
        void fetchTasks({ silent: true });
        notifyStatusChange();
      } else {
        setTasks((prev) =>
          prev.map((item) => (item.id === task.id ? { ...item, enabled: !nextEnabled } : item))
        );
        toastError(t('settings.cronManagement.toggleFailed'));
      }
    } catch {
      setTasks((prev) =>
        prev.map((item) => (item.id === task.id ? { ...item, enabled: !nextEnabled } : item))
      );
      toastError(t('settings.cronManagement.toggleFailed'));
    } finally {
      setTogglingTaskIds((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    }
  };

  const handleDelete = async () => {
    if (deleteTaskId === null) return;
    const result = await CronService.deleteTask(deleteTaskId);
    if (result) {
      success(t('settings.cronManagement.deleteSuccess'));
      void fetchTasks({ silent: true });
      notifyStatusChange();
    } else {
      toastError(t('settings.cronManagement.deleteFailed'));
    }
    setDeleteTaskId(null);
  };

  const formatDateTime = (dateStr: string) => {
    if (!dateStr) return t('settings.cronManagement.neverRun');
    try {
      const date = new Date(dateStr);
      return date.toLocaleString();
    } catch {
      return dateStr;
    }
  };

  const getTaskTypeLabel = (taskType: string) => {
    const key = `settings.cronManagement.taskTypes.${taskType}`;
    const translated = t(key);
    return translated !== key ? translated : CronService.getTaskTypeLabel(taskType);
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          {t('common.loading')}
        </CardContent>
      </Card>
    );
  }

  if (tasks.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <Clock className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
          <p className="text-muted-foreground">{t('settings.cronManagement.noScheduledTasks')}</p>
          <p className="text-sm text-muted-foreground mt-1">{t('settings.cronManagement.noScheduledTasksHint')}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="space-y-3">
        {tasks.map((task) => (
          <Card key={task.id}>
            <CardContent className="py-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                {/* Task Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <h3 className="font-medium truncate max-w-full">{task.name}</h3>
                    <Badge variant={task.enabled ? 'default' : 'secondary'}>
                      {task.enabled ? t('settings.cronManagement.enabled') : t('settings.cronManagement.disabled')}
                    </Badge>
                    <Badge variant="outline" className={CronService.getTaskTypeColor(task.taskType)}>
                      {getTaskTypeLabel(task.taskType)}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-1 text-sm">
                    <div>
                      <span className="text-muted-foreground">{t('settings.cronManagement.cronExpression')}: </span>
                      <code className="bg-muted px-1 rounded text-xs font-mono break-all whitespace-pre-wrap">
                        {task.cronExpression}
                      </code>
                    </div>
                    <div>
                      <span className="text-muted-foreground">{t('settings.cronManagement.priority')}: </span>
                      <span>{task.priority}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">{t('settings.cronManagement.runCount')}: </span>
                      <span>{task.runCount}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                      <span className="text-muted-foreground">{t('settings.cronManagement.lastRunAt')}: </span>
                      {task.lastRunAt ? (
                        <>
                          <span className="text-xs wrap-break-word">{formatDateTime(task.lastRunAt)}</span>
                          {task.lastRunSuccess ? (
                            <CheckCircle className="w-3 h-3 text-green-500" />
                          ) : (
                            <XCircle className="w-3 h-3 text-red-500" />
                          )}
                        </>
                      ) : (
                        <span className="text-xs">{t('settings.cronManagement.neverRun')}</span>
                      )}
                    </div>
                  </div>

                  {task.nextRunAt && task.enabled && (
                    <div className="mt-2 text-sm">
                      <span className="text-muted-foreground">{t('settings.cronManagement.nextRunAt')}: </span>
                      <span className="text-primary">{formatDateTime(task.nextRunAt)}</span>
                    </div>
                  )}
                </div>

                {/* Actions: Apple Switch on top, Trigger/Edit/Delete staggered cleanly below */}
                <div className="flex flex-col items-end gap-2 self-end sm:self-start shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {task.enabled ? t('settings.cronManagement.enabled') : t('settings.cronManagement.disabled')}
                    </span>
                    <Switch
                      checked={task.enabled}
                      onCheckedChange={() => void handleToggleEnabled(task)}
                      disabled={!!togglingTaskIds[task.id]}
                      aria-label={task.enabled ? t('settings.cronManagement.disable') : t('settings.cronManagement.enable')}
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rhine-radius-control"
                      onClick={() => handleTrigger(task.id)}
                      title={t('settings.cronManagement.trigger')}
                    >
                      <Play className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rhine-radius-control"
                      onClick={() => onEdit(task.id)}
                      title={t('common.edit')}
                    >
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rhine-radius-control"
                      onClick={() => setDeleteTaskId(task.id)}
                      title={t('common.delete')}
                    >
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteTaskId !== null} onOpenChange={() => setDeleteTaskId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.cronManagement.deleteTask')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.cronManagement.deleteTaskConfirm')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>{t('common.delete')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
