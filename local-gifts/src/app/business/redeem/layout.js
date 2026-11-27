'use client';

/**
 * Redeem area layout (Phase 4, TASK 14) — deliberately OUTSIDE
 * `(protected)`/`(shell)`, with its own access gate instead of AuthGuard.
 *
 * ⚠️ Architecture decision, stated in full — read this before touching
 * anything under src/app/redeem/:
 *
 * BACKEND/middleware/requireRedeemAccess.js accepts EITHER a full
 * partner session OR a standalone Redeem PIN session (Task 6) — a
 * self-issued JWT requiring no Supabase account at all. But
 * `(protected)/layout.js`'s `AuthGuard` requires a full Supabase session
 * for every route beneath it, with no PIN alternative — a PIN-only staff
 * member (Task 6's whole reason for existing: a counter worker who
 * shouldn't need a full login) could not reach `/business/redeem` in this app at
 * all before this task, a genuine dead end, not a permissions issue.
 *
 * Resolution: `/business/redeem` moved to its own top-level route (this file),
 * gated by `useRedeemAuth()` (src/hooks/useRedeemAuth.js) instead of
 * AuthGuard — mirroring the backend's dual-auth model directly:
 *   - `mode: 'full'` — a real Supabase session exists. Rendered exactly
 *     like the (shell) group (LocationSwitcher + TabBar), so a fully
 *     logged-in Owner/Manager/Staff redeems exactly as before, unaffected.
 *   - `mode: 'pin'` — a valid stored Redeem PIN session exists, no
 *     Supabase session. Rendered full-screen, NO LocationSwitcher (a
 *     PIN's `locationId` is fixed at verification time, per its own JWT
 *     claim — switching location makes no sense for it) and NO TabBar
 *     (rule 75: "Redeem PIN sessions are scoped to one business, one role
 *     and one session expiry. They cannot call Gift/Sales/More management
 *     endpoints." — those tabs would just 401/403 for this session, so
 *     they're never shown at all, not shown-then-blocked).
 *   - `mode: 'none'` — neither. Renders `RedeemEntryGate` instead of
 *     `children` — a landing screen offering "Sign in normally" (the
 *     existing flow) or "Enter Redeem PIN".
 *
 * A REAL, STATED CONSTRAINT on the PIN-entry flow: `POST
 * /api/lg/redeem-pin/verify` requires a raw `locationId` — there is no
 * public location-search/lookup endpoint anywhere in this backend a
 * completely fresh, never-logged-in device could use to discover its own
 * location's id (confirmed: BACKEND/services/lg.public.service.js's
 * `getLgLocationPage` only accepts an exact id, no slug/name search
 * exists). Real physical PIN terminals need a one-time provisioning step
 * regardless of app; here, that step is simply "someone signs into this
 * device normally once" — `locationStore` (already localStorage-persisted
 * since TASK 11) then already holds a `locationId` on this browser for
 * `RedeemEntryGate`'s PIN form to use, with NO new storage mechanism
 * invented for it. A device that has genuinely never had a full session
 * on it shows a clear one-time-setup message instead of a raw-UUID text
 * box a staff member could mistype against a rate-limited endpoint.
 * Flagged as a real, disclosed limitation — a dedicated "generate a
 * device-setup link" feature (e.g. a QR code encoding the locationId,
 * generated from the existing redeem-pin management screen) would close
 * it properly, but no such endpoint exists today and building one is
 * outside this task's real scope.
 */
import Link from 'next/link';
import { TabBar } from '@/components/shared/TabBar';
import { LocationSwitcher } from '@/components/shared/LocationSwitcher';
import { Logo } from '@/components/shared/Logo';
import { RedeemEntryGate } from '@/components/redeem/RedeemEntryGate';
import { useRedeemAuth } from '@/hooks/useRedeemAuth';
import { useLocationsQuery } from '@/hooks/useLocations';
import { useRedeemPinStore } from '@/stores/redeemPinStore';
import { LogOut } from 'lucide-react';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

export default function RedeemLayout({ children }) {
  const { t } = useBusinessLocalization();
  const auth = useRedeemAuth();
  // Logo shows on every screen in this area (not just /redeem itself) —
  // same reasoning as ShellLayout: showing it only on the root screen made
  // sub-screens (verified/success/activity) show the bar without a logo,
  // an inconsistent-looking bar next to the root screen's.
  const showLogo = true;
  // Same fix as useRedeemAuth.js's own `enabled: !!session` — gated to
  // 'full' mode only, so this never fires (and can never trigger the
  // global 401 -> hard-redirect-to-/sign-in interceptor) for a 'pin' or
  // 'none' session. It's only actually rendered (LocationSwitcher) in
  // 'full' mode below anyway.
  const { data: locations } = useLocationsQuery({ enabled: auth.mode === 'full' });
  const clearPinSession = useRedeemPinStore((s) => s.clearSession);

  if (auth.mode === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-muted-foreground">{t('redeem.layout.loading', 'Loading…')}</p>
      </div>
    );
  }

  if (auth.mode === 'none') {
    return <RedeemEntryGate />;
  }

  return (
    <div className="flex min-h-screen flex-col pb-[calc(4rem+env(safe-area-inset-bottom))]">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        {auth.mode === 'full' && (
          // Client 20 Nov 2026: the business logo goes to Business Home everywhere (was Discover, an earlier owner request for this
          // area only). A PIN-only staff session cannot open Business Home, so its logo (below) goes to the scanner instead.
          <LocationSwitcher locations={locations ?? []} showLogo={showLogo} logoHref="/business/home" />
        )}
        {auth.mode === 'pin' && (
          <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border bg-background px-4 py-1.5">
            {showLogo && (
              <Link href="/business/redeem" aria-label="LocalGifts Business, Home" data-testid="business-logo-link">
                <Logo variant="business" size="header" />
              </Link>
            )}
            <span className="ml-auto text-xs font-medium text-muted-foreground">{t('redeem.layout.pinSession', 'Redeem PIN session')}</span>
            <button
              type="button"
              onClick={clearPinSession}
              className="flex items-center gap-1 text-xs font-semibold text-destructive"
            >
              <LogOut className="size-3.5" /> {t('redeem.layout.signOut', 'Sign out')}
            </button>
          </div>
        )}
        <main className="flex-1">{children}</main>
      </div>
      {auth.mode === 'full' && <TabBar />}
    </div>
  );
}
