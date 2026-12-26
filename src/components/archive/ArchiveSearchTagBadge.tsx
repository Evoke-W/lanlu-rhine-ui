'use client';

import { ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { stripNamespace } from '@/lib/utils/tag-utils';
import { cn } from '@/lib/utils/utils';

interface ArchiveSearchTagBadgeProps {
  displayFullTag: string;
  canonicalFullTag?: string;
  onClick: () => void;
  decodeDelayMs?: number;
  className?: string;
}

export function ArchiveSearchTagBadge({
  displayFullTag,
  canonicalFullTag,
  onClick,
  className,
}: ArchiveSearchTagBadgeProps) {
  const canonical = canonicalFullTag || displayFullTag;
  const colonIdx = canonical.indexOf(':');
  const namespace = colonIdx > 0 ? canonical.slice(0, colonIdx).trim().toLowerCase() : '';
  const isSource = namespace === 'source';
  const sourceValue = isSource ? stripNamespace(canonical).trim() : '';
  const sourceUrl = isSource ? (sourceValue.startsWith('http') ? sourceValue : `https://${sourceValue}`) : '';

  return (
    <Badge
      variant="secondary"
      className={cn(
        'rhine-btn-sweep cursor-pointer max-w-full rounded-[2px] border border-border/80 bg-secondary/75 font-mono text-[11px] tracking-wide transition-[colors,transform,border-color] duration-200 hover:-translate-y-[1px] hover:border-rhine-accent hover:bg-primary hover:text-primary-foreground',
        className
      )}
      title={displayFullTag}
      onClick={onClick}
    >
      <span className="flex items-center gap-1 max-w-full">
        <span className="truncate max-w-full">
          {stripNamespace(displayFullTag)}
        </span>
        {isSource && sourceValue && (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-primary transition-colors shrink-0"
            title={sourceUrl}
            onClick={(e) => e.stopPropagation()}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </span>
    </Badge>
  );
}
