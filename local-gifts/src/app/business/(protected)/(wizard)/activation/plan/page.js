'use client';

/**
 * activation.plan (spec §3) — Subscriptions & Billing (API_DOCS_LG.md
 * §18). Not part of any formal Phase 4 task yet, but a real, necessary
 * page: without it, a merchant blocked by `subscription_inactive` (every
 * Gifts route's third gate) has no way to actually subscribe from inside
 * the app.
 *
 * Flow: pick a plan -> POST select-plan -> redirect to Mollie's real
 * checkoutUrl -> Mollie redirects back HERE afterward (a real backend bug
 * found and fixed alongside this page — the redirect used to point at a
 * path from the old admin/-hosted LG pages; see
 * services/lg.subscription.service.js's own doc comment) -> this page
 * polls GET /api/business/subscription until access_active flips true,
 * since Mollie's webhook — not the redirect itself — is what actually
 * activates the row.
 *
 * Client doc "LG - Review" point 5 ("Build one universal Payment Status
 * system for all LocalGifts payments") — rebuilt on the shared
 * `<PaymentStatus>` component (`components/payment/PaymentStatus.jsx`),
 * same one used by the Gift checkout flow (`ThankYouScreen.jsx`). Real
 * gaps this closes, found by direct investigation before building:
 *   - A failed/expired/cancelled FIRST subscription payment used to leave
 *     literally no trace anywhere (the webhook does nothing for a non-'paid'
 *     first payment, since no `lg_subscriptions` row exists yet to update)
 *     — this page just silently fell back to the plan-selection form with
 *     zero explanation. `useLatestSubscriptionAttempt()` (backed by the
 *     new `lg_subscription_attempts` table, created before redirect —
 *     see that migration's own doc comment) now gives this a real,
 *     polled status.
 *   - No PROCESSING vs PENDING distinction existed — both showed the same
 *     "waiting for payment" spinner. PROCESSING is the attempt's initial
 *     'open' status (no webhook has answered yet); PENDING is the real
 *     'pending' status Mollie itself reports for slower payment methods.
 *   - No ALREADY_PAID state existed for the real double-submit case this
 *     task also fixed at the source (`startPlanSelection`'s new
 *     `already_active` guard, `lg.subscription.service.js`) — a business
 *     that's already subscribed clicking Subscribe again (e.g. a second
 *     browser tab) now gets a clear ALREADY_PAID screen instead of a
 *     second real Mollie charge.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, Loader2, ArrowRight } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { Button } from '@/components/ui/button';
import { PaymentStatus, PAYMENT_STATUS } from '@/components/payment/PaymentStatus';
import { useSubscriptionQuery, useLatestSubscriptionAttempt, useSelectPlan, useDiscardPaymentAttempt, useSubscriptionOffer } from '@/hooks/useSubscription';
import { OfferTermsSheet, formatOfferEuro } from '@/components/business/SelectedPartnerOffer';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { LG_SUBSCRIPTION_PLAN, LG_SUBSCRIPTION_PLANS } from '@/lib/constants/subscription';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// Client decision (17 Dec 2026): plan prices are excl. VAT; the business pays them + 21% VAT (same rule as the backend).
const grossCents = (net) => net + Math.round((net * 2100) / 10000);

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08 } },
};

export default function ActivationPlanPage() {
  const router = useRouter();
  const { t, locale } = useBusinessLocalization();
  // Poll while we don't yet have an active subscription — covers both the
  // pre-payment state and the "just came back from Mollie, waiting for the
  // webhook" window.
  const { data: subscription, isLoading } = useSubscriptionQuery({ poll: true });
  const { data: attempt } = useLatestSubscriptionAttempt({ poll: true });
  const selectPlan = useSelectPlan();
  const discardAttempt = useDiscardPaymentAttempt();
  // Direct product request — this screen now shows only the €99/year plan,
  // preselected, with the €198 Regular option removed entirely. `selected`
  // is kept (rather than inlining LG_SUBSCRIPTION_PLAN.DAY_ONE everywhere)
  // so the CTA/checkout below stay driven by one single value.
  const [selected] = useState(LG_SUBSCRIPTION_PLAN.DAY_ONE);
  const plan = LG_SUBSCRIPTION_PLANS[selected];
  // Selected Partners, rejoin (17 Dec 2026): a live business whose subscription ended pays Standard, unless Admin assigned it a
  // new offer - then that offer is paid here, with the subscription terms accepted (the backend enforces both).
  const { data: offerData } = useSubscriptionOffer();
  const offer = offerData?.status === 'approved' && offerData?.selected_partner ? offerData : null;
  const eur = (c) => formatOfferEuro(c, locale);
  const fillTerms = (str) => (offer ? str.replaceAll('{N}', String(offer.free_months)).replaceAll('{fee}', eur(offer.annual_fee_cents)).replaceAll('{total}', eur(offer.total_cents)) : str);
  const netCents = offer ? offer.annual_fee_cents : plan.priceCents;
  const vatCents = offer ? offer.vat_cents : grossCents(plan.priceCents) - plan.priceCents;
  const totalCents = offer ? offer.total_cents : grossCents(plan.priceCents);
  const [accepted, setAccepted] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [termsError, setTermsError] = useState(false);
  const [error, setError] = useState(null);
  // Client doc "LG - Review" point 5 — set when `selectPlan` itself
  // returns the new `already_active` guard (a real double-submit, e.g. a
  // second browser tab), distinct from the attempt-table-driven states
  // below (which only ever reflect a PAST attempt, not this immediate
  // response).
  const [alreadyActive, setAlreadyActive] = useState(false);

  // Pre-launch 50-point check #12 fix — real, confirmed gap: this page
  // used to decide "You're subscribed! Go to Gifts" purely from
  // `subscription.access_active`, which flips true the MOMENT Mollie's
  // webhook clears payment (lg.subscription.webhook.service.js:
  // activateSubscription) — well before a still-onboarding business is
  // actually LIVE (that only happens on a separate, manual admin Confirm
  // Go Live). AuthGuard.jsx's own poll WOULD eventually redirect away from
  // here once `onboarding_status` flips to `paid_awaiting_activation`, but
  // that's a genuinely separate, independently-timed query — up to a real
  // few-second window where this page could render an incorrect "you're
  // live, go manage your Gifts" message for a business that isn't live.
  // Closed here directly, at the source, instead of leaving it to a race
  // with AuthGuard's own timing: this page reads the SAME `onboarding_
  // status` AuthGuard reads and redirects to the real, correct
  // `paid_awaiting_activation` screen itself the instant it sees this
  // combination, rather than rendering "subscribed" even for a moment.
  const { data: businessSession } = useBusinessSession();
  const stillOnboarding = businessSession?.onboarding_status && businessSession.onboarding_status !== 'live';
  const shouldRedirectToActivation = !!subscription?.access_active && stillOnboarding;
  const payoutIncomplete =
    businessSession?.onboarding_status === 'approved_awaiting_payment' &&
    !businessSession?.onboarding_readiness?.payout_complete;

  // Review #44 - an approved business is handled entirely on the Launch Partner page (offer AND payment status, under the
  // onboarding header). This page only remains for businesses that are already live (renewals).
  const showLaunchInstead =
    !isLoading && !payoutIncomplete && businessSession?.onboarding_status === 'approved_awaiting_payment';

  useEffect(() => {
    if (payoutIncomplete) {
      router.replace('/business/activation/payout-details');
    } else if (shouldRedirectToActivation || showLaunchInstead) {
      router.replace('/business/onboarding/activate');
    }
  }, [payoutIncomplete, shouldRedirectToActivation, showLaunchInstead, router]);

  // From the moment Subscribe is pressed until the browser has left for Mollie, this page shows only "Redirecting to
  // checkout" - never the freshly created payment as "not finished" (it would flash for a moment before the redirect).
  const [redirecting, setRedirecting] = useState(false);
  useEffect(() => {
    // Coming back from Mollie with the browser's Back button can restore this page frozen mid-redirect.
    const onShow = (e) => { if (e.persisted) setRedirecting(false); };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  async function subscribe() {
    if (offer && !accepted) { setTermsError(true); return; }
    setError(null);
    setAlreadyActive(false);
    setRedirecting(true);
    try {
      const { checkoutUrl } = await selectPlan.mutateAsync(offer ? { planType: selected, termsAccepted: true } : selected);
      window.location.href = checkoutUrl;
    } catch (err) {
      setRedirecting(false);
      if (err.response?.data?.error === 'already_active') {
        setAlreadyActive(true);
        return;
      }
      setError(err.response?.data?.message || t('onboarding.plan.checkoutError', 'Could not start checkout. Please try again.'));
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-muted/10 pb-32 sm:pb-36 w-full max-w-full overflow-x-clip">
        <div className="shrink-0 bg-background shadow-sm">
          <PageHeader title={t('onboarding.plan.pageTitle', 'Choose annual plan')} backHref="/business/gifts" />
        </div>
        <div className="flex-1 p-4 sm:p-6">
          <div className="mx-auto w-full max-w-md">
            <FormSkeleton fields={2} />
          </div>
        </div>
      </div>
    );
  }

  if (shouldRedirectToActivation || showLaunchInstead) {
    // Redirect is in flight (effect above) — render a plain loading state
    // rather than flash "You're subscribed! Go to Gifts" for a business
    // that isn't actually live yet.
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-muted/10 pb-32 sm:pb-36 w-full max-w-full overflow-x-clip">
        <div className="shrink-0 bg-background shadow-sm">
          <PageHeader title={t('onboarding.plan.pageTitle', 'Choose annual plan')} backHref="/business/gifts" />
        </div>
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
        </div>
      </div>
    );
  }

  if (subscription?.access_active) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-muted/10 pb-32 sm:pb-36 w-full max-w-full overflow-x-clip">
        <div className="shrink-0 bg-background shadow-sm">
          <PageHeader title={t('onboarding.plan.pageTitle', 'Choose annual plan')} backHref="/business/gifts" />
        </div>
        {/* motion.dev, direct user request — a real, celebratory arrival for
            this genuine "you're done" moment (payment confirmed), same
            spring-pop language OnboardingLiveScreen.jsx uses for the
            equivalent moment one step later in the flow. Kept as its own
            richer, celebratory layout (not routed through the shared
            PaymentStatus card) deliberately — this exact moment already
            has a well-established, tested design distinct from a plain
            result screen; the STATUS→visual mapping PaymentStatus owns is
            still respected (green/success), just expressed with this
            page's own existing motion treatment. */}
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center"
        >
          <motion.div
            variants={fadeUp}
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 400, damping: 18 }}
            className="flex size-16 items-center justify-center rounded-full bg-success/20 text-success shadow-inner"
          >
            <CheckCircle2 className="size-8" />
          </motion.div>
          <motion.div variants={fadeUp} className="space-y-1.5">
            <h2 className="text-xl font-bold text-navy">{t('onboarding.plan.subscribedTitle', "You're subscribed!")}</h2>
            <p className="mx-auto max-w-xs text-sm text-muted-foreground/80 leading-relaxed">
              {t('onboarding.plan.subscribedBody', 'Your {plan} plan is fully active and ready to go.').replace(
                '{plan}',
                LG_SUBSCRIPTION_PLANS[subscription.plan_type]?.label ?? subscription.plan_type
              )}
            </p>
          </motion.div>
          <motion.div variants={fadeUp}>
            <Button render={<Link href="/business/gifts" />} nativeButton={false} className="mt-4 h-11 w-full max-w-[200px] rounded-xl font-bold shadow-sm transition-all active:scale-95">
              {t('onboarding.plan.goToGifts', 'Go to Gifts')}
            </Button>
          </motion.div>
          <motion.div variants={fadeUp}>
            <Link href="/business/more/billing" className="mt-2 text-sm font-semibold text-primary hover:underline">
              {t('onboarding.plan.manageBilling', 'Manage billing')}
            </Link>
          </motion.div>
        </motion.div>
      </div>
    );
  }

  // Client doc "LG - Review" point 5 — a real double-submit caught at the
  // source (`startPlanSelection`'s new `already_active` guard).
  if (alreadyActive) {
    return (
      <div className="flex h-dvh flex-col bg-muted/10 pb-[90px]">
        <div className="shrink-0 bg-background shadow-sm">
          <PageHeader title={t('onboarding.plan.pageTitle', 'Choose annual plan')} backHref="/business/gifts" />
        </div>
        <PaymentStatus fullHeight={false}
          status={PAYMENT_STATUS.ALREADY_PAID}
          heading={t('onboarding.plan.alreadyActiveTitle', 'Already subscribed')}
          message={t('onboarding.plan.alreadyActiveMessage', 'This business already has an active subscription.')}
          primaryAction={{ label: t('onboarding.plan.backToDashboard', 'Back to dashboard'), href: '/business/gifts' }}
        />
      </div>
    );
  }

  // Client doc "LG - Review" point 5 — a real FAILED/EXPIRED/CANCELLED/
  // PENDING first-payment attempt, from the new lg_subscription_attempts
  // table. Only relevant while there's no active subscription yet (the
  // backend itself only ever populates `attempt` in that window).
  if (redirecting) {
    return (
      <div className="flex h-dvh flex-col bg-muted/10 pb-[90px]">
        <div className="shrink-0 bg-background shadow-sm">
          <PageHeader title={t('onboarding.plan.pageTitle', 'Choose annual plan')} backHref="/business/gifts" />
        </div>
        <PaymentStatus fullHeight={false}
          status={PAYMENT_STATUS.PROCESSING}
          heading={t('onboarding.plan.redirecting', 'Redirecting to checkout…')}
          message={t('lp.card.redirecting', 'Taking you to secure payment…')}
        />
      </div>
    );
  }

  if (attempt) {
    // Review #44 - the payment was started but not finished (the business opened Mollie and came back): Mollie still shows it
    // as open, so say that plainly and offer to continue or start again instead of an endless "Processing payment".
    if (attempt.status === 'open' && attempt.checkout_url) {
      return (
        <div className="flex min-h-0 flex-1 flex-col bg-muted/10 pb-32 sm:pb-36 w-full max-w-full overflow-x-clip">
          <div className="shrink-0 bg-background shadow-sm">
            <PageHeader title={t('onboarding.plan.pageTitle', 'Choose annual plan')} backHref="/business/gifts" />
          </div>
          <PaymentStatus fullHeight={false}
            status={PAYMENT_STATUS.PENDING}
            heading={t('onboarding.plan.unfinishedTitle', 'Your payment is not finished')}
            message={t('onboarding.plan.unfinishedMessage', 'You left the payment page before completing it. Nothing has been charged. Continue where you left off, or start again.')}
            primaryAction={{ label: t('onboarding.plan.unfinishedContinue', 'Continue to payment'), onClick: () => { window.location.href = attempt.checkout_url; } }}
            secondaryAction={{ label: t('onboarding.plan.unfinishedRestart', 'Start again'), onClick: () => discardAttempt.mutate(), loading: discardAttempt.isPending }}
          >
            {error && (
              <p role="alert" className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
            )}
          </PaymentStatus>
        </div>
      );
    }
    if (attempt.status === 'open') {
      return (
        <div className="flex h-dvh flex-col bg-muted/10 pb-[90px]">
          <div className="shrink-0 bg-background shadow-sm">
            <PageHeader title={t('onboarding.plan.pageTitle', 'Choose annual plan')} backHref="/business/gifts" />
          </div>
          <PaymentStatus fullHeight={false}
            status={PAYMENT_STATUS.PROCESSING}
            heading={t('onboarding.plan.processingTitle', 'Processing payment')}
            message={t('onboarding.plan.processingMessage', "This may take a moment. You'll be redirected automatically once it's confirmed.")}
          />
        </div>
      );
    }
    if (attempt.status === 'pending') {
      return (
        <div className="flex h-dvh flex-col bg-muted/10 pb-[90px]">
          <div className="shrink-0 bg-background shadow-sm">
            <PageHeader title={t('onboarding.plan.pageTitle', 'Choose annual plan')} backHref="/business/gifts" />
          </div>
          <PaymentStatus fullHeight={false}
            status={PAYMENT_STATUS.PENDING}
            heading={t('onboarding.plan.pendingTitle', 'Payment pending')}
            message={t('onboarding.plan.pendingMessage', "We're waiting for your bank or payment provider to confirm this payment.")}
          />
        </div>
      );
    }
    if (attempt.status === 'failed' || attempt.status === 'expired' || attempt.status === 'canceled') {
      const copy = {
        failed: { status: PAYMENT_STATUS.FAILED, heading: t('onboarding.plan.failedTitle', 'Payment failed'), message: t('onboarding.plan.failedMessage', "The payment didn't go through — nothing was charged.") },
        expired: { status: PAYMENT_STATUS.EXPIRED, heading: t('onboarding.plan.expiredTitle', 'Payment expired'), message: t('onboarding.plan.expiredMessage', 'This payment link expired before it was completed.') },
        canceled: { status: PAYMENT_STATUS.CANCELLED, heading: t('onboarding.plan.cancelledTitle', 'Payment cancelled'), message: t('onboarding.plan.cancelledMessage', 'You cancelled this payment — nothing was charged.') },
      }[attempt.status];
      return (
        <div className="flex min-h-0 flex-1 flex-col bg-muted/10 pb-32 sm:pb-36 w-full max-w-full overflow-x-clip">
          <div className="shrink-0 bg-background shadow-sm">
            <PageHeader title={t('onboarding.plan.pageTitle', 'Choose annual plan')} backHref="/business/gifts" />
          </div>
          <PaymentStatus fullHeight={false}
            status={copy.status}
            heading={copy.heading}
            message={copy.message}
            primaryAction={{ label: t('onboarding.plan.tryAgain', 'Try again'), onClick: subscribe, disabled: selectPlan.isPending || discardAttempt.isPending }}
            secondaryAction={{ label: t('onboarding.plan.unfinishedRestart', 'Start again'), onClick: () => discardAttempt.mutate(), loading: discardAttempt.isPending }}
          >
            {error && (
              <p role="alert" className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
            )}
          </PaymentStatus>
        </div>
      );
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-muted/10 pb-32 sm:pb-36 w-full max-w-full overflow-x-clip">
      <div className="shrink-0 bg-background shadow-sm">
        <PageHeader title={t('onboarding.plan.pageTitle', 'Choose annual plan')} backHref="/business/gifts" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="flex-1 space-y-6 overflow-y-auto p-4 sm:p-6"
      >
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="mt-2 mb-6 space-y-2 text-center">
            <h2 className="text-xl font-bold text-navy">{t('onboarding.plan.selectTitle', 'Select your plan')}</h2>
            <p className="text-sm text-muted-foreground">
              {t('onboarding.plan.selectBody', 'Unlock full access to Locals Choice features and start reaching more customers.')}
            </p>
          </div>

          {/* Direct product request — only the €99/year plan is shown here
              now, preselected (the €198 Regular option is removed from
              this screen entirely, not just visually de-emphasized). Same
              compact, light card language as the Activate onboarding
              screen's own pricing card (`OnboardingStatusScreen.jsx`'s
              `approved_awaiting_payment` branch), single-card layout
              instead of a 2-up grid. */}
          <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="mx-auto w-full max-w-xs">
            <motion.div
              variants={fadeUp}
              className="relative w-full rounded-2xl border border-primary bg-primary/5 p-5 text-center shadow-sm"
            >
              <div className="absolute right-3 top-3">
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
              </div>
              <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{offer ? t('sp.eyebrow', 'LOCALGIFTS · SELECTED PARTNER') : selected === LG_SUBSCRIPTION_PLAN.DAY_ONE ? t('lp.card.title', 'Launch Partner') : plan.label}</p>
              {offer && (
                <p className="mt-1 text-xs font-semibold text-primary" data-testid="plan-offer">{fillTerms(t('sp.months', '{N} months free.'))}</p>
              )}
              <p className="mt-1 text-3xl font-bold text-navy" data-testid="plan-net">
                {eur(netCents)}
                <span className="text-sm font-medium text-muted-foreground">{t('onboarding.plan.perYear', '/yr')}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground" data-testid="plan-vat">
                {t('w05.payment.vat', 'Excl. VAT')} · {t('sp.row_vat', 'VAT 21%')} {eur(vatCents)} · <span className="font-semibold text-navy" data-testid="plan-total">{t('sp.incl_total', '{total} incl. 21% VAT').replace('{total}', eur(totalCents))}</span>
              </p>
              {!offer && <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground/80">{selected === LG_SUBSCRIPTION_PLAN.DAY_ONE ? t('lp.card.badge', 'Fixed annual rate') : plan.note}</p>}
            </motion.div>
          </motion.div>

          {offer && (
            <div className="mx-auto w-full max-w-xs">
              <div className="flex items-start justify-between gap-2">
                <label className="flex cursor-pointer items-start gap-2.5 text-sm text-neutral-800">
                  <input type="checkbox" checked={accepted} data-testid="sp-terms-check"
                    onChange={(e) => { setAccepted(e.target.checked); if (e.target.checked) setTermsError(false); }}
                    className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" aria-invalid={termsError || undefined} />
                  <span>{t('sp.terms', 'I agree to the subscription terms.')}</span>
                </label>
                <button type="button" onClick={() => setShowTerms(true)} aria-haspopup="dialog" className="shrink-0 text-sm font-semibold text-primary underline underline-offset-2" data-testid="sp-terms-toggle">
                  {t('sp.terms_read', 'Read')}
                </button>
              </div>
              {termsError && <p role="alert" className="mt-1 text-[13px] text-destructive" data-testid="sp-terms-error">{t('sp.terms_needed', 'Please accept the subscription terms to continue.')}</p>}
              <OfferTermsSheet open={showTerms} onOpenChange={setShowTerms} fill={fillTerms}
                onAccept={() => { setAccepted(true); setTermsError(false); setShowTerms(false); }} />
            </div>
          )}

          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                role="alert"
                className="rounded-xl border border-destructive/20 bg-destructive/10 p-4 text-sm font-medium text-destructive shadow-inner"
              >
                {error}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>

      <div className="fixed inset-x-0 bottom-0 z-20 flex justify-center border-t border-border/50 bg-background/80 px-4 py-4 pb-[max(16px,env(safe-area-inset-bottom))] backdrop-blur-md">
        <div className="w-full max-w-md">
          <Button
            onClick={subscribe}
            disabled={selectPlan.isPending}
            className="h-12 w-full rounded-xl font-bold shadow-sm transition-all hover:shadow-md active:scale-[0.98]"
          >
            {selectPlan.isPending ? t('onboarding.plan.redirecting', 'Redirecting to checkout…') : (
              <span className="flex items-center gap-2">
                {t('onboarding.plan.subscribePrefix', 'Subscribe,')} {eur(totalCents)}{t('onboarding.plan.perYear', '/yr')}
                <ArrowRight className="size-4" />
              </span>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
