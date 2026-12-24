'use client';
/**
 * BottomNav — the customer app's canonical shell tab bar.
 *
 *   Logged in:  Home · Discover · Give · My Gifts · Voor jou (Haarlem pilot, 10 Dec 2026; was Profile since 3 Dec 2026 brief "Navigation & profile": Profile replaces the
 *               1 Dec "Menu" tab; the hamburger menu stays in the header)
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
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Compass, Gift, Wallet, User, LogIn } from 'lucide-react';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { isKidsPath, KIDS_HOME, toKidsHref, toRegularPath } from '@/lib/kids/world';
import { useChildSessionToken } from '@/hooks/useChildMode';

// TASK 10 audit finding: this whole file previously hardcoded every tab
// label as a raw English string — a real gap, not caught by TASK 9's own
// scope (that task was about tab SHAPE/branching, not copy routing). Labels
// now go through `t(key, fallback)` like every other customer-facing string
// in this app (`nav.tab.*` keys, en.js/nl.js) — `labelKey`/`fallback` here,
// resolved to real text inside the component below where `t` is available.
// 3 Dec 2026: pages opened from the Profile rows (Favourites + Wishlist, My invitations, Gift calendar) keep Profile highlighted, as they
// have no tab of their own. "Uitnodiging maken" (/invites/new) is opened from the Give home, so it keeps Give highlighted.
const startsWithAny = (p, prefixes) => prefixes.some((x) => p === x || p.startsWith(`${x}/`));
function isGiveActive(p) {
  return startsWithAny(p, ['/give', '/invites/new']);
}
function isProfileActive(p) {
  return startsWithAny(p, ['/profile', '/favorites', '/calendar']) || (startsWithAny(p, ['/invites']) && !isGiveActive(p));
}
// The profile and the pages behind its rows are reached from Voor jou, so they keep that tab highlighted.
function isVoorJouActive(p) {
  return startsWithAny(p, ['/voor-jou']) || isProfileActive(p);
}

export const LOGGED_IN_TABS = [
  { key: 'home', labelKey: 'nav.tab.home', fallback: 'Home', href: '/home', icon: Home },
  { key: 'discover', labelKey: 'nav.tab.discover', fallback: 'Discover', href: '/discover', icon: Compass },
  { key: 'give', labelKey: 'nav.tab.give', fallback: 'Give', href: '/give', icon: Gift, activeMatch: isGiveActive },
  { key: 'gift', labelKey: 'nav.tab.gift', fallback: 'My Gifts', href: '/my-gifts', icon: Wallet, activeMatch: (p) => p.startsWith('/my-gifts') || p.startsWith('/given') },
  // Haarlem pilot (10 Dec 2026): "Voor jou" replaces Profiel for signed-in customers; the profile page stays at /profile (icon on Voor jou).
  { key: 'voorjou', labelKey: 'vj.tab', fallback: 'For you', href: '/voor-jou', icon: User, activeMatch: isVoorJouActive },
];

/**
 * LocalGifts for Kids: in the Kids world every tab opens the Kids version of its section (/kids, /kids/discover, ...), same icons,
 * order and active state; signing in comes back to the Kids page. Logo and Home always open the current world's Home.
 */
export function worldTab(tab, pathname) {
  if (!isKidsPath(pathname)) return tab;
  if (tab.key === 'home') return { ...tab, href: KIDS_HOME, activeMatch: (p) => p === KIDS_HOME };
  if (tab.key === 'signin') return { ...tab, href: `/sign-in?next=${encodeURIComponent(pathname)}` };
  const href = toKidsHref(tab.href);
  const base = tab.activeMatch;
  return { ...tab, href, activeMatch: (p) => (base ? base(toRegularPath(p)) : toRegularPath(p).startsWith(tab.href)) };
}

export const LOGGED_OUT_TABS = [
  { key: 'home', labelKey: 'nav.tab.home', fallback: 'Home', href: '/home', icon: Home },
  { key: 'discover', labelKey: 'nav.tab.discover', fallback: 'Discover', href: '/discover', icon: Compass },
  { key: 'give', labelKey: 'nav.tab.give', fallback: 'Give', href: '/give', icon: Gift },
  { key: 'signin', labelKey: 'nav.tab.signin', fallback: 'Sign In', href: '/sign-in', icon: LogIn, isButton: true },
];

export function BottomNav() {
  const pathname = usePathname();
  const { t } = useLocalization();
  const { session } = useCustomerAuth();
  // While CustomerAuthProvider's initial getSession() is still resolving,
  // `session` reads null — this briefly renders the logged-out tab set for
  // an already-signed-in user until it resolves (a few hundred ms at most,
  // same window RequireCustomerSession's own skeleton covers on every other
  // guarded screen). No separate loading state here: a nav bar that
  // silently swaps tab counts mid-skeleton would be worse than a brief,
  // safe "guest" default that then corrects itself.
  // Kids phase 2: a child in child mode has no Supabase session but gets the signed-in tabs (Voor jou, Mijn cadeautjes) of the Kids world.
  const childMode = !!useChildSessionToken();
  const tabs = session || childMode ? LOGGED_IN_TABS : LOGGED_OUT_TABS;

  // The Give wizard's four input steps are full-screen (mocks 2-5 show no
  // tab bar, just back/progress + a sticky CTA); Give start and Results
  // keep it.
  if (/^(\/kids)?\/give\/(goal|recipient|occasion|what-you-know|refine|budget|wish|personalise)(\/|$)/.test(pathname)) return null;

  // UXUI pack (Consumer UX Handoff, 6 Oct 2026) — "Global bottom navigation
  // - fixed": a full-width white bar pinned to the bottom edge with a thin
  // top border, the active tab shown as a filled brand-red circle behind a
  // white icon + red label. Replaces the earlier floating, auto-expanding
  // pill (that expand-on-first-load animation can't exist on a bar that's
  // attached to the screen edge).
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div className="mx-auto flex max-w-2xl items-center justify-around px-2">
        {tabs.map((tab) => worldTab(tab, pathname)).map(({ key, labelKey, fallback, href, icon: Icon, activeMatch }) => {
          const active = activeMatch ? activeMatch(pathname) : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={key}
              href={href}
              aria-current={active ? 'page' : undefined}
              data-testid={`bottom-nav-${key}`}
              className={`flex flex-1 flex-col items-center gap-1 pb-2 pt-2 text-[11px] leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? 'font-semibold text-primary' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <span className={`flex size-7 items-center justify-center rounded-full transition-colors ${active ? 'bg-primary text-primary-foreground' : ''}`}>
                <Icon className="size-[18px]" aria-hidden="true" />
              </span>
              <span className="whitespace-nowrap">{t(labelKey, fallback)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
