'use client';

import { giftTitle } from '@/lib/giftTitle';
import { VoucherFill, isVoucherGift } from '@/components/shared/ValueVoucherVisual';
import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { Gift as GiftIcon, Plus, Megaphone, AlertTriangle, Trash2, Loader2, Pencil } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { GiftListSkeleton } from '@/components/shared/Skeletons';
import { GateErrorNotice } from '@/components/shared/GateErrorNotice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useGiftsList, useDeleteGift } from '@/hooks/useGifts';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { computeTabCounts, filterByTab } from '@/lib/giftStatus';
import { GIFT_TYPE } from '@/lib/constants/gifts';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';

// Task 1/2 (18 Nov 2026): Actief · Concepten · In beoordeling first; Gepauzeerd and Beëindigd stay reachable after them.
const TAB_KEYS = ['active', 'drafts', 'review', 'paused', 'ended'];
const TAB_FALLBACK_LABELS = { active: 'Active', drafts: 'Drafts', review: 'In review', paused: 'Paused', ended: 'Ended' };
const STATUS_BADGE_VARIANT = { active: 'success', drafts: 'muted', review: 'warning', paused: 'warning', ended: 'muted' };
const STATUS_FALLBACK_LABELS = { active: 'Active', drafts: 'Draft', review: 'In review', paused: 'Paused', ended: 'Ended' };
const tabLabelKey = (key) => (key === 'review' ? 'v2.gifts.tab.review' : `gifts.list.tab.${key}`);

function money(cents) {
  return cents == null ? '—' : `€${(cents / 100).toFixed(2)}`;
}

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

/**
 * gifts.list (spec §6.1) — 4 tabs (rule 26: 3 real statuses + the derived
 * "Ended" — see src/lib/giftStatus.js), each card shows image/name/type/
 * price/status/paid-non-refunded-sold-count (rule 27), no dashboard
 * summary above the list (rule 28 — this app has no Home/Dashboard at
 * all, per TASK 10).
 *
 * Location resolution: handled entirely by (shell)/layout.js's
 * LocationSwitcher + useCurrentLocation's auto-select-first — this page no
 * longer blocks on a one-time picker (design feedback fix).
 */
export default function GiftsPage() {
  const { locationId } = useCurrentLocation();
  const [manualTab, setManualTab] = useState(null);
  const searchParams = useSearchParams();
  const { data: businessSession } = useBusinessSession();
  const { t } = useBusinessLocalization();

  // Real, direct user report: during onboarding, `resolveGiftStepTarget`
  // (onboardingRoute.js) sends a business here — instead of the Gift
  // wizard — the moment 2+ candidate Gifts already exist for their
  // location, specifically so the duplicates are visible/deletable. But
  // this page never showed that context, and its own "Create new Gift"
  // button was still right there, unchanged — so a business landing here
  // naturally clicked it, creating a THIRD/fourth duplicate instead of
  // deleting the extras, and kept getting bounced back here forever
  // (gift_complete only reads true at exactly 1 candidate Gift, see
  // getOnboardingReadiness's own comment). Hiding the button and
  // explaining why closes that loop at the one place it was actually
  // happening, rather than just in the routing logic.
  const onboardingStatus = businessSession?.onboarding_status;
  const isOnboarding = onboardingStatus === 'draft' || onboardingStatus === 'changes_required';
  const giftCount = businessSession?.onboarding_readiness?.gift_count ?? 0;
  const hasDuplicateGifts = isOnboarding && giftCount > 1;

  // Real fix for the same report: the duplicates are all drafts, so
  // landing here on the default "Active" tab (always empty in this exact
  // situation, since a still-onboarding Gift is never published) showed
  // "No active gifts" with nothing actionable in view — the merchant had
  // to already know to tap "Drafts" themselves. Derived, not an effect: the
  // default tab is "drafts" whenever duplicates exist and the user hasn't
  // explicitly picked a different one yet.
  // ?tab=drafts|review|... opens that tab directly (Home's "drafts to finish" task, the draft-saved message).
  const linkedTab = TAB_KEYS.includes(searchParams.get('tab')) ? searchParams.get('tab') : null;
  const tab = manualTab ?? linkedTab ?? (hasDuplicateGifts ? 'drafts' : 'active');
  const setTab = setManualTab;

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title={t('gifts.list.title', 'Gifts')}
        actions={
          <>
            <Button
              size="icon"
              variant="outline"
              className="rounded-full"
              aria-label={t('gifts.list.promoteLabel', 'Promote')}
              title={t('gifts.list.promoteLabel', 'Promote')}
              render={<Link href="/business/more/promote" />}
              nativeButton={false}
            >
              <Megaphone className="size-4" />
            </Button>
            {!hasDuplicateGifts && (
              <Button size="sm" className="rounded-full" render={<Link href="/business/gifts/create/details" />} nativeButton={false}>
                <Plus className="size-4" />
                {t('gifts.list.createButton', 'Create new Gift')}
              </Button>
            )}
          </>
        }
      />
      {hasDuplicateGifts && (
        <div className="mx-4 mt-3 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            {t(
              'gifts.list.duplicateWarning',
              "You have {count} draft Gifts, but only one can be submitted with your application. Delete the extras below to continue onboarding — creating another Gift won't help."
            ).replace('{count}', giftCount)}
          </p>
        </div>
      )}
      {!locationId ? (
        <GiftListSkeleton />
      ) : (
        <GiftsListBody locationId={locationId} tab={tab} setTab={setTab} hideCreateCta={hasDuplicateGifts} />
      )}
    </div>
  );
}

function GiftsListBody({ locationId, tab, setTab, hideCreateCta }) {
  const { t, locale } = useBusinessLocalization();
  const { currentLocation } = useCurrentLocation();
  const { data, isLoading, error } = useGiftsList(locationId);
  const deleteGift = useDeleteGift(locationId);
  const [confirmingId, setConfirmingId] = useState(null);
  const [deleteError, setDeleteError] = useState('');

  const handleDelete = async (giftId) => {
    setDeleteError('');
    try {
      await deleteGift.mutateAsync(giftId);
      setConfirmingId(null);
    } catch (err) {
      setDeleteError(err.response?.data?.message ?? t('gifts.list.deleteError', 'Could not delete this Gift.'));
    }
  };

  if (isLoading) return <GiftListSkeleton />;
  if (error) {
    return <GateErrorNotice error={error} />;
  }

  const gifts = data?.gifts ?? [];
  const counts = computeTabCounts(gifts);
  const visible = filterByTab(gifts, tab);

  return (
    <>
      {/* Direct user request ("UI changes") — same premium pass already
          applied across the customer app: the hard `border-b` divider
          became a soft shadow, and each pill picked up a real active-
          state shadow + hover feedback instead of a flat color swap. No
          new colors, no structural change from the mockup — just softer
          execution of the same tab row. */}
      {/* motion.dev, direct user request — a real sliding shared-element
          highlight (`layoutId`) instead of an instant color swap. Safe to
          use here (unlike some other tab rows in this app) because `tab`
          is real in-place component state, not a route change — this
          component never unmounts between clicks, so the shared element
          genuinely animates between positions. */}
      <div className="sticky top-0 z-10 flex gap-1.5 overflow-x-auto bg-background px-4 py-3 shadow-[0_2px_8px_-4px_rgba(0,0,0,0.08)]">
        {TAB_KEYS.map((key) => (
          <motion.button
            key={key}
            whileTap={{ scale: 0.96 }}
            onClick={() => setTab(key)}
            data-testid={`gifts-tab-${key}`}
            aria-pressed={tab === key}
            className={`relative shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              tab === key ? 'text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'
            }`}
          >
            {tab === key && (
              <motion.span
                layoutId="gifts-tab-pill"
                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                className="absolute inset-0 rounded-full bg-primary shadow-sm"
              />
            )}
            <span className="relative z-10">{t(tabLabelKey(key), TAB_FALLBACK_LABELS[key])} {counts[key]}</span>
          </motion.button>
        ))}
      </div>

      {deleteError && <p className="px-4 pt-2 text-xs text-destructive">{deleteError}</p>}
      {visible.length === 0 ? (
        <motion.div
          key={`empty-${tab}`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center"
        >
          <div className="flex size-14 items-center justify-center rounded-full bg-accent shadow-sm">
            <GiftIcon className="size-7 text-primary" strokeWidth={1.75} />
          </div>
          <h2 className="text-base font-semibold text-navy">
            {gifts.length === 0
              ? t('gifts.list.emptyTitle', 'No Gifts yet')
              : tab === 'review' ? t('v2.gifts.emptyTab.review', 'No Gifts in review') : t(`gifts.list.emptyTab.${tab}`, `No ${tab} gifts`)}
          </h2>
          <p className="max-w-xs text-sm text-muted-foreground">
            {gifts.length === 0
              ? t('gifts.list.emptySubtitle', 'Create your first Gift and start selling.')
              : t('gifts.list.emptySubtitleGeneric', 'Nothing here right now.')}
          </p>
          {gifts.length === 0 && !hideCreateCta && (
            <Button render={<Link href="/business/gifts/create/details" />} nativeButton={false} className="mt-2 rounded-full">
              {t('gifts.list.createCta', 'Create a Gift')}
            </Button>
          )}
        </motion.div>
      ) : (
        <motion.ul
          key={tab}
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="flex flex-col gap-2.5 p-4"
        >
          <AnimatePresence>
          {visible.map((gift) => (
            <motion.li key={gift.id} layout variants={fadeUp} exit={{ opacity: 0 }} className="flex flex-col gap-1.5" data-testid="gift-row" data-gift-id={gift.id}>
              <div className="flex items-center gap-2">
                <Link
                  href={`/business/gifts/${gift.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl bg-card p-3 shadow-sm ring-1 ring-black/5 transition-all hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-muted">
                    {isVoucherGift(gift) ? (
                      <VoucherFill gift={gift} businessName={currentLocation?.name} locale={locale} />
                    ) : resolveGiftImageUrl(gift) && (
                      // eslint-disable-next-line @next/next/no-img-element -- merchant-supplied external URLs, not a static/local asset next/image is meant for here
                      <img src={resolveGiftImageUrl(gift)} alt="" className="size-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-navy">{giftTitle(gift, locale) || t('v2.gifts.untitled', 'Untitled draft')}</p>
                    <p className="text-xs text-muted-foreground">
                      {gift.type === GIFT_TYPE.VALUE ? t('gifts.type.value', 'Value') : t('gifts.type.offer', 'Offer')} ·{' '}
                      {t('gifts.list.soldCount', '{count} sold').replace('{count}', gift.quantity_sold)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-sm font-semibold text-navy">{money(gift.price_cents)}</span>
                    {gift.pending_change && <Badge variant="warning" data-testid="gift-waiting-badge">{t('gifts.changeBanner.waitingBadge', 'Waiting for review')}</Badge>}
                    {/* TASK 37 — a real per-Gift state layered on top of the
                        tab-derived badge, not replacing it: a "draft" Gift
                        the merchant already submitted looks different from
                        one they haven't touched yet. Derived purely from
                        gift.review_request (see gifts/[id]/page.js's own
                        doc comment) — not a new gifts.status value. */}
                    {gift.review_request?.status === 'pending' ? (
                      <Badge variant="warning">{t('gifts.reviewBadge.pending', 'Pending review')}</Badge>
                    ) : gift.review_request?.status === 'rejected' ? (
                      <Badge variant="destructive">{t('gifts.reviewBadge.changesRequested', 'Changes requested')}</Badge>
                    ) : (
                      <Badge variant={STATUS_BADGE_VARIANT[tab]}>{tab === 'review' ? t('v2.gifts.status.review', 'In review') : t(`gifts.status.${tab === 'drafts' ? 'draft' : tab}`, STATUS_FALLBACK_LABELS[tab])}</Badge>
                    )}
                  </div>
                </Link>
                {/* Real, direct user-found gap: onboarding sends a business
                    with 2+ duplicate draft Gifts here specifically so the
                    extras can be deleted — but nothing ever let them. Only
                    ever shown for draft Gifts while duplicates genuinely
                    exist, matching deleteGift's own backend safety scope
                    (draft, zero real purchases, not the tracked onboarding
                    Gift). */}
                {/* Client answer 11 (19 Nov 2026): every draft can be deleted (with the confirmation below), never one in review; the server
                    also refuses live Gifts, Gifts with purchases and the onboarding Gift. Duplicate drafts in onboarding are covered by this too. */}
                {tab === 'drafts' && gift.review_request?.status !== 'pending' && (
                  <button
                    type="button"
                    aria-label={t('gifts.list.deleteAriaLabel', 'Delete this Gift')}
                    data-testid={`gift-delete-${gift.id}`}
                    onClick={() => { setDeleteError(''); setConfirmingId(gift.id); }}
                    className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              {tab === 'drafts' && (
                <Link
                  href={`/business/gifts/${gift.id}?edit=1`}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-background text-sm font-semibold text-primary transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  data-testid="gift-continue-editing"
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  {t('v2.gifts.continueEditing', 'Continue editing')}
                </Link>
              )}
              {confirmingId === gift.id && (
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive">
                  <span>{t('gifts.list.deleteConfirm', 'Delete "{title}"? This can’t be undone.').replace('{title}', giftTitle(gift, locale))}</span>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmingId(null)}
                      disabled={deleteGift.isPending}
                      className="rounded-full px-2.5 py-1 font-medium text-muted-foreground hover:bg-muted disabled:opacity-50 cursor-pointer"
                    >
                      {t('gifts.list.cancel', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(gift.id)}
                      data-testid="gift-delete-confirm"
                      disabled={deleteGift.isPending}
                      className="flex items-center gap-1 rounded-full bg-destructive px-2.5 py-1 font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {deleteGift.isPending && confirmingId === gift.id ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : null}
                      {t('gifts.list.delete', 'Delete')}
                    </button>
                  </div>
                </div>
              )}
            </motion.li>
          ))}
          </AnimatePresence>
        </motion.ul>
      )}
    </>
  );
}
