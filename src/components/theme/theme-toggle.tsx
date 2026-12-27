'use client';

import * as React from 'react';
import { flushSync } from 'react-dom';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from './theme-provider';
import { runRhineThemeTransition } from '@/lib/utils/view-transition';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils/utils';

function triggerCircleThemeSwitch(
  event: React.MouseEvent<HTMLButtonElement>,
  applyNextTheme: () => void
) {
  if (typeof window === 'undefined') {
    applyNextTheme();
    return;
  }

  const rect = event.currentTarget.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxRadius = Math.hypot(
    Math.max(cx, window.innerWidth - cx),
    Math.max(cy, window.innerHeight - cy)
  );

  void runRhineThemeTransition({ x: cx, y: cy, radius: maxRadius }, () => {
    flushSync(() => {
      applyNextTheme();
    });
  });
}

export function ThemeToggle({ className }: { className?: string } = {}) {
  const { resolvedTheme, setTheme } = useTheme();
  const nextTheme = resolvedTheme === 'light' ? 'dark' : 'light';

  return (
    <Button
      variant="ghost"
      size="icon"
      data-sfx="toggle"
      onClick={(e) => triggerCircleThemeSwitch(e, () => setTheme(nextTheme))}
      className={cn(
        'relative h-7 w-7 shrink-0 rounded-xs border border-transparent text-muted-foreground transition-[width,height,background-color,color,border-color,transform] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-border hover:bg-accent hover:text-foreground sm:h-9 sm:w-9',
        className
      )}
      title={resolvedTheme === 'light' ? '切换到深色主题' : '切换到浅色主题'}
    >
      <Sun className="h-3.5 w-3.5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0 sm:h-[1.15rem] sm:w-[1.15rem]" />
      <Moon className="absolute h-3.5 w-3.5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100 sm:h-[1.15rem] sm:w-[1.15rem]" />
      <span className="sr-only">切换主题</span>
    </Button>
  );
}

// 简单的主题切换按钮版本（用于移动端菜单与阅读器）
export function ThemeButton({ className }: { className?: string } = {}) {
  const { resolvedTheme, setTheme } = useTheme();
  const nextTheme = resolvedTheme === 'light' ? 'dark' : 'light';

  return (
    <Button
      variant="ghost"
      size="icon"
      data-sfx="toggle"
      onClick={(e) => triggerCircleThemeSwitch(e, () => setTheme(nextTheme))}
      className={cn(
        'relative h-7 w-7 shrink-0 rounded-xs border border-transparent text-muted-foreground transition-[width,height,background-color,color,border-color,transform] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-border hover:bg-accent hover:text-foreground sm:h-9 sm:w-9',
        className
      )}
      title={resolvedTheme === 'light' ? '切换到深色主题' : '切换到浅色主题'}
    >
      <Sun className="h-3.5 w-3.5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0 sm:h-[1.15rem] sm:w-[1.15rem]" />
      <Moon className="absolute h-3.5 w-3.5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100 sm:h-[1.15rem] sm:w-[1.15rem]" />
      <span className="sr-only">切换主题</span>
    </Button>
  );
}
