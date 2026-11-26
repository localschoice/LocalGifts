'use client';

/**
 * TASK 25 — the small gift summary row shown on Personalise/Payment/
 * Confirmation/Payment-Failed (mocks 005-011, 045): image, title, business
 * name, price. The mocks also show a "For 2 people · One visit" line — NOT
 * reproduced here, same disclosed reasoning as Gift Detail (TASK 23): that
 * text isn't a real structured field anywhere in the API response, only
 * free text inside `offer_conditions_*`, and fabricating a parsed "for N
 * people" chip from it was already decided against once; staying consistent
 * rather than re-deciding per screen.
 */
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import Image from 'next/image';
import { formatEuro } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';
import { giftTitle } from '@/lib/giftTitle';

// Direct user report ("the card of what i buy is inserted so it looks
// bad") — on the payment-status pages (ThankYouScreen.jsx), `status`
// resolves from its own poll before the separate `gift` query (keyed off
// `status.gift_id`, only enabled once status arrives) has a chance to
// finish — `CheckoutGiftSummary` returning `null` while `gift` is still
// loading meant the whole card visibly popped into existence a beat after
// the rest of the result screen had already rendered. Same exact
// dimensions/layout as the real card (size-20 image, 3 text lines) so
// there's no layout shift once the real content replaces it.
export function CheckoutGiftSummarySkeleton() {
  return (
    <div className="flex gap-3.5 rounded-2xl border border-border/80 bg-card p-3.5 shadow-xs">
      <Skeleton className="size-20 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 space-y-2 py-1">
        <Skeleton className="h-4 w-3/4 rounded-md" />
        <Skeleton className="h-3 w-1/2 rounded-md" />
        <Skeleton className="h-5 w-20 rounded-md" />
      </div>
    </div>
  );
}

// Pre-launch 50-point check #17 fix — `priceOverrideCents`/
// `locationNameOverride` (both optional, undefined everywhere except the
// confirmation screen). A real, confirmed gap: this card always showed
// the Gift TEMPLATE's current price/business — correct pre-payment
// (Personalise/Payment, where nothing's been charged yet), but WRONG on
// the confirmation screen if the business changes the Gift's price after
// this specific purchase, since the buyer already paid the old amount.
// The confirmation screen passes the real `price_paid_cents`/location name
// from the actual purchased `gift_instances` row instead.
//
// UXUI pack §5/§6 follow-up (direct user report) — a Flexible Value gift
// only ever showed the amount PAID here (e.g. €30), with no indication of
// the actual credit the buyer/recipient gets to spend (e.g. €25 — the
// business's own markup is paid on top, not part of the credit). `creditValueCents`
// (optional — the resolved `selected_value_cents`/`value_cents` for the
// purchase) renders a second "€25 credit" line, only when it genuinely
// differs from the price so a non-flexible gift's identical price/credit
// doesn't show a redundant row.
export function CheckoutGiftSummary({ gift, priceOverrideCents, creditValueCents, locationNameOverride, className = '', variant = 'card' }) {
  const { t, locale } = useLocalization();
  if (!gift) return null;
  const title = giftTitle(gift, locale); // was always English first, also on the NL page
  const imageUrl = resolveGiftImageUrl(gift);
  const locationName = locationNameOverride ?? gift.location?.name;
  const priceCents = priceOverrideCents ?? gift.price_cents;
  // Review 16 Oct #38: a fixed Value Voucher sold below its credit (EUR 50 credit for EUR 45) states the credit next to the price
  // everywhere, so the amount on the voucher is never confused with what is paid.
  const credit = creditValueCents ?? (gift.type === 'value' && !gift.is_flexible_value ? gift.value_cents ?? null : null);
  const showCredit = credit != null && credit !== priceCents;
  const creditLabel = showCredit ? t('gift.detail.credit', '{amount} credit').replace('{amount}', formatEuro(credit)) : null;

  // 'pill' = the 46-screen mock's compact soft row (small thumbnail, title + business, price on the right).
  if (variant === 'pill') {
    return (
      <div className={`flex items-center gap-3.5 rounded-2xl bg-muted p-3 ${className}`} data-testid="gift-summary-pill">
        <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-background">
          {isVoucherGift(gift) ? (
            <VoucherFill gift={gift} businessName={locationName} />
          ) : imageUrl && (
            <Image src={imageUrl} alt="" fill sizes="56px" className="object-cover" unoptimized />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold leading-tight text-navy">{title}</p>
          {locationName && <p className="truncate text-sm text-muted-foreground">{locationName}</p>}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-extrabold text-navy">{formatEuro(priceCents)}</p>
          {showCredit && <p className="text-xs font-medium text-muted-foreground" data-testid="gift-summary-credit">{creditLabel}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className={`flex gap-3.5 overflow-hidden rounded-2xl border border-border bg-background p-3 shadow-sm ${className}`} data-testid="gift-summary-card">
      <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-muted">
        {isVoucherGift(gift) ? (
          <VoucherFill gift={gift} businessName={locationName} />
        ) : imageUrl && (
          <Image
            src={imageUrl}
            alt={title}
            fill
            sizes="80px"
            className="object-cover"
            unoptimized
          />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center space-y-0.5">
        <p className="truncate text-[15px] font-bold leading-tight text-navy">{title}</p>
        {locationName && <p className="truncate text-[13px] text-muted-foreground">{locationName}</p>}
        <p className="text-lg font-extrabold text-navy">{formatEuro(priceCents)}</p>
        {showCredit && (
          <p className="text-xs font-medium text-muted-foreground" data-testid="gift-summary-credit">
            {creditLabel}
          </p>
        )}
      </div>
    </div>
  );
}
