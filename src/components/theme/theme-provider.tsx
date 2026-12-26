'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AUTH_GATE_CLEARED_EVENT } from '@/lib/auth/auth-boot-gate';

type Theme = 'dark' | 'light' | 'system';
type ResolvedTheme = 'dark' | 'light';

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
};

type ThemeProviderState = {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
};

const initialState: ThemeProviderState = {
  theme: 'system',
  resolvedTheme: 'light',
  setTheme: () => null,
};

const ThemeProviderContext = createContext<ThemeProviderState>(initialState);

function resolveThemeValue(theme: Theme): ResolvedTheme {
  if (typeof window === 'undefined') {
    return theme === 'dark' ? 'dark' : 'light';
  }
  if (theme === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return theme;
}

function syncDocumentMeta(name: string, content: string) {
  let meta = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = name;
    document.head.appendChild(meta);
  }
  meta.content = content;
}

function applyTheme(theme: Theme): ResolvedTheme {
  const resolved = resolveThemeValue(theme);
  if (typeof window === 'undefined') {
    return resolved;
  }

  const root = window.document.documentElement;
  if (root.dataset.rhineAuthGate === 'pending' || root.dataset.rhineAuthGate === 'redirecting') {
    return resolved;
  }

  const isDark = resolved === 'dark';
  const scheme = isDark ? 'only dark' : 'only light';
  const bg = isDark ? '#0e0f11' : '#e9e7e2';
  const fg = isDark ? '#f2f0eb' : '#111214';

  root.classList.remove('light', 'dark');
  root.classList.add(resolved);
  root.style.colorScheme = scheme;
  root.style.backgroundColor = bg;
  root.style.color = fg;
  root.dataset.rhineTheme = resolved;

  if (document.body) {
    document.body.style.backgroundColor = bg;
    document.body.style.color = fg;
  }

  syncDocumentMeta('color-scheme', scheme);
  syncDocumentMeta('theme-color', bg);
  return resolved;
}

export function ThemeProvider({
  children,
  defaultTheme = 'system',
  storageKey = 'lanlu-ui-theme',
  ...props
}: ThemeProviderProps) {
  const pathname = usePathname() ?? '';
  const isLoginRoute = pathname.startsWith('/login');
  const [theme, setThemeState] = useState<Theme>(defaultTheme);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('light');

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const savedTheme = localStorage.getItem(storageKey) as Theme | null;
    if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system') {
      setThemeState(savedTheme);
      const nextResolved = isLoginRoute ? resolveThemeValue(savedTheme) : applyTheme(savedTheme);
      setResolvedTheme(nextResolved);
      return;
    }

    const nextResolved = isLoginRoute ? resolveThemeValue(defaultTheme) : applyTheme(defaultTheme);
    setResolvedTheme(nextResolved);
  }, [defaultTheme, isLoginRoute, storageKey]);

  useEffect(() => {
    setResolvedTheme(isLoginRoute ? resolveThemeValue(theme) : applyTheme(theme));
    if (typeof window === 'undefined') {
      return;
    }
    const handleGateCleared = () => {
      if (!isLoginRoute) {
        setResolvedTheme(applyTheme(theme));
      }
    };
    window.addEventListener(AUTH_GATE_CLEARED_EVENT, handleGateCleared);
    if (theme !== 'system') {
      return () => {
        window.removeEventListener(AUTH_GATE_CLEARED_EVENT, handleGateCleared);
      };
    }
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      setResolvedTheme(isLoginRoute ? resolveThemeValue('system') : applyTheme('system'));
    };
    mql.addEventListener('change', handleChange);
    return () => {
      window.removeEventListener(AUTH_GATE_CLEARED_EVENT, handleGateCleared);
      mql.removeEventListener('change', handleChange);
    };
  }, [isLoginRoute, theme]);

  const value: ThemeProviderState = {
    theme,
    resolvedTheme,
    setTheme: (nextTheme: Theme) => {
      if (typeof window !== 'undefined') {
        localStorage.setItem(storageKey, nextTheme);
      }
      const nextResolved = isLoginRoute ? resolveThemeValue(nextTheme) : applyTheme(nextTheme);
      setThemeState(nextTheme);
      setResolvedTheme(nextResolved);
    },
  };

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext);

  if (context === undefined)
    throw new Error('useTheme must be used within a ThemeProvider');

  return context;
};
