'use client';

/**
 * Give 2.0 / GMC R2 - results: "You might also love exploring" - REAL further matches from the same ranked pool (`explore_more`).
 * Desktop: compact horizontal cards in a row (carousel arrows only when they overflow). Phone: small cards in a scrolling row.
 * Never mixes in the above-budget alternative (that keeps its own section).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react';
import { motion } from 'motion/react';
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { giftDetailHref } from '@/lib/giftAmounts';
import { useWorld } from '@/hooks/useWorld';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGive3Store } from '@/stores/give3Store';
import { giveResultPrice, giveResultTitle } from './Give3ResultCard';
import { ITEM, HOVER_LIFT, TAP, TAP_SMALL, useGive3Enter, useGive3Stagger } from '@/lib/give3Motion';
import { track } from '@/lib/tracking';

const MotionLink = motion.create(Link);

function Thumb({ gift, sizes }) {
  const url = resolveGiftImageUrl(gift);
  if (isVoucherGift(gift)) return <VoucherFill gift={gift} />;
  if (url) return <Image src={url} alt="" fill sizes={sizes} className="object-cover" unoptimized />;
  return <div className="flex h-full w-full items-center justify-center text-muted-foreground/30"><ImageOff className="size-6" aria-hidden="true" /></div>;
}

function ExploreCard({ gift, categoryLabel }) {
  const { t, locale } = useLocalization();
  const { href: worldHref } = useWorld();
  const title = giveResultTitle(gift, locale);
  const { label: price } = giveResultPrice(gift, t);
  const business = gift.business?.name;
  return (
    <MotionLink
      href={worldHref(giftDetailHref({ ...gift, id: gift.gift_id }))}
      onClick={() => { useGive3Store.getState().setSelectedGift(gift.gift_id); track('give_result_clicked', { gift_id: gift.gift_id, list: 'explore' }); }}
      whileHover={HOVER_LIFT}
      whileTap={{ scale: 0.98 }}
      data-testid="give3-explore-card"
      data-gift-id={gift.gift_id}
      aria-label={`${t('give3.res2.explore_action', 'Explore')}: ${title}`}
      className="group flex h-full min-h-[88px] items-center gap-3 rounded-2xl bg-background p-3 shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-muted">
        <Thumb gift={gift} sizes="64px" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="truncate text-xs font-semibold text-primary">{categoryLabel || business}</p>
        <p className="truncate text-[13px] font-bold text-navy">{[business, title].filter(Boolean).join(' - ')}</p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="text-sm font-extrabold text-navy">{price}</span>
          <span className="text-xs font-bold text-primary group-hover:underline">{t('give3.res2.explore_action', 'Explore')}</span>
        </div>
      </div>
    </MotionLink>
  );
}

function SmallCard({ gift, categoryLabel }) {
  const { t, locale } = useLocalization();
  const { href: worldHref } = useWorld();
  const title = giveResultTitle(gift, locale);
  const { label: price } = giveResultPrice(gift, t);
  return (
    <MotionLink
      href={worldHref(giftDetailHref({ ...gift, id: gift.gift_id }))}
      onClick={() => { useGive3Store.getState().setSelectedGift(gift.gift_id); track('give_result_clicked', { gift_id: gift.gift_id, list: 'explore' }); }}
      whileTap={{ scale: 0.98 }}
      data-testid="give3-explore-card"
      data-gift-id={gift.gift_id}
      className="flex h-full flex-col overflow-hidden rounded-2xl bg-background shadow-sm ring-1 ring-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="relative aspect-2/1 w-full overflow-hidden bg-muted">
        <Thumb gift={gift} sizes="260px" />
        {categoryLabel && <span className="absolute bottom-2 left-2 max-w-[85%] truncate rounded-md bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-navy">{categoryLabel}</span>}
      </div>
      <div className="flex flex-1 flex-col gap-0.5 px-3 pb-3 pt-2.5">
        <p className="line-clamp-1 text-[15px] font-bold text-navy">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{gift.business?.name}</p>
        <div className="mt-auto flex items-center justify-between pt-2">
          <span className="text-sm font-extrabold text-navy">{price}</span>
          <span className="rounded-full bg-accent px-3 py-1 text-xs font-bold text-primary">{t('give3.res2.explore_details', 'Details')}</span>
        </div>
      </div>
    </MotionLink>
  );
}

export function Give3ResultExplore({ gifts, categoryOf, onSeeAll }) {
  const { t } = useLocalization();
  const scroller = useRef(null);
  const enter = useGive3Enter();
  const stagger = useGive3Stagger(gifts?.length ?? 0, { step: 0.06, delay: 0.1 });
  const [overflow, setOverflow] = useState(false);
  const measure = useCallback(() => {
    const el = scroller.current;
    if (el) setOverflow(el.scrollWidth > el.clientWidth + 4);
  }, []);
  useEffect(() => {
    measure();
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, gifts]);

  if (!gifts?.length) return null;
  const by = (dir) => scroller.current?.scrollBy({ left: dir * scroller.current.clientWidth * 0.9, behavior: 'smooth' });

  return (
    <motion.section {...enter(0.15)} aria-labelledby="give3-explore-h" className="space-y-3 border-t border-border/60 pt-5" data-testid="give3-explore">
      <div className="flex items-center justify-between gap-3">
        <h2 id="give3-explore-h" className="text-lg font-extrabold text-navy lg:text-xl">
          <span className="hidden lg:inline">{t('give3.res2.explore_title', 'You might also love exploring')}</span>
          <span className="lg:hidden">{t('give3.res2.explore_title_short', 'You might also like')}</span>
        </h2>
        <motion.button type="button" whileTap={TAP} onClick={onSeeAll} data-testid="give3-explore-seeall" className="flex min-h-11 items-center gap-1 text-sm font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:hidden">
          {t('give3.res2.explore_see_all', 'See all')}
          <ChevronRight className="size-4" aria-hidden="true" />
        </motion.button>
        {overflow && (
          <div className="hidden gap-2 lg:flex">
            <motion.button type="button" whileTap={TAP_SMALL} onClick={() => by(-1)} aria-label={t('give3.res2.explore_prev', 'Previous gifts')} className="flex size-11 items-center justify-center rounded-full bg-muted text-navy hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <ChevronLeft className="size-5" aria-hidden="true" />
            </motion.button>
            <motion.button type="button" whileTap={TAP_SMALL} onClick={() => by(1)} aria-label={t('give3.res2.explore_next', 'Next gifts')} className="flex size-11 items-center justify-center rounded-full bg-muted text-navy hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <ChevronRight className="size-5" aria-hidden="true" />
            </motion.button>
          </div>
        )}
      </div>
      {/* Phone: small vertical cards. */}
      <motion.ul {...stagger} className="-mx-6 flex snap-x gap-3 overflow-x-auto px-6 pb-2 lg:hidden" data-testid="give3-explore-row-m">
        {gifts.map((g) => (
          <motion.li key={g.gift_id} variants={ITEM} className="w-[72%] max-w-[280px] shrink-0 snap-start">
            <SmallCard gift={g} categoryLabel={categoryOf(g)} />
          </motion.li>
        ))}
      </motion.ul>
      {/* Desktop: compact horizontal cards, 3 per view (4 on 2xl). */}
      <motion.ul ref={scroller} {...stagger} className="hidden snap-x gap-3 overflow-x-auto pb-2 lg:flex" data-testid="give3-explore-row">
        {gifts.map((g) => (
          <motion.li key={g.gift_id} variants={ITEM} className="w-[calc((100%-1.5rem)/3)] shrink-0 snap-start xl:w-[calc((100%-2.25rem)/4)]">
            <ExploreCard gift={g} categoryLabel={categoryOf(g)} />
          </motion.li>
        ))}
      </motion.ul>
    </motion.section>
  );
}
