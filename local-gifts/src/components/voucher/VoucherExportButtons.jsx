'use client';

import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { voucherCopy } from '@/lib/voucher/copy';

/** Front, back and matched-pair downloads. The renderer is imported on demand, so the export code only loads when someone uses it. */
export function VoucherExportButtons({ card, locale = 'nl', className }) {
  const [busy, setBusy] = useState(null);
  const t = voucherCopy(locale);
  if (!card) return null;

  const download = async (side) => {
    setBusy(side);
    try {
      const { renderCardPng, downloadDataUrl } = await import('@/lib/voucher/exportCard');
      const dataUrl = await renderCardPng({ card, locale, side });
      downloadDataUrl(dataUrl, `localgifts-${card.giftId ?? 'gift'}-${side}.png`);
    } catch (err) {
      console.error('[voucher export]', err);
      toast.error(t('voucher.download_failed'));
    } finally {
      setBusy(null);
    }
  };

  const button = (side, label) => (
    <button
      key={side}
      type="button"
      disabled={!!busy}
      onClick={() => download(side)}
      className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2 py-2 text-center text-xs font-semibold text-navy hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
    >
      {busy === side ? <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" /> : <Download className="size-3.5 shrink-0" aria-hidden="true" />}
      {label}
    </button>
  );

  return (
    <div className={className}>
      <div className="grid grid-cols-3 gap-2">
        {button('front', t('voucher.download_front'))}
        {button('back', t('voucher.download_back'))}
        {button('pair', t('voucher.download_pair'))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t('voucher.download_note')}</p>
    </div>
  );
}
