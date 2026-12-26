'use client';

import { RhineSettingsVaultShell } from '@/components/rhine-vault/RhineSettingsVaultShell';

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <RhineSettingsVaultShell>{children}</RhineSettingsVaultShell>;
}
