import type React from 'react';
import { Header } from '@/components/layout/Header';
import { RhineRouteTransition } from '@/components/navigation/RhineRouteTransition';
import { ServerInfoProvider } from '@/contexts/ServerInfoContext';

export default function HeaderLayout({ children }: { children: React.ReactNode }) {
  return (
    <ServerInfoProvider>
      <div className="flex min-h-dvh flex-col bg-background text-foreground">
        <Header />
        <RhineRouteTransition>{children}</RhineRouteTransition>
      </div>
    </ServerInfoProvider>
  );
}
