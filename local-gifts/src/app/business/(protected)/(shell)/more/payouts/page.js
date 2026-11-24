'use client';

/**
 * more.payouts — LocalGifts payouts (Pre-launch QA fix, point 27
 * "Complete money flow", 2026-09-23; restyled 2026-09-23 to match the
 * Sales page's own visual language — direct user request, "the current
 * payout page is too basic").
 *
 * Real, corrected fix: this page previously showed LocalsChoice's own
 * order-based payout figures (a reuse-gap, disclosed in this file's own
 * prior doc comment) — there was no real LocalGifts payout mechanism at
 * all until now (docs/KNOWN_ISSUES.md #32). Backend:
 * `services/lg.payout.service.js` via `GET /api/business/lg-payouts/*`.
 * Bank details (`GET/PATCH /api/business/payout-details`) are DELIBERATELY
 * unchanged/shared — a business's bank account is the same one regardless
 * of which product (LocalsChoice orders or LocalGifts Gifts) is being
 * paid out, so re-asking for the same IBAN here would be redundant.
 *
 * Qualifying event: real, successfully-redeemed value becomes payable
 * (not on purchase) — mirrors standard gift-card practice (the business
 * hasn't delivered the value yet until redemption). Direct client
 * correction, 2026-09-29 (supersedes the original 2026-09-23 "fully
 * redeemed only" rule): "All so far redeemed amount must be payable, not
 * only fully redeemed" — a Value gift's already-consumed portion is
 * payable immediately, even while its balance isn't fully drained yet. The
 * "Not yet redeemed" section below still answers the explicit product
 * requirement ("business should clearly see which gifts are still not
 * redeemed") — it's now specifically the STILL-OUTSTANDING balance on a
 * gift (which may be a partially-redeemed one already contributing to
 * Payable above for its consumed portion), not "not payable at all."
 */
import { giftTitle } from '@/lib/giftTitle';
import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Banknote, Clock, History, Landmark, PiggyBank, Hourglass, AlertTriangle, Copy, Check, Send } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton, StatCardSkeleton, ListRowsSkeleton } from '@/components/shared/Skeletons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetBody } from '@/components/ui/sheet';
import { PayoutDetailsForm } from '@/components/business/PayoutDetailsForm';
import { useSession } from '@/hooks/useSession';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { usePayoutDetails, useLgPayoutSummary, useLgPayoutBatches, useLgUnredeemedGifts, useRequestLgPayout, useCancelLgPayoutRequest } from '@/hooks/usePayouts';
import { canAccessPage } from '@/lib/access';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

function money(cents) {
  return `€${((cents ?? 0) / 100).toFixed(2)}`;
}

function formatDate(d) {
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const VERIFICATION_BADGE = { verified: 'success', pending_review: 'warning', missing: 'muted', rejected: 'destructive' };
const BATCH_BADGE = { paid: 'success', pending: 'warning', cancelled: 'muted' };

// motion.dev — same shared entrance variants used across the rest of this
// app (sales/page.js, gift wizard, etc.) — kept identical here for a
// consistent feel, not a one-off animation style for this page alone.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};

function SectionCard({ children, className = '' }) {
  return (
    <div className={`rounded-2xl border border-border bg-card p-4 shadow-sm ${className}`}>
      {children}
    </div>
  );
}

// Direct product request (2026-09-23): "the payout payment id should have
// a copy icon to copy it" — same real navigator.clipboard pattern already
// established in mygifts/UseGiftScreen.jsx (QrDisplay's own copyCode),
// reused here rather than a new copy mechanism. `reference` is the real
// bank-transfer reference admin recorded via "Mark as paid" — the id a
// business would actually need to quote when following up with their bank
// or with LocalGifts support.
function CopyableReference({ value, copyTitle }) {
  const [copied, setCopied] = useState(false);

  function copy(e) {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard?.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="flex items-center gap-1 truncate text-muted-foreground transition-colors hover:text-navy"
      title={copyTitle}
    >
      <span className="truncate">{value}</span>
      {copied ? <Check className="size-3 shrink-0 text-success" /> : <Copy className="size-3 shrink-0" />}
    </button>
  );
}

export default function PayoutsPage() {
  const { t } = useBusinessLocalization();
  const UNREDEEMED_STATUS_LABEL = {
    active: t('settings.payouts.unredeemedStatus.active', 'Not yet delivered'),
    scheduled: t('settings.payouts.unredeemedStatus.scheduled', 'Scheduled for later delivery'),
    delivered: t('settings.payouts.unredeemedStatus.delivered', 'Delivered — waiting to be redeemed'),
    partially_redeemed: t('settings.payouts.unredeemedStatus.partially_redeemed', 'Partially redeemed — balance remaining'),
  };
  const { data: session, isLoading: sessionLoading } = useSession();
  const hasAccess = canAccessPage(session, 'finance');
  const { data: detailsData, isLoading: detailsLoading } = usePayoutDetails({ enabled: hasAccess });
  const { data: summary, isLoading: summaryLoading } = useLgPayoutSummary({ enabled: hasAccess });
  const { data: batches, isLoading: batchesLoading } = useLgPayoutBatches({ enabled: hasAccess });
  const { data: unredeemed, isLoading: unredeemedLoading } = useLgUnredeemedGifts({ enabled: hasAccess });
  const { data: businessSession } = useBusinessSession();

  const [saved, setSaved] = useState(false);
  // LocalGifts 1.0: request a payout from EUR 50, the whole balance or part of it.
  const requestPayout = useRequestLgPayout();
  const cancelRequest = useCancelLgPayoutRequest();
  const [requestOpen, setRequestOpen] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [requestError, setRequestError] = useState(null);
  const [suggestedCents, setSuggestedCents] = useState(null);
  const [requestSent, setRequestSent] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const isOwner = session?.role === 'owner';
  const details = detailsData?.details;
  const verificationStatus = detailsData?.verification_status ?? 'missing';
  const locale = businessSession?.locale === 'nl' ? 'nl' : 'en';

  const availableCents = summary?.payable_cents ?? 0;
  const minRequestCents = summary?.min_request_cents ?? 5000;
  const bankVerified = verificationStatus === 'verified';
  const canRequest = bankVerified && availableCents >= minRequestCents;
  const amountCents = Math.round(Number(String(amountInput).replace(',', '.')) * 100);

  function openRequest() {
    setAmountInput((availableCents / 100).toFixed(2));
    setRequestError(null);
    setSuggestedCents(null);
    setRequestOpen(true);
  }

  async function submitRequest() {
    setRequestError(null);
    setSuggestedCents(null);
    try {
      await requestPayout.mutateAsync(amountCents);
      setRequestOpen(false);
      setRequestSent(true);
      setTimeout(() => setRequestSent(false), 6000);
    } catch (err) {
      const data = err?.response?.data;
      setRequestError(data?.message || t('settings.payouts.requestError', 'Could not request the payout, please try again.'));
      setSuggestedCents(data?.suggested_cents ?? null);
    }
  }

  function handleSaved() {
    setSheetOpen(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  if (sessionLoading) {
    return (
      <div className="flex min-h-full flex-col bg-background">
        <PageHeader title={t('settings.payouts.title', 'Payments & payouts')} backHref="/business/more" />
        <FormSkeleton fields={3} />
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div className="flex min-h-full flex-col bg-background">
        <PageHeader title={t('settings.payouts.title', 'Payments & payouts')} backHref="/business/more" />
        <p className="p-6 text-center text-sm text-muted-foreground">
          {t('settings.payouts.noAccess', "You don't have access to Payments & payouts for this business.")}
        </p>
      </div>
    );
  }

  if (detailsLoading) {
    return (
      <div className="flex min-h-full flex-col bg-background">
        <PageHeader title={t('settings.payouts.title', 'Payments & payouts')} backHref="/business/more" />
        <FormSkeleton fields={3} />
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('settings.payouts.title', 'Payments & payouts')} backHref="/business/more" />

      {/* Stat cards — same corner-icon-badge treatment sales/page.js uses
          for its Revenue/Orders row. */}
      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="grid grid-cols-2 gap-3 p-4 pb-2">
        <motion.div variants={fadeUp} className="relative overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow-md">
          <div className="absolute right-0 top-0 -mr-2 -mt-2 rounded-bl-3xl rounded-tr-xl bg-primary/10 p-4">
            <Banknote className="size-5 text-primary opacity-80" />
          </div>
          <p className="text-xs font-medium text-muted-foreground">{t('settings.payouts.nextPayout', 'Next payout')}</p>
          {summaryLoading ? (
            <div className="mt-1.5 h-7 w-20 animate-pulse rounded bg-muted/60" />
          ) : (
            <p className="mt-1 text-2xl font-bold tracking-tight text-navy">{money(summary?.payable_cents)}</p>
          )}
        </motion.div>
        <motion.div variants={fadeUp} className="relative overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow-md">
          <div className="absolute right-0 top-0 -mr-2 -mt-2 rounded-bl-3xl rounded-tr-xl bg-accent/50 p-4">
            <PiggyBank className="size-5 text-navy opacity-60" />
          </div>
          <p className="text-xs font-medium text-muted-foreground">{t('settings.payouts.redeemedGifts', 'Redeemed Gifts')}</p>
          {summaryLoading ? (
            <div className="mt-1.5 h-7 w-10 animate-pulse rounded bg-muted/60" />
          ) : (
            <p className="mt-1 text-2xl font-bold tracking-tight text-navy">{summary?.gift_count ?? 0}</p>
          )}
        </motion.div>
      </motion.div>

      {/* LocalGifts 1.0 brief: "View available payout balance. Request payouts... from EUR 50 in eligible balance, either partially or in full." */}
      <div className="px-4 pb-2">
        <div className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm" data-testid="payout-request-card">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">{t('settings.payouts.requestTitle', 'Available to pay out')}</p>
              <p className="mt-0.5 text-xl font-bold tracking-tight text-navy" data-testid="payout-available">{summaryLoading ? '…' : money(availableCents)}</p>
            </div>
            <Button onClick={openRequest} disabled={!canRequest || summaryLoading} data-testid="payout-request-button">
              <Send className="mr-1.5 size-4" aria-hidden="true" />
              {t('settings.payouts.requestButton', 'Request payout')}
            </Button>
          </div>
          {!summaryLoading && !canRequest && (
            <p className="text-xs text-muted-foreground" data-testid="payout-request-reason">
              {!bankVerified
                ? t('settings.payouts.requestNeedBank', 'Add and verify your bank details to request a payout.')
                : t('settings.payouts.requestMin', 'You can request a payout from {min} in available balance.').replace('{min}', money(minRequestCents))}
            </p>
          )}
          {requestSent && <p role="status" className="text-sm text-success" data-testid="payout-request-sent">{t('settings.payouts.requestSent', 'Payout requested. We will pay it to your bank account and email you with the reference.')}</p>}
        </div>
      </div>

      <Sheet open={requestOpen} onOpenChange={setRequestOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle className="text-base font-semibold text-navy">{t('settings.payouts.requestSheetTitle', 'Request a payout')}</SheetTitle>
          </SheetHeader>
          <SheetBody className="space-y-4 px-5 pb-6">
            <div className="space-y-1.5">
              <label htmlFor="payout-amount" className="text-sm font-semibold text-navy">{t('settings.payouts.requestAmount', 'Amount (EUR)')}</label>
              <Input id="payout-amount" inputMode="decimal" value={amountInput} onChange={(e) => setAmountInput(e.target.value)} data-testid="payout-amount" />
              <p className="text-xs text-muted-foreground">
                {t('settings.payouts.requestHint', 'Minimum {min}, available {available}. You can request part of your balance or all of it.').replace('{min}', money(minRequestCents)).replace('{available}', money(availableCents))}
              </p>
            </div>
            <button type="button" onClick={() => setAmountInput((availableCents / 100).toFixed(2))} className="text-sm font-semibold text-primary" data-testid="payout-request-all">
              {t('settings.payouts.requestAll', 'Request full balance')}
            </button>
            {requestError && (
              <div role="alert" className="space-y-1.5 text-sm text-destructive" data-testid="payout-request-error">
                <p>{requestError}</p>
                {suggestedCents && (
                  <button type="button" onClick={() => { setAmountInput((suggestedCents / 100).toFixed(2)); setRequestError(null); setSuggestedCents(null); }} className="font-semibold underline">
                    {t('settings.payouts.requestUseSuggested', 'Use {amount} instead').replace('{amount}', money(suggestedCents))}
                  </button>
                )}
              </div>
            )}
            <Button className="w-full" onClick={submitRequest} disabled={requestPayout.isPending || !Number.isFinite(amountCents) || amountCents < minRequestCents || amountCents > availableCents} data-testid="payout-request-submit">
              {requestPayout.isPending ? t('settings.payouts.requestSending', 'Requesting…') : t('settings.payouts.requestSubmit', 'Request {amount}').replace('{amount}', Number.isFinite(amountCents) && amountCents > 0 ? money(amountCents) : '')}
            </Button>
          </SheetBody>
        </SheetContent>
      </Sheet>

      {/* Direct product requirement (2026-09-23): "show clear action when
          the business has not added their payment details so they clearly
          see it and take easy action" — previously the missing-details
          state was just a quiet line of text inside the Payout account
          card, easy to miss on a page whose whole point is getting paid.
          An unmissable banner right under the stat cards, with a direct
          "Add bank details" action that jumps straight into edit mode
          (not just down to the section) — only for 'missing', not
          'pending_review'/'rejected' (those already have real bank
          details on file; the missing-only case is the one where a
          business genuinely can't be paid AT ALL yet). */}
      {!detailsLoading && verificationStatus === 'missing' && isOwner && !sheetOpen && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="px-4">
          <div className="space-y-3 rounded-2xl border border-warning/30 bg-warning/10 p-4">
            <div className="flex items-center gap-3.5">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning/20">
                <AlertTriangle className="size-5 text-warning" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-navy">{t('settings.payouts.addBannerTitle', 'Add your payout details to get paid')}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t('settings.payouts.addBannerDesc', "You have no bank account connected — redeemed Gifts can't be paid out until you add one.")}
                </p>
              </div>
            </div>
            <Button size="sm" className="w-full" onClick={() => setSheetOpen(true)}>{t('settings.payouts.addBankDetails', 'Add bank details')}</Button>
          </div>
        </motion.div>
      )}
      {!detailsLoading && verificationStatus === 'missing' && !isOwner && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="px-4">
          <div className="flex items-center gap-3.5 rounded-2xl border border-warning/30 bg-warning/10 p-4">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning/20">
              <AlertTriangle className="size-5 text-warning" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-navy">{t('settings.payouts.nonOwnerBannerTitle', 'No payout account connected yet')}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{t('settings.payouts.nonOwnerBannerDesc', "Ask the business Owner to add bank details — redeemed Gifts can't be paid out until then.")}</p>
            </div>
          </div>
        </motion.div>
      )}

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="space-y-5 p-4 pt-2">
        {/* Payout account */}
        <motion.section variants={fadeUp} className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
              <Landmark className="size-4 text-muted-foreground" /> {t('settings.payouts.payoutAccount', 'Payout account')}
            </h2>
            <Badge variant={VERIFICATION_BADGE[verificationStatus] ?? 'muted'}>
              {t(`settings.payouts.verificationStatus.${verificationStatus}`, verificationStatus.replace('_', ' '))}
            </Badge>
          </div>

          <SectionCard className="space-y-2 text-sm">
            {details ? (
              <>
                <p className="font-medium text-navy">{details.account_holder_name}</p>
                <p className="text-muted-foreground">{details.iban}</p>
                <p className="text-muted-foreground">{details.bank_name}</p>
              </>
            ) : (
              <p className="text-muted-foreground">{t('settings.payouts.noAccountYet', 'No payout account connected yet.')}</p>
            )}
            {isOwner && (
              <Button variant="outline" size="sm" onClick={() => setSheetOpen(true)}>
                {details ? t('settings.payouts.edit', 'Edit') : t('settings.payouts.connectAccount', 'Connect payout account')}
              </Button>
            )}
            {!isOwner && <p className="text-xs text-muted-foreground">{t('settings.payouts.ownerOnlyEdit', 'Only the business Owner can edit payout details.')}</p>}
          </SectionCard>
          <AnimatePresence>
            {saved && (
              <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="text-sm text-success">
                {t('settings.payouts.saved', 'Saved.')}
              </motion.p>
            )}
          </AnimatePresence>
        </motion.section>

        {/* Direct user report ("the payout account edit view is still not
            as good as it was at the onboarding page... even better if we
            instead open a modal") — the plain inline form (bare Inputs, no
            icon/description/verification badge/security copy) is replaced
            with the SAME real `PayoutDetailsForm` the onboarding step uses,
            opened in this app's own existing `Sheet` (a bottom sheet on
            mobile, a centered modal on desktop) — one real form, not a
            second, visibly worse copy. */}
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle className="text-base font-semibold text-navy">
                {details ? t('settings.payouts.sheetTitleEdit', 'Edit payout account') : t('settings.payouts.sheetTitleConnect', 'Connect payout account')}
              </SheetTitle>
            </SheetHeader>
            <SheetBody className="px-5 pb-6">
              <PayoutDetailsForm locale={locale} submitLabel={t('settings.payouts.saveLabel', 'Save')} submittingLabel={t('settings.payouts.savingLabel', 'Saving…')} onSuccess={handleSaved} showHeading={false} />
            </SheetBody>
          </SheetContent>
        </Sheet>

        {/* Direct product requirement (2026-09-23): "business should
            clearly see which gifts are still not redeemed so they know
            why they can't request payout." */}
        {!unredeemedLoading && unredeemed?.length > 0 && (
          <motion.section variants={fadeUp} className="space-y-2">
            <h2 className="flex items-center gap-1.5 px-0.5 text-sm font-semibold text-navy">
              <Hourglass className="size-4 text-muted-foreground" /> {t('settings.payouts.notYetRedeemed', 'Not yet redeemed')}
            </h2>
            <p className="px-0.5 text-xs text-muted-foreground">
              {t('settings.payouts.notYetRedeemedDesc', 'The remaining, unspent balance on these Gifts — not yet consumed at your venue, so not payable yet. Any portion already redeemed on a partially-used Gift is already counted in Payable above.')}
            </p>
            <motion.ul variants={staggerContainer} initial="hidden" animate="visible" className="flex flex-col gap-2.5">
              {unredeemed.map((g) => (
                <motion.li key={g.id} variants={fadeUp}>
                  <SectionCard className="flex items-center gap-3.5 !p-3.5">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border/50 bg-muted/50">
                      <Clock className="size-4.5 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-navy">{giftTitle(g.gift, locale)}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {UNREDEEMED_STATUS_LABEL[g.status] ?? g.status}
                        {g.status === 'partially_redeemed' ? ` · ${money(g.balance_cents)} ${t('settings.payouts.remaining', 'remaining')}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-muted-foreground">{money(g.price_paid_cents)}</span>
                  </SectionCard>
                </motion.li>
              ))}
            </motion.ul>
          </motion.section>
        )}

        {/* Recent payouts */}
        <motion.section variants={fadeUp} className="space-y-2">
          <h2 className="flex items-center gap-1.5 px-0.5 text-sm font-semibold text-navy">
            <History className="size-4 text-muted-foreground" /> {t('settings.payouts.recentPayouts', 'Recent payouts')}
          </h2>
          {batchesLoading ? (
            <ListRowsSkeleton />
          ) : !batches?.length ? (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border py-12 text-center"
            >
              <div className="flex size-14 items-center justify-center rounded-full border border-border bg-muted/50 shadow-sm">
                <Banknote className="size-7 text-muted-foreground/60" strokeWidth={1.5} />
              </div>
              <div>
                <p className="text-sm font-semibold text-navy">{t('settings.payouts.noPayoutsYetTitle', 'No payouts yet')}</p>
                <p className="mt-0.5 max-w-xs text-xs text-muted-foreground">{t('settings.payouts.noPayoutsYetDesc', "Once a Gift is redeemed and paid out, it'll show up here.")}</p>
              </div>
            </motion.div>
          ) : (
            <motion.ul variants={staggerContainer} initial="hidden" animate="visible" className="flex flex-col gap-2.5">
              <AnimatePresence>
                {batches.map((b) => (
                  <motion.li key={b.id} layout variants={fadeUp} exit={{ opacity: 0 }}>
                    <SectionCard className="flex items-center gap-3.5 !p-3.5">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border/50 bg-muted/50">
                        <Banknote className="size-4.5 text-muted-foreground" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-navy">{money(b.payable_cents)}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span>{b.paid_at ? formatDate(b.paid_at) : formatDate(b.created_at)}</span>
                          {b.reference && (
                            <>
                              <span className="size-1 shrink-0 rounded-full bg-border" />
                              <CopyableReference value={b.reference} copyTitle={t('settings.payouts.copyReferenceTitle', 'Copy reference')} />
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge variant={BATCH_BADGE[b.status] ?? 'muted'} className="text-[10px] uppercase tracking-wider px-1.5 py-0">
                          {t(`settings.payouts.batchStatus.${b.status}`, b.status)}
                        </Badge>
                        {b.requested_by_partner && b.status === 'pending' && (
                          <button
                            type="button"
                            disabled={cancelRequest.isPending}
                            onClick={() => cancelRequest.mutate(b.id)}
                            data-testid="payout-cancel-request"
                            className="text-[11px] font-semibold text-destructive hover:underline disabled:opacity-60"
                          >
                            {t('settings.payouts.cancelRequest', 'Cancel request')}
                          </button>
                        )}
                      </div>
                    </SectionCard>
                  </motion.li>
                ))}
              </AnimatePresence>
            </motion.ul>
          )}
        </motion.section>
      </motion.div>
    </div>
  );
}
