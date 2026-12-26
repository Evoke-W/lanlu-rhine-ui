'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';
import { VAULT_SECTIONS } from './vault-sections';

interface VaultSubTabState {
  activeBySection: Record<string, string>;
  directions: Record<string, -1 | 1>;
}

interface VaultSubTabContextValue {
  getSubTab: (sectionId: string) => string;
  getDirection: (sectionId: string) => -1 | 1;
  setSubTab: (sectionId: string, subTabId: string, explicitDirection?: -1 | 1) => void;
}

const DEFAULT_ACTIVE: Record<string, string> = Object.fromEntries(
  VAULT_SECTIONS.map((s) => [s.id, s.subTabs[0]?.id ?? 'default'])
);

const VaultSubTabContext = createContext<VaultSubTabContextValue>({
  getSubTab: (sectionId) => DEFAULT_ACTIVE[sectionId] ?? 'default',
  getDirection: () => 1,
  setSubTab: () => {},
});

export function VaultSubTabProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<VaultSubTabState>({
    activeBySection: DEFAULT_ACTIVE,
    directions: {},
  });

  const getSubTab = useCallback(
    (sectionId: string) => state.activeBySection[sectionId] ?? DEFAULT_ACTIVE[sectionId] ?? 'default',
    [state.activeBySection]
  );

  const getDirection = useCallback(
    (sectionId: string) => state.directions[sectionId] ?? 1,
    [state.directions]
  );

  const setSubTab = useCallback(
    (sectionId: string, subTabId: string, explicitDirection?: -1 | 1) => {
      setState((prev) => {
        const currentId = prev.activeBySection[sectionId] ?? DEFAULT_ACTIVE[sectionId];
        if (currentId === subTabId) return prev;
        const section = VAULT_SECTIONS.find((s) => s.id === sectionId);
        let dir: -1 | 1 = explicitDirection ?? 1;
        if (!explicitDirection && section) {
          const prevIdx = section.subTabs.findIndex((t) => t.id === currentId);
          const nextIdx = section.subTabs.findIndex((t) => t.id === subTabId);
          if (prevIdx >= 0 && nextIdx >= 0) {
            dir = nextIdx >= prevIdx ? 1 : -1;
          }
        }
        return {
          activeBySection: { ...prev.activeBySection, [sectionId]: subTabId },
          directions: { ...prev.directions, [sectionId]: dir },
        };
      });
    },
    []
  );

  return (
    <VaultSubTabContext.Provider value={{ getSubTab, getDirection, setSubTab }}>
      {children}
    </VaultSubTabContext.Provider>
  );
}

export function useVaultSubTab() {
  return useContext(VaultSubTabContext);
}
