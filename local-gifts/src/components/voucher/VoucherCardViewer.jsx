'use client';

/**
 * Front/Back tabs around the two card sides: the reusable block for every surface that shows a whole Gift card (the W05 preview and
 * modal, My Gift, the recipient view, and later W02/W03). Takes the plain card model from `@/lib/voucher/model`. Tab labels and panel
 * markup follow the W05 screens S06/S07 and S13/S14.
 */
import { useId, useRef, useState } from 'react';
import { VoucherCardBack } from '@/components/voucher/VoucherCardBack';
import { VoucherCardFront } from '@/components/voucher/VoucherCardFront';
import { voucherCopy } from '@/lib/voucher/copy';

export function VoucherCardViewer({ card, locale = 'nl', initialSide = 'front', className }) {
  const [side, setSide] = useState(initialSide);
  const id = useId();
  const tabs = useRef({});
  const t = voucherCopy(locale);
  if (!card) return null;

  const onKeyDown = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next = side === 'front' ? 'back' : 'front';
    setSide(next);
    tabs.current[next]?.focus();
  };

  const tab = (value, label) => (
    <button
      key={value}
      ref={(el) => { tabs.current[value] = el; }}
      type="button"
      role="tab"
      id={`${id}-${value}`}
      aria-selected={side === value}
      aria-controls={`${id}-panel`}
      tabIndex={side === value ? 0 : -1}
      onClick={() => setSide(value)}
      onKeyDown={onKeyDown}
      className={`h-11 flex-1 rounded-lg text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${side === value ? 'bg-primary text-primary-foreground' : 'text-navy hover:bg-muted'}`}
    >
      {label}
    </button>
  );

  return (
    <div className={className}>
      <div role="tablist" aria-label={t('voucher.back_alt', { business_name: card.businessName })} className="mb-3 flex gap-1 rounded-xl border border-border bg-muted/40 p-1">
        {tab('front', t('common.front'))}
        {tab('back', t('common.back_side'))}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${side}`}>
        {side === 'front' ? <VoucherCardFront card={card} locale={locale} /> : <VoucherCardBack card={card} locale={locale} />}
      </div>
    </div>
  );
}
