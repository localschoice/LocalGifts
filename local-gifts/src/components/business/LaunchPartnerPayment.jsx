'use client';

/**
 * Review #44 - everything about paying for the Launch Partner offer lives on the Launch Partner page, under the onboarding
 * header: the offer itself, and - once a payment has been started - its status when Mollie sends the business back
 * (processing, not finished, cancelled, failed, expired). The older plan page is no longer a destination for an onboarding
 * business: it forwards here.
 */
import { useEffect, useState } from 'react';
import { PaymentStatus, PAYMENT_STATUS } from '@/components/payment/PaymentStatus';
import { useLatestSubscriptionAttempt, useSelectPlan, useDiscardPaymentAttempt, useSubscriptionOffer } from '@/hooks/useSubscription';
import { LG_SUBSCRIPTION_PLAN } from '@/lib/constants/subscription';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { LaunchPartnerOffer } from './LaunchPartnerOffer';
import { StorePreviewCta } from './StorePreviewCta';
import { SelectedPartnerOffer } from './SelectedPartnerOffer';

export function LaunchPartnerPayment({ priceCents, isLaunch, payoutComplete, gift }) {
  const { t } = useBusinessLocalization();
  const { data: attempt, isLoading, isError, refetch, isFetching } = useLatestSubscriptionAttempt({ poll: true });
  const { data: offer } = useSubscriptionOffer({ poll: true });
  // Selected Partners: an assigned offer needs the terms accepted again, so a retry goes back to the offer page.
  const selected = !!offer?.selected_partner;
  const selectPlan = useSelectPlan();
  const discardAttempt = useDiscardPaymentAttempt();
  const [error, setError] = useState(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    // The browser's Back button can restore this page frozen mid-redirect.
    const onShow = (e) => { if (e.persisted) setLeaving(false); };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  async function tryAgain() {
    if (selected) { discardAttempt.mutate(); return; }
    setError(null);
    setLeaving(true);
    try {
      const { checkoutUrl } = await selectPlan.mutateAsync(LG_SUBSCRIPTION_PLAN.DAY_ONE);
      window.location.href = checkoutUrl;
    } catch (err) {
      setLeaving(false);
      setError(err.response?.data?.message || t('onboarding.plan.checkoutError', 'Could not start checkout. Please try again.'));
    }
  }

  // A3: the preview stays reachable in every payment state, not only next to the offer.
  const preview = <StorePreviewCta className="mt-4" />;

  if (isLoading) return <div className="mx-auto h-64 w-full max-w-md animate-pulse rounded-3xl bg-muted/40" aria-hidden="true" />;

  if (leaving) {
    return (
      <PaymentStatus fullHeight={false} status={PAYMENT_STATUS.PROCESSING}
        heading={t('onboarding.plan.redirecting', 'Redirecting to checkout…')}
        message={t('lp.card.redirecting', 'Taking you to secure payment…')} />
    );
  }

  // W05: an unknown state is reconciled before another charge can start, so no route to the checkout exists from here. The refetch is
  // what reconciles: the server asks Mollie for an open/pending attempt (lg.subscription.service.js).
  const checkStatus = { label: t('w05.payment.check_status', 'Check payment status'), onClick: () => refetch(), loading: isFetching };
  if (isError) {
    return (
      <PaymentStatus fullHeight={false} status={PAYMENT_STATUS.PENDING}
        heading={t('onboarding.plan.pendingTitle', 'Payment pending')}
        message={t('w05.payment.unknown', 'We cannot confirm your payment status yet. Check the status before paying again.')}
        primaryAction={checkStatus}>{preview}</PaymentStatus>
    );
  }
  // Mollie says paid but the webhook has not moved the business on yet. Never the offer here: it could start a second charge.
  if (attempt?.status === 'paid') {
    return (
      <PaymentStatus fullHeight={false} status={PAYMENT_STATUS.PROCESSING}
        heading={t('onboarding.plan.processingTitle', 'Processing payment')}
        message={t('w05.payment.processing', 'Your payment is being checked. We will update your status once it is confirmed.')}>{preview}</PaymentStatus>
    );
  }

  // Selected Partners: a payment made for an older version of the offer is held for Admin, never activated.
  if (attempt?.status === 'held') {
    return (
      <PaymentStatus fullHeight={false} status={PAYMENT_STATUS.PENDING}
        heading={t('sp.held_title', 'We are checking your payment')}
        message={t('sp.held_body', 'Your payment was made for an earlier version of your offer. LocalGifts will contact you about it. Nothing else is charged.')}>{preview}</PaymentStatus>
    );
  }

  const errorNote = error && <p role="alert" className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>;
  const startAgain = { label: t('onboarding.plan.unfinishedRestart', 'Start again'), onClick: () => discardAttempt.mutate(), loading: discardAttempt.isPending };

  if (attempt?.status === 'open' && attempt.checkout_url) {
    return (
      <PaymentStatus fullHeight={false} status={PAYMENT_STATUS.PENDING}
        heading={t('onboarding.plan.unfinishedTitle', 'Your payment is not finished')}
        message={t('onboarding.plan.unfinishedMessage', 'You left the payment page before completing it. Nothing has been charged. Continue where you left off, or start again.')}
        primaryAction={{ label: t('onboarding.plan.unfinishedContinue', 'Continue to payment'), onClick: () => { window.location.href = attempt.checkout_url; } }}
        secondaryAction={startAgain}>
        {errorNote}{preview}
      </PaymentStatus>
    );
  }
  if (attempt?.status === 'open') {
    return (
      <PaymentStatus fullHeight={false} status={PAYMENT_STATUS.PROCESSING}
        heading={t('onboarding.plan.processingTitle', 'Processing payment')}
        message={t('w05.payment.processing', 'Your payment is being checked. We will update your status once it is confirmed.')}>{preview}</PaymentStatus>
    );
  }
  if (attempt?.status === 'pending') {
    return (
      <PaymentStatus fullHeight={false} status={PAYMENT_STATUS.PENDING}
        heading={t('onboarding.plan.pendingTitle', 'Payment pending')}
        message={t('w05.payment.unknown', 'We cannot confirm your payment status yet. Check the status before paying again.')}
        primaryAction={checkStatus}>{preview}</PaymentStatus>
    );
  }
  if (attempt && ['failed', 'expired', 'canceled'].includes(attempt.status)) {
    const copy = {
      failed: { status: PAYMENT_STATUS.FAILED, heading: t('onboarding.plan.failedTitle', 'Payment failed'), message: t('w05.payment.failed', 'Your payment failed. Your page is not live yet. Please try again.') },
      expired: { status: PAYMENT_STATUS.EXPIRED, heading: t('onboarding.plan.expiredTitle', 'Payment expired'), message: t('onboarding.plan.expiredMessage', 'This payment link expired before it was completed.') },
      canceled: { status: PAYMENT_STATUS.CANCELLED, heading: t('onboarding.plan.cancelledTitle', 'Payment cancelled'), message: t('w05.payment.cancelled', 'You cancelled the payment. You can start it again.') },
    }[attempt.status];
    return (
      <PaymentStatus fullHeight={false} status={copy.status} heading={copy.heading} message={copy.message}
        primaryAction={{ label: t('w05.payment.retry', 'Return to payment'), onClick: tryAgain, disabled: discardAttempt.isPending }}
        secondaryAction={startAgain}>
        {errorNote}{preview}
      </PaymentStatus>
    );
  }

  if (selected) return <SelectedPartnerOffer offer={offer} payoutComplete={payoutComplete} onLeaving={setLeaving} gift={gift} />;
  return <LaunchPartnerOffer priceCents={priceCents} isLaunch={isLaunch} payoutComplete={payoutComplete} onLeaving={setLeaving} gift={gift} />;
}
