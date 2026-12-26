'use client';

import { Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRhineAudio } from '@/contexts/RhineAudioContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/lib/utils/utils';

export function AudioToggleButton({ className }: { className?: string }) {
  const { enabled, toggleEnabled } = useRhineAudio();
  const { language } = useLanguage();
  const isZh = language === 'zh';

  const label = enabled
    ? isZh
      ? '关闭界面音效'
      : 'Mute UI SFX'
    : isZh
      ? '开启界面音效'
      : 'Enable UI SFX';

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      data-sfx="none"
      data-testid="rhine-audio-toggle"
      aria-pressed={enabled}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleEnabled();
      }}
      className={cn(
        'relative h-7 w-7 shrink-0 rounded-xs border border-transparent text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground sm:h-9 sm:w-9',
        className
      )}
      title={label}
      aria-label={label}
    >
      {enabled ? (
        <Volume2 className="h-3.5 w-3.5 sm:h-[1.1rem] sm:w-[1.1rem]" />
      ) : (
        <VolumeX className="h-3.5 w-3.5 opacity-60 sm:h-[1.1rem] sm:w-[1.1rem]" />
      )}
      {enabled ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-1 top-1 h-1.5 w-1.5 bg-rhine-accent"
        />
      ) : null}
      <span className="sr-only">{label}</span>
    </Button>
  );
}
