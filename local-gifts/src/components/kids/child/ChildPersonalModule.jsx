'use client';

/**
 * LocalGifts for Kids phase 2: the one personal module of Kids Home (P01) and For you (P05) in child mode. Priority: a Gift still to
 * unwrap > an unfinished surprise > nothing (hidden; no generic filler). Links straight to the exact object.
 */
import Link from 'next/link';
import { Gift, Palette, ChevronRight } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useChildPersonalModule } from '@/hooks/useKidsChild';
import { giftTitle } from '@/lib/giftTitle';

export function childDraftHref(draft) {
  return `/kids/gift/${encodeURIComponent(draft.gift_id)}?intent=give&draft=${encodeURIComponent(draft.id)}`;
}

export function ChildPersonalModule({ className = '' }) {
  const { t, locale } = useLocalization();
  const personal = useChildPersonalModule();
  if (!personal) return null;
  const isGift = personal.type === 'gift';
  const href = isGift ? `/kids/my-gifts/${encodeURIComponent(personal.gift.instance_id)}` : childDraftHref(personal.draft);
  const title = isGift ? t('kids.wallet.new', 'A surprise is waiting for you!') : t('kidsc.module.draft', 'Finish your surprise');
  const sub = isGift
    ? (personal.gift.sender_first_name ? t('kids.wallet.from', 'From {sender}').replace('{sender}', personal.gift.sender_first_name) : t('kids.wallet.unwrap', 'Unwrap your gift'))
    : (giftTitle(personal.draft.gift, locale) || t('kids.creations.continue', 'Keep creating'));
  const Icon = isGift ? Gift : Palette;
  return (
    <Link
      href={href}
      className={`flex items-center gap-3 rounded-2xl bg-accent p-4 shadow-sm ring-1 ring-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}
      data-testid="kids-child-module"
      data-module={personal.type}
    >
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Icon className="size-6" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-extrabold leading-tight text-foreground">{title}</span>
        <span className="mt-0.5 block truncate text-sm font-semibold text-[var(--primary-text)]">{sub}</span>
      </span>
      <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}
