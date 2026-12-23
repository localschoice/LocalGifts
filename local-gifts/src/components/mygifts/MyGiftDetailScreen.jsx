'use client';

/**
 * mygift.offer / mygift.value / mygift.value.partial / mygift.offer.used /
 * mygift.value.used / gift.expired / gift.refunded / gift.used (spec §3,
 * screens 019/021/023(state)/024/025/050/051/052) — TASK 27, Part B.
 *
 * ONE shared component covering every state from GET
 * /api/lg/me/gifts/:instanceId's single response — same consolidation
 * pattern TASK 26's RevealScreen.jsx established (branch on `status`/
 * `type`, never a separate route per state). Mock `023_16_Value_Partially_
 * Used.png` ("Gift updated" / "€20 used successfully") is NOT a Detail
 * state — checked directly, it's a POST-REDEMPTION CONFIRMATION reached
 * only from the Use screen noticing a fresh redemption happen live; Detail
 * itself, for an already-partially-redeemed Value Gift, is covered by mock
 * `021` (which already shows the remaining-balance/progress/Activity
 * shape for exactly that case) — see UseGiftScreen.jsx for where 023/024/
 * 025's confirmation UI actually lives.
 *
 * Never renders `secure_token` — this endpoint doesn't return one at all
 * (owned gifts are addressed by `instanceId`, not a token), so there is
 * nothing to accidentally leak here.
 */
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import { IssuedVoucherCard } from '@/components/voucher/IssuedVoucherCard';
import { closedKindOfCard, closedKindOfInstance } from '@/lib/voucher/closedStatus';
import { fromIssuedVoucher } from '@/lib/voucher/model';
import { VoucherBalancePanel } from '@/components/mygifts/VoucherBalancePanel';
import { useParams } from 'next/navigation';
import { useWorldRouter } from '@/hooks/useWorldRouter';
import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';
import { Check, CheckCircle2, ChevronRight, MapPin, QrCode, Users, Star } from 'lucide-react';
import { useMyGiftDetailQuery } from '@/hooks/useMyGifts';
import { useRedemptionWatch } from '@/hooks/useRedemptionWatch';
import { RedemptionSuccess } from '@/components/redeemConfirm/RedemptionSuccess';
import { useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/customer/PageHeader';
import { GiftReaction } from '@/components/mygifts/GiftReaction';
import { GiftAvailabilityNotice, worstAvailability } from '@/components/shared/GiftAvailabilityNotice';
import { FavoriteHeart } from '@/components/discover/FavoriteHeart';
import { GiftJourney } from '@/components/mygifts/GiftJourney';
import { ConditionList } from '@/components/shared/ConditionList';
import { FlowHeader } from '@/components/customer/FlowHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { formatEuro, formatLongDate, formatDateTime } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { giftTitle } from '@/lib/giftTitle';
import { useLocalization } from '@/providers/LocalizationProvider';
import { giftSenderLine } from '@/lib/giftSender';
import { UsageGuide } from '@/components/usage/UsageGuide';

const USABLE_STATUSES = ['active', 'delivered', 'partially_redeemed'];

export function MyGiftDetailScreen() {
  const { instanceId } = useParams();
  const router = useWorldRouter();
  const { t, locale } = useLocalization();
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useMyGiftDetailQuery(instanceId, { watched: true });
  // Additional task #3 (30 Nov 2026): the voucher card's back shows the QR / code here, so a redemption staff commit while this page is
  // open shows the success screen and then the updated journey (see UseGiftScreen.jsx / hooks/useRedemptionWatch.js).
  const qrShown = !!data && USABLE_STATUSES.includes(data.status) && !!data.qr_code_base64
    && !(data.voucher && !['ACTIVE', 'PARTIALLY_REDEEMED'].includes(data.voucher.status));
  const { event, dismiss } = useRedemptionWatch({ instanceId, enabled: qrShown, initialCount: Array.isArray(data?.redemptions) ? data.redemptions.length : null });
  const redeemedOverlay = event && data ? (
    <RedemptionSuccess
      event={event}
      gift={data}
      instanceId={instanceId}
      locale={locale}
      role={data.role ?? (data.is_gift ? 'received' : 'self')}
      onFinish={async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['my-gift-detail', instanceId] }),
          queryClient.invalidateQueries({ queryKey: ['my-gifts'] }),
        ]);
        dismiss();
        requestAnimationFrame(() => document.querySelector('[data-testid="gift-journey"]')?.scrollIntoView({ block: 'start' }));
      }}
    />
  ) : null;

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-lg space-y-3 p-4">
        <Skeleton className="aspect-4/3 w-full rounded-xl" />
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-3 p-6 text-center" aria-live="assertive">
        <p className="text-sm font-medium">{t('gift_detail.not_found', 'Gift not found')}</p>
        <Link href="/my-gifts" className="text-sm text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm">{t('gift_detail.back_to_my_gifts', 'Back to My Gifts')}</Link>
      </div>
    );
  }

  // 27 Nov 2026 (client item 2): the voucher's current status wins, so a Gift whose date passed before the expiry job ran, or one
  // cancelled by LocalGifts, is shown as closed (grey, no download) and not as an active Gift.
  const closed = closedKindOfInstance(data) ?? (data.voucher ? closedKindOfCard(fromIssuedVoucher(data.voucher, 'nl')) : null);
  let view;
  if (closed === 'expired') view = <ExpiredView data={data} onBack={() => router.back()} t={t} />;
  else if (closed === 'refunded' || closed === 'cancelled') view = <RefundedView data={data} kind={closed} onBack={() => router.back()} t={t} />;
  else if (data.status === 'redeemed') view = <UsedView data={data} onBack={() => router.back()} t={t} />;
  else view = <ActiveDetailView data={data} onBack={() => router.back()} t={t} />;
  return <>{view}{redeemedOverlay}</>;
}

// ─── Active / Delivered / Partially redeemed (019/021) ──────────────────────

function ActiveDetailView({ data, onBack, t }) {
  const { locale } = useLocalization();
  const isOffer = data.type === 'offer';
  const title = isOffer ? giftTitle(data.gift, locale) : `${formatEuro(data.value_cents)} ${t('gift_detail.gift_credit', 'Gift · Choice')}`;
  const conditions = locale === 'en' ? data.gift?.offer_conditions_en || data.gift?.offer_conditions_nl : data.gift?.offer_conditions_nl || data.gift?.offer_conditions_en;
  const validity = data.expires_at ? formatLongDate(data.expires_at, locale) : null;
  // `voucher.status` also carries a refund lock, which the raw status does not: a locked Gift must not keep its Redeem button.
  const voucherBlocked = !!data.voucher && !['ACTIVE', 'PARTIALLY_REDEEMED'].includes(data.voucher.status);
  const usable = USABLE_STATUSES.includes(data.status) && !voucherBlocked && worstAvailability(data.gift?.availability_state, data.location?.availability_state) !== 'not_redeemable';
  const imageUrl = resolveGiftImageUrl({ type: data.type, value_cents: data.value_cents, image_url: data.gift?.image_url });
  const giftTemplateId = data.gift?.id || data.gift_id;
  const forName = data.is_gift && data.recipient_name ? data.recipient_name : null;
  const senderLine = giftSenderLine(data, t); // who sent this Gift (received Gifts only)
  const lastUse = data.latest_redemption;

  const cta = usable && (
    <div className="fixed inset-x-0 bottom-0 z-20 bg-background/95 px-6 pb-5 pt-3 backdrop-blur lg:static lg:mx-auto lg:max-w-2xl lg:bg-transparent lg:pb-4">
      <Link
        href={`/my-gifts/${data.id}/use`}
        className="mx-auto flex h-14 w-full max-w-lg items-center justify-between rounded-2xl bg-primary px-6 text-base font-bold text-primary-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <span className="flex-1 pl-6 text-center">{t('gift_detail.redeem_qr', 'Redeem with QR or code')}</span>
        <QrCode className="size-6" aria-hidden="true" />
      </Link>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-lg pb-32 lg:max-w-2xl lg:pb-8">
      <FlowHeader onBack={onBack} backLabel={t('common.back', 'Back')} />

      <div className="px-6">
        {data.voucher && <IssuedVoucherCard voucher={data.voucher} locale={locale} className="mb-5" downloadSource={{ instanceId: data.id }} />}
        {isOffer && !data.voucher && (
          <div className="relative aspect-[4/3.4] w-full overflow-hidden rounded-3xl bg-muted">
            {isVoucherGift(data) ? (
              <VoucherFill gift={data} businessName={data.location?.name} />
            ) : imageUrl && (
              <Image src={imageUrl} alt={title} fill sizes="600px" className="object-cover" unoptimized />
            )}
            <span className="absolute left-4 top-4 rounded-full bg-white px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-primary shadow-sm">
              {forName ? `${t('gift_detail.for_name', 'For')} ${forName}` : t('gift_detail.badge_active', 'Active')}
            </span>
            {giftTemplateId && <FavoriteHeart targetType="gift" targetId={giftTemplateId} className="absolute right-3 top-3 size-9" />}
          </div>
        )}

        <h1 className={`${isOffer ? 'mt-5' : 'mt-2'} text-[32px] font-extrabold leading-[1.1] tracking-tight text-navy`}>
          {isOffer ? title : t('gift_detail.value_title', 'Your store credit')}
        </h1>
        <p className="mt-2 text-base text-muted-foreground">
          {[data.location?.name, !isOffer && forName ? `${t('gift_detail.for_name_lc', 'for')} ${forName}` : null].filter(Boolean).join(' · ')}
        </p>
        {senderLine && <p className="mt-1 text-base font-semibold text-navy" data-testid="gift-sender">{senderLine}</p>}
        <RevealReplayLink data={data} t={t} className="mt-2" />

        {!isOffer && <VoucherBalancePanel data={data} className="mt-6" />}

        <div className="mt-6 space-y-5">
          {isOffer && (
            <div className="flex items-start gap-4 rounded-2xl bg-muted px-5 py-4">
              <Users className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <h3 className="text-base font-bold text-navy">{t('gift_detail.use_one_visit', 'Use in one visit')}</h3>
                <p className="text-sm text-muted-foreground">{t('gift_detail.use_one_visit_desc', 'This Gift cannot be used in parts.')}</p>
              </div>
            </div>
          )}

          {isOffer && (
            <section>
              <h2 className="text-lg font-bold text-navy">{t('gift_detail.included', 'Included')}</h2>
              <p className="mt-3 flex items-start gap-3 text-base text-foreground">
                <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" /> {title}
              </p>
            </section>
          )}

          {!isOffer && (
            <div className="divide-y divide-border border-b border-border">
              <div className="pb-4">
                <p className="text-sm text-muted-foreground">{t('gift_detail.use_in_parts_short', 'Can be used in parts')}</p>
              </div>
              {lastUse?.amount_cents != null && (
                <div className="py-4">
                  <p className="text-base font-bold text-navy">{t('gift_detail.last_use', 'Last use')}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {formatEuro(lastUse.amount_cents)} {t('gift_detail.spent', 'spent')}{lastUse.redeemed_at ? ` · ${formatLongDate(lastUse.redeemed_at, locale)}` : ''}
                  </p>
                </div>
              )}
            </div>
          )}

          <GiftAvailabilityNotice data={data} />

          {/* Gebruik & Contact V2.6 + Usage Selection Addendum: the recipient switches freely between the Gift's methods (screen state only). */}
          {usable && <UsageGuide guide={data.usage_guide} gift={data.gift} locale={locale} location={data.location} testId="mygift-usage-guide" />}

          {isOffer && conditions && <TermsRow conditions={conditions} validity={validity} t={t} />}

          {/* Review #6 — full journey (received/opened/every partial use +
              remaining balance) replaces the old single "latest redemption"
              Activity row. */}
          <GiftJourney data={data} role={data.role ?? (data.is_gift ? 'received' : 'self')} />

          <GiftReaction data={data} />

          {data.location?.id && (
            <Link href={`/place/${data.location.id}`} className="flex items-center justify-between rounded-2xl bg-muted px-5 py-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
              <span className="flex min-w-0 items-center gap-2"><MapPin className="size-4 shrink-0" aria-hidden="true" /> <span className="truncate">{data.location.name}</span></span>
              {/* V2.6: directions now live in "Zo gebruik je jouw Gift" above, so this link names what it opens: the business page */}
              <span className="shrink-0 font-bold text-primary">{usable ? t('gift_detail.view_business', 'View business') : t('gift_detail.directions', 'Directions')}</span>
            </Link>
          )}

          <Link href="/support" className="block rounded-sm py-2 text-center text-[15px] font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
            {t('gift_detail.get_help', 'Get help')}
          </Link>
        </div>
      </div>

      {cta}
    </div>
  );
}

// "Voorwaarden — Geldigheid en gebruik bekijken" row of the mock (p.31); expands in place.
function TermsRow({ conditions, validity, t }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="border-y border-border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center justify-between gap-3 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span>
          <span className="block text-lg font-bold text-navy">{t('gift_detail.terms_short', 'Terms')}</span>
          <span className="block text-sm text-muted-foreground">{t('gift_detail.terms_hint', 'View validity and use')}</span>
        </span>
        <ChevronRight className={`size-5 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="pb-4 text-sm text-foreground">
          {validity && <p className="mb-2 font-semibold">{t('gift_detail.valid_until', 'Valid until')} {validity}</p>}
          <ConditionList text={conditions} />
        </div>
      )}
    </section>
  );
}

// ─── Fully used (052 / 024 / 025) ────────────────────────────────────────

function UsedView({ data, onBack, t }) {
  const { locale } = useLocalization();
  const isOffer = data.type === 'offer';
  const title = isOffer ? giftTitle(data.gift, locale) : `${formatEuro(data.value_cents)} ${t('gift_detail.gift_credit', 'Gift · Choice')}`;
  const usedAt = data.latest_redemption?.redeemed_at ?? data.updated_at; // fallback matches getLatestRedemptionAt's own established convention (lg.customer.service.js)

  return (
    <ClosedStateShell onBack={onBack} data={data} title={title} badge={t('gift_detail.badge_used', 'Used')} grayscale t={t}>
      <h1 className="text-xl font-bold">{t('gift_detail.used_title', 'This Gift has already been used')}</h1>
      <p className="text-sm text-muted-foreground">
        {t('gift_detail.used_date', 'Used')} {formatDateTime(usedAt)}{data.location?.name ? ` ${t('gift_detail.at', 'at')} ${data.location.name}` : ''}
      </p>
      <p className="flex items-center justify-center gap-2 rounded-lg bg-muted px-3 py-3 text-sm text-muted-foreground">
        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" /> {t('gift_detail.no_qr', 'There is no active QR or code.')}
      </p>
      {/* TASK 30, Part E — a real discoverability gap closed: the emailed
          review invite is the only path otherwise; a customer looking
          straight at their own Used gift now has an in-app way in too.
          `data.review` is only ever non-null for a fully redeemed instance
          (see getReviewForInstance's own doc comment) — always true here,
          but still null-guarded since a review invite genuinely might not
          exist yet (a real, if narrow, timing case — see this task's
          report). */}
      {data.review && (
        <Button
          variant="outline"
          className="w-full gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          render={<Link href={`/gifts/review/${data.review.review_token}`} />}
          nativeButton={false}
        >
          <Star className="size-4" aria-hidden="true" /> {data.review.submitted_at ? t('gift_detail.reviewed', 'You reviewed this Gift') : t('gift_detail.leave_review', 'Leave a review')}
        </Button>
      )}
      <div className="space-y-2">
        <Button className="w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" render={<Link href="/my-gifts" />} nativeButton={false}>{t('gift_detail.back_to_my_gifts', 'Back to My Gifts')}</Button>
        {data.location?.id && (
          <Button variant="outline" className="w-full gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" render={<Link href={`/place/${data.location.id}`} />} nativeButton={false}>
            <MapPin className="size-4" aria-hidden="true" /> {t('gift_detail.view_place', 'View place')}
          </Button>
        )}
      </div>
    </ClosedStateShell>
  );
}

// ─── Expired (050) ────────────────────────────────────────────────────────

function ExpiredView({ data, onBack, t }) {
  const { locale } = useLocalization();
  const isOffer = data.type === 'offer';
  const title = isOffer ? giftTitle(data.gift, locale) : `${formatEuro(data.value_cents)} ${t('gift_detail.gift_credit', 'Gift · Choice')}`;

  return (
    <ClosedStateShell onBack={onBack} data={data} title={title} badge={t('gift_detail.badge_expired', 'Expired')} grayscale t={t}>
      <h1 className="text-xl font-bold">{data.expires_at ? `${t('gift_detail.expired_date', 'Expired')} ${formatLongDate(data.expires_at, locale)}` : t('gift_detail.expired_title', 'This Gift has expired')}</h1>
      <p className="flex items-center justify-center gap-2 rounded-lg bg-muted px-3 py-3 text-sm text-muted-foreground">
        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" /> {t('gift_detail.cannot_be_used', 'This Gift can no longer be used.')}
      </p>
      <div className="space-y-2">
        {data.location?.id && (
          <Button className="w-full gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" render={<Link href={`/place/${data.location.id}`} />} nativeButton={false}>
            <MapPin className="size-4" aria-hidden="true" /> {t('gift_detail.view_place', 'View place')}
          </Button>
        )}
        <Link href="/my-gifts" className="block text-sm font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-sm">{t('gift_detail.back_to_my_gifts', 'Back to My Gifts')}</Link>
      </div>
    </ClosedStateShell>
  );
}

// ─── Refunded / Cancelled (051) ──────────────────────────────────────────

function RefundedView({ data, kind, onBack, t }) {
  const { locale } = useLocalization();
  const isOffer = data.type === 'offer';
  const title = isOffer ? giftTitle(data.gift, locale) : `${formatEuro(data.value_cents)} ${t('gift_detail.gift_credit', 'Gift · Choice')}`;
  const isRefunded = (kind ?? data.status) === 'refunded';

  return (
    <ClosedStateShell onBack={onBack} data={data} title={title} badge={isRefunded ? t('gift_detail.badge_refunded', 'Refunded') : t('gift_detail.badge_cancelled', 'Cancelled')} grayscale t={t}>
      <h1 className="text-xl font-bold">{isRefunded ? t('gift_detail.refunded_title', 'Gift refunded') : t('gift_detail.cancelled_title', 'Gift cancelled')}</h1>
      <p className="text-sm text-muted-foreground">
        {isRefunded && data.refunded_at
          ? `${t('gift_detail.refunded_on', 'This Gift was refunded on')} ${formatLongDate(data.refunded_at, locale)}.`
          : `${t('gift_detail.has_been', 'This Gift has been')} ${isRefunded ? t('gift_detail.refunded', 'refunded') : t('gift_detail.cancelled', 'cancelled')} ${t('gift_detail.no_longer_available', 'and is no longer available.')}`}
      </p>
      <p className="flex items-center justify-center gap-2 rounded-lg bg-muted px-3 py-3 text-sm text-muted-foreground">
        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" /> {t('gift_detail.no_longer_available_short', 'This Gift is no longer available.')}
      </p>
      <div className="space-y-2">
        <Button className="w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" render={<Link href="/my-gifts" />} nativeButton={false}>{t('gift_detail.back_to_my_gifts', 'Back to My Gifts')}</Button>
      </div>
    </ClosedStateShell>
  );
}

// Gift Reveal V10 (client answer): tapping a Gift opens this Gift page; a Gift received from someone else also offers its Reveal again, as a
// subtle secondary link. `reveal_path` is only sent by the API to the recipient of a real gift (never the buyer or a self-purchase).
function RevealReplayLink({ data, t, className = '' }) {
  if (!data.reveal_path || !data.is_gift || data.role === 'self') return null;
  return (
    <Link
      href={data.reveal_path}
      data-testid="gift-reveal-replay"
      className={`inline-block rounded-sm text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${className}`}
    >
      {t('gift_detail.view_reveal', 'View Gift Reveal')}
    </Link>
  );
}

// ─── Shared "closed state" shell (image card + centered copy) ───────────

function ClosedStateShell({ onBack, data, title, badge, grayscale, children, t }) {
  const { locale } = useLocalization();
  const imageUrl = resolveGiftImageUrl({ type: data.type, value_cents: data.value_cents, image_url: data.gift?.image_url });
  const giftTemplateId = data.gift?.id || data.gift_id;
  return (
    <div className="mx-auto w-full max-w-lg">
      <PageHeader
        onBack={onBack}
        right={
          giftTemplateId ? (
            <FavoriteHeart targetType="gift" targetId={giftTemplateId} />
          ) : null
        }
      >
        <h1 className="text-center text-sm font-medium">{t('gift_detail.my_gift', 'My Gift')}</h1>
      </PageHeader>
      <div className="p-6">
        {data.voucher ? <IssuedVoucherCard voucher={data.voucher} locale={locale} className="mb-6" /> : <div className="relative mb-6 aspect-4/3 overflow-hidden rounded-xl bg-muted">
          {isVoucherGift(data) ? (
            <VoucherFill gift={data} businessName={data.location?.name} className={grayscale ? 'grayscale' : ''} />
          ) : imageUrl && (
            <Image src={imageUrl} alt={title ?? ''} fill sizes="500px" className={`object-cover ${grayscale ? 'grayscale' : ''}`} unoptimized />
          )}
          <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-xs font-medium">{badge}</span>
          {(title || data.location?.name) && (
            <div className="absolute inset-x-0 bottom-0 space-y-0.5 bg-linear-to-t from-black/70 to-transparent p-3 text-white">
              {title && <p className="text-lg font-bold">{title}</p>}
              {data.location?.name && <p className="text-sm opacity-90">{data.location.name}</p>}
            </div>
          )}
        </div>}
        {data.type !== 'offer' && <VoucherBalancePanel data={data} className="mb-5" />}
        <div className="space-y-4 text-center">
          {children}
          <GiftJourney data={data} role={data.role ?? (data.is_gift ? 'received' : 'self')} />
          <RevealReplayLink data={data} t={t} className="block" />
          <Link href="/support" className="block text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-sm">{t('gift_detail.get_help', 'Get help')}</Link>
        </div>
      </div>
    </div>
  );
}
