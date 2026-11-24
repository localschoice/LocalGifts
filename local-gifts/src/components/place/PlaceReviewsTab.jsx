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
 * carry no photo attachments here). No "Write a review" button — this app
 * only ever lets a customer review via a tokenized link sent after
 * redemption (/gifts/review/[reviewToken]), there is no open-ended
 * "write a review from the business page" flow to link to, and a dead CTA
 * is worse than none.
 *
 * UXUI pack visual pass (Place mock "Reviews"): big score + stars on the
 * left, 5-to-1 distribution bars with percentages on the right (always
 * side by side, phone included), and the review list as plain divided
 * entries instead of boxed cards.
 */
import { motion } from 'motion/react';
import { Star } from 'lucide-react';
import { GoogleReviews } from './GoogleReviews';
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

/** Reviews tab: Google reviews of a linked listing (18 Nov 2026) above the LocalGifts reviews. */
export function PlaceReviewsTab(props) {
  const google = props.place?.google_rating;
  const hasGoogle = !!(google?.rating && google?.count);
  if (hasGoogle && !props.rating) return <GoogleReviews google={google} />;
  return (
    <div className="space-y-6">
      {hasGoogle && <GoogleReviews google={google} />}
      <LocalGiftsReviews {...props} />
    </div>
  );
}
