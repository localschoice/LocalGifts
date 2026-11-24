'use client';

import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { storePreviewStatusLabel } from '@/lib/storePreview';

/** A3 real status line. The small orange dot belongs to a stored `in_review` alone; every other status is plain text. */
export function StorePreviewStatus({ status, className = '' }) {
  const { t } = useBusinessLocalization();
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${status === 'in_review' ? 'text-amber-800' : 'text-muted-foreground'} ${className}`} data-testid="store-preview-status" data-status={status ?? 'unknown'}>
      {status === 'in_review' && <span className="size-1.5 shrink-0 rounded-full bg-amber-500" data-testid="store-preview-orange-dot" aria-hidden="true" />}
      {storePreviewStatusLabel(status, t)}
    </span>
  );
}
