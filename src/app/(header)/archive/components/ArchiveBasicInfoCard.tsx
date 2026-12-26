'use client';

import { Info } from 'lucide-react';
import { DetailSectionCard } from '@/components/detail/DetailSectionCard';
import { DetailInfoList } from '@/components/detail/DetailInfoList';
import type { ArchiveMetadata } from '@/types/archive';
import { formatDate, formatFileSize } from '@/lib/utils/utils';
import { isTvArchiveMetadata } from '@/lib/utils/tv-media';

type Props = {
  metadata: ArchiveMetadata;
  t: (key: string) => string;
};

export function ArchiveBasicInfoCard({ metadata, t }: Props) {
  const isTvArchive = isTvArchiveMetadata(metadata);

  const fileName = [metadata.relative_path, metadata.filename].filter(Boolean).join('/') || t('archive.unknown');
  const lastRead = metadata.lastreadtime
    ? new Date(metadata.lastreadtime * 1000).toLocaleDateString()
    : t('archive.neverRead');

  const rawItems = [
    { label: t('archive.fileName'), rawValue: fileName, title: fileName },
    {
      label: isTvArchive ? t('archive.episodeCount') : t('archive.pageCount'),
      rawValue: String(metadata.pagecount ?? 0),
    },
    {
      label: t('archive.progress'),
      rawValue: `${metadata.progress ?? 0}/${metadata.pagecount ?? 0}`,
    },
    {
      label: t('archive.releaseAt'),
      rawValue: formatDate(metadata.release_at || '', t('archive.unknown')),
    },
    { label: t('archive.lastRead'), rawValue: lastRead },
    {
      label: t('archive.status'),
      rawValue: metadata.isnew ? t('archive.statusNew') : t('archive.statusRead'),
    },
    {
      label: t('archive.fileSize'),
      rawValue: formatFileSize(metadata.file_size || 0),
    },
    {
      label: t('archive.fileType'),
      rawValue: metadata.archivetype ? metadata.archivetype.toUpperCase() : t('archive.unknown'),
    },
    {
      label: t('archive.createdAt'),
      rawValue: formatDate(metadata.created_at || '', t('archive.unknown')),
    },
    {
      label: t('archive.updatedAt'),
      rawValue: formatDate(metadata.updated_at || '', t('archive.unknown')),
    },
  ];

  const items = rawItems.map((item) => ({
    label: item.label,
    title: item.title,
    value: item.rawValue,
  }));

  return (
    <DetailSectionCard
      title={
        <span className="flex items-center gap-2">
          <Info className="w-4 h-4" />
          {t('archive.basicInfo')}
        </span>
      }
      variant="glass"
    >
      <DetailInfoList items={items} />
    </DetailSectionCard>
  );
}
