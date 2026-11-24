'use client';

import { giftTitle } from '@/lib/giftTitle';
import { VoucherFill, isVoucherGift } from '@/components/shared/ValueVoucherVisual';
import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { Share2, Pencil, QrCode, Calendar, Users, CheckCircle2, Clock, AlertCircle, ExternalLink, MapPin } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { GiftDetailSkeleton } from '@/components/shared/Skeletons';
import { GateErrorNotice } from '@/components/shared/GateErrorNotice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useGift, usePublishGift, usePauseGift, useDuplicateGift } from '@/hooks/useGifts';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { useGiftWizardStore } from '@/stores/giftWizardStore';
import { giftToWizardState } from '@/lib/giftPayload';
import { parseOfferConditions } from '@/lib/offerDetails';
import { describeGiftsGateError } from '@/lib/errors';
import { giftTab, isEnded } from '@/lib/giftStatus';
import { GIFT_TYPE } from '@/lib/constants/gifts';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { describeProposedFields } from '@/components/business/GiftChangeBanner';

const STATUS_BADGE_VARIANT = { active: 'success', drafts: 'muted', review: 'warning', paused: 'warning', ended: 'muted' };
const STATUS_FALLBACK_LABELS = { active: 'Active', drafts: 'Draft', paused: 'Paused', ended: 'Ended' };

function money(cents) {
  return `€${((cents ?? 0) / 100).toFixed(2)}`;
}

function formatDate(dateStr) {
  return new Date(dateStr).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};

/**
 * The "Valid until / For / Usage / Reservation required" detail rows —
 * matches the mockup's own condition list. Offer's people-count/
 * reservation-required have no dedicated columns on `gifts` (a real schema
 * gap found in TASK 11, docs/KNOWN_ISSUES.md #4) — they're recovered here
 * via the same best-effort `parseOfferConditions()` the Edit flow already
 * uses, not a new parsing mechanism. When parsing doesn't match (a gift
 * created directly via the API, or hand-edited text), the People/
 * Reservation rows are simply omitted rather than showing a guessed value —
 * same "disclosed gap, not papered over" posture this file's own doc
 * comment already follows for the Edit/Publish behavior above.
 */
function ConditionRows({ gift, t }) {
  const validUntil = gift.end_date ? formatDate(gift.end_date) : t('gifts.detail.noEndDate', 'No end date');
  const rows = [{ icon: Calendar, label: t('gifts.detail.validUntil', 'Valid until'), value: validUntil }];

  if (gift.type === GIFT_TYPE.OFFER) {
    const { peopleCount, reservationRequired } = parseOfferConditions(gift.offer_conditions_nl || gift.offer_conditions_en);
    if (peopleCount) {
      rows.push({
        icon: Users,
        label: t('gifts.detail.for', 'For'),
        value: `${peopleCount} ${peopleCount === 1 ? t('gifts.detail.person', 'person') : t('gifts.detail.people', 'people')}`,
      });
    }
    rows.push({ icon: CheckCircle2, label: t('gifts.detail.usage', 'Usage'), value: t('gifts.detail.oneVisit', 'One visit') });
    if (peopleCount) {
      rows.push({
        icon: Clock,
        label: t('gifts.detail.reservationRequired', 'Reservation required'),
        value: reservationRequired ? t('gifts.detail.yes', 'Yes') : t('gifts.detail.no', 'No'),
      });
    }
  } else {
    rows.push({ icon: CheckCircle2, label: t('gifts.detail.valueLabel', 'Value'), value: money(gift.value_cents) });
    rows.push({ icon: Clock, label: t('gifts.detail.usage', 'Usage'), value: t('gifts.detail.partialRedemption', 'Partial redemption allowed (multiple visits)') });
  }
  // #34 / #40: where this Gift can be used, as the business chose in Gift Maker step 2
  if (Array.isArray(gift.usage_options) && gift.usage_options.length) {
    const usageLabel = { on_site: t('gifts.create.rules.usageOnSite', 'At the business'), pickup: t('gifts.detail.usagePickup', 'Pickup'), delivery: t('gifts.detail.usageDelivery', 'Delivery'), at_home: t('gifts.detail.usageAtHome', "At the customer's location") };
    rows.push({ icon: MapPin, label: t('gifts.detail.whereToUse', 'Where to use'), value: gift.usage_options.map((k) => usageLabel[k] ?? k).join(', ') });
  }

  return (
    <dl className="mt-4 divide-y divide-border rounded-lg border border-border">
      {rows.map(({ icon: Icon, label, value }) => (
        <div key={label} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
          <dt className="flex items-center gap-2 text-muted-foreground">
            <Icon className="size-4 shrink-0" />
            {label}
          </dt>
          <dd className="text-right font-medium text-navy">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * TASK 37 (Phase 8, part 4) — a Gift-level review state, derived purely
 * from `gift.review_request` (a UI-derived state, NOT a new `gifts.status`
 * value — the Phase 8 design decision this task's own brief
 * points back to). Reuses the exact visual pattern OnboardingBanner.jsx
 * (pending, bg-accent/60 notice) and OnboardingStatusScreen.jsx (rejected,
 * bg-destructive/10 + AlertCircle note box) already established for
 * showing an admin-written note to a merchant, rather than inventing a
 * third style for the same concept.
 */
function GiftReviewNotice({ reviewRequest }) {
  const { t } = useBusinessLocalization();
  if (!reviewRequest || reviewRequest.status === 'approved') return null;

  if (reviewRequest.status === 'pending') {
    return (
      <div className="mt-4 rounded-lg border border-border bg-accent/60 px-4 py-3 text-sm">
        <p className="font-medium">{t('gifts.detail.reviewPendingTitle', 'Submitted for review')}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t('gifts.detail.reviewPendingBody', "An admin is reviewing this Gift before it goes live. You'll be notified once it's approved.")}
        </p>
      </div>
    );
  }

  // rejected
  return (
    <div className="mt-4 space-y-2 rounded-lg border border-border bg-accent/60 px-4 py-3 text-sm">
      <div>
        <p className="font-medium">{t('gifts.detail.reviewRejectedTitle', 'Changes requested')}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t('gifts.detail.reviewRejectedBody', 'An admin reviewed this Gift and asked for changes before it can go live. Edit it below, then submit again.')}
        </p>
      </div>
      {reviewRequest.note && (
        <div className="flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <p>{reviewRequest.note}</p>
        </div>
      )}
    </div>
  );
}

/** The Gift as the merchant last saved it: the wizard edits what is waiting for Admin, not the approved values under it. */
const withPendingChange = (gift) => (gift.pending_change ? { ...gift, ...gift.pending_change.fields } : gift);

/**
 * gifts.detail (spec §6.5). Lifecycle actions gated by REAL current status
 * (ALLOWED_STATUS_TRANSITIONS in business.lg.service.js: draft->published,
 * published->paused, paused->published) — Publish only from Draft, Pause
 * only from Published, Resume only from Paused (same publish endpoint,
 * per API_DOCS_LG.md §9), Duplicate always available.
 *
 * Edit: allowed regardless of status — confirmed against the REAL code
 * (business.lg.service.js:updateGift has no status check at all), not the
 * doc's stale claim that only draft/paused are editable (docs/
 * KNOWN_ISSUES.md #5 — a genuine doc/code mismatch found while building
 * this). The UI follows the code.
 */
export default function GiftDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, locale } = useBusinessLocalization();
  const { locationId, currentLocation } = useCurrentLocation();
  const { data: gift, isLoading, isFetching, error } = useGift(locationId, id);
  const publishGift = usePublishGift(locationId);
  const pauseGift = usePauseGift(locationId);
  const duplicateGift = useDuplicateGift(locationId);
  const loadForEdit = useGiftWizardStore((s) => s.loadForEdit);
  const [actionError, setActionError] = useState(null);

  // Onboarding Journey UX Refresh — direct user request: "when i go to
  // step 2 that step should be open in edit mode so i can edit only
  // that," instead of landing on this detail page and needing one more
  // tap on "Edit." Auto-triggers the SAME real `editGift()` flow below
  // (loadForEdit + push into the wizard) as soon as the Gift data has
  // actually loaded — only when `?edit=1` is present, which the onboarding
  // router (`resolveGiftStepTarget`, `onboardingRoute.js`) appends
  // specifically for this case, so a normal (non-onboarding) visit to a
  // Gift's detail page is completely unaffected. The ref guards against
  // firing twice (React 19 Strict Mode double-invokes effects) and, more
  // importantly, against re-firing if the merchant navigates BACK to this
  // exact URL after cancelling out of the wizard once already.
  const autoEditFired = useRef(false);
  useEffect(() => {
    if (autoEditFired.current) return;
    if (searchParams.get('edit') !== '1') return;
    if (!gift) return; // still loading, or genuinely not found
    // Task 1: right after a draft save the cached copy is stale and being refetched. Opening the Gift Maker from it would bring back
    // the previous version, so wait until the fresh Gift has arrived.
    if (isFetching) return;
    autoEditFired.current = true;
    const editable = withPendingChange(gift);
    loadForEdit(editable, giftToWizardState(editable));
    router.replace('/business/gifts/create/details');
  }, [gift, isFetching, searchParams, loadForEdit, router]);

  // Business Onboarding (Track 03, TASK 2, task 2d) — material-field lock,
  // surfaced HERE (the Edit entry point) rather than disabling individual
  // fields inside the multi-step create/edit wizard (`giftWizardStore` +
  // `/business/gifts/create/*`, shared with the CREATE flow) — a narrower,
  // lower-risk scope than rebuilding that shared wizard's own field-level
  // state to read a lock list, and the backend guard is the real
  // enforcement regardless (this is a heads-up, not the only protection).
  // Real, disclosed interaction with docs/KNOWN_ISSUES.md #28: a Gift's
  // material fields already can't be edited in this exact window today —
  // for a different reason (`requireBusinessCapability` 403s before ever
  // reaching this guard) — so this notice is accurate either way, and
  // doesn't claim a UI it hasn't built.
  const { data: businessSession } = useBusinessSession();
  const lockedGiftFields = businessSession?.locked_fields?.gift ?? [];

  if (isLoading || !locationId) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('gifts.detail.title', 'Gift detail')} backHref="/business/gifts" />
        <GiftDetailSkeleton />
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('gifts.detail.title', 'Gift detail')} backHref="/business/gifts" />
        <GateErrorNotice error={error} />
      </div>
    );
  }
  if (!gift) return <p className="p-4 text-sm text-muted-foreground">{t('gifts.detail.notFound', 'Gift not found.')}</p>;

  const tab = giftTab(gift);
  const isPendingReview = gift.review_request?.status === 'pending';
  // TASK 37 — hidden while genuinely pending (nothing to do but wait, and
  // re-clicking is a harmless no-op anyway per the backend's own
  // idempotency, but hiding it avoids implying there's a reason to);
  // still shown while draft-with-no-request or draft-and-rejected (a
  // rejected Gift can be edited and resubmitted — clicking Publish again
  // creates a fresh review request).
  const canPublish = gift.status === 'draft' && !isPendingReview;
  const canPause = gift.status === 'published' && !isEnded(gift);
  const canResume = gift.status === 'paused';

  async function runAction(mutation, arg) {
    setActionError(null);
    try {
      await mutation.mutateAsync(arg);
    } catch (err) {
      setActionError(describeGiftsGateError(err));
    }
  }

  function editGift() {
    const editable = withPendingChange(gift);
    loadForEdit(editable, giftToWizardState(editable));
    router.push('/business/gifts/create/details');
  }

  async function duplicate() {
    setActionError(null);
    try {
      const copy = await duplicateGift.mutateAsync(gift.id);
      router.push(`/business/gifts/${copy.id}`);
    } catch (err) {
      setActionError(describeGiftsGateError(err));
    }
  }

  const busy = publishGift.isPending || pauseGift.isPending || duplicateGift.isPending;

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={giftTitle(gift, locale) || t('v2.gifts.untitled', 'Untitled draft')} backHref="/business/gifts" />

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="p-4">
        {/* Header row — thumbnail + title/badges + price in one compact
            row, matching the mockup (replaces the old full-width image
            banner with the price on its own row below). */}
        <motion.div variants={fadeUp} className="flex items-center gap-3">
          <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-muted">
            {isVoucherGift(gift) ? (
              <VoucherFill gift={gift} businessName={currentLocation?.name} locale={locale} />
            ) : resolveGiftImageUrl(gift) && (
              // eslint-disable-next-line @next/next/no-img-element -- merchant-supplied external URL
              <img src={resolveGiftImageUrl(gift)} alt="" className="size-full object-cover" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-navy">{giftTitle(gift, locale) || t('v2.gifts.untitled', 'Untitled draft')}</p>
            <div className="mt-1 flex items-center gap-1.5">
              <Badge variant="outline">{gift.type === GIFT_TYPE.VALUE ? t('gifts.type.value', 'Value') : t('gifts.type.offer', 'Offer')}</Badge>
              <Badge variant={STATUS_BADGE_VARIANT[tab]}>{tab === 'review' ? t('v2.gifts.status.review', 'In review') : t(`gifts.status.${tab === 'drafts' ? 'draft' : tab}`, STATUS_FALLBACK_LABELS[tab])}</Badge>
            </div>
          </div>
          <p className="shrink-0 text-lg font-bold text-navy">{gift.price_cents != null ? money(gift.price_cents) : '—'}</p>
        </motion.div>

        {/* A change waiting for Admin: this page shows the live Gift, the wizard shows the change. Per Gift, because the banner fits only one. */}
        {gift.pending_change && (
          <motion.div variants={fadeUp} data-testid="gift-review-note" role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
            <p className="flex items-center gap-1.5 font-bold"><Clock className="size-4 shrink-0" aria-hidden="true" /> {t('gifts.changeBanner.waitingBadge', 'Waiting for review')}</p>
            <p className="mt-1">{t('gifts.changeBanner.detailNote', 'Customers still see the approved version of this Gift. Opening Edit shows your changes.')}</p>
            <ul className="mt-1.5 space-y-0.5">
              {describeProposedFields(gift.pending_change.fields, t).map((line) => <li key={line}>• {line}</li>)}
            </ul>
          </motion.div>
        )}

        {/* Share Gift / Edit / QR Code — matches the mockup's 3-button row.
            Share Gift and QR Code are both intentionally disabled for now:
            neither has a real, confirmed customer-facing destination yet
            (this repo doesn't contain the customer-facing app, and no
            gift-detail customer route is documented anywhere) — shown, not
            hidden, per this project's "disclose the gap, don't fake it"
            posture, same as e.g. more/team's "Not yet available" 2FA row. */}
        <motion.div variants={fadeUp} className="mt-4 grid grid-cols-3 gap-2">
          <Button disabled title={t('gifts.detail.notWiredTitle', "Not wired yet, needs the customer-facing app's real gift URL")}>
            <Share2 className="size-4" /> {t('gifts.detail.shareGift', 'Share Gift')}
          </Button>
          <Button variant="outline" disabled={busy} onClick={editGift}>
            <Pencil className="size-4" /> {t('gifts.detail.edit', 'Edit')}
          </Button>
          <Button variant="outline" disabled title={t('gifts.detail.notWiredTitle', "Not wired yet, needs the customer-facing app's real gift URL")}>
            <QrCode className="size-4" /> {t('gifts.detail.qrCode', 'QR Code')}
          </Button>
        </motion.div>

        {/* Review #16 - opens the exact customer-facing Gift page in a new tab, keeping this dashboard
            where it is. A published Gift opens the public page; an unpublished one opens the same page
            in owner-only preview (the server checks the signed-in business owns it - nobody else can
            read a draft). */}
        <motion.div variants={fadeUp} className="mt-2">
          <Button
            variant="outline"
            className="w-full"
            render={<a href={gift.status === 'published' ? `/gift/${gift.id}` : `/gift/${gift.id}?preview=1`} target="_blank" rel="noopener noreferrer" />}
            nativeButton={false}
          >
            <ExternalLink className="size-4" /> {t('gifts.detail.viewGiftPage', 'View Gift Page')}
          </Button>
        </motion.div>

        {/* Sold / Redeemed / Revenue — Redeemed and Revenue are new,
            real backend stats (Phase 4, TASK 16), not derived client-side —
            see BACKEND getGiftStats()/API_DOCS_LG.md §9. */}
        <motion.div variants={fadeUp} className="mt-4 grid grid-cols-3 divide-x divide-border rounded-lg border border-border">
          <div className="p-3 text-center">
            <p className="text-lg font-bold text-navy">{gift.quantity_sold}</p>
            <p className="text-xs text-muted-foreground">{t('gifts.detail.sold', 'Sold')}</p>
          </div>
          <div className="p-3 text-center">
            <p className="text-lg font-bold text-navy">{gift.redeemed_count ?? 0}</p>
            <p className="text-xs text-muted-foreground">{t('gifts.detail.redeemed', 'Redeemed')}</p>
          </div>
          <div className="p-3 text-center">
            <p className="text-lg font-bold text-navy">{money(gift.revenue_cents)}</p>
            <p className="text-xs text-muted-foreground">{t('gifts.detail.revenue', 'Revenue')}</p>
          </div>
        </motion.div>

        <motion.div variants={fadeUp}>
          <ConditionRows gift={gift} t={t} />
        </motion.div>

        <motion.div variants={fadeUp}>
          <GiftReviewNotice reviewRequest={gift.review_request} />
        </motion.div>

        {lockedGiftFields.length > 0 && (
          <motion.div variants={fadeUp} className="mt-4 rounded-lg border border-border bg-accent/60 px-4 py-3 text-xs text-muted-foreground">
            {t(
              'gifts.detail.lockedFieldsNotice',
              'Category, value/price, validity and terms are locked while your application is being processed, they were part of what was approved. Title, description and image can still be edited.'
            )}
          </motion.div>
        )}

        <AnimatePresence>
          {actionError && (
            <motion.p
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              role="alert"
              className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {actionError}
            </motion.p>
          )}
        </AnimatePresence>

        {/* Lifecycle actions — not part of the mockup's own crop, but a
            real functional need this page already had; kept below the
            mockup's own content rather than removed. Edit moved up into
            the 3-button row above, so it's no longer repeated here. */}
        <motion.div variants={fadeUp} className="mt-5 flex flex-col gap-2">
          {canPublish && (
            <Button disabled={busy} onClick={() => runAction(publishGift, gift.id)}>
              {t('gifts.detail.publishGift', 'Publish Gift')}
            </Button>
          )}
          {canResume && (
            <Button disabled={busy} onClick={() => runAction(publishGift, gift.id)}>
              {t('gifts.detail.resumeSelling', 'Resume selling')}
            </Button>
          )}
          {canPause && (
            <Button variant="outline" disabled={busy} onClick={() => runAction(pauseGift, gift.id)}>
              {t('gifts.detail.pause', 'Pause')}
            </Button>
          )}
          <Button variant="outline" disabled={busy} onClick={duplicate}>
            {t('gifts.detail.duplicate', 'Duplicate')}
          </Button>
        </motion.div>
      </motion.div>
    </div>
  );
}
