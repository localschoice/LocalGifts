'use client';

/**
 * 2026-09-07, direct user bug fix (Phase 8 follow-up) — extracted out of
 * OnboardingStatusScreen.jsx's own DraftView so OnboardingBanner.jsx can
 * share the exact same submit behavior instead of duplicating it. See
 * AuthGuard.jsx's own doc comment for why a banner exists at all now.
 */
import { useState, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { businessApi } from '@/services/api';

// Direct user bug fix — the backend's `error` code tells us WHERE the
// problem is (the business profile vs. the Gift), so the caller can show a
// short heading + a real button straight there, instead of a long raw
// validation string with no next step. See business.onboarding.service.js:
// submitForReview's own doc comment for the full set of codes this maps.
// Only the destination `href` lives here (locale-agnostic); the actual
// heading/button TEXT for each code is TASK 7's own NL/EN dictionary in
// OnboardingBanner.jsx, the one place in this hook's call graph that knows
// the viewer's language — kept here as a single source of truth for
// "where to send them" so it can't drift from OnboardingBanner's own copy.
// `no_location` has no mapping — genuinely shouldn't happen post-signup
// (one location is always created at registration) and there's nowhere to
// send the merchant for it anyway, so it falls back to the raw message.
const ERROR_CODE_HREF = {
  location_incomplete: '/business/more/profile',
  no_gift: '/business/gifts',
  multiple_gifts: '/business/gifts',
  gift_incomplete: '/business/gifts',
};

export function useSubmitOnboarding() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null); // { message, code, href } | null

  // Direct user bug fix (2026-09-15): this hook is used from OnboardingBanner,
  // which renders inside AuthGuard — a layout shared by BOTH the business
  // home routes and the gift-creation wizard routes, so it never unmounts
  // when the merchant clicks the error's own "Create your first Gift"
  // button and navigates into the wizard. Without this, `error` stayed set
  // (only ever cleared at the top of the NEXT submit() call) even after the
  // merchant fixed the underlying problem and came back — the banner kept
  // showing the old error+button instead of reverting to its plain default
  // "Submit for review" state. Clearing on every route change (not just on
  // return to a specific page) is the correct rule here: this error is only
  // ever meaningful on the page it was raised on.
  const pathname = usePathname();
  const firstRenderRef = useRef(true);
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    setError(null);
  }, [pathname]);

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      await businessApi.submitOnboarding();
      // A hard reload — same convention this app's own 401 interceptor
      // already uses for an auth-state change — re-runs AuthGuard's
      // business check fresh rather than needing new state-plumbing back
      // up from wherever this hook is used.
      window.location.reload();
    } catch (err) {
      const code = err.response?.data?.error;
      setError({
        message: err.response?.data?.message || 'Could not submit for review. Please check your profile and Gift, then try again.',
        code,
        href: ERROR_CODE_HREF[code] ?? null,
      });
      setSubmitting(false);
    }
  }

  return { submit, submitting, error };
}
