'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { ServerInfoProvider } from '@/contexts/ServerInfoContext';
import SettingsOverviewPage from '@/app/(header)/settings/page';
import AuthSettingsPage from '@/app/(header)/settings/auth/page';
import CategoriesSettingsPage from '@/app/(header)/settings/categories/page';
import TagsSettingsPage from '@/app/(header)/settings/tags/page';
import SmartFiltersPage from '@/app/(header)/settings/smart-filters/page';
import UsersSettingsPage from '@/app/(header)/settings/users/page';
import SystemSettingsPage from '@/app/(header)/settings/system/page';
import SettingsTasksPage from '@/app/(header)/settings/tasks/page';
import SettingsCronPage from '@/app/(header)/settings/cron/page';
import SettingsPluginsPage from '@/app/(header)/settings/plugins/page';
import ServerInfoSettingsPage from '@/app/(header)/settings/stats/page';

interface SettingsVaultModuleHostProps {
  activeId: string;
}

function renderSectionModule(id: string): React.ReactNode {
  switch (id) {
    case 'overview':
      return <SettingsOverviewPage />;
    case 'auth':
      return <AuthSettingsPage />;
    case 'categories':
      return <CategoriesSettingsPage />;
    case 'tags':
      return <TagsSettingsPage />;
    case 'smart-filters':
      return <SmartFiltersPage />;
    case 'users':
      return <UsersSettingsPage />;
    case 'system':
      return <SystemSettingsPage />;
    case 'tasks':
      return <SettingsTasksPage />;
    case 'cron':
      return <SettingsCronPage />;
    case 'plugins':
      return <SettingsPluginsPage />;
    case 'stats':
      return (
        <ServerInfoProvider>
          <ServerInfoSettingsPage />
        </ServerInfoProvider>
      );
    default:
      return null;
  }
}

const MAX_KEEP_ALIVE_PANELS = 5;

/**
 * Keeps up to 5 most recently visited Settings panels mounted in memory (LRU bounded) so
 * switching across columns is instantaneous while bounding DOM, canvas, and observer memory.
 */
export function SettingsVaultModuleHost({ activeId }: SettingsVaultModuleHostProps) {
  const [mountedIds, setMountedIds] = useState<string[]>(() => [activeId]);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setMountedIds((prev) => {
        const withoutActive = prev.filter((id) => id !== activeId);
        const next = [...withoutActive, activeId];
        if (next.length > MAX_KEEP_ALIVE_PANELS) {
          next.splice(0, next.length - MAX_KEEP_ALIVE_PANELS);
        }
        if (next.length === prev.length && next.every((v, idx) => v === prev[idx])) {
          return prev;
        }
        return next;
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [activeId]);

  const effectiveMountedIds = mountedIds.includes(activeId)
    ? mountedIds
    : [...mountedIds, activeId];

  return (
    <div data-testid="settings-vault-module-host">
      {effectiveMountedIds.map((id) => {
        const isActive = id === activeId;
        return (
          <div
            key={id}
            data-vault-panel={id}
            data-active={isActive ? 'true' : 'false'}
            hidden={!isActive}
            aria-hidden={!isActive}
            className={isActive ? 'rhine-surface-enter' : 'hidden'}
          >
            <Suspense fallback={null}>{renderSectionModule(id)}</Suspense>
          </div>
        );
      })}
    </div>
  );
}
