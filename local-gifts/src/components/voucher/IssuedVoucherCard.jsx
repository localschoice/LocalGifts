'use client';

/** A purchased Gift's card with its Front/Back tabs. Downloads are only offered to the holder, the one viewer the code is shown to. */
import { VoucherCardViewer } from '@/components/voucher/VoucherCardViewer';
import { VoucherExportButtons } from '@/components/voucher/VoucherExportButtons';
import { fromIssuedVoucher } from '@/lib/voucher/model';

export function IssuedVoucherCard({ voucher, locale, className }) {
  const card = fromIssuedVoucher(voucher, locale);
  if (!card) return null;
  return (
    <div className={className}>
      <VoucherCardViewer card={card} locale={locale} />
      {card.giftCode && <VoucherExportButtons card={card} locale={locale} className="mt-3" />}
    </div>
  );
}
