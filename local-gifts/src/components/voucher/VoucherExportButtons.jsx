'use client';

import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';
import { voucherCopy } from '@/lib/voucher/copy';
import { fromIssuedVoucher } from '@/lib/voucher/model';
import { downloadBlockedKey } from '@/lib/voucher/closedStatus';

/** Asks the server for the voucher as it is now (27 Nov 2026, client item 2). Throws the axios error on a refusal. */
async function fetchCurrentVoucher(source) {
  const res = source.revealToken
    ? await lgCustomerApi.revealVoucherDownload(source.revealToken)
    : await lgCustomerApi.myGiftVoucherDownload(source.instanceId);
  return res.data?.voucher ?? null;
}

/**
 * Front, back and matched-pair downloads. The renderer is imported on demand, so the export code only loads when someone uses it.
 * Every click first checks the current status on the server; an expired, cancelled or refunded Gift gets a readable message instead of
 * a file, and the page data is refreshed so the card turns grey.
 */
export function VoucherExportButtons({ card, locale = 'nl', source, className }) {
  const [busy, setBusy] = useState(null);
  const [blocked, setBlocked] = useState(null);
  const queryClient = useQueryClient();
  const t = voucherCopy(locale);
  if (!card || !source) return null;

  const download = async (side) => {
    setBusy(side);
    let current;
    try {
      const voucher = await fetchCurrentVoucher(source);
      current = fromIssuedVoucher(voucher, locale);
      if (!current?.giftCode) throw Object.assign(new Error('no code'), { response: { data: { code: 'voucher_unavailable' } } });
    } catch (err) {
      const code = err?.response?.data?.code;
      if (code) {
        const message = t(downloadBlockedKey(code));
        setBlocked(message);
        toast.error(message);
        // the page refetches, so it shows the current (grey) status
        queryClient.invalidateQueries({ queryKey: source.revealToken ? ['reveal'] : ['my-gift-detail', source.instanceId] });
      } else {
        toast.error(t('voucher.download_failed'));
      }
      setBusy(null);
      return;
    }
    try {
      const { renderCardPng, downloadDataUrl } = await import('@/lib/voucher/exportCard');
      const dataUrl = await renderCardPng({ card: current, locale, side });
      downloadDataUrl(dataUrl, `localgifts-${current.giftId ?? 'gift'}-${side}.png`);
    } catch (err) {
      console.error('[voucher export]', err);
      toast.error(t('voucher.download_failed'));
    } finally {
      setBusy(null);
    }
  };

  if (blocked) {
    return (
      <p role="alert" className={`rounded-xl bg-muted px-3 py-3 text-sm text-muted-foreground ${className ?? ''}`} data-testid="voucher-download-blocked">
        {blocked}
      </p>
    );
  }

  const button = (side, label) => (
    <button
      key={side}
      type="button"
      disabled={!!busy}
      onClick={() => download(side)}
      data-testid={`voucher-download-${side}`}
      className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2 py-2 text-center text-xs font-semibold text-navy hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
    >
      {busy === side ? <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" /> : <Download className="size-3.5 shrink-0" aria-hidden="true" />}
      {label}
    </button>
  );

  return (
    <div className={className} data-testid="voucher-download">
      <div className="grid grid-cols-3 gap-2">
        {button('front', t('voucher.download_front'))}
        {button('back', t('voucher.download_back'))}
        {button('pair', t('voucher.download_pair'))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t('voucher.download_note')}</p>
    </div>
  );
}
