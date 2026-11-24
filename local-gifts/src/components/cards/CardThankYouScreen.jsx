'use client';

/**
 * Review-doc item 6 ("LG Card") — mirrors checkout/ThankYouScreen.jsx's
 * structure (same shared `<PaymentStatus>` component — "one universal
 * Payment Status system for all LocalGifts payments"), simplified since a
 * card purchase has no gift template to show, just its own value/recipient.
 */
import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { PaymentStatus, PAYMENT_STATUS } from '@/components/payment/PaymentStatus';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCardCheckoutStatusQuery } from '@/hooks/useLgCard';
import { formatEuro } from '@/lib/formatCustomer';

const POLL_INTERVAL_MS = 2000;
const TERMINAL_STATUSES = new Set(['paid', 'failed', 'canceled', 'expired', 'refunded']);

export function CardThankYouScreen() {
  return (
    <Suspense fallback={<ThankYouSkeleton />}>
      <CardThankYouScreenInner />
    </Suspense>
  );
}

function ThankYouSkeleton() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-4 p-6 text-center">
      <Skeleton className="size-16 rounded-full" />
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-4 w-56" />
    </div>
  );
}

function CardThankYouScreenInner() {
  const searchParams = useSearchParams();
  const paymentId = searchParams.get('payment_id');
  const { t } = useLocalization();

  const { data: status } = useCardCheckoutStatusQuery(paymentId, {
    refetchInterval: (query) => (TERMINAL_STATUSES.has(query.state.data?.status) ? false : POLL_INTERVAL_MS),
  });

  if (!paymentId) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm font-medium">{t('checkout.thankyou.invalid_link', 'Invalid confirmation link')}</p>
        <Link href="/discover" className="text-sm text-primary underline">{t('checkout.thankyou.back_to_discover', 'Back to Discover')}</Link>
      </div>
    );
  }

  const backToDiscover = { label: t('checkout.thankyou.back_to_discover', 'Back to Discover'), href: '/discover' };

  if (!status) {
    return (
      <PaymentStatus
        status={PAYMENT_STATUS.PROCESSING}
        heading={t('checkout.thankyou.processing_title', 'Processing payment')}
        message={t('checkout.thankyou.processing_message', "This may take a moment. You'll be redirected automatically once it's confirmed.")}
      />
    );
  }

  if (status.status === 'pending') {
    return (
      <PaymentStatus
        status={PAYMENT_STATUS.PENDING}
        heading={t('checkout.thankyou.pending_title', 'Payment pending')}
        message={t('checkout.thankyou.pending_message', "We're waiting for your bank or payment provider to confirm this payment.")}
        secondaryAction={backToDiscover}
      />
    );
  }

  if (['failed', 'expired', 'canceled'].includes(status.status)) {
    const variant = status.status === 'failed' ? PAYMENT_STATUS.FAILED : status.status === 'expired' ? PAYMENT_STATUS.EXPIRED : PAYMENT_STATUS.CANCELLED;
    return (
      <PaymentStatus
        status={variant}
        heading={t('checkout.thankyou.payment_incomplete', "Payment wasn't completed")}
        message={t('cards.thankyou.try_again_message', 'Nothing was charged — you can try buying a card again.')}
        primaryAction={{ label: t('cards.thankyou.try_again', 'Try again'), href: '/cards' }}
        secondaryAction={backToDiscover}
      />
    );
  }

  const revealHref = status.secure_token ? `/cards/reveal/${status.secure_token}` : null;
  const heading = status.is_gift ? t('cards.thankyou.sent_title', 'Card sent') : t('cards.thankyou.ready_title', 'Your card is ready');
  const subheading = status.is_gift
    ? `${t('checkout.thankyou.sent_to', 'Sent to')} ${status.recipient_name}`
    : t('cards.thankyou.available_now', "It's available now in My Gifts.");

  return (
    <PaymentStatus
      status={PAYMENT_STATUS.SUCCESS}
      heading={heading}
      message={subheading}
      primaryAction={revealHref ? { label: t('cards.thankyou.view_card', 'View my card'), href: revealHref } : undefined}
      secondaryAction={backToDiscover}
      reference={status.reference ? { label: t('checkout.thankyou.reference', 'Reference'), value: status.reference } : undefined}
    >
      <div className="mt-6 w-full rounded-2xl border bg-card p-4 text-left shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">{t('cards.thankyou.card_label', 'LocalGifts Card')}</p>
        <p className="mt-1 text-2xl font-bold text-navy">{formatEuro(status.value_cents)}</p>
      </div>
    </PaymentStatus>
  );
}
