'use client';

/**
 * business.menu.photos (A4 screen 26) — pictures of the real menu, grouped by category. No Admin review: public as soon as saved, while the
 * business is LIVE. Saves as you go.
 */
import { useMemo } from 'react';
import { ImageOff, Info } from 'lucide-react';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useMenuPhotoActions } from '@/hooks/useStoreContent';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { PageHeader } from '@/components/shared/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, Crumb, FormError } from '@/components/business/store/StoreChrome';
import { PhotoManager } from '@/components/business/store/PhotoManager';
import { fill } from '@/lib/i18n/a4';

const SUGGESTIONS = { nl: ['Ontbijt', 'Lunch', 'Diner', 'Dranken'], en: ['Breakfast', 'Lunch', 'Dinner', 'Drinks'] };

export default function BusinessMenuPhotosPage() {
  const { t, locale } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { query, upload, update, reorder, replace, remove } = useMenuPhotoActions(locationId);
  const photos = useMemo(() => query.data?.photos ?? [], [query.data]);
  const categories = useMemo(() => [...new Set([...photos.map((p) => p.category).filter(Boolean), ...(SUGGESTIONS[locale] ?? [])])], [photos, locale]);

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('A4.menu.photos.manage', 'Manage menu photos')} backHref="/business/menu" />
      <div className="space-y-4 p-4">
        <div>
          <Crumb>{t('A4.menu.title', 'Menu & Prices')}</Crumb>
          <p className="mt-1 text-sm text-muted-foreground">{t('A4.menu.photos.subtitle', 'Upload pictures of your current menu or price list. Group them by category.')}</p>
        </div>
        {query.isError && <FormError>{t('A4.common.error', 'Something went wrong. Please try again.')}</FormError>}
        {query.isLoading && <Skeleton className="h-48 w-full rounded-2xl" />}
        {!query.isLoading && photos.length === 0 && (
          <Card className="flex flex-col items-center gap-1 py-8 text-center">
            <ImageOff className="size-8 text-muted-foreground/50" aria-hidden="true" />
            <p className="text-sm font-bold text-navy">{t('A4.menu.photos.empty', 'No menu photos yet')}</p>
          </Card>
        )}
        {!query.isLoading && (
          <PhotoManager
            testId="menu-photo-manager"
            photos={photos}
            categories={categories}
            countLabel={fill(t('A4.menu.photos.count', 'Menu photos · {count}'), { count: photos.length })}
            addLabel={t('A4.menu.photos.upload', 'Add menu photo')}
            positionLabel={(number, total) => fill(t('A4.menu.photos.position', 'Menu photo {number} / {total}'), { number, total })}
            onUpload={(file) => upload.mutateAsync({ file })}
            onUpdate={(photo, patch) => update.mutateAsync({ photoId: photo.id, ...patch })}
            onReorder={(next) => reorder.mutateAsync(next.map((p) => p.id))}
            onReplace={(photo, file) => replace.mutateAsync({ photoId: photo.id, file })}
            onRemove={(photo) => remove.mutateAsync(photo.id)}
          />
        )}
        <p className="flex items-start gap-2 rounded-xl border-l-4 border-primary bg-primary/5 p-3 text-xs text-navy">
          <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          {t('A4.menu.photos.note', 'Public only when the business is LIVE. Photo Menu does not require the Structured Menu review.')}
        </p>
      </div>
    </div>
  );
}
