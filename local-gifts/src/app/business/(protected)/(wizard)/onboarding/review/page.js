/**
 * Onboarding Journey UX Refresh (2026-09-17) — real, dedicated route for
 * the Submit-for-review / Under-review / Changes-required / Rejected
 * states (mockup screens 4-7). This page.js only exists so Next's router
 * resolves `/business/onboarding/review` to something real (bookmarkable,
 * survives a refresh, back-button correct) — `AuthGuard` (wrapping every
 * `/business/*` route) renders `<OnboardingStatusScreen>` here directly
 * instead of this file's own output, driven by the real `onboarding_status`
 * — see `AuthGuard.jsx` and `lib/auth/onboardingRoute.js` for why.
 */
export default function OnboardingReviewPage() {
  return null;
}
