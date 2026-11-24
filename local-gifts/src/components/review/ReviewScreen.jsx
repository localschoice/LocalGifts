'use client';

/**
 * review (spec §3, screen 036, mock 036_25_Review_After_Use.png) — TASK 30.
 * Token-gated, no account required (§14: "no account" posture) — same
 * trust model as the reveal flow, `review_token` never rendered as visible
 * text anywhere (only ever read from useParams() to build API calls).
 *
 * ONE component covering all three real states from the single
 * `GET /api/lg/reviews/:review_token` response — same consolidation
 * pattern TASK 26/27/28 already established:
 *   - `submitted_at == null` → the real form (Part B)
 *   - `submitted_at != null` → read-only recap (Part C, REV-03: "a
 *     submitted review cannot be submitted twice")
 *   - 404 / no token → the shared InvalidLinkView (Part D)
 *
 * Star-label copy (1 Poor / 2 Fair / 3 Good / 4 Very good / 5 Excellent) —
 * a deliberate, stated frontend-only choice: mock 036 only shows the ONE
 * selected label ("4 — Very good"), and neither the spec nor the mock deck
 * defines the other four. This is a standard, unsurprising 5-point scale,
 * chosen to match the one label the mock DOES show rather than invented
 * freely. `gift.category` (returned by the backend) is deliberately NOT
 * used to vary the question wording — the one real mock shows a single
 * generic "How was your experience?" for every category, and TASK 19's own
 * resolution was explicit: "do not add extra review questions in 1.0."
 */
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import { useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Star, CheckCircle2 } from 'lucide-react';
import { useReviewQuery, useSubmitReviewMutation } from '@/hooks/useReview';
import { InvalidLinkView } from '@/components/customer/InvalidLinkView';
import { PageHeader } from '@/components/customer/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { formatLongDate } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { useLocalization } from '@/providers/LocalizationProvider';

const COMMENT_MAX = 250;

// ─── Local, self-contained copy dictionary — same pattern as
// components/reveal/RevealScreen.jsx's own `R` dictionary. Not the central
// lib/i18n/en.js|nl.js (parallel work is touching those files right now).
const COPY = {
  en: {
    ratingLabels: { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very good', 5: 'Excellent' },
    invalidHeading: "This review link isn't available",
    invalidSubtext: 'It may be invalid or no longer active.',
    pageTitle: 'Review your Gift',
    yourGift: 'Your Gift',
    used: 'Used',
    usedOn: (date) => `Used ${date}`,
    step1Heading: '1. How was your experience?',
    starLabel: (n) => `${n} star${n === 1 ? '' : 's'}`,
    ratingSummary: (n, label) => `${n}, ${label}`,
    step2Heading: '2. Would you recommend this Gift?',
    yes: 'Yes',
    no: 'No',
    step3Heading: '3. Tell us more (optional)',
    charCount: (count, max) => `${count}/${max}`,
    commentTooLong: (max) => `Please shorten your comment to ${max} characters or fewer.`,
    alreadySubmittedError: 'This review has already been submitted.',
    genericSubmitError: 'Could not submit your review, please try again.',
    submitting: 'Submitting…',
    submitReview: 'Submit review',
    notNow: 'Not now',
    submittedHeading: 'You already reviewed this Gift',
    submittedSubtext: 'Thanks for sharing your feedback.',
    yourRating: 'Your rating',
    wouldRecommend: 'Would recommend',
    yourComment: 'Your comment',
    backToMyGifts: 'Back to My Gifts',
  },
  nl: {
    ratingLabels: { 1: 'Slecht', 2: 'Matig', 3: 'Goed', 4: 'Erg goed', 5: 'Uitstekend' },
    invalidHeading: 'Deze reviewlink is niet beschikbaar',
    invalidSubtext: 'Mogelijk is deze ongeldig of niet meer actief.',
    pageTitle: 'Beoordeel je cadeau',
    yourGift: 'Je cadeau',
    used: 'Gebruikt',
    usedOn: (date) => `Gebruikt op ${date}`,
    step1Heading: '1. Hoe was je ervaring?',
    starLabel: (n) => `${n} ster${n === 1 ? '' : 'ren'}`,
    ratingSummary: (n, label) => `${n}, ${label}`,
    step2Heading: '2. Zou je dit cadeau aanraden?',
    yes: 'Ja',
    no: 'Nee',
    step3Heading: '3. Vertel ons meer (optioneel)',
    charCount: (count, max) => `${count}/${max}`,
    commentTooLong: (max) => `Kort je reactie in tot maximaal ${max} tekens.`,
    alreadySubmittedError: 'Deze review is al ingediend.',
    genericSubmitError: 'Je review kon niet worden verzonden, probeer het opnieuw.',
    submitting: 'Bezig met verzenden…',
    submitReview: 'Review indienen',
    notNow: 'Niet nu',
    submittedHeading: 'Je hebt dit cadeau al beoordeeld',
    submittedSubtext: 'Bedankt voor je feedback.',
    yourRating: 'Jouw beoordeling',
    wouldRecommend: 'Zou aanraden',
    yourComment: 'Jouw reactie',
    backToMyGifts: 'Terug naar Mijn Cadeaus',
  },
};

function copyFor(locale) {
  return COPY[locale === 'en' ? 'en' : 'nl'];
}

export function ReviewScreen() {
  const { reviewToken } = useParams();
  const router = useRouter();
  const { locale } = useLocalization();
  const t = copyFor(locale);
  const { data, isLoading, isError } = useReviewQuery(reviewToken);

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-lg space-y-4 p-6">
        <Skeleton className="mx-auto h-6 w-48" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <InvalidLinkView
        heading={t.invalidHeading}
        subtext={t.invalidSubtext}
        showLanguage={false}
      />
    );
  }

  return (
    <div className={`mx-auto w-full max-w-lg ${data.submitted_at ? 'pb-8' : 'pb-28'}`}>
      <PageHeader onBack={() => router.back()}>
        <p className="text-center text-sm font-medium">{t.pageTitle}</p>
      </PageHeader>

      <div className="space-y-4 p-4">
        <GiftSummaryCard data={data} t={t} locale={locale} />
        {data.submitted_at ? <SubmittedRecap data={data} t={t} /> : <ReviewForm token={reviewToken} data={data} t={t} />}
      </div>
    </div>
  );
}

// ─── Shared header card ("Dinner for Two / Restaurant ML / Used 25 Aug 2026") ──

function GiftSummaryCard({ data, t, locale }) {
  const gift = data.gift_instance?.gift;
  const title = gift?.title_en || gift?.title_nl || t.yourGift;
  const imageUrl = resolveGiftImageUrl({ type: data.gift_instance?.type, value_cents: data.gift_instance?.value_cents, image_url: gift?.image_url });

  return (
    <div className="flex gap-3 rounded-xl border p-2">
      <div className="relative size-20 shrink-0 overflow-hidden rounded-lg bg-muted">
        {isVoucherGift(data.gift_instance) ? (
          <VoucherFill gift={data.gift_instance} businessName={data.location?.name ?? data.gift_instance?.location?.name} locale={locale} />
        ) : imageUrl && <Image src={imageUrl} alt={title} fill sizes="80px" className="object-cover" unoptimized />}
        <span className="absolute left-1 top-1 rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] font-medium">{t.used}</span>
      </div>
      <div className="min-w-0 flex-1 space-y-0.5 py-1">
        <p className="truncate text-sm font-semibold">{title}</p>
        {data.location?.name && <p className="truncate text-xs text-muted-foreground">{data.location.name}</p>}
        {data.used_at && <p className="text-xs text-muted-foreground">{t.usedOn(formatLongDate(data.used_at))}</p>}
      </div>
    </div>
  );
}

// ─── Part B: the real form ─────────────────────────────────────────────────

function ReviewForm({ token, data, t }) {
  const router = useRouter();
  const mutation = useSubmitReviewMutation(token);
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0); // 0 = not hovering any star
  const [recommend, setRecommend] = useState(null); // true | false | null
  const [comment, setComment] = useState('');
  const displayRating = hoverRating || rating; // hover previews the fill; falls back to the real selection

  const commentTooLong = comment.length > COMMENT_MAX;
  const canSubmit = rating > 0 && recommend !== null && !commentTooLong && !mutation.isPending;

  function handleSubmit() {
    if (!canSubmit) return;
    mutation.mutate({
      overall_rating: rating,
      would_recommend: recommend,
      comment: comment.trim() ? comment.trim() : null,
    });
  }

  // REV-03 backstop: a second submission (e.g. a stale tab, or the 409 race
  // this task's own verification deliberately exercises) surfaces the
  // real server error rather than the UI silently pretending it worked —
  // never trust a cached "not yet submitted" client state over the real
  // response.
  const submitError = mutation.isError
    ? (mutation.error?.response?.status === 409
        ? t.alreadySubmittedError
        : mutation.error?.response?.data?.error || t.genericSubmitError)
    : null;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-semibold">{t.step1Heading}</p>
        <div className="mt-2 flex items-center justify-center gap-1.5" onMouseLeave={() => setHoverRating(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={t.starLabel(n)}
              onClick={() => setRating(n)}
              onMouseEnter={() => setHoverRating(n)}
              className="p-0.5"
            >
              <Star className={`size-8 ${n <= displayRating ? 'fill-primary text-primary' : 'text-muted-foreground'}`} />
            </button>
          ))}
        </div>
        {displayRating > 0 && <p className="mt-1 text-center text-sm text-muted-foreground">{t.ratingSummary(displayRating, t.ratingLabels[displayRating])}</p>}
      </div>

      <div>
        <p className="text-sm font-semibold">{t.step2Heading}</p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <button
            type="button"
            aria-pressed={recommend === true}
            onClick={() => setRecommend(true)}
            className={`rounded-lg border py-3 text-sm font-medium ${recommend === true ? 'border-primary text-primary' : ''}`}
          >
            {t.yes}
          </button>
          <button
            type="button"
            aria-pressed={recommend === false}
            onClick={() => setRecommend(false)}
            className={`rounded-lg border py-3 text-sm font-medium ${recommend === false ? 'border-primary text-primary' : ''}`}
          >
            {t.no}
          </button>
        </div>
      </div>

      <div>
        <label htmlFor="reviewComment" className="text-sm font-semibold">{t.step3Heading}</label>
        <textarea
          id="reviewComment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          className="mt-2 w-full rounded-lg border bg-background p-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <p className={`mt-1 text-right text-xs ${commentTooLong ? 'text-destructive' : 'text-muted-foreground'}`}>
          {t.charCount(comment.length, COMMENT_MAX)}
        </p>
        {commentTooLong && (
          <p role="alert" className="text-xs text-destructive">
            {t.commentTooLong(COMMENT_MAX)}
          </p>
        )}
      </div>

      {submitError && <p role="alert" className="text-sm text-destructive">{submitError}</p>}

      {/* Sticky CTA — direct user feedback: Submit/Not now must stay
          reachable without scrolling to the bottom of a (potentially long,
          once a comment is typed) form. Fixed to the viewport bottom, same
          pattern MyGiftDetailScreen.jsx's own "Use this Gift" bar already
          established; the page's own bottom padding (see ReviewScreen's
          wrapper) keeps this from covering the form's last field. */}
      <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background p-4">
        <div className="mx-auto w-full max-w-lg space-y-2">
          <Button className="w-full" disabled={!canSubmit} onClick={handleSubmit}>
            {mutation.isPending ? t.submitting : t.submitReview}
          </Button>
          {/* Pure dismiss — spec §20.5: "'Not now' only dismisses; eligibility
              remains until submission or later ineligibility." No API call,
              no local "don't ask again" flag; the review stays reachable via
              the same link (or, via Part E, the My Gift Detail affordance)
              until it's actually submitted.
              A real difference from this app's other `router.back()` dismiss
              buttons: this screen is very often opened DIRECTLY (an emailed
              invite link in a fresh tab), where there is no in-app page to go
              back to — `router.back()` alone would be a silent no-op on a tap
              that's supposed to visibly dismiss the screen. Falls back to
              Discover when the browser tab genuinely has nowhere to go back
              to (`window.history.length <= 1`, the actual signal for "this
              navigation entry is where this tab started"). */}
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined' && window.history.length > 1) router.back();
              else router.push('/discover');
            }}
            className="block w-full text-center text-sm font-medium text-muted-foreground"
          >
            {t.notNow}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Part C: already-submitted, read-only ──────────────────────────────────

function SubmittedRecap({ data, t }) {
  return (
    <div className="space-y-4 text-center">
      <div className="flex flex-col items-center gap-2 pt-2">
        <CheckCircle2 className="size-10 text-primary" />
        <h1 className="text-lg font-bold">{t.submittedHeading}</h1>
        <p className="text-sm text-muted-foreground">{t.submittedSubtext}</p>
      </div>

      <div className="space-y-4 rounded-xl border p-4 text-left">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{t.yourRating}</p>
          <div className="mt-1 flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} className={`size-5 ${n <= data.overall_rating ? 'fill-primary text-primary' : 'text-muted-foreground'}`} />
            ))}
            <span className="ml-1 text-sm text-muted-foreground">{t.ratingSummary(data.overall_rating, t.ratingLabels[data.overall_rating])}</span>
          </div>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">{t.wouldRecommend}</p>
          <p className="text-sm font-medium">{data.would_recommend ? t.yes : t.no}</p>
        </div>
        {data.comment && (
          <div>
            <p className="text-xs font-medium text-muted-foreground">{t.yourComment}</p>
            <p className="text-sm">{data.comment}</p>
          </div>
        )}
      </div>

      <Link href="/my-gifts" className="block text-sm font-medium text-primary">{t.backToMyGifts}</Link>
    </div>
  );
}
