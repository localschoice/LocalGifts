'use client';

/**
 * W03 Remaining balance: what a Value Gift is still worth, beside the card and not on it. The card keeps the original amount and colour for its
 * whole life (a €100 Gift with €7 left stays €100 ivory), so this panel is where the balance lives. The status comes from the server's `voucher`
 * so a refund lock or an Admin block reads the same here as on the card. A Gift that cannot be used shows that instead of an amount: a balance
 * on a blocked Gift is not spendable.
 */
import { formatLongDate } from '@/lib/formatCustomer';
import { fullAmount } from '@/lib/voucher/format';
import { useLocalization } from '@/providers/LocalizationProvider';

const CLOSED_KEY = {
  REDEEMED: ['balance.redeemed', 'Fully redeemed'],
  REFUNDED: ['balance.refunded', 'Refunded'],
  EXPIRED: ['balance.expired', 'Expired'],
  BLOCKED: ['balance.invalid', 'Not redeemable'],
  REFUND_PENDING: ['balance.invalid', 'Not redeemable'],
};

export function VoucherBalancePanel({ data, className = '' }) {
  const { t, locale } = useLocalization();
  const voucher = data.voucher;
  const original = voucher?.original_cents ?? data.value_cents;
  const available = voucher?.remaining_cents ?? data.balance_cents;
  const expiresAt = voucher?.expires_at ?? data.expires_at;
  const closed = CLOSED_KEY[voucher?.status];
  // A used-up or refunded Gift has no validity left; an expired one shows the date it ended.
  const showValidity = !['REDEEMED', 'REFUNDED'].includes(voucher?.status);

  return (
    <dl className={`grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-border bg-muted/40 p-4 ${className}`} data-testid="value-balance-card">
      <div className="min-w-0">
        <dt className="text-xs font-medium text-muted-foreground">{t('balance.available', 'Available balance')}</dt>
        <dd className={`mt-0.5 break-words font-extrabold text-navy ${closed ? 'text-lg' : 'text-3xl leading-tight'}`} data-testid="balance-available">
          {closed ? t(...closed) : fullAmount(available, locale)}
        </dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-muted-foreground">{t('balance.original', 'Original amount')}</dt>
        <dd className="mt-1 break-words text-lg font-bold text-navy" data-testid="balance-original">{fullAmount(original, locale)}</dd>
      </div>
      {showValidity && (
        <div className="col-span-2 min-w-0 border-t border-border pt-3">
          <dt className="text-xs font-medium text-muted-foreground">{t('balance.valid_until', 'Valid until')}</dt>
          <dd className="mt-0.5 text-sm font-bold text-navy" data-testid="balance-valid-until">{expiresAt ? formatLongDate(expiresAt, locale) : t('gift_detail.no_expiry', 'No expiry date')}</dd>
        </div>
      )}
    </dl>
  );
}
