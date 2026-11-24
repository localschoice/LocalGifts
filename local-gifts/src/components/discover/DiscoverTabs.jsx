'use client';

/**
 * Discover's underline tab bar (UXUI pack mock: active = brand red + 2px
 * underline). Shared by DiscoverShell (Gifts/Places) and DiscoverCardsScreen
 * (LG Card) so the three modes can never drift apart visually again — real
 * navigation (<Link>), not client tab state.
 *
 * "LG Card" is a direct-request third mode the pack's GIFTS | PLACES mock
 * doesn't show; it sits in the same bar with identical styling.
 */
import Link from 'next/link';
import { useLocalization } from '@/providers/LocalizationProvider';

// UI-C01: CADEAUS / PLEKKEN slightly larger and bolder; same place, same red active underline.
const TAB_BASE = 'flex-1 lg:flex-none lg:px-12 border-b-[3px] pb-2.5 pt-1 text-center text-base font-extrabold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

import { LG_CARD_ENABLED } from '@/lib/featureFlags';

export function DiscoverTabs({ active }) {
  const { t } = useLocalization();
  const tabs = [
    { key: 'gifts', href: '/discover', label: t('discover.tabs.gifts', 'Gifts') },
    { key: 'places', href: '/discover/places', label: t('discover.tabs.places', 'Places') },
    ...(LG_CARD_ENABLED ? [{ key: 'cards', href: '/discover/cards', label: t('discover.tabs.cards', 'LG Card') }] : []),
  ];
  return (
    <div className="flex border-b border-border px-4" role="navigation" aria-label="Discover">
      {tabs.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={isActive ? 'page' : undefined}
            className={`${TAB_BASE} ${isActive ? 'border-primary text-primary' : 'border-transparent text-navy/75 hover:text-navy'}`}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
