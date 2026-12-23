'use client';

/**
 * Give 2.0 / GMC R2 - results: the customer's REAL choices as chips (Wishes, relationship, occasion, budget, location).
 * Desktop: white "Your choices" card with an Edit link (no sort - ranking is fixed by the approved rules).
 * Phone: a horizontally scrolling row; Wishes / relationship / occasion carry an X that removes that choice (the store change
 * re-queries). Budget is mandatory and the location is changed via its own screen, so neither has an X.
 */
import Link from 'next/link';
import { SlidersHorizontal, Pencil, X, Sparkles, Heart, CalendarDays, Wallet, MapPin, Gift } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGive3Store } from '@/stores/give3Store';
import { give3Label } from '@/hooks/useGive3';
import { budgetLabel } from '@/lib/give3Budget';
import { cn } from '@/lib/utils';
import { ITEM_SMALL, SPRING, SPRING_POP, TAP, TAP_SMALL, useGive3Enter, useGive3Stagger } from '@/lib/give3Motion';
import { selectionDisplayLabel } from '@/lib/headerLocation';
import { useWorld } from '@/hooks/useWorld';

const MotionLink = motion.create(Link);
const CHIP_ITEM = { ...ITEM_SMALL, exit: { opacity: 0, scale: 0.8, transition: { duration: 0.15 } } };

const byKey = (list, key) => (list ?? []).find((x) => x.key === key);
const ICONS = { wish: Sparkles, relationship: Heart, occasion: CalendarDays, budget: Wallet, location: MapPin, moment: Gift, preference: Sparkles };

export function useGive3ResultChoices(s, tax, referencePoint) {
  const { locale, t } = useLocalization();
  const L = (item) => give3Label(item, locale);
  const items = [];
  // LocalGifts 1.0: the Moment (not removable - results need one) and the chosen preference chips (each removable).
  const moment = byKey(tax?.moments, s.momentKey);
  if (moment) items.push({ id: 'moment', kind: 'moment', label: L(moment) || s.momentKey });
  for (const key of s.preferenceKeys) {
    const p = byKey(tax?.preferences, key);
    items.push({ id: `pref-${key}`, kind: 'preference', label: L(p) || key, remove: () => useGive3Store.getState().togglePreference(key) });
  }
  for (const code of s.explicitWishCodes) {
    const w = (tax?.wishes ?? []).find((x) => x.code === code);
    items.push({ id: `wish-${code}`, kind: 'wish', label: (w ? L(w) : '') || code, remove: () => useGive3Store.getState().toggleWish(code) });
  }
  if (s.relationshipKey) {
    const label = L(byKey(tax?.relationships, s.relationshipKey)) || s.relationshipKey;
    items.push({ id: 'relationship', kind: 'relationship', label, remove: () => useGive3Store.getState().setRelationship(s.relationshipKey) });
  }
  if (s.occasionKey) {
    const label = L(byKey(tax?.occasions, s.occasionKey)) || s.occasionKey;
    items.push({ id: 'occasion', kind: 'occasion', label, remove: () => useGive3Store.getState().setOccasion(s.occasionKey) });
  }
  const budget = budgetLabel(s.budget, locale);
  if (budget) items.push({ id: 'budget', kind: 'budget', label: budget });
  if (referencePoint?.label) items.push({ id: 'location', kind: 'location', label: selectionDisplayLabel(referencePoint, t), href: '/give/location' });
  return items;
}

function Chip({ item, removable }) {
  const { t } = useLocalization();
  const { href } = useWorld();
  const Icon = ICONS[item.kind];
  const base = 'inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm lg:min-h-8 lg:px-3 lg:py-1 lg:text-[13px] font-medium';
  const tone = item.kind === 'budget' ? 'bg-accent text-primary ring-1 ring-primary/20' : 'bg-muted text-navy';
  const inner = (
    <>
      <Icon className={cn('size-4 shrink-0', item.kind === 'budget' ? 'text-primary' : 'text-primary/80')} aria-hidden="true" />
      <span className="truncate">{item.label}</span>
    </>
  );
  if (item.href) {
    return (
      <MotionLink href={href(item.href)} whileTap={TAP} data-testid={`give3-chip-${item.kind}`} aria-label={t('give3.res2.choice_location', 'Location: {place}. Change').replace('{place}', item.label)} className={cn(base, tone, 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary')}>
        {inner}
      </MotionLink>
    );
  }
  return (
    <span data-testid={`give3-chip-${item.kind}`} className={cn(base, tone, removable && item.remove && 'pr-1')}>
      {inner}
      {removable && item.remove && (
        <motion.button
          type="button"
          whileTap={TAP_SMALL}
          onClick={item.remove}
          aria-label={t('give3.res2.choice_remove', 'Remove {name}').replace('{name}', item.label)}
          data-testid={`give3-chip-remove-${item.id}`}
          className="relative flex size-6 shrink-0 items-center justify-center rounded-full text-primary before:absolute before:-inset-2.5 before:content-[''] hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <X className="size-3.5" aria-hidden="true" />
        </motion.button>
      )}
    </span>
  );
}

export function Give3ResultChoicesPanel({ items }) {
  const { t } = useLocalization();
  const { href } = useWorld();
  const enter = useGive3Enter();
  const stagger = useGive3Stagger(items.length, { delay: 0.1 });
  return (
    <motion.div {...enter(0.04)} className="hidden items-center gap-3 rounded-2xl bg-background px-4 py-2.5 shadow-sm ring-1 ring-black/5 lg:flex" data-testid="give3-choices-panel">
      <p className="flex shrink-0 items-center gap-2 text-[15px] font-bold text-navy">
        <SlidersHorizontal className="size-5 text-primary" aria-hidden="true" />
        {t('give3.res2.choices_label', 'Your choices:')}
      </p>
      <motion.ul {...stagger} className="flex min-w-0 flex-1 flex-wrap gap-2">
        {items.map((it) => <motion.li key={it.id} variants={ITEM_SMALL} className="max-w-full"><Chip item={it} /></motion.li>)}
      </motion.ul>
      <MotionLink href={href('/give/edit')} whileTap={TAP} data-testid="give3-edit" className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <Pencil className="size-4" aria-hidden="true" />
        {t('give3.res.edit', 'Edit choices')}
      </MotionLink>
    </motion.div>
  );
}

/** Phone chips: fade/stagger in; removing one shrinks it out and the others slide over (layout animation). */
export function Give3ResultChoicesRow({ items }) {
  const stagger = useGive3Stagger(items.length, { delay: 0.08 });
  return (
    <motion.ul {...stagger} className="-mx-6 flex gap-2 overflow-x-auto px-6 pb-1 lg:hidden" data-testid="give3-choices-row">
      <AnimatePresence initial={false}>
        {items.map((it) => (
          <motion.li key={it.id} layout="position" variants={CHIP_ITEM} exit="exit" transition={{ layout: SPRING }} className="shrink-0">
            <Chip item={it} removable />
          </motion.li>
        ))}
      </AnimatePresence>
    </motion.ul>
  );
}
