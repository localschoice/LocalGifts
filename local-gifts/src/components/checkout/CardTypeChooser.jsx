'use client';

/**
 * Gift Reveal & Invite integration (client brief FINAL V9, 3 Dec 2026, section 2 + Step 2 mock-up): the card-type choice on Step 2.
 *   variant="cards"     no saved selection: two clear choices (Persoonlijke kaart / Uitnodiging), none preselected, "Beide inbegrepen bij
 *                       de Gift service (€1,99)." and the existing skip link.
 *   variant="compact"   after a choice (or on re-entry with a saved one): the same two choices as a compact horizontal selector that stays
 *                       available in every internal stage. Choosing never asks for confirmation and never changes the page.
 */
import { motion, useReducedMotion } from 'motion/react';
import { CalendarHeart, Check, ChevronRight, Info, MailOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CARD_TYPE } from '@/lib/invite/giftInvitation';

const TYPES = [
  { key: CARD_TYPE.CARD, icon: MailOpen, label: ['gi.type.card', 'Personal card'], text: ['gi.type.card_text', 'Surprise someone with a personal message.'] },
  { key: CARD_TYPE.INVITATION, icon: CalendarHeart, label: ['gi.type.invite', 'Invitation'], text: ['gi.type.invite_text', 'Invite someone to enjoy something fun together.'] },
];

export function CardTypeChooser({ value, onChange, t, variant = 'cards', onSkip = null }) {
  const reduce = useReducedMotion();
  if (variant === 'compact') {
    return (
      <div role="radiogroup" aria-label={t('gi.type.label', 'Card type')} className="grid grid-cols-2 gap-2" data-testid="card-type-selector">
        {TYPES.map(({ key, icon: Icon, label }) => {
          const on = value === key;
          return (
            <motion.button
              key={key}
              layoutId={reduce ? undefined : `card-type-${key}`}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => { if (!on) onChange(key); }}
              className={cn(
                'flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-full border px-2.5 text-[13.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                on ? 'border-primary/30 bg-accent text-primary' : 'border-border bg-background text-navy hover:bg-muted/60',
              )}
              data-testid={`card-type-${key}`}
              data-selected={on ? 'true' : 'false'}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{t(...label)}</span>
              {on && <Check className="size-4 shrink-0 rounded-full bg-primary p-0.5 text-primary-foreground" strokeWidth={3} aria-hidden="true" />}
            </motion.button>
          );
        })}
      </div>
    );
  }
  return (
    <div className="space-y-3" data-testid="card-type-choice">
      <div role="radiogroup" aria-label={t('gi.type.label', 'Card type')} className="space-y-3">
        {TYPES.map(({ key, icon: Icon, label, text }) => (
          <motion.button
            key={key}
            layoutId={reduce ? undefined : `card-type-${key}`}
            type="button"
            role="radio"
            aria-checked={false}
            onClick={() => onChange(key)}
            className="flex w-full items-center gap-4 rounded-2xl border border-border bg-card px-4 py-4 text-left shadow-xs transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            data-testid={`card-type-${key}`}
            data-selected="false"
          >
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent text-primary"><Icon className="size-7" strokeWidth={1.8} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-extrabold leading-snug text-navy">{t(...label)}</span>
              <span className="mt-0.5 block text-[14px] leading-snug text-navy/70">{t(...text)}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-primary" aria-hidden="true" />
          </motion.button>
        ))}
      </div>
      <p className="flex items-center gap-2 px-1 text-[13px] text-navy/75" data-testid="card-type-included">
        <Info className="size-4 shrink-0" aria-hidden="true" />{t('gi.included', 'Both included in the Gift service (€1.99).')}
      </p>
      {onSkip && (
        <button type="button" onClick={onSkip} className="mx-auto mt-6 block min-h-11 text-[14px] text-navy/70 underline underline-offset-2 hover:text-navy" data-testid="card-skip">
          {t('pf.co30.skip', 'Skip personalisation')}
        </button>
      )}
    </div>
  );
}
