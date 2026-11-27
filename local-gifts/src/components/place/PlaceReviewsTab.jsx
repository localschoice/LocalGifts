'use client';

/**
 * Place Detail — Reviews tab. Premium redesign (review-doc item 1, client
 * reference screenshot 03). Reuses the same rating/review data and star
 * filter this page already fetched — just restyled with a real star-count
 * breakdown bar chart (computed from the real review set, not invented).
 *
 * Disclosed, deliberate omissions vs. the reference: no Food/Service/
 * Atmosphere category chips (gift_reviews has no per-aspect tagging in this
 * schema — fabricating categories would misrepresent real data as
 * structured when it isn't) and no per-review photo thumbnails (reviews
 * carry no photo attachments here). "Write a review" (27 Nov 2026) opens the
 * tokenized review form of a Gift the visitor used here (WriteReviewButton).
 *
 * UXUI pack visual pass (Place mock "Reviews"): big score + stars on the
 * left, 5-to-1 distribution bars with percentages on the right (always
 * side by side, phone included), and the review list as plain divided
 * entries instead of boxed cards.
 */
import { useState } from 'react';
import { motion } from 'motion/react';
import { Star } from 'lucide-react';
import { GoogleReviews } from './GoogleReviews';
import { WriteReviewButton } from './WriteReviewButton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { formatLongDate } from '@/lib/formatCustomer';

// motion.dev — same shared fadeUp/staggerContainer shape used across this
// tab family (PlaceGiftsTab.jsx).
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05 } },
};

function LocalGiftsReviews({ place, rating, sortedReviews, reviewCountsByStar, reviewsRatingFilter, setReviewsRatingFilter, filteredReviews }) {
  const { t } = useLocalization();
  const totalCounted = Math.max(1, Object.values(reviewCountsByStar).reduce((a, b) => a + b, 0));

  if (!rating) {
    return (
      <div className="flex items-center justify-center rounded-2xl border-2 border-dashed border-border/60 bg-muted/20 py-12 text-sm font-medium text-muted-foreground">
        {t('place.reviews.empty', 'No reviews yet.')}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-6">
        <div className="shrink-0 text-center">
          <p className="text-5xl font-extrabold leading-none text-navy">{rating}</p>
          <div className="mt-2 flex items-center justify-center gap-0.5">
            {[1, 2, 3, 4, 5].map((i) => (
              <Star key={i} className={`size-4 ${i <= Math.round(place.rating_average) ? 'fill-warning text-warning' : 'fill-muted text-muted'}`} />
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {place.rating_count} {place.rating_count === 1 ? t('place.reviews.review_singular', 'review') : t('place.reviews.review_plural', 'reviews')}
          </p>
        </div>
        <div className="flex-1 space-y-1.5">
          {[5, 4, 3, 2, 1].map((star) => (
            <div key={star} className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <span className="flex w-6 shrink-0 items-center gap-0.5">{star}<Star className="size-3 fill-current" aria-hidden="true" /></span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${(reviewCountsByStar[star] / totalCounted) * 100}%` }}
                  transition={{ duration: 0.5, ease: 'easeOut', delay: 0.1 }}
                  className="h-full rounded-full bg-primary"
                />
              </div>
              <span className="w-9 shrink-0 text-right">{Math.round((reviewCountsByStar[star] / totalCounted) * 100)}%</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex shrink-0 gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => setReviewsRatingFilter(null)}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
            reviewsRatingFilter == null ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted'
          }`}
        >
          {t('place.reviews.all', 'All ({count})').replace('{count}', sortedReviews.length)}
        </button>
        {[5, 4, 3, 2, 1].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => setReviewsRatingFilter(star)}
            disabled={reviewCountsByStar[star] === 0}
            className={`flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              reviewsRatingFilter === star ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted'
            }`}
          >
            {star} <Star className={`size-3 ${reviewsRatingFilter === star ? 'fill-primary-foreground' : 'fill-current'}`} /> ({reviewCountsByStar[star]})
          </button>
        ))}
      </div>

      {filteredReviews.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {reviewsRatingFilter == null ? t('place.reviews.empty', 'No reviews yet.') : t('place.reviews.none_for_star', 'No {star}-star reviews.').replace('{star}', reviewsRatingFilter)}
        </p>
      ) : (
        <motion.div key={reviewsRatingFilter ?? 'all'} variants={staggerContainer} initial="hidden" animate="visible" className="divide-y divide-border">
          {filteredReviews.map((review, i) => (
            <motion.div key={i} variants={fadeUp} className="space-y-1.5 py-4 first:pt-0">
              <div className="flex items-center justify-between">
                {review.overall_rating != null && (
                  <span className="flex items-center gap-1 text-sm font-semibold text-navy">
                    <Star className="size-3.5 fill-warning text-warning" /> {review.overall_rating}
                  </span>
                )}
                {review.submitted_at && <span className="text-xs text-muted-foreground">{formatLongDate(review.submitted_at)}</span>}
              </div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-navy/80">{review.comment}</p>
            </motion.div>
          ))}
        </motion.div>
      )}
    </div>
  );
}

/**
 * Reviews tab (client 27 Nov 2026, item 3). While the business has no published LocalGifts review, Google's reviews show directly;
 * from its first published LocalGifts review on, two tabs in this order: Google | LocalGifts, each with its own rating and reviews.
 * Without Google only the LocalGifts reviews (or their empty state). "Schrijf een review" stays available in every case.
 */
export function PlaceReviewsTab(props) {
  const { t } = useLocalization();
  const [source, setSource] = useState('google');
  const google = props.place?.google_rating;
  const hasGoogle = !!(google?.rating && google?.count);
  const lgCount = props.place?.rating_count ?? 0;
  const write = <WriteReviewButton placeId={props.place?.id} placeName={props.place?.name} />;

  if (!hasGoogle || lgCount === 0) {
    return (
      <div className="space-y-6">
        {hasGoogle ? <GoogleReviews google={google} /> : <LocalGiftsReviews {...props} />}
        {write}
      </div>
    );
  }

  const tabs = [
    { value: 'google', label: t('sp.reviews.tab_google', 'Google') },
    { value: 'lg', label: t('sp.reviews.tab_lg', 'LocalGifts') },
  ];
  function onKey(e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = source === 'google' ? 'lg' : 'google';
    setSource(next);
    document.getElementById(`reviews-source-${next}`)?.focus();
  }
  return (
    <div className="space-y-5">
      <div role="tablist" aria-label={t('place.tabs.reviews', 'Reviews')} onKeyDown={onKey} className="inline-flex rounded-full border border-border bg-muted/50 p-1" data-testid="reviews-source-tabs">
        {tabs.map((tab) => {
          const active = source === tab.value;
          return (
            <button
              key={tab.value}
              id={`reviews-source-${tab.value}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls="reviews-source-panel"
              tabIndex={active ? 0 : -1}
              onClick={() => setSource(tab.value)}
              className={`min-h-9 rounded-full px-4 text-sm font-bold transition-colors ${active ? 'bg-background text-navy shadow-sm' : 'text-muted-foreground hover:text-navy'}`}
              data-testid={`reviews-source-tab-${tab.value}`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div id="reviews-source-panel" role="tabpanel" aria-labelledby={`reviews-source-${source}`}>
        {source === 'google' ? <GoogleReviews google={google} /> : <LocalGiftsReviews {...props} />}
      </div>
      {write}
    </div>
  );
}
