'use client';

/**
 * business.gallery (A4 screen 23) — the location's own photos: upload several, set categories, reorder, choose the main image, replace,
 * remove. Saves as you go, so there is no separate save step to forget. Before go-live the order here is the order on the public Store Page;
 * once LIVE this screen shows the merchant's copy and customers see the approved photos until Admin accepts.
 */
import { useMemo } from 'react';
import { ImageOff, Plus } from 'lucide-react';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useGalleryActions } from '@/hooks/useStoreContent';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { PageHeader } from '@/components/shared/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, Crumb, FormError, ReviewNote } from '@/components/business/store/StoreChrome';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { PhotoManager } from '@/components/business/store/PhotoManager';
import { fill } from '@/lib/i18n/a4';

const SUGGESTIONS = { nl: ['Gerechten', 'Interieur', 'Terras'], en: ['Food', 'Interior', 'Terrace'] };

export default function BusinessGalleryPage() {
  const { t, locale } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { query, upload, update, reorder, replace, remove } = useGalleryActions(locationId);
  const { data: session } = useBusinessSession();
  const reviewed = session?.onboarding_status === 'live';
  const photos = useMemo(() => (query.data?.photos ?? []).map((p) => ({ ...p, id: p.url })), [query.data]);
  const categories = useMemo(() => [...new Set([...photos.map((p) => p.category).filter(Boolean), ...(SUGGESTIONS[locale] ?? [])])], [photos, locale]);

  const manager = (
    <PhotoManager
      testId="gallery-manager"
      photos={photos}
      categories={categories}
      countLabel={fill(t('A4.gallery.count', 'All photos · {count} images'), { count: photos.length })}
      addLabel={t('A4.gallery.upload', 'Add photos')}
      altLabel={t('A4.gallery.alt', 'Description (for screen readers)')}
      pendingLabel={t('onboarding.profileChange.waitingBadge', 'Waiting for review')}
      onUpload={(file) => upload.mutateAsync({ file })}
      onUpdate={(photo, patch) => update.mutateAsync({ url: photo.url, ...patch })}
      onReorder={(next) => reorder.mutateAsync(next.map((p) => p.url))}
      onReplace={(photo, file) => replace.mutateAsync({ url: photo.url, file })}
      onRemove={(photo) => remove.mutateAsync(photo.url)}
      onSetMain={(photo) => reorder.mutateAsync([photo.url, ...photos.filter((p) => p.url !== photo.url).map((p) => p.url)])}
    />
  );

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('A4.gallery.manage', 'Manage photo gallery')} backHref="/business/more" />
      <div className="space-y-4 p-4">
        <div>
          <Crumb>{t('shell.more.title', 'More')} · {t('A4.gallery.all', 'All photos')}</Crumb>
          <p className="mt-1 text-sm text-muted-foreground">{t('A4.gallery.manage_subtitle', 'Upload photos, choose categories and control the order on your Store Page.')}</p>
          {reviewed && !query.data?.pending_review && <p className="mt-1 text-xs text-muted-foreground">{t('onboarding.profileChange.reviewHint', 'LocalGifts reviews changes here before customers see them.')}</p>}
        </div>
        {query.data?.pending_review && <ReviewNote data-testid="gallery-review-note">{t('onboarding.profileChange.galleryNote', 'Your photo changes are waiting for review. Customers still see your current photos, in the current order.')}</ReviewNote>}
        {query.isError && <FormError>{t('A4.common.error', 'Something went wrong. Please try again.')}</FormError>}
        {query.isLoading && <Skeleton className="h-48 w-full rounded-2xl" />}
        {!query.isLoading && photos.length === 0 && (
          <Card className="flex flex-col items-center gap-1 py-8 text-center">
            <ImageOff className="size-8 text-muted-foreground/50" aria-hidden="true" />
            <p className="text-sm font-bold text-navy">{t('A4.gallery.empty', 'No photos added yet')}</p>
            <p className="flex items-center gap-1 text-xs text-muted-foreground"><Plus className="size-3" aria-hidden="true" /> {t('A4.gallery.empty_help', 'Add your first photo. It becomes the main image on your Store Page.')}</p>
          </Card>
        )}
        {!query.isLoading && manager}
        <Card className="bg-muted/30">
          <p className="text-xs font-semibold text-navy">{t('A4.gallery.reorder', 'Drag to reorder')}</p>
          <p className="text-xs text-muted-foreground">{t('A4.gallery.reorder_note', 'Drag a photo or use the arrows to reorder. Removing a photo requires confirmation.')}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t('A4.gallery.security_note', 'Only this business location’s photos. Uploads are checked for format, file type and file size.')}</p>
        </Card>
      </div>
    </div>
  );
}
