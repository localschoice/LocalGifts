'use client';
import Link from 'next/link';

/**
 * Onboarding Journey UX Refresh (2026-09-17) — one shared sticky header
 * (logo + 5-step tracker + an optional note), used identically on EVERY
 * onboarding screen: the reused Business-details/Gift-wizard pages
 * (`AuthGuard.jsx`'s own render branch) AND the dedicated Review/Activate
 * screens (`OnboardingStatusScreen.jsx`) AND the Live celebration
 * (`OnboardingLiveScreen.jsx`).
 *
 * Real, direct user finding this replaces: these three previously had
 * their OWN separately-styled header markup (AuthGuard's own compact bar,
 * no logo, `max-w-2xl`; OnboardingStatusScreen/LiveScreen's bigger
 * logo+gradient header, `max-w-lg`) — different sizes, different
 * backgrounds. Landing on `/business/onboarding/review` after Business/
 * Gift (the compact version) read as the logo and tracker suddenly
 * "getting smaller/bigger" — a real, jarring inconsistency, not a
 * deliberate design choice. One component, one set of dimensions, used
 * everywhere, closes that gap for good — no second header to keep in
 * sync by hand.
 */
import { useState } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import { LogOut, Loader2 } from 'lucide-react';
import { OnboardingProgressTracker } from './OnboardingProgressTracker';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { LanguageToggle } from '@/components/shared/LanguageToggle';

// Direct project request: the Settings page (where language is normally
// changed) lives under `/business/more`, which AuthGuard only ever allows
// once onboarding reaches `live` — a business stuck anywhere earlier in
// the forced onboarding journey had NO way to change their account's
// language at all, even though the sign-up form only offers a one-time
// choice. Placed on this one shared header (rendered on every onboarding
// screen) so it's reachable throughout the whole journey, not per-screen.
// Reuses `useUpdateNotificationPreferences` — the EXACT same mutation the
// real Settings page's own Language <Select> calls
// (`PATCH /api/business/notification-preferences`, which writes the real
// account-level `partners.locale` column, migration 160) — not a second,
// onboarding-only locale mechanism.
function OnboardingLanguageToggle() {
  const { locale, setLocale, isSwitching } = useBusinessLocalization();
  return <LanguageToggle locale={locale} setLocale={setLocale} isSwitching={isSwitching} className="absolute left-4 top-4" />;
}

// Logout/resume fix, direct project request ("show a clearly accessible
// logout option throughout onboarding") — real gap found: this header is
// the ONE component rendered on every single onboarding screen (the reused
// Business-details/Gift-wizard pages, Review, Activate, Payout details,
// the Live celebration), and NONE of them previously had any sign-out
// affordance at all — a business account stuck anywhere in the onboarding
// journey (waiting on admin review, waiting on activation) had no way back
// to `/sign-in` short of clearing browser storage. Placed here once closes
// the gap everywhere at once, not per-screen.
function LogoutButton() {
  const { signOut } = useAuth();
  const { t } = useBusinessLocalization();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } catch {
      setSigningOut(false);
    }
    // On success, AuthGuard's own effect reacts to `session` becoming null
    // and redirects to /sign-in — no explicit navigation needed here (same
    // pattern the existing more/page.js sign-out button already relies on).
  };

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={signingOut}
      aria-label={t('w05.common.logout', 'Log out')}
      className="absolute right-4 top-4 flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
    >
      {signingOut ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <LogOut className="size-3.5" aria-hidden="true" />}
      <span className="hidden sm:inline">{t('w05.common.logout', 'Log out')}</span>
    </button>
  );
}

// A `locale` prop is still harmlessly accepted (via `...rest`, unused) for
// backward-compat with existing callers outside this task's scope (e.g.
// AuthGuard.jsx passes `locale={businessCheck.locale}`) — this header and
// the tracker it renders now read the real locale themselves via
// `useBusinessLocalization()`, same as everywhere else in the dashboard.
export function OnboardingHeader({ current, completed, variant, getStepHref, note }) {
  return (
    <div className="sticky top-0 z-40 flex w-full max-w-full flex-col items-center border-b border-border bg-background/95 px-4 pb-3 pt-4 backdrop-blur-md relative overflow-x-clip">
      <OnboardingLanguageToggle />
      <LogoutButton />
      <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: 'easeOut' }}>
        <Link href="/business/home" aria-label="LocalGifts Business, Home" className="inline-flex shrink-0" data-testid="business-logo-link"><Image src="/brand/localgifts-business-logo.png" alt="LocalGifts Business" width={140} height={40} priority className="mb-2 h-auto w-[112px] mix-blend-multiply min-[360px]:w-[140px]" data-logo="business" /></Link>
      </motion.div>
      <OnboardingProgressTracker
        current={current}
        completed={completed}
        variant={variant}
        getStepHref={getStepHref}
        className="w-full max-w-lg"
      />
      {/* motion.dev, direct user request — the admin note now animates in/
          out (it appears/disappears conditionally per status) instead of
          popping in instantly. Direct user report on the text itself: this
          was left-aligned by default (no explicit text-align), reading
          noticeably off compared to the centered logo/tracker above it. */}
      <AnimatePresence>
        {note && (
          <motion.p
            initial={{ opacity: 0, height: 0, marginTop: 0 }}
            animate={{ opacity: 1, height: 'auto', marginTop: 8 }}
            exit={{ opacity: 0, height: 0, marginTop: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="mx-auto w-full max-w-lg overflow-hidden text-center text-xs font-medium text-amber-700"
          >
            {note}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
