'use client';
/**
 * BottomNav — the customer app's canonical shell tab bar.
 *
 *   Logged in:  Home · Discover · Give · My Gifts · Menu (phone; Likes & Wishlist V3, 1 Dec 2026)
 *   Logged out: Home · Discover · Give · Account
 *
 * Auth source: `useCustomerAuth()` (`@/lib/auth/CustomerAuthProvider`) —
 * NOT `lib/auth/AuthProvider.jsx`'s `useAuth()`. Investigated directly:
 * `useAuth()` backs the *business* app (mirrors `more/page.js`'s
 * `useSession` there), while every real customer-app auth read in this
 * codebase (ProfileScreen, RequireCustomerSession, the my-gifts/given/
 * favorites pages) already goes through `useCustomerAuth()`.
 *
 * UXUI pack §2/§13 — direct user request: this tab is relabelled "My
 * Gifts" (was "Gift", TASK 9's own naming for the old 2-way My Gifts/
 * Given toggle). It still points at `/my-gifts` and reads active on
 * `/given` too (the Given tab's detail/cancel/reschedule/resend routes
 * deliberately stayed at `/given/[instanceId]`, not moved under
 * `/my-gifts` — see those routes' own comments) — now the pack's real
 * unified 4-tab root (Received/Bought/Given/History, MyGiftsTabs.jsx)
 * rather than a 2-way toggle. "Give" is the recommendation-flow entry
 * point (`/give`).
 *
 * `Wallet` icon kept for this tab (was cross-checked against the actual
 * locked visual during the prior pack's build — a flat card/ticket shape,
 * not a gift box, genuinely distinct from Give's own `Gift` icon).
 *
 * Favorites has no bottom-nav entry — moved to a ProfileScreen row (its
 * own `/favorites` route/content is untouched, only the entry point
 * moved). Account (logged out) points at `/profile`, which already renders
 * a real logged-out "Sign in to see your profile" state via
 * RequireCustomerSession — confirmed, not assumed; no separate route needed.
 */
import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Compass, Gift, Wallet, User, LogIn, Menu as MenuIcon } from 'lucide-react';
import { ConsumerMenu, MENU_CLOSE_MS } from './ConsumerMenu';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';

// TASK 10 audit finding: this whole file previously hardcoded every tab
// label as a raw English string — a real gap, not caught by TASK 9's own
// scope (that task was about tab SHAPE/branching, not copy routing). Labels
// now go through `t(key, fallback)` like every other customer-facing string
// in this app (`nav.tab.*` keys, en.js/nl.js) — `labelKey`/`fallback` here,
// resolved to real text inside the component below where `t` is available.
export const LOGGED_IN_TABS = [
  { key: 'home', labelKey: 'nav.tab.home', fallback: 'Home', href: '/home', icon: Home },
  { key: 'discover', labelKey: 'nav.tab.discover', fallback: 'Discover', href: '/discover', icon: Compass },
  { key: 'give', labelKey: 'nav.tab.give', fallback: 'Give', href: '/give', icon: Gift },
  { key: 'gift', labelKey: 'nav.tab.gift', fallback: 'My Gifts', href: '/my-gifts', icon: Wallet, activeMatch: (p) => p.startsWith('/my-gifts') || p.startsWith('/given') },
  { key: 'profile', labelKey: 'nav.tab.profile', fallback: 'Profile', href: '/profile', icon: User },
];

export const LOGGED_OUT_TABS = [
  { key: 'home', labelKey: 'nav.tab.home', fallback: 'Home', href: '/home', icon: Home },
  { key: 'discover', labelKey: 'nav.tab.discover', fallback: 'Discover', href: '/discover', icon: Compass },
  { key: 'give', labelKey: 'nav.tab.give', fallback: 'Give', href: '/give', icon: Gift },
  { key: 'signin', labelKey: 'nav.tab.signin', fallback: 'Sign In', href: '/sign-in', icon: LogIn, isButton: true },
];

// Likes & Wishlist V3 (1 Dec 2026, owner approved): on phones the logged-in fifth tab is "Menu"; it opens the consumer menu
// (ConsumerMenu), which lists Mijn profiel, Favorieten and Uitloggen next to its existing rows. The desktop header (TopNav) keeps the
// LOGGED_IN_TABS above (it has its own menu button). Logged out keeps its four tabs: the header's menu button is already there and
// "Inloggen" is the one action a guest needs from the bar.
const PHONE_LOGGED_IN_TABS = LOGGED_IN_TABS.filter((tab) => tab.key !== 'profile');
const MENU_ACTIVE_PREFIXES = ['/profile', '/favorites'];

export function BottomNav() {
  const pathname = usePathname();
  const { t } = useLocalization();
  const { session } = useCustomerAuth();
  // Same open / closing / closed lifecycle as the header's menu (TopNav): mounted per opening, unmounted after the slide-out.
  const [menu, setMenu] = useState({ state: 'closed', key: 0 });
  const closeTimer = useRef(null);
  const menuBtnRef = useRef(null);
  const openMenu = () => { window.clearTimeout(closeTimer.current); setMenu((m) => ({ state: 'open', key: m.state === 'open' ? m.key : m.key + 1 })); };
  const closeMenu = () => {
    setMenu((m) => ({ ...m, state: 'closing' }));
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setMenu((m) => (m.state === 'closing' ? { ...m, state: 'closed' } : m)), MENU_CLOSE_MS);
  };
  // While CustomerAuthProvider's initial getSession() is still resolving,
  // `session` reads null — this briefly renders the logged-out tab set for
  // an already-signed-in user until it resolves (a few hundred ms at most,
  // same window RequireCustomerSession's own skeleton covers on every other
  // guarded screen). No separate loading state here: a nav bar that
  // silently swaps tab counts mid-skeleton would be worse than a brief,
  // safe "guest" default that then corrects itself.
  const tabs = session ? PHONE_LOGGED_IN_TABS : LOGGED_OUT_TABS;

  // The Give wizard's four input steps are full-screen (mocks 2-5 show no
  // tab bar, just back/progress + a sticky CTA); Give start and Results
  // keep it.
  if (/^\/give\/(goal|recipient|occasion|what-you-know|refine|budget|wish|personalise)(\/|$)/.test(pathname)) return null;

  // UXUI pack (Consumer UX Handoff, 6 Oct 2026) — "Global bottom navigation
  // - fixed": a full-width white bar pinned to the bottom edge with a thin
  // top border, the active tab shown as a filled brand-red circle behind a
  // white icon + red label. Replaces the earlier floating, auto-expanding
  // pill (that expand-on-first-load animation can't exist on a bar that's
  // attached to the screen edge).
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div className="mx-auto flex max-w-2xl items-center justify-around px-2">
        {tabs.map(({ key, labelKey, fallback, href, icon: Icon, activeMatch }) => {
          const active = activeMatch ? activeMatch(pathname) : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={key}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-1 flex-col items-center gap-1 pb-2 pt-2 text-[11px] leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? 'font-semibold text-primary' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <span className={`flex size-7 items-center justify-center rounded-full transition-colors ${active ? 'bg-primary text-primary-foreground' : ''}`}>
                <Icon className="size-[18px]" aria-hidden="true" />
              </span>
              <span className="whitespace-nowrap">{t(labelKey, fallback)}</span>
            </Link>
          );
        })}
        {session && (() => {
          const active = menu.state === 'open' || MENU_ACTIVE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
          return (
            <button
              ref={menuBtnRef}
              type="button"
              onClick={openMenu}
              aria-haspopup="dialog"
              aria-expanded={menu.state === 'open'}
              data-testid="bottom-nav-menu"
              className={`flex flex-1 flex-col items-center gap-1 pb-2 pt-2 text-[11px] leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? 'font-semibold text-primary' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <span className={`flex size-7 items-center justify-center rounded-full transition-colors ${active ? 'bg-primary text-primary-foreground' : ''}`}>
                <MenuIcon className="size-[18px]" aria-hidden="true" />
              </span>
              <span className="whitespace-nowrap">{t('nav.tab.menu', 'Menu')}</span>
            </button>
          );
        })()}
      </div>
      {menu.state !== 'closed' && <ConsumerMenu key={menu.key} open={menu.state === 'open'} onClose={closeMenu} triggerRef={menuBtnRef} />}
    </nav>
  );
}
