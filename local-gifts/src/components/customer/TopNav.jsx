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
import { placeLabel } from '@/lib/storeAddress';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef } from 'react';
import { Search, Heart, MapPin, ChevronDown, CalendarHeart } from 'lucide-react';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { LOGGED_IN_TABS, LOGGED_OUT_TABS } from './BottomNav';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';

/**
 * #36: keeps the place name whole in the header pill. When it does not fit at the pill's own font size (a long name on a narrow phone)
 * the font steps down 1px at a time, to 11px at most; only then is it truncated. Re-measured on resize and when the place changes.
 */
function useFitText(text) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      el.style.fontSize = '';
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth && size > 11) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el.closest('header') ?? el);
    return () => ro.disconnect();
  }, [text]);
  return ref;
}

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
  // #36: the place only ("Haarlem"); no place yet (loading or the lookup failed): a neutral "Locatie" instead of a bare "…".
  const place = placeLabel(referenceLabel);
  const placeRef = useFitText(place);

  return (
    <header className={`sticky top-0 z-20 h-14 items-center justify-between gap-1 bg-background px-3 max-[339px]:gap-0.5 min-[360px]:gap-2 min-[360px]:px-4 sm:gap-3 lg:gap-6 lg:flex lg:h-16 lg:border-b lg:border-border lg:px-8 ${hideOnPhone ? 'hidden' : 'flex'}`}>
      <Link href="/home" className="flex shrink-0 items-center gap-2" aria-label="LocalGifts, Home">
        <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={217} height={66} priority className="h-7 w-auto object-contain max-[370px]:h-6 max-[340px]:h-5 min-[400px]:h-8 sm:h-9 lg:h-10 mix-blend-multiply" />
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

      <div className="flex min-w-0 items-center justify-end gap-0.5 sm:gap-1">
        {/* #36: on phones (below 640 px) the NL | EN buttons, the calendar and the pill padding give up a few px so the place name fits */}
        <CustomerLanguageToggle className="shrink-0 max-sm:[&>button]:px-1.5 sm:mr-1" />
        {!pathname.startsWith('/calendar') && (
          <Link
            href={session ? '/calendar' : '/sign-in?next=/calendar&from=calendar'}
            aria-label={t('profile.nav.calendar', 'Gift Calendar')}
            data-testid="nav-calendar"
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:size-9 sm:size-10"
          >
            <CalendarHeart className="size-5" aria-hidden="true" />
          </Link>
        )}
        {isHome && (
          <Link
            href="/discover/location"
            title={place || undefined} data-testid="nav-location-pill" className={`flex h-10 min-w-0 max-w-[12rem] shrink items-center gap-0.5 rounded-full border border-border bg-background px-1.5 text-sm font-semibold max-[339px]:px-1 shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:gap-1 sm:px-2.5 sm:gap-1.5 sm:px-3 lg:max-w-[14rem] lg:px-3.5`}
          >
            <MapPin className="size-3.5 shrink-0 text-primary sm:size-4" aria-hidden="true" />
            <span ref={placeRef} className={`min-w-0 truncate ${place ? '' : 'font-medium text-muted-foreground'}`} data-testid="nav-location-label">{place || t('preferences.location', 'Location')}</span>
            <ChevronDown className="size-3 shrink-0 text-muted-foreground sm:size-3.5 sm:size-4" aria-hidden="true" />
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
