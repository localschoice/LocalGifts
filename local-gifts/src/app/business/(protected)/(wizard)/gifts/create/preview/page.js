'use client';

import { isVoucherGift } from '@/components/shared/ValueVoucherVisual';
import { VoucherCardViewer } from '@/components/voucher/VoucherCardViewer';
import { fromGiftPreview } from '@/lib/voucher/model';
import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, CalendarCheck, CalendarClock, CalendarDays, Check, CheckCircle2, Eye, Hash, Infinity as InfinityIcon, Info, Pencil, Send, Store, Ticket, Timer, Users, Wallet } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/PageHeader';
import { GiftMakerLeaveGuard } from '@/components/business/GiftMakerLeaveGuard';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { StorePreviewCta } from '@/components/business/StorePreviewCta';
import { Button } from '@/components/ui/button';
import { useGiftWizardStore } from '@/stores/giftWizardStore';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { useCreateGift, useUpdateGift, usePublishGift } from '@/hooks/useGifts';
import { buildGiftPayload } from '@/lib/giftPayload';
import { getPublishExtraSchema } from '@/lib/validations/gift';
import { describeGiftsGateError } from '@/lib/errors';
import { GIFT_TYPE, VALUE_GIFT_DENOMINATIONS_CENTS, MIN_GIFT_VALIDITY_DAYS, monthsForDays } from '@/lib/constants/gifts';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { resolveNextOnboardingStep } from '@/lib/auth/onboardingRoute';
import { businessApi } from '@/services/api';
import { toast } from 'sonner';
import { fill } from '@/lib/i18n/w05';
import { giftAmountLabel } from '@/lib/giftSummary';

// motion.dev, direct user request (2026-09-22) — same real animated-fill
// treatment as the other two wizard steps' own WizardProgress (each step
// deliberately keeps its own copy — see this project's own component
// inventory — so this is applied identically here, not refactored out).
// #33 step 3 during onboarding (updated reference): the bar follows the 6-step onboarding journey ("Stap 3 van 6"), not the maker's 3 steps.
function WizardProgress({ step, total = 3 }) {
  return (
    <div className="flex shrink-0 gap-1 px-4 pt-2">
      {Array.from({ length: total }, (_, i) => i).map((i) => (
        <div key={i} className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
          <motion.div
            className="absolute inset-0 origin-left rounded-full bg-primary"
            initial={false}
            animate={{ scaleX: i < step ? 1 : 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          />
        </div>
      ))}
    </div>
  );
}

function money(euros) {
  return `€${Number(euros).toFixed(2)}`;
}

export default function GiftPreviewStep() {
  const router = useRouter();
  const { t, locale } = useBusinessLocalization();
  const { type, details, rules, editingGiftId, editingGiftStatus, editingPendingChangeId, savedPayload, markSaved, reset } = useGiftWizardStore();
  const { locationId, currentLocation } = useCurrentLocation();
  // Onboarding Journey UX Refresh (2026-09-17) — direct user report: this
  // page's own "Submit for review" (actually publishes the Gift, since a
  // still-onboarding business's publish is bypassed straight through —
  // see `isOnboardingInProgress` in `business.onboarding.service.js`) and
  // "Save as draft" read as two competing, confusing review-submission
  // choices right next to the wizard's OWN later "Submit for review" (the
  // real one, of the whole business+Gift TOGETHER, at `/business/
  // onboarding/review`). During onboarding this collapses to the one
  // action the mockup shows here: "Save and continue" — just persist the
  // Gift (as a draft; either draft/published satisfies `submitForReview`'s
  // own gift-status check, so draft is the simpler, safer choice) and move
  // to the Review step, not the Gifts list.
  const { data: businessSession } = useBusinessSession();
  const onboardingInProgress = !!businessSession?.onboarding_status && businessSession.onboarding_status !== 'live';
  // W05 S06/S07: a first-time business submits the business and first Gift together from this screen, one confirmed result. After a
  // `changes_required` the same button only saves: the resubmit lives on the review screen, next to the Admin's feedback.
  const jointSubmission = businessSession?.onboarding_status === 'draft';
  const queryClient = useQueryClient();
  const createGift = useCreateGift(locationId);
  const updateGift = useUpdateGift(locationId);
  const publishGift = usePublishGift(locationId);
  const [formError, setFormError] = useState(null);
  const [submittingJoint, setSubmittingJoint] = useState(false);
  // Addendum 16 Nov (5): only the tapped action shows the spinner (label and size unchanged); the others wait without a sudden fade.
  const [pressed, setPressed] = useState(null);
  // Direct user bug fix (2026-09-15): `router.push` is async in the App
  // Router (dispatched inside a transition, doesn't unmount this page
  // synchronously) — `reset()` right after it runs synchronously and clears
  // `type` in the same tick, so THIS still-mounted page's own guard effect
  // below could see `type === null` and fire its `router.replace` back to
  // step 1 before the pending push to the Gifts list had actually swapped
  // the route. The earlier "push before reset" ordering fix wasn't
  // sufficient against that async gap — this ref makes the guard a no-op
  // once a real navigation-away is already in flight, closing the race
  // itself rather than just reordering around it.
  const leavingRef = useRef(false);
  const savingRef = useRef(false);

  useEffect(() => {
    if (leavingRef.current) return;
    if (!type) router.replace('/business/gifts/create/details');
  }, [type, router]);

  // A3: the wizard is local until this screen, and "Submit for review" saves and submits in one go, so a first-time business had no
  // "saved but not submitted" moment for the Store Page preview to unlock on. During onboarding the Gift is therefore saved as a draft on
  // arrival here, through the same create/update calls Submit uses. A failed save stays silent and leaves the CTA locked; Submit runs
  // the save again and shows the error. savingRef holds Submit back while this runs, so the two can never both create a Gift.
  const [saveConfirmed, setSaveConfirmed] = useState(false);
  const autosaveStarted = useRef(false);
  useEffect(() => {
    if (!onboardingInProgress || !type || !locationId || autosaveStarted.current) return;
    const draft = buildGiftPayload({ type, details, rules });
    const draftJson = JSON.stringify(draft);
    if (editingGiftId && savedPayload === draftJson) return;
    autosaveStarted.current = true;
    savingRef.current = true;
    (async () => {
      try {
        const gift = editingGiftId
          ? await updateGift.mutateAsync({ giftId: editingGiftId, payload: draft })
          : await createGift.mutateAsync(draft);
        markSaved(gift, draftJson);
        await queryClient.invalidateQueries({ queryKey: ['business-session'] });
        setSaveConfirmed(true);
      } catch (err) {
        console.error('[gift preview] draft save failed:', err);
      } finally {
        savingRef.current = false;
      }
    })();
  }, [onboardingInProgress, type, locationId, details, rules, editingGiftId, savedPayload, createGift, updateGift, markSaved, queryClient]);

  if (!type) return null;
  if (!locationId) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="shrink-0">
          <PageHeader title={t('gifts.create.preview.title', 'Preview & submit')} backHref="/business/gifts/create/rules" />
        </div>
        <FormSkeleton fields={3} />
      </div>
    );
  }

  // UXUI pack §5/§6 redesign — a flexible Value gift's real "amount" for
  // this card is the lowest tier PLUS the merchant's own markup (same
  // live-math the Details step's own preview table already shows), not
  // the bare lowest-tier face value this used to display — that silently
  // dropped the markup from the one place a merchant double-checks before
  // publishing.
  const isFlexible = type === GIFT_TYPE.VALUE && !!details.isFlexibleValue;
  const amount = type === GIFT_TYPE.VALUE ? (details.giftAmount || 0) + (isFlexible ? Number(details.flexibleMarkup) || 0 : 0) : details.sellingPrice;
  const previewImageUrl = resolveGiftImageUrl({
    type,
    value_cents: type === GIFT_TYPE.VALUE ? Math.round((details.giftAmount || 0) * 100) : null,
    image_url: details.imageUrl,
    // Real bug found live — without this, a flexible gift's preview still
    // resolved the plain lowest-tier voucher artwork (e.g. 10.png)
    // instead of the dedicated Flexible image, since resolveGiftImageUrl
    // branches on this flag first.
    is_flexible_value: isFlexible,
  });
  const payload = buildGiftPayload({ type, details, rules });
  const firstGiftSaved = saveConfirmed || (!!editingGiftId && savedPayload === JSON.stringify(payload));

  async function saveDraft() {
    // A second click can land before `busy` has rendered the button disabled, and must not start a second save or submission.
    if (savingRef.current) return;
    savingRef.current = true;
    setFormError(null);
    try {
      if (editingGiftId) {
        await updateGift.mutateAsync({ giftId: editingGiftId, payload });
      } else {
        await createGift.mutateAsync(payload);
      }
      // Direct user bug fix — real race found: `reset()` clears `type` in
      // the wizard store, which THIS still-mounted page's own guard effect
      // (`if (!type) router.replace('/business/gifts/create/details')`,
      // above) reacts to on its next render. Calling `reset()` before
      // `router.push` gave that re-render a window to fire BEFORE the push
      // actually swapped the route, so the guard's own `replace` could win
      // the race and land the merchant back on step 1 instead of the Gifts
      // list — confirmed live, reproduced by a direct user report.
      // Navigating away FIRST means this component is on its way out
      // before the state change that would re-trigger that guard even has
      // a chance to run — and `leavingRef` (set above) closes the
      // remaining async-push race for good, see its own comment.
      leavingRef.current = true;
      // Same fix as the Business-details step's own save handler: once
      // this Gift genuinely satisfies `getOnboardingReadiness`'s
      // `giftComplete` check, refresh the cached session BEFORE landing
      // on `/business/onboarding/review` so that page's own guard/tracker
      // sees the real, current readiness immediately — not stale data
      // that could otherwise bounce it straight back here. MUST be
      // awaited (a real bug, found live): `invalidateQueries` without
      // `await` only schedules the refetch, it doesn't wait for it —
      // `router.push` right after would race it and could still see the
      // stale `gift_complete: false`, bouncing back to Gift creation
      // instead of landing on Review.
      if (jointSubmission) {
        // The Gift is saved by now. If the submit itself fails the merchant lands on the review step's own Submit button, with nothing
        // to re-enter and no way to create a duplicate Gift from here.
        setSubmittingJoint(true);
        try {
          await businessApi.submitOnboarding();
        } catch {
          toast.error(t('w05.error.submit', 'Submission failed. Please try again.'));
        }
        await queryClient.invalidateQueries({ queryKey: ['business-session'] });
        router.push('/business/onboarding/review');
      } else if (onboardingInProgress) {
        await queryClient.invalidateQueries({ queryKey: ['business-session'] });
        const fresh = queryClient.getQueryData(['business-session']);
        router.push(
          resolveNextOnboardingStep({
            businessComplete: fresh?.onboarding_readiness?.business_complete ?? true,
            giftComplete: true,
            giftId: fresh?.onboarding_readiness?.gift_id ?? editingGiftId ?? null,
            giftCount: fresh?.onboarding_readiness?.gift_count ?? 1,
          })
        );
      } else {
        router.push('/business/gifts');
      }
      reset();
    } catch (err) {
      // Real, direct user-found bug (business "Tofa-3" ended up with 3
      // duplicate draft Gifts): the backend now refuses a second Gift
      // during onboarding (`gift_already_exists`, business.lg.controller.js
      // createGift) instead of silently creating another. Rather than
      // surface that as a raw error, send the merchant straight to the one
      // real existing Gift's own edit page — the outcome they actually
      // want ("save and continue"), just onto the Gift that already exists
      // instead of a brand new duplicate.
      if (err.response?.data?.error === 'gift_already_exists' && err.response.data.gift_id) {
        leavingRef.current = true;
        reset();
        router.push(`/business/gifts/${err.response.data.gift_id}?edit=1`);
        return;
      }
      leavingRef.current = false;
      savingRef.current = false;
      setFormError(describeGiftsGateError(err));
    }
  }

  async function publish() {
    setFormError(null);
    // §6.4's "an image is required to publish" check is about an Offer
    // needing a real photo of the actual experience — a Value gift now
    // always has one of the 4 standard per-denomination images applied
    // automatically (client brief), so it's exempt here rather than forcing
    // a merchant to upload something that will never actually be shown.
    const check = getPublishExtraSchema(t).safeParse({
      imageUrl: type === GIFT_TYPE.VALUE ? (details.imageUrl || 'standard-value-image') : details.imageUrl,
      endDate: rules.endDate,
    });
    if (!check.success) {
      setFormError(check.error.issues[0]?.message ?? t('gifts.create.preview.completeAllFields', 'Please complete all required fields.'));
      return;
    }
    try {
      let giftId = editingGiftId;
      // Direct user bug fix (2026-09-15, live production report — "Cannot
      // move a gift from 'published' to 'published'", called unreadable):
      // editing an ALREADY-published gift and re-submitting used to always
      // call publishGift() unconditionally afterward — a genuine no-op
      // status-wise (there's no published -> published edge in the
      // backend's own ALLOWED_STATUS_TRANSITIONS; staying in the same
      // state isn't a transition), which the backend correctly rejected,
      // surfaced as that raw technical string. The edit itself (updateGift
      // just above) already fully applies and persists — publishGift only
      // needs to run for a REAL transition (draft/paused -> published).
      const wasAlreadyPublished = editingGiftStatus === 'published';
      if (giftId) {
        const saved = await updateGift.mutateAsync({ giftId, payload: editingPendingChangeId ? { ...payload, pending_change_id: editingPendingChangeId } : payload });
        if (saved?.pending_change_request) toast.success(t('gifts.changeBanner.savedForReview', 'Saved. Your change is waiting for review. Customers see it once LocalGifts has accepted it.'));
      } else {
        const created = await createGift.mutateAsync(payload);
        giftId = created.id;
      }
      if (wasAlreadyPublished) {
        leavingRef.current = true;
        router.push('/business/gifts');
        reset();
        return;
      }
      // TASK 37 (Phase 8, part 4) fix, direct user report: this used to
      // always land on the new Gift's own detail page, which read as a
      // confirmation of "published" even when the real outcome (for any
      // already-LIVE business's non-onboarding Gift, the normal case now)
      // is "submitted for review" — the Gift stays draft, nothing to see
      // on its own detail page that isn't already clearer from the list
      // (the real "Pending review" badge). Redirecting to the list for
      // BOTH outcomes, matching "Save as draft"'s own existing target —
      // consistent regardless of which of the two real outcomes happened.
      await publishGift.mutateAsync(giftId);
      // Same race + fix as saveDraft() above — navigate before reset(),
      // plus leavingRef to close the remaining async-push gap.
      leavingRef.current = true;
      router.push('/business/gifts');
      reset();
    } catch (err) {
      // Direct user follow-up (2026-09-15): the `wasAlreadyPublished` guard
      // above depends on `editingGiftStatus`, which only exists on a wizard
      // draft started AFTER that fix shipped — a draft already in
      // sessionStorage from before it (or any other path that reaches this
      // same backend error for a reason not yet accounted for) would still
      // hit it. Per direct instruction, this is treated as a real no-op
      // success here too, not surfaced as an error: the edit itself already
      // saved (the updateGift call above completed before this ever ran),
      // so there's nothing left to do but land back on the list — same
      // outcome as the `wasAlreadyPublished` branch, just reached from the
      // other direction.
      if (err.response?.data?.error === 'This Gift is already published.') {
        leavingRef.current = true;
        router.push('/business/gifts');
        reset();
        return;
      }
      setFormError(describeGiftsGateError(err));
    }
  }

  const busy = createGift.isPending || updateGift.isPending || publishGift.isPending || submittingJoint;
  const isValueGift = type === GIFT_TYPE.VALUE;
  const terms = isValueGift
    ? [fill(t('w05.preview.term_spend', 'Spend it at {business_name}.'), { business_name: currentLocation?.name }), t('w05.preview.term_partial', 'Use it all at once or in parts.'), t('w05.preview.term_balance', 'Any remaining balance stays available.')]
    : (rules.conditions ?? []).filter((c) => c && c.trim());

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <GiftMakerLeaveGuard collect={() => ({})} />
      <div className="shrink-0">
        {/* #33: during onboarding the onboarding header (logo + 6-step tracker, on "Beoordeling") is the page header; "Aanpassen" is the way back */}
        {!onboardingInProgress && <PageHeader title={t('w05.maker.page_title', 'Create a Gift')} backHref="/business/gifts/create/rules" />}
        <WizardProgress step={3} total={onboardingInProgress ? 6 : 3} />
        <p className="px-4 pt-3 text-xs font-medium text-muted-foreground" data-testid="preview-step">{onboardingInProgress ? fill(t('maker.journey_progress', 'Step {step} of 6'), { step: 3 }) : fill(t('w05.maker.progress', 'Step {step} of 3'), { step: 3 })}</p>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="flex flex-1 flex-col gap-3 overflow-y-auto p-4"
      >
        <div className="pb-1">
          <h2 className="flex items-center gap-2 text-xl font-extrabold leading-tight text-navy" data-testid="preview-title">
            <Eye className="size-5 shrink-0 text-primary" aria-hidden="true" />
            {onboardingInProgress ? t('maker.review_title', 'Review') : t('w05.preview.title', 'Your Gift preview')}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{onboardingInProgress ? t('maker.review_intro', 'This is how customers see your Gift.') : t('w05.preview.intro', 'This is how your customer will see your Gift.')}</p>
        </div>

        {/* Direct user request ("UI changes") — flat bordered box → a real
            elevated card, matching the same GiftCard-style treatment
            (rounded-2xl, shadow, ring) already used for the Gifts list and
            the customer app's own cards, instead of a plain preview box. */}
        <div className="overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-black/5">
          {/* W05 S06/S07: the real card with Front/Back tabs. Everything on the back is a placeholder until a Gift is bought. A flexible Gift has no
              fixed colour yet, so it shows its lowest tier as the example. */}
          <VoucherCardViewer
            className="p-3"
            locale={locale}
            card={fromGiftPreview({
              type,
              title_nl: details.name,
              title_en: details.name,
              value_cents: type === GIFT_TYPE.VALUE ? Math.round((details.giftAmount || 0) * 100) : null,
              reference_value_cents: details.referenceValue ? Math.round(details.referenceValue * 100) : null,
              show_value_on_voucher: type === GIFT_TYPE.OFFER && !!details.showValueOnVoucher, // the purchaser's voucher
              image_url: previewImageUrl,
              business_name: currentLocation?.name,
              city: currentLocation?.city,
              slogan_nl: currentLocation?.card_slogan_nl,
              slogan_en: currentLocation?.card_slogan_en,
            }, locale)}
          />
          <div className="flex items-center justify-between gap-3 p-3.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-semibold text-navy">{details.name}</p>
                {isFlexible && (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">{t('gifts.create.preview.flexibleBadge', 'Flexible')}</span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{details.shortDescription}</p>
            </div>
            <p className="shrink-0 rounded-full bg-primary/10 px-3 py-1 text-base font-bold text-primary" data-testid="preview-price">{isFlexible ? `${t('gifts.create.preview.fromPrefix', 'From')} ${money(amount || 0)}` : giftAmountLabel((amount || 0) * 100, locale)}</p>
          </div>
          {/* #33: the included items the business listed in step 1, in their order */}
          {!isValueGift && (details.inclusions ?? []).some((x) => x && x.trim()) && (
            <div className="border-t border-border/60 px-3.5 py-2.5" data-testid="preview-included">
              <p className="mb-1 text-xs font-bold text-navy">{t('maker.included_label', 'Included')}</p>
              <ul className="space-y-1 text-sm text-navy">
                {details.inclusions.filter((x) => x && x.trim()).map((item, i) => (
                  <li key={`${i}-${item}`} className="flex items-start gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden="true" />{item}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex items-center justify-between gap-3 border-t border-border/60 px-3.5 py-2.5 text-sm">
            <span className="flex items-center gap-2 font-semibold text-navy"><CalendarDays className="size-4 shrink-0 text-primary" aria-hidden="true" />{isValueGift ? t('w05.preview.value_type', 'Flexible spending') : t('w05.offer.terms_label', 'Terms')}</span>
            <span className="flex items-center gap-2 border-l border-border/60 pl-3 text-xs text-muted-foreground">
              <span>{t('w05.preview.validity_line1', 'At least 24 months')}<br />{t('w05.preview.validity_line2', 'from purchase')}</span>
            </span>
          </div>
          {/* Value partial-use terms never apply to an Offer: an Offer shows only the terms actually entered for it. */}
          {terms.length > 0 && (
            <ul className="space-y-1 border-t border-border/60 px-3.5 py-2.5 text-sm text-muted-foreground">
              {terms.map((term) => (
                <li key={term} className="flex items-start gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-navy" aria-hidden="true" />{term}</li>
              ))}
            </ul>
          )}
        </div>

        {/* Same live per-tier pricing plot the Details step already shows
            while typing the markup — repeated here so a merchant can
            double-check the real prices one more time right before
            publishing, not just trust whatever they typed two steps ago. */}
        {isFlexible && (
          <div className="divide-y divide-border/40 overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm ring-1 ring-black/5">
            {VALUE_GIFT_DENOMINATIONS_CENTS.filter((c) => (details.enabledAmounts ?? []).includes(c)).map((tierCents) => {
              const tierAmount = tierCents / 100;
              return (
                <div key={tierCents} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="text-muted-foreground">€{tierAmount} {t('gifts.create.preview.voucherLabel', 'voucher')}</span>
                  <span className="font-semibold text-navy">
                    {t('gifts.create.preview.soldFor', 'sold for')} {money(tierAmount + (Number(details.flexibleMarkup) || 0))}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* §6.2/§6.3 Preview row — the actual selected gift + rules, not a
            generic form dump. Same soft-card treatment as above, holding
            the whole rules summary rather than a bare grid on the page
            background. */}
        <dl className="grid grid-cols-2 gap-x-3 gap-y-4 rounded-2xl bg-muted/70 p-4 text-sm" data-testid="preview-facts">
          {(() => {
            const days = Number(rules.validityDays) || MIN_GIFT_VALIDITY_DAYS;
            const months = monthsForDays(days);
            const people = Number(rules.peopleCount) || 1;
            // #33 step 3 (updated reference): an icon per fact
            const facts = [
              type === GIFT_TYPE.OFFER && { key: 'for', icon: Users, label: t('gifts.create.preview.for', 'For'), value: people === 1 ? t('maker.people_one', '1 person') : fill(t('maker.people_many', '{n} people'), { n: people }) },
              type === GIFT_TYPE.OFFER && { key: 'usage', icon: Ticket, label: t('gifts.create.preview.usage', 'Usage'), value: t('gifts.create.preview.oneVisit', 'One visit') },
              type === GIFT_TYPE.OFFER && { key: 'reservation', icon: CalendarCheck, label: t('gifts.create.preview.reservationRequired', 'Reservation required'), value: rules.reservationRequired ? t('gifts.create.preview.yes', 'Yes') : t('gifts.create.preview.no', 'No') },
              type === GIFT_TYPE.VALUE && { key: 'parts', icon: Wallet, label: t('gifts.create.preview.useInParts', 'Use in parts'), value: t('gifts.create.preview.alwaysOn', 'Always on') },
              // #33: in months like the rest of the maker ("24 maanden"); a Gift that never visited step 2 has the 24-month default
              { key: 'validity', testId: 'preview-validity', icon: Timer, label: t('gifts.create.preview.validFor', 'Valid for'), value: months ? fill(t('maker.validity_option', '{n} months'), { n: months }) : t('gifts.create.preview.days', '{count} days').replace('{count}', days) },
              { key: 'until', icon: CalendarClock, label: t('gifts.create.preview.availableUntil', 'Available until'), value: rules.endDate || t('gifts.create.preview.noEndDate', 'No end date') },
              { key: 'limit', icon: rules.quantityLimit ? Hash : InfinityIcon, label: t('gifts.create.preview.salesLimit', 'Sales limit'), value: rules.quantityLimit || t('gifts.create.preview.unlimited', 'Unlimited') },
            ].filter(Boolean);
            return facts.map(({ key, testId, icon: Icon, label, value }) => (
              <div key={key} className="flex items-start gap-2.5">
                <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="font-semibold text-navy" data-testid={testId}>{value}</dd>
                </div>
              </div>
            ));
          })()}
        </dl>

        <div className="flex items-start gap-2.5 rounded-2xl bg-sky-50 px-3.5 py-3 text-sm text-navy">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p><span className="font-semibold">{t('w05.common.preview_title', 'Preview — not redeemable.')}</span><br /><span className="text-xs text-muted-foreground">{t('w05.common.preview_body', 'Codes and dates are added after purchase.')}</span></p>
        </div>

        {/* A3.09. Stays below the Gift preview and above Edit/Submit; the front/back voucher card lands above this when its artwork arrives. */}
        {onboardingInProgress && firstGiftSaved && businessSession?.store_preview_available && (
          <section className="space-y-2 rounded-2xl bg-card p-3.5 shadow-sm ring-1 ring-black/5" data-testid="store-preview-block">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" /> {t('a3.preview.saved', 'Your first Gift has been saved.')}
            </p>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-navy">{t('a3.block.title', 'Your business on LocalGifts')}</h3>
                <p className="text-xs text-muted-foreground">{t('a3.block.description', 'Preview your page with your photos, business details and first Gift.')}</p>
              </div>
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary" aria-hidden="true"><Store className="size-6" /></span>
            </div>
            <StorePreviewCta />
          </section>
        )}

        <AnimatePresence>
          {formError && (
            <motion.p
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              role="alert"
              className="rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
            >
              {formError}
            </motion.p>
          )}
        </AnimatePresence>
      </motion.div>

      <div className="shrink-0 bg-background p-4 pb-[max(16px,env(safe-area-inset-bottom))] shadow-[0_-8px_16px_-12px_rgba(0,0,0,0.12)]">
        <div className="flex flex-col gap-2">
          {onboardingInProgress ? (
            <>
              {/* below 360 px "Verstuur voor beoordeling" does not fit next to "Aanpassen": stacked, submit on top */}
              <div className="flex flex-col-reverse gap-2 min-[360px]:flex-row">
                <Button variant="outline" size="lg" disabled={busy} className="h-12 gap-1.5 rounded-full px-5 font-bold" onClick={() => router.push('/business/gifts/create/details')}>
                  <Pencil className="size-4" aria-hidden="true" /> {t('w05.preview.edit', 'Edit')}
                </Button>
                <Button onClick={() => { setPressed('save'); saveDraft(); }} loading={busy} size="lg" className="h-12 min-w-0 gap-2 rounded-full font-bold min-[360px]:flex-1" data-testid="maker-save">
                  {jointSubmission
                    ? <>{!busy && <Send className="size-4" aria-hidden="true" />} {t('w05.preview.submit', 'Submit for review')}</>
                    : <>{t('w05.profile.submit', 'Save and continue')} {!busy && <ArrowRight className="size-4" aria-hidden="true" />}</>}
                </Button>
              </div>
              {jointSubmission && <p className="text-center text-xs text-muted-foreground">{t('w05.preview.joint_submission', 'Your business and first Gift will be submitted together.')}</p>}
            </>
          ) : (
            <>
              {/* TASK 37 fix, direct user report: "Publish Gift" overstated
                  what actually happens now — for any already-LIVE business's
                  non-onboarding Gift (the common case since this task), this
                  action submits it for admin review rather than publishing it
                  directly (still-onboarding businesses ARE published
                  immediately, per TASK 35's own bypass — but "submit" reads
                  honestly for that case too, since it genuinely is the one
                  real action this button performs either way). */}
              {/* #33 (mockup step 3): "Aanpassen" next to the submit action (stacked below 360 px) */}
              <div className="flex flex-col-reverse gap-2 min-[360px]:flex-row">
                <Button variant="outline" size="lg" disabled={busy} className="h-12 gap-1.5 rounded-full px-5 font-bold" onClick={() => router.push('/business/gifts/create/details')} data-testid="maker-edit">
                  <Pencil className="size-4" aria-hidden="true" /> {t('w05.preview.edit', 'Edit')}
                </Button>
                <Button onClick={() => { setPressed('publish'); publish(); }} loading={busy && pressed === 'publish'} disabled={busy && pressed !== 'publish'} size="lg" className="h-12 min-w-0 gap-2 rounded-full font-bold min-[360px]:flex-1" data-testid="maker-publish">
                  {!busy && <Send className="size-4" aria-hidden="true" />} {t('gifts.create.preview.submitForReview', 'Submit for review')}
                </Button>
              </div>
              <Button variant="outline" onClick={() => { setPressed('draft'); saveDraft(); }} loading={busy && pressed === 'draft'} disabled={busy && pressed !== 'draft'} size="lg" className="h-12 w-full gap-2 rounded-full font-bold" data-testid="maker-draft">
                {t('gifts.create.preview.saveAsDraft', 'Save as draft')}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
