'use client';

/**
 * checkout.success.sent / .scheduled / .self (spec §3, screens 009/010/011)
 * + state.payment_failed (045) — TASK 25 Part D, built per this task's own
 * "A real routing mismatch" resolution: Mollie's real redirect only ever
 * carries `payment_id` (never a giftId), so this is ONE real,
 * payment_id-keyed page (customerRoutes.js's 009/010/011 entries all point
 * here) that decides which of the 7 real payment states (client doc "LG -
 * Review" point 5) to render — or which of the 3 SUCCESS copy variants —
 * from what `GET /api/lg/checkout/:payment_id/status` reports live, never
 * from the URL.
 *
 * Client doc "LG - Review" point 5 ("Build one universal Payment Status
 * system for all LocalGifts payments") — rebuilt on top of the shared
 * `<PaymentStatus>` component (`components/payment/PaymentStatus.jsx`).
 * Real gaps this closes, found by direct investigation before building:
 *   - FAILED/EXPIRED/CANCELLED used to be COLLAPSED into one generic
 *     "Payment wasn't completed" view (the old `TERMINAL_STATUSES` set) —
 *     now three real, visually distinct states, each with the correct
 *     next action ("Try again" for FAILED, "Start new payment" for
 *     EXPIRED, per the brief's own worked examples).
 *   - No PROCESSING vs PENDING distinction existed — both showed the same
 *     spinner. PROCESSING is now specifically "we haven't heard back from
 *     our own backend at all yet" (first poll in flight); PENDING is "the
 *     payment provider has told us this is genuinely still pending" (a
 *     real, meaningful distinction given `payments.status` only reports
 *     'pending' once Mollie has actually said so).
 *   - No ALREADY_PAID state existed — re-opening an intent that was
 *     already fully paid silently rendered the same SUCCESS celebration as
 *     a first-time purchase. `PaymentScreen.jsx`'s `handlePay()` now tags
 *     this case with `?already=1`, so this page can render the distinct
 *     ALREADY_PAID state (same destination — the purchased Gift — without
 *     the "successful!" framing that's misleading for a duplicate visit).
 *
 * "Never show success before the backend has actually recorded it" (§8/§16)
 * — polls until status resolves, no optimistic render on arrival. Payment
 * Failed's retry sends the customer to the Payment screen for this gift,
 * which resumes the SAME (now-reopened, per TASK 18's own webhook
 * behavior) CheckoutIntent from sessionStorage — never restarts
 * Personalise, per §8 "retry may reuse the valid CheckoutIntent".
 */
import { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import Image from 'next/image';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useCalendarContextStore } from '@/stores/calendarContextStore';
import { CalendarCheck, Check, CheckCircle2, ChevronRight, Clock, Gift as GiftIcon, Link2, Loader2, Mail, MessageSquare, Receipt, Send } from 'lucide-react';
import { FlowHeader } from '@/components/customer/FlowHeader';
import { StatusScreen } from '@/components/customer/StatusScreen';
import { GiftShareLink } from '@/components/shared/GiftShareLink';
import { ReceiptCodeCard } from '@/components/shared/ReceiptCodeCard';
import { RevealShareLinkCard } from '@/components/shared/RevealShareLinkCard';
import { InviteSharePanel } from '@/components/invite/InviteSharePanel';
import { lgCustomerApi } from '@/services/customerApi';
import { formatDateTime } from '@/lib/formatCustomer';
import { CheckoutGiftSummary, CheckoutGiftSummarySkeleton } from './CheckoutGiftSummary';
import { giftTitle as localizedGiftTitle } from '@/lib/giftTitle';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';

const POLL_INTERVAL_MS = 2000;
const TERMINAL_STATUSES = new Set(['paid', 'failed', 'canceled', 'expired', 'refunded']);

export function ThankYouScreen() {
  return (
    <Suspense fallback={<ThankYouSkeleton />}>
      <ThankYouScreenInner />
    </Suspense>
  );
}

function ThankYouSkeleton() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-4 p-6 text-center">
      <Skeleton className="size-16 rounded-full" />
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-4 w-56" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  );
}

function ThankYouScreenInner() {
  const searchParams = useSearchParams();
  const paymentId = searchParams.get('payment_id');
  // Set by PaymentScreen.jsx's handlePay() when the backend reports
  // `already_paid: true` — this specific page load is a re-opened, already-
  // complete payment, not a fresh success (see this file's own header
  // comment).
  const alreadyPaid = searchParams.get('already') === '1';
  const router = useRouter();
  const { t, locale } = useLocalization();

  const { data: status, refetch } = useQuery({
    queryKey: ['checkout-status', paymentId],
    queryFn: () => lgCustomerApi.checkoutStatus(paymentId).then((res) => res.data),
    enabled: !!paymentId,
    refetchInterval: (query) => (TERMINAL_STATUSES.has(query.state.data?.status) ? false : POLL_INTERVAL_MS),
  });

  // `isLoading` (not `isFetching`) — direct user report: the gift card was
  // visibly "inserted" a beat after the rest of the result screen already
  // rendered, since this query is keyed off `status.gift_id` and can only
  // start once the status poll above has already resolved once. Every
  // render site below now shows `CheckoutGiftSummarySkeleton` for this
  // window instead of nothing, so the card's final layout is already in
  // place and just fills in — no visible pop-in/reflow.
  const { data: gift, isLoading: giftLoading } = useQuery({
    queryKey: ['checkout-gift', status?.gift_id],
    queryFn: () => lgCustomerApi.giftDetail(status.gift_id).then((res) => res.data),
    enabled: !!status?.gift_id,
  });

  // The gift is paid: the Gift Calendar occasion it was chosen for (if any) is now linked to it, so forget it and never tag the next purchase.
  const paid = status?.status === 'paid';
  useEffect(() => {
    if (paid) useCalendarContextStore.getState().clear();
  }, [paid]);

  if (!paymentId) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm font-medium">{t('checkout.thankyou.invalid_link', 'Invalid confirmation link')}</p>
        <Link href="/discover" className="text-sm text-primary underline">{t('checkout.thankyou.back_to_discover', 'Back to Discover')}</Link>
      </div>
    );
  }

  const backToDiscover = { label: t('checkout.thankyou.back_to_discover', 'Back to Discover'), href: '/discover', variant: 'link' };

  // PROCESSING — our own backend hasn't answered even once yet (this is
  // NOT the same as PENDING below, which means Mollie itself has actually
  // reported "still pending"). The exception screens (#52 mock pages 40/41)
  // all use the shared StatusScreen.
  if (!status) {
    return (
      <StatusScreen
        logoHref="/home"
        testId="payment-status-processing"
        icon={SpinningLoader}
        title={t('checkout.thankyou.processing_title', 'Processing payment')}
        message={t('checkout.thankyou.processing_message', "This may take a moment. You'll be redirected automatically once it's confirmed.")}
      />
    );
  }

  if (status.status === 'pending') {
    return (
      <StatusScreen
        logoHref="/home"
        testId="payment-status-pending"
        onBack={() => router.push('/discover')}
        title={t('checkout.thankyou.checking_title', 'We are checking your payment.')}
        message={t('checkout.thankyou.checking_message', 'Your payment is not confirmed yet. Your gift appears as soon as it succeeds.')}
        note={t('checkout.thankyou.checking_note', 'Do not pay again while the status is unknown.')}
        actions={[
          { label: t('checkout.thankyou.check_status_action', 'Check the status'), onClick: () => refetch(), testId: 'payment-check-status' },
          backToDiscover,
        ]}
      />
    );
  }

  if (status.status === 'failed') {
    return <TerminalView status={status} t={t} variant="failed" router={router} />;
  }
  if (status.status === 'expired') {
    return <TerminalView status={status} t={t} variant="expired" router={router} />;
  }
  if (status.status === 'canceled') {
    return <TerminalView status={status} t={t} variant="canceled" router={router} />;
  }
  // 'refunded' — a genuine edge case (money already returned after an
  // earlier success), not one of the required states on its own. Shown
  // with the cancelled treatment (nothing currently owed/active) rather
  // than inventing another visual state for something this rare.
  if (status.status === 'refunded') {
    return <TerminalView status={status} t={t} variant="canceled" router={router} />;
  }

  return <PaidView status={status} gift={gift} giftLoading={giftLoading} t={t} alreadyPaid={alreadyPaid} />;
}

// The shared StatusScreen draws its icon as a component; this one spins (payment still being looked up).
function SpinningLoader({ className = '', ...rest }) {
  return <Loader2 {...rest} className={`${className} animate-spin`} />;
}

function TerminalView({ status, t, variant, router }) {
  const retryHref = status.gift_id ? `/checkout/${status.gift_id}/payment` : '/discover';
  const copy = {
    failed: {
      title: t('checkout.thankyou.failed_title', 'The payment did not go through.'),
      message: t('checkout.thankyou.failed_message', 'Your gift has not been bought yet. Your choices and preview are saved.'),
      note: t('checkout.thankyou.failed_note', 'You go back to the secure payment step.'),
      primaryLabel: t('checkout.thankyou.retry', 'Try again'),
    },
    expired: {
      title: t('checkout.thankyou.expired_title', 'Payment expired'),
      message: t('checkout.thankyou.expired_message', 'This payment link expired before it was completed. Your Gift details are still saved.'),
      note: t('checkout.thankyou.expired_note', 'You go back to the secure payment step to pay again.'),
      primaryLabel: t('checkout.thankyou.start_new_payment', 'Start new payment'),
    },
    canceled: {
      title: t('checkout.thankyou.cancelled_title', 'Payment cancelled'),
      message: t('checkout.thankyou.cancelled_message', "You cancelled this payment — nothing was charged. Your Gift details are still saved."),
      note: t('checkout.thankyou.expired_note', 'You go back to the secure payment step to pay again.'),
      primaryLabel: t('checkout.thankyou.start_new_payment', 'Start new payment'),
    },
  }[variant];

  return (
    <StatusScreen
        logoHref="/home"
      testId={`payment-status-${variant}`}
      onBack={() => router.push(retryHref)}
      title={copy.title}
      message={copy.message}
      note={copy.note}
      actions={[
        { label: copy.primaryLabel, href: retryHref, testId: 'payment-retry' },
        { label: t('checkout.thankyou.back_to_discover', 'Back to Discover'), href: '/discover', variant: 'link' },
      ]}
    />
  );
}

function PaidView({ status, gift, giftLoading, t, alreadyPaid }) {
  const { locale } = useLocalization();
  const isGift = status.is_gift;
  const isScheduled = isGift && status.delivery_mode === 'scheduled';
  // "Share yourself": the buyer gets the Gift link (status.secure_token) to share, not a button that opens the recipient's view.
  const isShare = isGift && status.delivery_mode === 'share';
  const revealHref = status.secure_token && !isShare ? `/gifts/reveal/${status.secure_token}` : null;
  // Gift security (7 Dec 2026): a shared Gift's Receipt code, shown next to the link, never inside the share message
  const hasReceiptCode = isShare && status.receipt_code?.state === 'active' && !!status.receipt_code.code;

  // Client doc "LG - Review" point 5 — ALREADY_PAID keeps the SAME
  // destination as a fresh success (the purchased Gift) but drops the
  // "successful!"/scheduled-specific celebration copy, which is actively
  // misleading on a re-opened, already-complete payment.
  const heading = alreadyPaid
    ? t('checkout.thankyou.already_paid_title', 'Already paid')
    : isShare ? t('checkout.thankyou.share_title_done', 'Your gift is ready')
    : isScheduled ? t('checkout.thankyou.scheduled_title', 'Gift scheduled')
    : isGift ? t('checkout.thankyou.v2.on_its_way', 'Your gift is on its way!')
    : t('checkout.thankyou.ready_title', 'Your Gift is ready');
  const subheading = alreadyPaid
    ? t('checkout.thankyou.already_paid_message', "This purchase has already been completed — here's your Gift.")
    : isShare && hasReceiptCode ? t('rc.share_sub', 'Send the link below to {name}, and the receipt code in a separate message.').replace('{name}', status.recipient_name || t('checkout.thankyou.the_recipient', 'the recipient'))
    : isShare ? t('checkout.thankyou.share_sub', 'Send the link below to {name}. Anyone with the link can open it, so share it only with them.').replace('{name}', status.recipient_name || t('checkout.thankyou.the_recipient', 'the recipient'))
    : isScheduled ? t('checkout.thankyou.scheduled_sub', 'Your gift is scheduled for {date}.').replace('{date}', status.scheduled_at ? formatDateTime(status.scheduled_at) : '')
    : isGift ? t('checkout.thankyou.now_sub', 'Your gift is being sent to {email}.').replace('{email}', status.recipient_email ?? t('checkout.thankyou.the_recipient', 'the recipient'))
    : t('checkout.thankyou.available_now', "It's available now in My Gifts.");
  const viewLabel = isScheduled ? t('checkout.thankyou.view_scheduled', 'View scheduled Gift') : isGift ? t('checkout.thankyou.view_sent', 'View sent Gift') : t('checkout.thankyou.view_my_gift', 'View my Gift');
  // The real delivery status from the server (never claims it was sent before the email provider accepted it).
  const DS_FALLBACK = { ready_to_share: 'Ready to share', scheduled: 'Scheduled', sending: 'Sending…', accepted_by_email_provider: 'Accepted by email provider', delivery_failed: 'Delivery failed', cancelled: 'Cancelled', gift_opened: 'Gift opened', sent: 'Sent' };
  const statusChip = isGift && status.delivery_status && DS_FALLBACK[status.delivery_status]
    ? t(`delivery.status.${status.delivery_status}`, DS_FALLBACK[status.delivery_status])
    : isShare ? t('checkout.thankyou.status_ready_to_share', 'Ready to share') : isScheduled ? t('checkout.thankyou.status_scheduled', 'Scheduled') : isGift ? t('checkout.thankyou.status_sent', 'Sent') : t('checkout.thankyou.status_active', 'Active');

  // UXUI pack visual pass (Checkout mock, step 4 "Confirmation"): the closed
  // gift illustration, a big navy heading, the purchased-gift card, a short
  // list of what happened (sent to / when / reference) and two stacked
  // buttons. Only the PAID states render this; every other payment state
  // (pending/failed/expired/cancelled/processing) still uses the shared
  // `<PaymentStatus>` card, which the card-purchase and business-subscription
  // flows also depend on. Not shown (not in the status payload): the
  // message/video lines of the mock — the status endpoint doesn't return them.
  const sendDate = isScheduled && status.scheduled_at ? formatDateTime(status.scheduled_at) : t('checkout.thankyou.right_after_payment', 'Right after payment');

  const cardLabel = status.card_style === 'wrapped' ? t('checkout.card.wrapped', 'Wrapped Giftcard') : t('checkout.card.classic', 'Classic Giftcard');
  const giftTitle = gift ? localizedGiftTitle(gift, locale) || null : null; // was always English first, also on the NL page
  const myGiftsHref = isGift ? '/given' : '/my-gifts';
  const secondary = 'flex h-14 w-full items-center justify-center rounded-2xl bg-muted text-base font-bold text-navy transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

  const recipientLabel = isGift && status.recipient_name ? status.recipient_name : null;
  const primaryBtn = 'flex h-14 w-full items-center justify-between rounded-2xl bg-primary px-5 text-base font-bold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col" data-testid="thankyou-paid">
      <FlowHeader logoHref="/home" />
      <div className="px-4 pb-12 pt-1 sm:px-6">
        {/* 26 Oct review (item 5): the confirmed page follows the mock - success pill, big heading, the ribbon card, who it is for, one main action, the heads-up block and a "make someone else happy" banner. */}
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-semibold text-primary" data-testid="thankyou-pill">
            <span className="flex size-5 items-center justify-center rounded-full bg-primary"><Check className="size-3 text-primary-foreground" strokeWidth={3.5} aria-hidden="true" /></span>
            {t('checkout.thankyou.v2.pill', 'Payment successful')}
          </span>
          <h1 className="mt-4 text-[30px] font-extrabold leading-[1.1] tracking-tight text-navy sm:text-[34px]" data-testid="thankyou-heading">{heading}</h1>
          <p className="mx-auto mt-2 max-w-sm break-words text-base leading-snug text-muted-foreground" aria-live="polite">{subheading}</p>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          className="relative mx-auto mt-4 aspect-[556/306] w-full overflow-hidden rounded-3xl bg-muted"
        >
          <Image src="/generated/thankyou-card.jpg" alt="" fill sizes="(min-width: 640px) 560px, 100vw" className="object-cover" priority />
        </motion.div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            {recipientLabel ? (
              <p className="flex items-center gap-1.5 text-[22px] font-extrabold leading-tight text-navy" data-testid="thankyou-for">
                <span className="truncate">{t('checkout.thankyou.for', 'For')} {recipientLabel}</span>
              </p>
            ) : (
              giftTitle && <p className="truncate text-[22px] font-extrabold leading-tight text-navy" data-testid="thankyou-gift-title">{giftTitle}</p>
            )}
            {recipientLabel && giftTitle && <p className="mt-0.5 truncate text-sm text-muted-foreground" data-testid="thankyou-gift-title">{giftTitle}{status.card_style === 'wrapped' ? ` · ${cardLabel}` : ''}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2 rounded-xl bg-muted/70 px-3 py-2">
            <GiftIcon className="size-6 text-primary" aria-hidden="true" />
            <div className="leading-tight">
              <p className="text-[12px] font-bold text-navy">LocalGifts</p>
              <p className="text-[10px] text-muted-foreground">{t('checkout.thankyou.v2.tag_sub', 'Give local, more meaning.')}</p>
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {/* "Share yourself": share + copy first, the link is the whole point of this confirmation. */}
          {isShare && <ReceiptCodeCard receipt={status.receipt_code} showGivenHint />}
          {isShare && <ShareActions token={status.secure_token} recipientName={status.recipient_name} t={t} secondaryClass={secondary} />}
          {isShare && <GiftShareLink token={status.secure_token} recipientName={status.recipient_name} />}
          {/* 23 Nov 2026: Self Receive with a Gift Reveal - the Reveal-only link to show or share (never the Gift link itself). */}
          {/* 30 Nov 2026 (brief 02): Receive Yourself + Gift Reveal - the Reveal was emailed to the person named on Step 3 */}
          {!isGift && status.reveal_share_token && status.reveal_share_recipient_name && (
            <p className="rounded-2xl bg-accent/60 px-4 py-3 text-sm font-semibold text-navy" data-testid="thankyou-reveal-sent">
              {t('srv.thanks_sent', 'We emailed the Gift Reveal to {name}. The Gift itself stays with you.').replace('{name}', status.reveal_share_recipient_name)}
            </p>
          )}
          {/* Self Receive checkout V3 (3 Dec 2026): the buyer's Invitation, shared through the existing invitation sharing (WhatsApp / copy
              link; managed in My invitations). Guests see the invitation and a code-free Gift, never the QR code, code or balance. */}
          {!isGift && status.invitation_token && (
            <section className="rounded-2xl border border-primary/20 bg-accent/40 p-4" data-testid="thankyou-invite-share">
              <h2 className="text-[15px] font-extrabold text-navy">{t('srv3.share_title', 'Share your invitation')}</h2>
              <p className="mb-3 mt-1 text-[13px] leading-snug text-navy/75">{t('srv3.share_body', 'Your guests see the invitation and the Gift, never its QR code, code or balance. The Gift stays yours.')}</p>
              <InviteSharePanel invite={{ token: status.invitation_token, title: status.invitation_title || t('gi.pay.untitled', 'Your invitation') }} t={t} compact />
              <Link href="/invites" className="mt-2 flex min-h-11 items-center justify-center text-sm font-semibold text-primary hover:underline" data-testid="thankyou-invite-manage">{t('srv3.manage', 'Manage in My invitations')}</Link>
            </section>
          )}
          {!isGift && status.reveal_share_token && !status.invitation_token && <RevealShareLinkCard token={status.reveal_share_token} />}

          <Link href="/give" className={primaryBtn} data-testid="thankyou-give-another">
            <span className="w-5" aria-hidden="true" />
            <span className="flex items-center gap-2.5"><Send className="size-5" aria-hidden="true" />{t('checkout.thankyou.give_another', 'Give another gift')}</span>
            <ChevronRight className="size-5" aria-hidden="true" />
          </Link>
          {revealHref && (
            <Link
              href={revealHref}
              className="flex h-12 w-full items-center justify-center rounded-2xl border border-primary text-base font-bold text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              {viewLabel}
            </Link>
          )}
        </div>

        {isGift && !isShare && <div className="mt-4"><ShareHeadsUp recipientName={status.recipient_name} scheduledAt={isScheduled ? status.scheduled_at : null} t={t} /></div>}

        <Link href="/give" data-testid="thankyou-more" className="mt-4 flex items-center gap-3 overflow-hidden rounded-2xl bg-gradient-to-r from-primary/10 to-primary/5 pr-4 transition-colors hover:from-primary/15">
          {/* eslint-disable-next-line @next/next/no-img-element -- tiny local crop */}
          <img src="/generated/thankyou-more.jpg" alt="" width={92} height={66} className="h-[66px] w-[92px] shrink-0 object-cover mix-blend-multiply" />
          <span className="min-w-0 flex-1 py-3">
            <span className="block text-[15px] font-extrabold leading-tight text-navy">{t('checkout.thankyou.v2.more_title', 'Make someone else happy')}</span>
            <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{t('checkout.thankyou.v2.more_body', 'Discover more local gifts for every occasion.')}</span>
          </span>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary"><ChevronRight className="size-5" aria-hidden="true" /></span>
        </Link>

        {/* The facts of this purchase (sent to / when / status / reference) stay available, just below the mock's blocks. */}
        {!alreadyPaid && (
          <div className="mt-4 rounded-2xl border border-border/80 bg-card p-4 shadow-xs" data-testid="thankyou-details">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <h2 className="text-sm font-bold text-navy">{t('checkout.thankyou.details_title', 'Delivery details')}</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                <span>{t('checkout.thankyou.confirmed', 'Confirmed')}</span>
              </span>
            </div>
            <ul className="divide-y divide-border">
              {isShare && (
                <ConfirmRow icon={Link2} label={t('checkout.thankyou.delivery_label', 'Delivery')}>
                  {t('checkout.thankyou.delivery_share', 'You share the link yourself')}
                </ConfirmRow>
              )}
              {isGift && !isShare && status.recipient_email && (
                <ConfirmRow icon={Mail} label={isScheduled ? t('checkout.thankyou.will_send_to', 'Will be sent to') : t('checkout.thankyou.sent_to_label', 'Sent to')}>
                  {status.recipient_email}
                </ConfirmRow>
              )}
              {isGift && !isShare && (
                <ConfirmRow icon={isScheduled ? CalendarCheck : Clock} label={t('checkout.thankyou.send_date', 'Send date')}>
                  {sendDate}
                </ConfirmRow>
              )}
              <ConfirmRow icon={CheckCircle2} label={t('checkout.thankyou.status_label', 'Status')}>
                {statusChip}
              </ConfirmRow>
              {status.reference && (
                <ConfirmRow icon={Receipt} label={t('checkout.thankyou.reference', 'Reference')}>
                  <span className="font-mono text-[13px]">{status.reference}</span>
                </ConfirmRow>
              )}
            </ul>
          </div>
        )}

        <div className="flex items-center justify-between pt-4">
          <Link href="/home" data-testid="thankyou-home" className="flex min-h-11 items-center text-[15px] font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            {t('checkout.thankyou.back_home', 'Back to Home')}
          </Link>
          <Link href={myGiftsHref} data-testid="thankyou-my-gifts" className="flex min-h-11 items-center text-[15px] font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            {t('checkout.thankyou.to_my_gifts', 'Go to My Gifts')}
          </Link>
        </div>
      </div>
    </div>
  );
}

/**
 * Mock page 29: the two big actions of a "Share yourself" purchase: "Deel je cadeau" (the device's share sheet, or a copy
 * when there is none) and "Kopieer cadeaulink". The full link card with WhatsApp / SMS (GiftShareLink) stays right below.
 */
function ShareActions({ token, recipientName, t, secondaryClass }) {
  const [copied, setCopied] = useState(false);
  if (!token) return null;
  const url = `${typeof window !== 'undefined' ? window.location.origin : ''}/gifts/reveal/${token}`;
  const message = t('share.message', 'Hi {name}! I have a gift for you on LocalGifts. Open it here: {url}')
    .replace('{name}', recipientName || '')
    .replace('{url}', url)
    .replace('Hi !', 'Hi!');

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const el = document.createElement('textarea');
      el.value = url;
      document.body.appendChild(el);
      el.select();
      try { document.execCommand('copy'); } catch { /* nothing more to try */ }
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function share() {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'LocalGifts', text: message.replace(url, '').trim(), url });
      } catch { /* cancelled by the person: nothing to do */ }
      return;
    }
    await copy();
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={share}
        data-testid="thankyou-share"
        className="flex h-14 w-full items-center justify-between rounded-2xl bg-primary px-6 text-base font-bold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <span className="w-5" aria-hidden="true" />
        <span>{t('checkout.thankyou.share_gift', 'Share your gift')}</span>
        <Send className="size-5" aria-hidden="true" />
      </button>
      <button type="button" onClick={copy} data-testid="thankyou-copy" className={secondaryClass}>
        <span aria-live="polite">{copied ? t('checkout.thankyou.link_copied', 'Link copied') : t('checkout.thankyou.copy_link', 'Copy gift link')}</span>
      </button>
    </div>
  );
}

/**
 * Review #23 - optional, manual "heads-up" the buyer can send from their own phone (WhatsApp or SMS).
 * It only carries a friendly message and a link to LocalGifts: the recipient's secret opening link is never
 * given to the buyer (Review #21), and the Gift itself is delivered by email. Sharing here is NOT shown as
 * delivery - the delivery status above is unchanged.
 */
function ShareHeadsUp({ recipientName, scheduledAt, t }) {
  const name = recipientName || '';
  // The address comes from where the gift was bought, so the link in the message is always the right site
  // (production, a test site or localhost) without hard-coding a domain.
  const siteUrl = typeof window !== 'undefined' ? window.location.origin : '';
  // A scheduled gift has NOT been sent yet: say when it will arrive instead of claiming it already was.
  const message = (scheduledAt
    ? t('checkout.thankyou.share_message_scheduled', 'Hi {name}! I have scheduled a gift for you on LocalGifts. It will arrive in your email on {date}. {url}').replace('{date}', formatDateTime(scheduledAt))
    : t('checkout.thankyou.share_message', 'Hi {name}! I just sent you a gift on LocalGifts. Check your email to open it! {url}'))
    .replace('{name}', name)
    .replace('{url}', siteUrl)
    .replace('Hi !', 'Hi!');
  const text = encodeURIComponent(message);
  const btn = 'flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-background text-[15px] font-semibold text-navy transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
  return (
    <section data-testid="share-heads-up" className="rounded-2xl bg-muted/50 p-4">
      <h3 className="text-[17px] font-extrabold text-navy">{t('checkout.thankyou.share_title', 'Want to give them a heads-up?')}</h3>
      <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
        {t('checkout.thankyou.share_hint', 'Send a quick message from your own phone. The gift itself is delivered by email.')}
      </p>
      <div className="mt-3 flex gap-2">
        <a href={`https://wa.me/?text=${text}`} target="_blank" rel="noopener noreferrer" data-testid="share-whatsapp" className={btn}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/whatsapp-color-svgrepo-com.svg" alt="" width={20} height={20} className="size-5" />
          WhatsApp
        </a>
        <a href={`sms:?&body=${text}`} data-testid="share-sms" className={btn}>
          <MessageSquare className="size-5 text-navy" aria-hidden="true" />
          SMS
        </a>
      </div>
    </section>
  );
}

function ConfirmRow({ icon: Icon, label, children }) {
  return (
    <li className="flex items-start gap-3 py-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-navy" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold text-navy">{label}</p>
        <p className="break-words text-sm text-navy/80">{children}</p>
      </div>
    </li>
  );
}
