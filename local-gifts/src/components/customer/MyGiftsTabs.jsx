'use client';

/**
 * My Gifts header + the three tabs Ontvangen / Zelf gekocht / Gegeven (no History tab; brief 10 Nov). Real navigation via <Link>,
 * one URL per tab.
 *
 * ONE MASTER 13 Nov 2026 §10 / V5-V6: the decorative gift box with the red ribbon returns top-right of the heading (the existing
 * `public/home/find-the-gift.png` artwork, its pink backdrop softened into the page with a radial mask - the file itself is untouched),
 * and each tab carries its icon. Title, subtitle and tab order are unchanged.
 */
import Link from 'next/link';
import Image from 'next/image';
import { Gift, Wallet, Send } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useWorld } from '@/hooks/useWorld';

export function MyGiftsTabs({ active }) {
  const { t } = useLocalization();
  // LocalGifts for Kids: same wallet (the signed-in adult's Gifts), titled "Mijn cadeautjes" / "My gifts", tabs stay under /kids.
  const { kids, href: worldHref } = useWorld();

  const TABS = [
    { key: 'received', icon: Gift, label: t('nav.gift.tabs.received', 'Received'), href: worldHref('/my-gifts') },
    { key: 'bought', icon: Wallet, label: t('nav.gift.tabs.bought', 'Bought'), href: worldHref('/my-gifts/bought') },
    { key: 'given', icon: Send, label: t('nav.gift.tabs.given', 'Given'), href: worldHref('/my-gifts/given') },
  ];
  const title = kids ? t('kids.wallet.title', 'My gifts') : t('nav.gift.page_title', 'My Gifts');

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-4 sm:px-6">
      <div className="relative min-h-[96px] pr-28 sm:pr-40">
        <h1 className="text-[28px] font-extrabold leading-[1.1] tracking-tight text-navy sm:text-[32px]" data-testid="mygifts-title">{title}</h1>
        <p className="mt-1.5 text-[15px] text-muted-foreground">{kids ? t('kids.wallet.subtitle', 'Given especially to you.') : t('nav.gift.subtitle', 'Your gifts, always at hand.')}</p>
        <div
          className="pointer-events-none absolute -right-2 -top-3 size-[118px] sm:size-[150px]"
          style={{ WebkitMaskImage: 'radial-gradient(closest-side, #000 62%, transparent 100%)', maskImage: 'radial-gradient(closest-side, #000 62%, transparent 100%)' }}
          aria-hidden="true"
          data-testid="mygifts-giftbox"
        >
          <Image src="/home/find-the-gift.png" alt="" fill sizes="150px" className="object-contain" priority />
        </div>
      </div>

      <nav aria-label={title} className="mt-3" data-testid="mygifts-tabs">
        <div className="grid grid-cols-3 gap-2 text-[13px] font-bold sm:flex sm:gap-2.5 sm:text-sm">
          {TABS.map(({ key, icon: Icon, label, href }) => (
            <Link
              key={key}
              href={href}
              aria-current={active === key ? 'true' : undefined}
              className={`flex h-11 items-center justify-center gap-1.5 rounded-full px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:px-5 ${
                active === key ? 'bg-accent text-primary' : 'bg-muted text-navy hover:bg-muted/70'
              }`}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{label}</span>
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
