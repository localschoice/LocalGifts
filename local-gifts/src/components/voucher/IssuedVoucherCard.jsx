'use client';

/**
 * A purchased Gift's card with its Front/Back tabs. Downloads are only offered to the holder, the one viewer the code is shown to, and
 * only on a surface that can ask the server first (`downloadSource`): every download re-checks the current status there.
 * 27 Nov 2026 (client item 2): an expired, cancelled or refunded card is shown in grey, with its status as readable text above it and
 * no download action.
 */
import { VoucherCardViewer } from '@/components/voucher/VoucherCardViewer';
import { VoucherExportButtons } from '@/components/voucher/VoucherExportButtons';
import { fromIssuedVoucher } from '@/lib/voucher/model';
import { closedKindOfCard, voucherStatusKey } from '@/lib/voucher/closedStatus';
import { voucherCopy } from '@/lib/voucher/copy';

/** @param {{instanceId?: string, revealToken?: string}} [props.downloadSource] where the download asks for the current voucher */
export function IssuedVoucherCard({ voucher, locale, className, downloadSource }) {
  const card = fromIssuedVoucher(voucher, locale);
  if (!card) return null;
  const closed = closedKindOfCard(card);
  const t = voucherCopy(locale);
  return (
    <div className={className} data-voucher-closed={closed ?? undefined}>
      {closed && (
        <p className="mb-2 flex items-center gap-2 text-sm text-muted-foreground" data-testid="voucher-status-label">
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-foreground/70">{t(`voucher.status.${voucherStatusKey(card)}`)}</span>
          <span>{t('voucher.closed_note')}</span>
        </p>
      )}
      <div className={closed ? 'grayscale opacity-80' : undefined} data-testid={closed ? 'voucher-card-grey' : undefined}>
        <VoucherCardViewer card={card} locale={locale} />
      </div>
      {!closed && card.giftCode && downloadSource && (
        <VoucherExportButtons card={card} locale={locale} source={downloadSource} className="mt-3" />
      )}
    </div>
  );
}
