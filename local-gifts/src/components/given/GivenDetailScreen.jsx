'use client';

/**
 * given.sent / given.scheduled.detail (spec §3, screens 014/015, mocks
 * 014_09A_Given_Gift_Sent.png / 015_09B_Given_Gift_Scheduled.png) — TASK 28,
 * Part A/C. ONE shared component covering every Given status from the
 * single `GET /api/lg/me/given/:instanceId` response — same consolidation
 * pattern TASK 26/27 established. Delivery-failed (mock
 * 046_K10_Delivery_Failed.png) renders INLINE here too, per this task's
 * own brief ("a delivery-failed instance shows mock 046's content
 * directly on the detail view, not a separate route" — confirmed against
 * customerRoutes.js: 046 has only a generic /state/ gallery URL, nothing
 * in the real Given flow links to it as its own page).
 *
 * Two real, disclosed deviations from the mocks, both because the backing
 * data genuinely doesn't exist (not fabricated):
 *   - No "Opened" timeline row — no viewed_at/opened_at column exists
 *     anywhere (confirmed by grep). Timeline shows Purchased + Sent only.
 *   - No "Order LG-2026-008491" reference row — no human-readable order
 *     number exists in the schema. Omitted rather than invented.
 * Both logged in docs/KNOWN_ISSUES.md.
 *
 * "Copy Gift link" (mock 046) is deliberately NOT built — it would require
 * exposing `secure_token` to this screen, which this task's own brief
 * explicitly forbids ("Never expose secure_token anywhere in this flow").
 * "Edit email & resend" (the actually-required action) needs no token at
 * all — it's a plain instanceId-addressed mutation.
 */
import { GiftAvailabilityNotice } from '@/components/shared/GiftAvailabilityNotice';
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import { IssuedVoucherCard } from '@/components/voucher/IssuedVoucherCard';
import { useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Calendar, CheckCircle2, HelpCircle, Mail, MapPin, User } from 'lucide-react';
import { useGivenDetailQuery, useResendDeliveryMutation } from '@/hooks/useGiven';
import { PageHeader } from '@/components/customer/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { GiftShareLink } from '@/components/shared/GiftShareLink';
import { ReceiptCodeCard } from '@/components/shared/ReceiptCodeCard';
import { lgCustomerApi } from '@/services/customerApi';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatEuro, formatLongDate, formatDateTime } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { ErrorState } from '@/components/shared/ErrorState';
import { GiftJourney } from '@/components/mygifts/GiftJourney';
import { givenStatusBadge } from './givenStatus';
import { useLocalization } from '@/providers/LocalizationProvider';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Local, self-contained dictionary — same pattern as RevealScreen.jsx and
// OnboardingProgressTracker.jsx. Deliberately NOT added to the central
// lib/i18n dictionary (parallel work is touching those files right now).
const COPY = {
  en: {
    balance: 'Value balance',
    of: 'of',
    remaining: 'remaining',
    spent: 'Spent',
    notFound: 'Gift not found',
    backToGiven: 'Back to Given',
    loadError: 'Could not load Gift details',
    pageTitle: 'Given Gift',
    subtitle: 'Follow the status and reaction',
    giftDetails: 'Gift details',
    to: 'To',
    sentOn: 'Sent on',
    scheduledFor: 'Scheduled for',
    recipient: 'Recipient',
    personalMessage: 'Personal message',
    directions: 'Directions',
    getHelp: 'Get help',
    resendEmail: 'Resend Gift email',
    reschedule: 'Reschedule',
    cancelScheduledDelivery: 'Cancel scheduled delivery',
    purchased: 'Purchased',
    sent: 'Sent',
    delivered: 'Delivered',
    used: 'Used',
    expired: 'Expired',
    refunded: 'Refunded',
    deliveryCancelled: 'Delivery cancelled',
    scheduledFor: (date) => `Scheduled for ${date}`,
    cancelledInfo: 'This Gift stays in Given and can be sent later. This did not issue a refund.',
    autoSendInfo: "We'll send it automatically.",
    notDelivered: 'Gift not delivered',
    notDeliveredInfo: "Payment was successful, but the email couldn't be delivered.",
    recipientEmailLabel: 'Recipient email',
    invalidEmail: 'Enter a valid email address',
    resendError: 'Could not resend, please try again.',
    sending: 'Sending…',
    editEmailAndResend: 'Edit email & resend',
    stillValidInfo: 'The Gift remains valid and can still be sent.',
  },
  nl: {
    balance: 'Tegoed',
    of: 'van',
    remaining: 'resterend',
    spent: 'Besteed',
    notFound: 'Cadeau niet gevonden',
    backToGiven: 'Terug naar Gegeven',
    loadError: 'Kon cadeaugegevens niet laden',
    pageTitle: 'Gegeven cadeau',
    subtitle: 'Volg de status en de reactie',
    giftDetails: 'Cadeaudetails',
    to: 'Aan',
    sentOn: 'Verstuurd op',
    scheduledFor: 'Gepland voor',
    recipient: 'Ontvanger',
    personalMessage: 'Persoonlijk bericht',
    directions: 'Route',
    getHelp: 'Hulp nodig',
    resendEmail: 'Cadeau-e-mail opnieuw versturen',
    reschedule: 'Verzetten',
    cancelScheduledDelivery: 'Geplande bezorging annuleren',
    purchased: 'Gekocht',
    sent: 'Verstuurd',
    delivered: 'Bezorgd',
    used: 'Gebruikt',
    expired: 'Verlopen',
    refunded: 'Terugbetaald',
    deliveryCancelled: 'Bezorging geannuleerd',
    scheduledFor: (date) => `Gepland voor ${date}`,
    cancelledInfo: 'Dit cadeau blijft bij Gegeven staan en kan later alsnog worden verstuurd. Er is geen terugbetaling gedaan.',
    autoSendInfo: 'We versturen het automatisch.',
    notDelivered: 'Cadeau niet bezorgd',
    notDeliveredInfo: 'De betaling is gelukt, maar de e-mail kon niet worden bezorgd.',
    recipientEmailLabel: 'E-mailadres ontvanger',
    invalidEmail: 'Vul een geldig e-mailadres in',
    resendError: 'Opnieuw versturen is mislukt, probeer het nogmaals.',
    sending: 'Versturen…',
    editEmailAndResend: 'E-mail aanpassen en opnieuw versturen',
    stillValidInfo: 'Het cadeau blijft geldig en kan alsnog worden verstuurd.',
  },
};

export function GivenDetailScreen() {
  const { instanceId } = useParams();
  const router = useRouter();
  const { locale } = useLocalization();
  const copy = COPY[locale] ?? COPY.en;
  const { data, isLoading, error } = useGivenDetailQuery(instanceId);

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-lg space-y-3 p-4 lg:max-w-5xl">
        <Skeleton className="aspect-4/3 w-full rounded-xl" />
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  }

  if (error) {
    if (error?.status === 404 || error?.response?.status === 404) {
      return (
        <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-sm font-medium">{copy.notFound}</p>
          <Link href="/my-gifts/given" className="text-sm text-primary underline">{copy.backToGiven}</Link>
        </div>
      );
    }
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center">
        <ErrorState title={copy.loadError} />
        <Link href="/my-gifts/given" className="mt-4 text-sm text-primary underline">{copy.backToGiven}</Link>
      </div>
    );
  }

  if (!data) {
    return null;
  }

  return <GivenDetailView data={data} onBack={() => router.back()} copy={copy} />;
}

function GivenDetailView({ data, onBack, copy }) {
  const queryClient = useQueryClient();
  const { locale, t } = useLocalization();
  const isOffer = data.type === 'offer';
  const offerTitle = locale === 'nl' ? (data.gift?.title_nl || data.gift?.title_en) : (data.gift?.title_en || data.gift?.title_nl);
  const title = isOffer ? offerTitle : `${formatEuro(data.price_paid_cents)} ${t('mygifts.gift_credit', 'Gift · Choice')}`;
  const badge = givenStatusBadge(data, t);
  const isCancelled = data.status === 'scheduled' && !!data.schedule_cancelled_at;
  const imageUrl = resolveGiftImageUrl({ type: data.type, value_cents: data.value_cents, image_url: data.gift?.image_url });

  return (
    <div className="mx-auto w-full max-w-lg pb-8 lg:max-w-5xl">
      <PageHeader onBack={onBack}>
        <div className="text-center">
          <p className="text-lg font-bold leading-tight">{copy.pageTitle}</p>
          <p className="text-xs text-muted-foreground">{copy.subtitle}</p>
        </div>
      </PageHeader>

      <div className="p-4 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-stretch lg:gap-8 lg:px-6 lg:py-6">
        {/* Review #1 - one "Gift details" card: the Gift, who it went to and when,
            then the shared journey underneath (purchased -> sent -> opened -> used -> reaction). */}
        <section className="rounded-3xl bg-background p-5 shadow-md ring-1 ring-black/5">
          <h2 className="mb-4 text-lg font-bold">{copy.giftDetails}</h2>
          {data.voucher && <IssuedVoucherCard voucher={data.voucher} locale={locale} className="mb-4" />}
          <div className="flex gap-4">
            <div className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-muted">
              {isVoucherGift(data) ? (
                <VoucherFill gift={data} businessName={data.location?.name} locale={locale} />
              ) : imageUrl && <Image src={imageUrl} alt={title} fill sizes="96px" className="object-cover" unoptimized />}
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="font-bold leading-snug">{title}</p>
              {data.location?.name && <p className="text-sm text-muted-foreground">{data.location.name}</p>}
              {data.recipient_name && <p className="text-sm text-muted-foreground">{copy.to}: {data.recipient_name}</p>}
              {(data.delivered_at || data.scheduled_at) && (
                <p className="text-sm text-muted-foreground">
                  {data.status === 'scheduled' ? copy.scheduledFor : copy.sentOn} {formatDateTime(data.status === 'scheduled' ? data.scheduled_at : data.delivered_at)}
                </p>
              )}
              <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.className}`}>{badge.label}</span>
            </div>
          </div>
          <div className="mt-5">
            <GiftJourney data={data} role="given" />
          </div>
        </section>

        <div className="mt-4 space-y-4 lg:mt-0 lg:rounded-3xl lg:bg-background lg:p-6 lg:shadow-md lg:ring-1 lg:ring-black/5">
          <p className="text-2xl font-bold text-primary">{formatEuro(data.price_paid_cents)}</p>

          {data.recipient_email && <p className="text-sm text-muted-foreground">{copy.recipient}: {data.recipient_email}</p>}

          {/* #52 update: how this Gift is reaching the recipient (share / email now / scheduled email). */}
          <p className="text-sm text-muted-foreground" data-testid="given-delivery-method">
            {t('given.delivery_method', 'Delivery')}:{' '}
            <span className="font-medium text-foreground">
              {data.delivery_mode === 'share' ? t('given.delivery_share', 'You share the link yourself') : data.delivery_mode === 'scheduled' ? t('given.delivery_scheduled', 'Scheduled email') : t('given.delivery_now', 'Emailed to the recipient')}
            </span>
          </p>

          {data.card_style === 'wrapped' && (
            <p className="text-sm text-muted-foreground" data-testid="given-card-style">
              {t('given.card', 'Card')}:{' '}
              <span className="font-medium text-foreground">{t('checkout.card.wrapped', 'Wrapped Giftcard')}</span>
            </p>
          )}

          {/* "Share yourself": the sender gets the Gift's unique link here as well, to copy or send again. */}
          {/* Gift security (7 Dec 2026): the Receipt code next to the link (never inside the share message), with New code until saved. */}
          {data.delivery_mode === 'share' && data.receipt_code && (
            <ReceiptCodeCard
              receipt={data.receipt_code}
              onRenew={async () => {
                const { data: renewed } = await lgCustomerApi.renewReceiptCode(data.id);
                queryClient.setQueryData(['given-detail', data.id], (prev) => (prev ? { ...prev, receipt_code: renewed.receipt_code } : prev));
              }}
            />
          )}
          {data.delivery_mode === 'share' && data.share_token && !['redeemed', 'expired', 'refunded', 'cancelled'].includes(data.status) && (
            <GiftShareLink token={data.share_token} recipientName={data.recipient_name} />
          )}

          {data.personal_message && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">{copy.personalMessage}</p>
              <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">{data.personal_message}</p>
            </div>
          )}

          <GiftAvailabilityNotice data={data} />

          {data.status === 'delivery_failed' && <DeliveryFailedSection data={data} copy={copy} />}
          {data.status === 'scheduled' && <ScheduledSection data={data} isCancelled={isCancelled} copy={copy} />}

          {/* Value Gifts: the sender can follow the balance as the recipient
              spends it (same gift_instances/gift_redemptions data the
              recipient and the business see) — never the QR/code. */}
          {!isOffer && data.value_cents != null && data.balance_cents != null && !['scheduled', 'delivery_failed'].includes(data.status) && (
            <div className="rounded-lg border p-3 text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">{copy.balance}</p>
                <p className="text-xs text-muted-foreground">{copy.of} {formatEuro(data.value_cents)}</p>
              </div>
              <p className="mt-0.5 text-lg font-bold">
                {formatEuro(data.balance_cents)} <span className="text-sm font-normal text-muted-foreground">{copy.remaining}</span>
              </p>
              {(() => {
                const total = data.value_cents;
                const left = Math.max(0, Math.min(total, data.balance_cents));
                const pct = total > 0 ? Math.round((left / total) * 100) : 0;
                return (
                  <>
                    <div
                      role="progressbar"
                      aria-label={copy.balance}
                      aria-valuemin={0}
                      aria-valuemax={total}
                      aria-valuenow={left}
                      className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-muted"
                    >
                      <div className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground">{copy.spent} {formatEuro(total - left)}</p>
                  </>
                );
              })()}
            </div>
          )}

          {data.location?.id && (
            <Link href={`/place/${data.location.id}`} className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium">
              <span className="flex items-center gap-2"><MapPin className="size-4" /> {data.location.name}</span>
              <span className="text-primary">{copy.directions}</span>
            </Link>
          )}

          <Link href="/support" className="flex items-center justify-between rounded-lg border p-3 text-sm font-medium">
            {copy.getHelp} <HelpCircle className="size-4" />
          </Link>

          {data.status === 'delivered' && (
            <Button variant="outline" className="w-full gap-1.5" render={<Link href={`/given/${data.id}/resend`} />} nativeButton={false}>
              <Mail className="size-4" /> {copy.resendEmail}
            </Button>
          )}

          {data.status === 'scheduled' && !isCancelled && (
            <div className="space-y-2">
              <Button className="w-full gap-1.5" render={<Link href={`/given/${data.id}/reschedule`} />} nativeButton={false}>
                <Calendar className="size-4" /> {copy.reschedule}
              </Button>
              <Link href={`/given/${data.id}/cancel`} className="block text-center text-sm font-medium text-destructive">
                {copy.cancelScheduledDelivery}
              </Link>
            </div>
          )}

          {data.status === 'scheduled' && isCancelled && (
            <Button className="w-full gap-1.5" render={<Link href={`/given/${data.id}/reschedule`} />} nativeButton={false}>
              <Calendar className="size-4" /> {copy.reschedule}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Scheduled (015/049) ──────────────────────────────────────────────────

function ScheduledSection({ data, isCancelled, copy }) {
  return (
    <div className="flex items-start gap-3 rounded-lg bg-accent px-3 py-3">
      <Calendar className="mt-0.5 size-5 shrink-0 text-primary" />
      <div>
        <p className="text-sm font-semibold">
          {isCancelled ? copy.deliveryCancelled : copy.scheduledFor(formatLongDate(data.scheduled_at))}
        </p>
        <p className="text-xs text-muted-foreground">
          {isCancelled ? copy.cancelledInfo : copy.autoSendInfo}
        </p>
      </div>
    </div>
  );
}

// ─── Delivery Failed (046) ────────────────────────────────────────────────

function DeliveryFailedSection({ data, copy }) {
  const [email, setEmail] = useState(data.recipient_email ?? '');
  const [editing, setEditing] = useState(false);
  const mutation = useResendDeliveryMutation(data.id);

  const validEmail = EMAIL_RE.test(email.trim());
  const changedEmail = email.trim() !== (data.recipient_email ?? '') ? email.trim() : null;

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3 rounded-lg bg-destructive/10 px-3 py-3">
        <Mail className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div>
          <p className="text-sm font-semibold text-destructive">{copy.notDelivered}</p>
          <p className="text-xs text-muted-foreground">{copy.notDeliveredInfo}</p>
        </div>
      </div>

      {editing && (
        <div className="space-y-1.5">
          <label htmlFor="correctedEmail" className="text-sm font-medium">{copy.recipientEmailLabel}</label>
          <Input id="correctedEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          {!validEmail && email.length > 0 && <p className="text-xs text-destructive">{copy.invalidEmail}</p>}
        </div>
      )}

      {mutation.isError && (
        <p role="alert" className="text-xs text-destructive">{copy.resendError}</p>
      )}
      {/* No separate "success" message here on purpose: useGiven.js's
          invalidation is awaited before this mutation settles (needed so
          the Resend/Reschedule/Cancel Sheets can close onto genuinely-
          fresh data), so by the time `isSuccess` flips true the parent
          GivenDetailScreen has already re-rendered past `delivery_failed`
          into the corrected instance's real new status — this section
          unmounts in the same pass. The status change itself (this whole
          view swapping from "Delivery issue" to the real Sent state) IS
          the confirmation, never trusted-but-stale client optimism. */}

      {editing ? (
        <Button
          className="w-full"
          disabled={!validEmail || mutation.isPending}
          onClick={() => mutation.mutate(changedEmail)}
        >
          {mutation.isPending ? copy.sending : copy.editEmailAndResend}
        </Button>
      ) : (
        <Button className="w-full" onClick={() => setEditing(true)}>
          {copy.editEmailAndResend}
        </Button>
      )}

      <p className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
        <CheckCircle2 className="size-3.5 shrink-0" /> {copy.stillValidInfo}
      </p>
    </div>
  );
}
