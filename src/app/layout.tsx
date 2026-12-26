import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/theme/theme-provider';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { RhineAudioProvider } from '@/contexts/RhineAudioContext';
import { RhineAppearanceProvider } from '@/contexts/RhineAppearanceContext';
import { UnlockTransitionProvider } from '@/contexts/UnlockTransitionContext';
import { RouteHistoryTracker } from '@/components/navigation/RouteHistoryTracker';
import { AUTH_BOOT_GATE_CSS, buildAuthBootGateScript } from '@/lib/auth/auth-boot-gate';

const AUTH_BOOT_GATE_SCRIPT = buildAuthBootGateScript(process.env.NEXT_PUBLIC_API_URL || '');

export const metadata: Metadata = {
  title: '兰鹿',
  description: '漫画归档管理系统',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: '兰鹿',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon.png', type: 'image/png', sizes: '128x128' },
    ],
    apple: '/icon.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html suppressHydrationWarning>
      <head>
        <style
          id="rhine-auth-boot-gate-style"
          dangerouslySetInnerHTML={{ __html: AUTH_BOOT_GATE_CSS }}
        />
        <script
          id="rhine-auth-boot-gate-script"
          dangerouslySetInnerHTML={{ __html: AUTH_BOOT_GATE_SCRIPT }}
        />
      </head>
      <body className="font-sans">
        <LanguageProvider>
          <RhineAppearanceProvider>
            <RhineAudioProvider>
              <AuthProvider>
                <ThemeProvider defaultTheme="system">
                  <UnlockTransitionProvider>
                    <RouteHistoryTracker />
                    {children}
                  </UnlockTransitionProvider>
                </ThemeProvider>
              </AuthProvider>
            </RhineAudioProvider>
          </RhineAppearanceProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
