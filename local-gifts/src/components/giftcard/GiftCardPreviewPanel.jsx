'use client';

/**
 * LocalGifts 1.0 section 6 - the buyer's live card preview: Front (what the recipient sees first) and Inside (message on the left, the
 * actual gift on the right). Driven entirely by the props, so it updates as the buyer edits and never holds a draft of its own.
 */
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { useLocalization } from '@/providers/LocalizationProvider';
import { GiftCardFront } from './GiftCardFront';
import { GiftCardInside } from './GiftCardInside';

export function GiftCardPreviewPanel({ theme, title, subtitle, recipientName, senderName, message, gift, locale, className, artVersion = null, code = null }) {
  const { t } = useLocalization();
  const [side, setSide] = useState('front');
  const tab = (key, label) => (
    <button
      key={key}
      type="button"
      role="tab"
      aria-selected={side === key}
      onClick={() => setSide(key)}
      data-testid={`giftcard-tab-${key}`}
      className={cn('min-h-9 flex-1 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', side === key ? 'bg-primary text-primary-foreground' : 'text-navy hover:bg-muted')}
    >
      {label}
    </button>
  );
  return (
    <section aria-label={t('giftcard.preview', 'Card preview')} className={cn('space-y-3', className)} data-testid="giftcard-preview">
      <div role="tablist" aria-label={t('giftcard.preview', 'Card preview')} className="flex gap-1 rounded-full bg-muted p-1">
        {tab('front', t('giftcard.front', 'Front'))}
        {tab('inside', t('giftcard.inside', 'Inside'))}
      </div>
      <div className="rounded-3xl bg-gradient-to-b from-[#FBF1E6] to-background p-4 ring-1 ring-black/5">
        {side === 'front'
          ? <GiftCardFront theme={theme} title={title} subtitle={subtitle} artVersion={artVersion} code={code} className="mx-auto max-w-[300px]" testId="giftcard-front" />
          : <GiftCardInside recipientName={recipientName} senderName={senderName} message={message} gift={gift} locale={locale} interactive={false} artVersion={artVersion} code={code} />}
      </div>
      <p className="text-xs text-muted-foreground">{t('giftcard.preview_note', 'Preview only. Your recipient opens the card themselves.')}</p>
    </section>
  );
}
