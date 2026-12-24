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
 * 27 Nov 2026 (client brief "Header, navigation & logos", FINAL): one header for every shell screen with five controls -
 * logo (Home, 30% of the phone width = 117 px at 390), Gift Calendar, Light/Dark toggle, location (red pin above the label, opens the
 * existing selector) and the menu button (right-side panel, ConsumerMenu.jsx). The NL | EN switch moved into the menu; the search /
 * favourites shortcuts left the header (Discover keeps its own search field, Favourites is in Profile). Every control is a 44 x 44 px target.
 *
 * 30 Nov 2026 (client brief "Header refinement"): logo left, then a subtle vertical line and the location selector right next to it
 * (1 Dec 2026, brief #3: no pill, red pin centred above the dynamic region / place label, small chevron right of it); on the right only the
 * Gift Calendar, directly left of the menu button. The Light/Dark switch moved into the menu (ConsumerMenu.jsx). Below 390 px the logo is
 * 26% (< 340 px) / 28% of the width instead of 30%, so a long place name ("'s-Hertogenbosch") stays readable down to 320 px.
 *
 * Desktop (`lg`+): a wide screen shouldn't get a phone tab bar stretched
 * across it, so the same tabs the BottomNav shows move into this header as
 * inline links (BottomNav is `lg:hidden`), and the header is always shown.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef, useState } from 'react';
import { MapPin, CalendarHeart, ChevronDown } from 'lucide-react';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useEnsureDefaultReferenceLocation } from '@/hooks/useDiscover';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { headerLocationLabel } from '@/lib/headerLocation';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { LOGGED_IN_TABS, LOGGED_OUT_TABS, worldTab } from './BottomNav';
import { isKidsPath, KIDS_HOME } from '@/lib/kids/world';
import { useKidsStatus } from '@/hooks/useKids';
import { ConsumerMenu, MENU_CLOSE_MS } from './ConsumerMenu';
import { useChildSessionToken } from '@/hooks/useChildMode';
import { useParentGate } from '@/components/kids/ParentGate';
import { Lock } from 'lucide-react';

/**
 * #36: keeps the place name whole. When it does not fit at its own font size (a long name on a narrow phone) the font steps down 1px at a
 * time, to 10px at most; only then is it truncated with an ellipsis (the full label stays in aria-label / title).
 */
function useFitText(text) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      el.style.fontSize = '';
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth && size > 10) {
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

const ICON_BTN = 'flex size-11 shrink-0 items-center justify-center rounded-full transition-[background-color,opacity] hover:bg-muted active:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

function MenuIcon() {
  // Three lines, the middle one shorter (approved header mockup).
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h16M9 12h11M4 17h16" />
    </svg>
  );
}

export function TopNav() {
  const pathname = usePathname();
  const { t } = useLocalization();
  const { session } = useCustomerAuth();
  // Kids phase 2: in child mode the child gets the signed-in tab set (Voor jou, Mijn cadeautjes); the calendar is replaced by a visible
  // "Ouder" button that opens the parent gate (leaving child mode always needs an adult sign-in).
  const childMode = !!useChildSessionToken();
  const { request: requestGate } = useParentGate();
  const tabs = session || childMode ? LOGGED_IN_TABS : LOGGED_OUT_TABS;
  // Menu panel: 'closed' (not mounted) | 'open' | 'closing' (mounted for the slide-out). A new key per opening resets the panel.
  const [menu, setMenu] = useState({ state: 'closed', key: 0 });
  const closeTimer = useRef(null);
  const openMenu = () => { window.clearTimeout(closeTimer.current); setMenu((m) => ({ state: 'open', key: m.state === 'open' ? m.key : m.key + 1 })); };
  const closeMenu = () => {
    setMenu((m) => ({ ...m, state: 'closing' }));
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setMenu((m) => (m.state === 'closing' ? { ...m, state: 'closed' } : m)), MENU_CLOSE_MS);
  };
  const menuOpen = menu.state === 'open';
  const menuBtnRef = useRef(null);
  // The location shown here is the same point Home / Discover filter on (discoverStore); the default (Haarlem) is fetched once.
  useEnsureDefaultReferenceLocation();
  const referencePoint = useDiscoverStore((s) => s.referencePoint);
  const loc = headerLocationLabel(referencePoint, t);
  const locAria = loc.empty ? t('hdr.loc.aria_none', 'Choose a location') : t('hdr.loc.aria', 'Location: {label}. Change location').replace('{label}', loc.full);
  const placeRef = useFitText(`${loc.name}${loc.extra}`);
  // The Give wizard's own steps bring their own back/progress header on phone.
  const hideOnPhone = pathname.startsWith('/give/');
  const onCalendar = pathname.startsWith('/calendar');
  // LocalGifts for Kids: in the Kids world the logo opens Kids Home and carries the orange "for kids." addition; on regular Home a
  // subtle "for kids." link sits under the logo, only while Kids is on and the selected region is live (Admin switch + threshold).
  const inKids = isKidsPath(pathname);
  const kidsStatus = useKidsStatus({ enabled: pathname === '/home' });
  const showKidsEntry = !inKids && pathname === '/home' && kidsStatus.data?.region_live === true;

  return (
    <header
      data-testid="consumer-header"
      className={`sticky top-0 z-20 h-14 items-center justify-between gap-0.5 bg-background px-1.5 [--lg-logo-w:min(26vw,117px)] min-[340px]:gap-1 min-[340px]:px-2 min-[340px]:[--lg-logo-w:min(28vw,117px)] min-[360px]:px-3 min-[390px]:[--lg-logo-w:min(30vw,117px)] sm:gap-3 sm:px-4 lg:flex lg:h-16 lg:gap-6 lg:border-b lg:border-border lg:px-8 lg:[--lg-logo-w:140px] ${hideOnPhone ? 'hidden' : 'flex'}`}
    >
      <div className="flex min-w-0 items-center" data-testid="nav-brand-location">
        {inKids ? (
          <Link href={KIDS_HOME} className="flex min-h-11 shrink-0 flex-col items-start justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label={`LocalGifts ${t('kids.header.enter', 'for kids.')}, Home`} data-testid="nav-logo">
            <BrandLogo width="var(--lg-logo-w)" testId="nav-logo-art" />
            <span className="self-end text-[13px] font-extrabold leading-none tracking-tight text-[#ff7800] lg:text-sm" aria-hidden="true" data-testid="nav-kids-mark">{t('kids.header.enter', 'for kids.')}</span>
          </Link>
        ) : showKidsEntry ? (
          <span className="flex shrink-0 flex-col items-stretch" data-testid="nav-logo-stack">
            <Link href="/home" className="flex h-8 items-end rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label="LocalGifts, Home" data-testid="nav-logo">
              <BrandLogo width="var(--lg-logo-w)" testId="nav-logo-art" />
            </Link>
            <Link href={KIDS_HOME} className="flex h-6 items-center justify-end rounded-md text-xs font-bold leading-none text-[#a84700] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff7800] dark:text-[#ff9a3d]" data-testid="nav-kids-entry">
              {t('kids.header.enter', 'for kids.')}
            </Link>
          </span>
        ) : (
          <Link href="/home" className="flex min-h-11 shrink-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label="LocalGifts, Home" data-testid="nav-logo">
            <BrandLogo width="var(--lg-logo-w)" testId="nav-logo-art" />
          </Link>
        )}
        <span className="mx-1 hidden h-6 w-px shrink-0 bg-border lg:mx-3 lg:block" aria-hidden="true" data-testid="nav-location-divider" />
        {/* 1 Dec 2026 (brief #3, definitive header): no pill - the red pin centred above the selected region / place, a small chevron
            right of the name, on the plain header background (light + dark). Opens the Location & distance selector (#2). */}
        <Link
          href="/discover/location"
          aria-label={locAria}
          title={loc.full || undefined}
          data-testid="nav-location-pill"
          className="group flex min-h-11 min-w-11 shrink flex-col items-center justify-center rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary max-lg:absolute max-lg:left-1/2 max-lg:top-1/2 max-lg:max-w-[min(200px,calc(100%-2*(var(--lg-logo-w)+20px)))] max-lg:-translate-x-1/2 max-lg:-translate-y-1/2 lg:max-w-[240px]"
        >
          <span className="flex min-w-0 max-w-full flex-col items-center transition-opacity group-active:opacity-70" data-testid="nav-location-chip">
            <MapPin className="size-[18px] shrink-0 text-primary" strokeWidth={2} aria-hidden="true" data-testid="nav-location-pin" />
            <span className="mt-0.5 flex min-w-0 max-w-full items-center text-xs font-medium leading-none text-foreground" aria-hidden="true">
              <span ref={placeRef} className="min-w-0 truncate" data-testid="nav-location-label">{loc.name}</span>
              {loc.extra && <span className="shrink-0 pl-1" data-testid="nav-location-extra">{loc.extra}</span>}
              <ChevronDown className="ml-0.5 size-3 shrink-0 text-muted-foreground" strokeWidth={2.25} aria-hidden="true" data-testid="nav-location-chevron" />
            </span>
          </span>
        </Link>
      </div>

      {/* Desktop nav — same destinations as the phone BottomNav */}
      <nav aria-label="Primary" className="hidden flex-1 items-center justify-center gap-1 lg:flex">
        {tabs.map((tab) => worldTab(tab, pathname)).map(({ key, labelKey, fallback, href, activeMatch }) => {
          const active = activeMatch ? activeMatch(pathname) : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={key}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active ? 'bg-accent text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              {t(labelKey, fallback)}
            </Link>
          );
        })}
      </nav>

      <div className="flex shrink-0 items-center justify-end gap-0 sm:gap-1" data-testid="nav-controls">
        {childMode ? (
          <button
            type="button"
            onClick={() => requestGate({ action: 'exit' })}
            aria-label={t('kf.parent_aria', 'For parents: leave the kids world')}
            data-testid="nav-parent"
            className="flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2.5 text-sm font-bold text-primary transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Lock className="size-4" strokeWidth={2} aria-hidden="true" />
            <span>{t('kf.parent_button', 'Parent')}</span>
          </button>
        ) : (
        <Link
          href={session ? '/calendar' : '/sign-in?next=/calendar&from=calendar'}
          aria-label={t('profile.nav.calendar', 'Gift Calendar')}
          aria-current={onCalendar ? 'page' : undefined}
          data-testid="nav-calendar"
          className={`${ICON_BTN} text-primary`}
        >
          <CalendarHeart className="size-[22px]" strokeWidth={1.75} aria-hidden="true" />
        </Link>
        )}
        <button
          ref={menuBtnRef}
          type="button"
          onClick={openMenu}
          aria-label={t('hdr.menu.open', 'Open menu')}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          data-testid="nav-menu"
          className={`${ICON_BTN} text-foreground`}
        >
          <MenuIcon />
        </button>
      </div>
      {menu.state !== 'closed' && <ConsumerMenu key={menu.key} open={menuOpen} onClose={closeMenu} triggerRef={menuBtnRef} />}
    </header>
  );
}
