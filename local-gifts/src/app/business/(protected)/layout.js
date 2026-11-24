'use client';

/**
 * Wraps every route except access.sign_in (and the "/" redirect) with
 * AuthGuard — see src/lib/auth/AuthGuard.jsx for the client-side-vs-Proxy
 * reasoning. Applies to BOTH the tab-bar shell routes ((shell) group) and
 * the full-screen wizard routes ((wizard) group) beneath it — a wizard
 * screen hides the tab bar (rule 15-19) but is not less protected.
 */
import { Suspense } from 'react';
import { AuthGuard } from '@/lib/auth/AuthGuard';

// AuthGuard now reads `useSearchParams()` (Onboarding Journey UX Refresh,
// the `?cleanup=1` marker — see onboardingRoute.js's own doc comment) —
// Next's App Router requires that hook's nearest client boundary to sit
// inside a `<Suspense>`, or static generation fails build-wide for every
// route this layout wraps (confirmed: it did, `next build` failed on
// `/business/more/payouts` with exactly this error). No visible fallback
// needed — AuthGuard already renders its own "Loading…" state while
// `session`/`businessCheck` resolve, so this Suspense boundary is purely
// to satisfy the search-params requirement, not a second loading UI.
export default function ProtectedLayout({ children }) {
  return (
    <Suspense fallback={null}>
      <AuthGuard>{children}</AuthGuard>
    </Suspense>
  );
}
