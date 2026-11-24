'use client';

/**
 * #52 update: before checkout the buyer actively chooses the card the Gift comes in - Classic (the existing LocalGifts
 * Gift card) or Wrapped (the Gift Wrapped 2.0 story). Both cost the same fixed EUR 1.99. Only rendered while Wrapped is
 * switched on (featureFlags.LG_WRAPPED); until then every order is a Classic one.
 */
import { Gift, Sparkles } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { formatEuroFull } from '@/lib/formatCustomer';
import { LG_CARD_FEE_CENTS } from '@/lib/constants/gifts';

export function CardStyleChoice({ value, onChange }) {
  const { t } = useLocalization();
  const price = formatEuroFull(LG_CARD_FEE_CENTS);
  const options = [
    { value: 'classic', icon: Gift, title: t('checkout.card.classic', 'Classic Giftcard'), hint: t('checkout.card.classic_hint', 'The LocalGifts Gift card you know, with your message.') },
    { value: 'wrapped', icon: Sparkles, title: t('checkout.card.wrapped', 'Wrapped Giftcard'), hint: t('checkout.card.wrapped_hint', 'A personal story to open, with your message, a vibe and an optional video.') },
  ];
  return (
    <div className="space-y-3" data-testid="card-style-choice">
      <h3 className="text-base font-bold text-navy">{t('checkout.card.title', 'Choose your card')}</h3>
      <div role="radiogroup" aria-label={t('checkout.card.title', 'Choose your card')} className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => {
          const selected = value === o.value;
          const Icon = o.icon;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`card-style-${o.value}`}
              onClick={() => onChange(o.value)}
              className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${selected ? 'border-primary bg-accent' : 'border-transparent bg-muted hover:bg-muted/70'}`}
            >
              <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={`text-[15px] ${selected ? 'font-semibold' : 'font-medium'} text-navy`}>{o.title}</span>
                  <span className="shrink-0 text-sm font-bold text-navy">{price}</span>
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{o.hint}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
