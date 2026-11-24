'use client';

/**
 * Store Page Reviews tab: the business's Google reviews (18 Nov 2026), next to the LocalGifts reviews. Google returns at most five
 * reviews per business; they are shown as Google provides them, with the author's name and link, the relative time and the
 * "Reviews from Google" attribution, plus a link to all reviews on Google Maps. Nothing is shown without a linked listing.
 */
import { Star, ExternalLink } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

function Stars({ value, size = 'size-3.5' }) {
  return (
    <span className="flex items-center gap-0.5" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={`${size} ${i <= Math.round(value) ? 'fill-warning text-warning' : 'fill-muted text-muted'}`} />)}
    </span>
  );
}

export function GoogleReviews({ google }) {
  const { t, locale } = useLocalization();
  if (!google?.rating || !google?.count) return null;
  const fmt = locale === 'en' ? 'en-GB' : 'nl-NL';
  const ratingText = google.rating.toLocaleString(fmt, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4" aria-labelledby="google-reviews-title" data-testid="google-reviews">
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <div>
          <h2 id="google-reviews-title" className="text-base font-extrabold text-navy">{t('place.google.title', 'Google reviews')}</h2>
          <p className="mt-1 flex items-center gap-2 text-sm text-navy" data-testid="google-reviews-summary">
            <span className="text-2xl font-extrabold">{ratingText}</span>
            <Stars value={google.rating} size="size-4" />
            <span className="text-muted-foreground">({google.count.toLocaleString(fmt)})</span>
          </p>
        </div>
        {google.url && (
          <a href={google.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-primary hover:underline" data-testid="google-reviews-all">
            {t('place.google.all', 'All reviews on Google')}<ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        )}
      </div>
      {(google.reviews ?? []).length > 0 && (
        <ul className="divide-y divide-border/70">
          {google.reviews.map((r, i) => (
            <li key={`${r.author}-${i}`} className="space-y-1.5 py-3 first:pt-0 last:pb-0" data-testid="google-review">
              <div className="flex items-center gap-2">
                {r.author_photo && (
                  // eslint-disable-next-line @next/next/no-img-element -- Google-hosted author photo, shown as Google provides it
                  <img src={r.author_photo} alt="" width={28} height={28} className="size-7 rounded-full" referrerPolicy="no-referrer" loading="lazy" />
                )}
                {r.author_url ? (
                  <a href={r.author_url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-navy hover:underline">{r.author}</a>
                ) : <span className="text-sm font-semibold text-navy">{r.author}</span>}
                <span className="ml-auto text-xs text-muted-foreground">{r.relative_time}</span>
              </div>
              <span className="sr-only">{t('place.google.stars', '{n} stars').replace('{n}', String(r.rating))}</span>
              <Stars value={r.rating} />
              {r.text && <p className="whitespace-pre-wrap text-sm leading-relaxed text-navy/80">{r.text}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-muted-foreground" data-testid="google-reviews-attribution">{t('place.google.attribution', 'Reviews from Google')}</p>
    </section>
  );
}
