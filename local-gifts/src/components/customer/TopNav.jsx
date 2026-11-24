'use client';

/**
 * TopNav — sticky top header shown on the customer app's index/tab pages
 * (Discover, My Gifts, Given, Favorites, Profile and their own sub-tabs),
 * mirroring how BottomNav.jsx is scoped to the same (shell) route group —
 * detail/checkout/reveal/use/auth/state screens sit outside this group and
 * never show it, same split BottomNav already established.
 *
 * Logo file per direct user instruction: public/brand/localgifts-logo.svg (13 Nov 2026 SVG; was logo-v2.png) (not the merchant
 * app's own LOCALGIFTS wordmark markup used inside individual mock-matched
 * pages, e.g. gift/[id]/page.js's header — this is the shell-level nav).
 *
 * UXUI pack (Consumer UX Handoff, 6 Oct 2026) — phone: logo left-aligned,
 * with a red search icon at the right on the Discover screens (mock 2), and
 * search + heart on the Give start screen (Give mock 1); the search icon
 * goes to the dedicated search route. The Give wizard's own steps bring
 * their own back/progress header on phone, so the logo bar is hidden there.
 *
 * Desktop (`lg`+): a wide screen shouldn't get a phone tab bar stretched
 * across it, so the same tabs the BottomNav shows move into this header as
 * inline links (BottomNav is `lg:hidden`), and the header is always shown.
 */
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Search, Heart, MapPin, ChevronDown, CalendarHeart } from 'lucide-react';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { LOGGED_IN_TABS, LOGGED_OUT_TABS } from './BottomNav';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';

export function TopNav() {
  const pathname = usePathname();
  const { t } = useLocalization();
  const { session } = useCustomerAuth();
  const tabs = session ? LOGGED_IN_TABS : LOGGED_OUT_TABS;
  const showSearch = pathname.startsWith('/discover') && pathname !== '/discover/search';
  // Give start (mock: logo left, search + heart right). Every other /give/*
  // screen brings its own back/progress header on phone instead of the logo bar.
  const isGiveStart = pathname === '/give';
  // Review #2 — Home's location selector lives in the header (mock: logo left,
  // city pill right). Same discoverStore point Discover/Places use; opens the
  // database-driven city list + Near me (LocationSheet).
  const isHome = pathname === '/home';
  const referenceLabel = useDiscoverStore((s) => s.referencePoint?.label);
  const hideOnPhone = pathname.startsWith('/give/');

  return (
    <header className={`sticky top-0 z-20 h-14 items-center justify-between gap-3 bg-background px-4 lg:gap-6 lg:flex lg:h-16 lg:border-b lg:border-border lg:px-8 ${hideOnPhone ? 'hidden' : 'flex'}`}>
      <Link href="/home" className="flex shrink-0 items-center gap-2" aria-label="LocalGifts, Home">
        <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={217} height={66} priority className="h-9 w-auto object-contain lg:h-10 mix-blend-multiply" />
      </Link>

      {/* Desktop nav — same destinations as the phone BottomNav */}
      <nav aria-label="Primary" className="hidden flex-1 items-center justify-center gap-1 lg:flex">
        {tabs.map(({ key, labelKey, fallback, href, activeMatch }) => {
          const active = activeMatch ? activeMatch(pathname) : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={key}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active ? 'bg-accent text-primary' : 'text-neutral-600 hover:bg-muted hover:text-foreground'
              }`}
            >
              {t(labelKey, fallback)}
            </Link>
          );
        })}
      </nav>

      <div className="flex min-w-0 items-center justify-end gap-1">
        <CustomerLanguageToggle className="mr-1 shrink-0" />
        {!pathname.startsWith('/calendar') && (
          <Link
            href={session ? '/calendar' : '/sign-in?next=/calendar&from=calendar'}
            aria-label={t('profile.nav.calendar', 'Gift Calendar')}
            data-testid="nav-calendar"
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <CalendarHeart className="size-5" aria-hidden="true" />
          </Link>
        )}
        {isHome && (
          <Link
            href="/discover/location"
            className="flex h-10 min-w-0 max-w-[11rem] shrink items-center gap-1.5 rounded-full border border-border bg-background px-3 text-sm font-semibold shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:px-3.5"
          >
            <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{referenceLabel ?? '…'}</span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        )}
        {isGiveStart && (
          <>
            <Link href="/discover/search" aria-label={t('discover.search_placeholder', 'Search gifts or places')} className="flex size-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <Search className="size-5" aria-hidden="true" />
            </Link>
            <Link href="/favorites" aria-label={t('nav.favorites', 'Favorites')} className="flex size-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <Heart className="size-5" aria-hidden="true" />
            </Link>
          </>
        )}
        {showSearch && (
          <Link
            href="/discover/search"
            aria-label={t('discover.search_placeholder', 'Search gifts or places')}
            className="flex size-10 items-center justify-center rounded-full text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Search className="size-5" aria-hidden="true" />
          </Link>
        )}
      </div>
    </header>
  );
}
