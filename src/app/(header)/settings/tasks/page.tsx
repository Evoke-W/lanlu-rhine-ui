'use client';

import { useCallback, useState } from 'react';
import { TaskList, type TaskListStatusMeta } from '@/components/tasks/TaskList';
import { RhineSubTabBar } from '@/components/rhine-vault/RhineSubTabBar';
import { RhineMobius3DLoader } from '@/components/rhine-ui/RhineMobiusLogos';
import { Spinner } from '@/components/ui/spinner';
import { CheckCircle, Clock, ListTodo, PauseCircle, RefreshCw, XCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Button } from '@/components/ui/button';
import { SettingsPageWrapper } from '@/components/settings/SettingsPageWrapper';

export default function SettingsTasksPage() {
  const { t } = useLanguage();
  const [refreshKey, setRefreshKey] = useState(0);
  const [statusMeta, setStatusMeta] = useState<TaskListStatusMeta>({
    activeFilter: 'all',
    total: 0,
    totalAll: null,
    hasActiveTasks: false,
    updating: false,
    refreshing: false,
  });
  const [filterRequest, setFilterRequest] = useState<{
    filter: TaskListStatusMeta['activeFilter'];
    seq: number;
  } | null>(null);

  const handleRefresh = () => {
    setRefreshKey((prev) => prev + 1);
  };

  const handleStatusMetaChange = useCallback((next: TaskListStatusMeta) => {
    setStatusMeta(next);
  }, []);

  const handleTabChange = (next: string) => {
    setFilterRequest((prev) => ({
      filter: next as TaskListStatusMeta['activeFilter'],
      seq: (prev?.seq ?? 0) + 1,
    }));
  };

  const actions = (
    <>
      <Button
        variant="outline"
        size="icon"
        onClick={handleRefresh}
        className="sm:hidden shrink-0"
        aria-label={t('common.refresh')}
        title={t('common.refresh')}
      >
        <RefreshCw className="w-4 h-4" />
      </Button>
      <Button
        variant="outline"
        onClick={handleRefresh}
        className="hidden sm:inline-flex items-center space-x-2 shrink-0"
      >
        <RefreshCw className="w-4 h-4" />
        <span>{t('common.refresh')}</span>
      </Button>
    </>
  );

  // Borderless theme-aware 3D Rhine Möbius ring floating cleanly beside the "任务记录" title
  const titleExtra = (
    <div
      data-testid="tasks-3d-status-ring"
      data-running={statusMeta.hasActiveTasks ? 'true' : 'false'}
      className="flex h-[50px] items-center gap-3 overflow-visible pl-1"
      title={statusMeta.hasActiveTasks ? '后台任务执行中' : '当前无运行中任务'}
    >
      <div className="relative flex h-[50px] items-center justify-center overflow-visible">
        <RhineMobius3DLoader width={120} variant="auto" active={statusMeta.hasActiveTasks} />
      </div>
      <div className="hidden sm:flex flex-col leading-none">
        <span className="font-mono text-[10px] font-bold tracking-[0.14em] uppercase text-foreground/90">
          {statusMeta.hasActiveTasks ? 'ACTIVE' : 'STANDBY'}
        </span>
        <span className="mt-1 inline-flex items-center gap-1 font-mono text-[9.5px] tracking-[0.08em] text-muted-foreground">
          <span
            className={`inline-block h-1.5 w-1.5 ${
              statusMeta.hasActiveTasks ? 'bg-rhine-accent animate-pulse' : 'bg-muted-foreground/50'
            }`}
          />
          <span>{statusMeta.hasActiveTasks ? 'EXECUTING' : 'IDLE'}</span>
        </span>
      </div>
    </div>
  );

  const stickySubHeader = (
    <div className="flex items-center justify-between gap-3">
      <RhineSubTabBar
        value={statusMeta.activeFilter}
        onChange={handleTabChange}
        className="flex-1 min-w-0"
        items={[
          { id: 'all', label: t('settings.taskManagement.all'), badgeCount: statusMeta.totalAll ?? statusMeta.total },
          { id: 'pending', label: t('settings.taskManagement.pending'), icon: <Clock className="w-3.5 h-3.5" /> },
          { id: 'running', label: t('settings.taskManagement.running'), icon: <RefreshCw className="w-3.5 h-3.5" /> },
          { id: 'waiting', label: '等待中', icon: <PauseCircle className="w-3.5 h-3.5" /> },
          { id: 'completed', label: t('settings.taskManagement.completed'), icon: <CheckCircle className="w-3.5 h-3.5" /> },
          { id: 'failed', label: t('settings.taskManagement.failed'), icon: <XCircle className="w-3.5 h-3.5" /> },
        ]}
      />
      {(statusMeta.updating || statusMeta.refreshing) && (
        <div className="shrink-0 flex items-center text-muted-foreground" aria-hidden="true">
          <Spinner size="sm" />
        </div>
      )}
    </div>
  );

  return (
    <SettingsPageWrapper
      title={t('settings.tasks')}
      description={t('settings.tasksDescription')}
      icon={<ListTodo className="w-5 h-5" />}
      titleExtra={titleExtra}
      requireAuth
      requireAdmin
      actions={actions}
      stickyHeader
      stickySubHeader={stickySubHeader}
    >
      <TaskList
        refreshToken={refreshKey}
        hideFilterBar
        onStatusMetaChange={handleStatusMetaChange}
        externalFilterRequest={filterRequest}
      />
    </SettingsPageWrapper>
  );
}
