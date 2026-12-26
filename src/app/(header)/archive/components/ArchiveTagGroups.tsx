'use client';

import type { ReactNode } from 'react';

type ArchiveTagGroupsProps = {
  tags: string[];
  renderTag: (tag: string, index: number) => ReactNode;
};

export function ArchiveTagGroups({ tags, renderTag }: ArchiveTagGroupsProps) {
  const groups: Record<string, string[]> = {};

  for (const tag of tags) {
    const idx = tag.indexOf(':');
    const ns = idx > 0 ? tag.slice(0, idx).trim().toLowerCase() : 'tags';
    if (!groups[ns]) groups[ns] = [];
    groups[ns].push(tag);
  }

  const order = Object.keys(groups).sort((a, b) => a.localeCompare(b));

  if (order.length === 0) return null;

  const orderedGroups = order.reduce<Array<{ ns: string; tags: string[]; offset: number }>>(
    (acc, ns) => {
      const prev = acc[acc.length - 1];
      const offset = prev ? prev.offset + prev.tags.length : 0;
      acc.push({ ns, tags: groups[ns], offset });
      return acc;
    },
    []
  );

  return (
    <div className="grid gap-5">
      {orderedGroups.map(({ ns, tags: groupTags, offset }) => (
        <div key={ns}>
          <h3 className="mb-2 flex items-center gap-2 border-l-2 border-rhine-accent pl-2 rhine-eyebrow text-[11px] font-semibold text-muted-foreground">
            {ns}
          </h3>
          <div className="flex flex-wrap gap-2">
            {groupTags.map((tag, itemIdx) => renderTag(tag, offset + itemIdx))}
          </div>
        </div>
      ))}
    </div>
  );
}
