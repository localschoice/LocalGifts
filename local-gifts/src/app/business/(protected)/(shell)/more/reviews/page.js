'use client';

/**
 * more.reviews (spec §9.2, TASK 15, Gap 1). Read-only per rule 63 — no
 * reply/moderation UI anywhere on this page, matching the new backend
 * endpoint's own read-only scope (`services/business.lg.reviews.service.js`).
 */
import { giftTitle } from '@/lib/giftTitle';
import { motion } from 'motion/react';
import { PageHeader } from '@/components/shared/PageHeader';
import { ReviewsListSkeleton } from '@/components/shared/Skeletons';
import { GateErrorNotice } from '@/components/shared/GateErrorNotice';
import { Star } from 'lucide-react';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useReviews } from '@/hooks/useReviews';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.04 } },
};

function StarRow({ rating }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`size-3.5 ${n <= (rating ?? 0) ? 'fill-warning text-warning' : 'text-muted-foreground'}`} />
      ))}
    </div>
  );
}

export default function ReviewsPage() {
  const { t, locale } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data, isLoading, error } = useReviews(locationId, { limit: 30 });

  // Not named giftTitle: that shadowed the imported helper and called itself (endless recursion, page crash once there was a row).
  function rowGiftTitle(review) {
    return giftTitle(review.gift_instance?.gift, locale) || t('settings.reviews.giftFallback', 'Localgift');
  }

  if (isLoading || !locationId) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('settings.reviews.title', 'Reviews')} backHref="/business/more" />
        <ReviewsListSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('settings.reviews.title', 'Reviews')} backHref="/business/more" />
        <GateErrorNotice error={error} />
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('settings.reviews.title', 'Reviews')} backHref="/business/more" />

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="p-4">
        <motion.div variants={fadeUp} className="mb-4 flex items-center justify-between rounded-lg border border-border bg-card p-4">
          <div>
            <p className="text-2xl font-bold text-navy">{data?.summary?.average_rating ?? '—'}</p>
            <p className="text-xs text-muted-foreground">{t('settings.reviews.averageRating', 'Average rating')}</p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold text-navy">{data?.summary?.count ?? 0}</p>
            <p className="text-xs text-muted-foreground">{t('settings.reviews.reviewsLabel', 'Reviews')}</p>
          </div>
        </motion.div>

        {!data?.reviews?.length ? (
          <motion.p variants={fadeUp} className="py-10 text-center text-sm text-muted-foreground">{t('settings.reviews.noReviewsYet', 'No reviews yet.')}</motion.p>
        ) : (
          <ul className="space-y-2">
            {data.reviews.map((r) => (
              <motion.li key={r.id} variants={fadeUp} className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-navy">{rowGiftTitle(r)}</p>
                  <StarRow rating={r.overall_rating} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{r.submitted_at ? new Date(r.submitted_at).toLocaleDateString(locale === 'en' ? 'en-GB' : 'nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</p>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <dt className="text-muted-foreground">{t('settings.reviews.priceQuality', 'Price/quality')}</dt>
                    <dd className="text-navy">{r.price_quality_rating ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('settings.reviews.category', 'Category')}</dt>
                    <dd className="text-navy">{r.category_quality_rating ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('settings.reviews.service', 'Service')}</dt>
                    <dd className="text-navy">{r.service_rating ?? '—'}</dd>
                  </div>
                </dl>
                {r.would_recommend !== null && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {r.would_recommend ? t('settings.reviews.wouldRecommend', 'Would recommend') : t('settings.reviews.wouldNotRecommend', 'Would not recommend')}
                  </p>
                )}
              </motion.li>
            ))}
          </ul>
        )}
      </motion.div>
    </div>
  );
}
