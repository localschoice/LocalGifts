'use client';

/**
 * LocalGifts for Kids, Gift page (brief P06): the suitable age and supervision, only when Admin verified them in the Kids review
 * (gift_kids_reviews: min_age / max_age / supervision, sent as `gift.kids` on a world=kids request). Nothing is shown for a field that
 * was not verified; an age is never guessed from an age band. Renders nothing without verified facts.
 */
import { Baby, Users } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

const isAge = (v) => Number.isInteger(v) && v >= 0 && v <= 17;

export function kidsFactsOf(gift) {
  const k = gift?.kids ?? gift?.kids_review ?? null;
  if (!k || typeof k !== 'object') return null;
  const min = isAge(k.min_age) ? k.min_age : null;
  const max = isAge(k.max_age) ? k.max_age : null;
  const supervision = ['required', 'recommended'].includes(k.supervision) ? k.supervision : null;
  if (min == null && max == null && !supervision) return null;
  return { min, max, supervision };
}

export function KidsGiftFacts({ gift, className = '' }) {
  const { t } = useLocalization();
  const facts = kidsFactsOf(gift);
  if (!facts) return null;
  const { min, max, supervision } = facts;
  let age = null;
  if (min != null && max != null) age = t('kids.gift.age_range', 'Ages {min}–{max}').replace('{min}', min).replace('{max}', max);
  else if (min != null) age = t('kids.gift.age_from', 'Ages {age} and up').replace('{age}', min);
  else if (max != null) age = t('kids.gift.age_range', 'Ages {min}–{max}').replace('{min}', 0).replace('{max}', max);
  const chip = 'inline-flex min-h-8 items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-[13px] font-bold text-accent-foreground';
  return (
    <div className={`flex flex-wrap gap-2 ${className}`} data-testid="kids-gift-facts">
      {age && <span className={chip} data-testid="kids-gift-age"><Baby className="size-4" aria-hidden="true" />{age}</span>}
      {supervision && (
        <span className={chip} data-testid="kids-gift-supervision" data-supervision={supervision}>
          <Users className="size-4" aria-hidden="true" />
          {supervision === 'required' ? t('kids.gift.supervised', 'With an adult') : t('kidsp.gift.supervision_recommended', 'Best enjoyed with an adult')}
        </span>
      )}
    </div>
  );
}
