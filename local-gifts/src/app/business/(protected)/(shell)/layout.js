'use client';

import { TabBar } from '@/components/shared/TabBar';
import { LocationSwitcher } from '@/components/shared/LocationSwitcher';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useBusinessSession } from '@/hooks/useBusinessSession';

/**
 * The "standard screen" shell (spec §2/§15-19) — every route in this group
 * gets the 4-tab bar. Full-screen wizard/confirmation routes live in the
 * sibling (wizard) group instead, which has no tab bar (rule: "full-screen
 * wizards/confirmations may hide the tab bar").
 *
 * LocationSwitcher lives here (not on individual pages) so it's visible on
 * every shell screen, persistently — the whole point of the design fix
 * (a one-time picker with no way to switch afterwards). `showLogo` is
 * always true here (not just on the 4 tab-root screens) — showing the logo
 * only on root screens meant a sub-screen (Gift detail, Team, …) showed the
 * location toggle with no logo next to it, an inconsistent-looking bar.
 * One bar, same on every shell screen: logo + toggle together, or neither
 * (single-location business on this bar with showLogo forced off would
 * still show just the logo — see LocationSwitcher's own doc comment).
 *
 * Onboarding Journey UX Refresh (2026-09-17) — real, direct user finding:
 * during the forced onboarding wizard, `/business/more/profile` is reused
 * as the real "Business details" step (see `lib/auth/onboardingRoute.js`'s
 * own doc comment for why it's reused rather than rebuilt) — but this
 * layout still wrapped it in the normal TabBar + LocationSwitcher
 * regardless, so a business mid-onboarding saw the full app chrome (Gifts/
 * Sales/More tabs, location switcher) around what's supposed to read as
 * ONE step of a forced, linear flow — not "the dashboard, with a form on
 * it." The whole point of AuthGuard only ever allowing this one route
 * pre-`live` is defeated if the tab bar still lets you tap into the rest
 * of the app (AuthGuard would just bounce you straight back here, but the
 * chrome shouldn't even suggest those destinations exist yet). Suppressed
 * here — the one place in the tree that actually knows both "is this the
 * shell group" AND "is onboarding still in progress" — using the SAME
 * cached `['business-session']` data AuthGuard itself reads, not a second
 * fetch.
 */
export default function ShellLayout({ children }) {
  const { locations } = useCurrentLocation();
  const { data: businessSession } = useBusinessSession();
  const onboardingInProgress = !!businessSession?.onboarding_status && businessSession.onboarding_status !== 'live';

  if (onboardingInProgress) {
    // Real, direct user finding: dropping the TabBar/LocationSwitcher also
    // accidentally dropped the shared `max-w-md` column below — on a wide
    // screen the reused profile page (map picker included) stretched
    // edge-to-edge, and a fixed-height element like the map (h-48) looks
    // badly oversized/flattened at that width. Keep the SAME centered
    // column every other shell screen uses, just without the tab bar/
    // location switcher inside it.
    return (
      <div className="flex min-h-screen flex-col">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col">{children}</div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col pb-[calc(4rem+env(safe-area-inset-bottom))]">
      {/* max-w-md — the mockup is a mobile app; this keeps the same
          proportions on a wider desktop/tablet viewport instead of
          stretching cards/lists edge-to-edge, without hard-locking to
          phone width (a merchant may run this on a desktop or tablet at
          the counter). */}
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <LocationSwitcher locations={locations} showLogo />
        <main className="flex-1">{children}</main>
      </div>
      <TabBar />
    </div>
  );
}
