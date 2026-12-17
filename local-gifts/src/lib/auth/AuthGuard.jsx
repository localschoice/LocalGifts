'use client';

/**
 * AuthGuard — client-side route protection for every non-public /business
 * route.
 *
 * Decision: client-side guard, not Proxy (Next 16's renamed middleware —
 * see node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md).
 * Reasoning, stated per the task brief's request to investigate and justify:
 *
 *   1. The session lives in localStorage (Supabase SDK default — see
 *      src/lib/supabase/client.js), which Proxy cannot read (it runs on
 *      the server/edge, before any browser JS executes). Proxy's own
 *      "optimistic checks" pattern (per Next's authentication guide)
 *      assumes the session is ALSO mirrored into a cookie — that requires
 *      `@supabase/ssr` and a second, cookie-based client just for Proxy,
 *      real added complexity not justified for this task's stub-content,
 *      skeleton-focused scope.
 *   2. This app is a merchant dashboard, not a marketing/SEO surface — no
 *      genuine need for server-rendered protected content or a
 *      no-JS-required redirect.
 *   3. Real enforcement is server-side regardless (`requirePartnerAuth` on
 *      the backend) — this guard is a UX convenience (redirect an
 *      unauthenticated visitor before they see a broken page), not a
 *      security boundary. A brief loading state before redirect is an
 *      acceptable trade-off; it never exposes real protected DATA (no
 *      children render until the check resolves).
 *
 * ⚠️ TASK 24 (Unified Login) addition, and the reason this file now does
 * more than check `session`: the merchant and customer apps now share ONE
 * Supabase client/session (see client.js's own updated header comment). A
 * plain customer account signing in at the unified /sign-in makes `session`
 * truthy for AuthGuard too — under the OLD separate-client design that
 * accidentally couldn't happen (a customer sign-in lived in a different
 * client entirely), but now it genuinely can, and checking only "is there
 * a session" would let a signed-in customer straight into protected
 * merchant data with zero role check. So this guard now ALSO calls
 * checkBusinessAccount() (shared with the unified sign-in page) once a
 * session exists, and renders one of three real outcomes — never a loop
 * back to /sign-in for an already-signed-in visitor, since they'd just
 * bounce straight back here with the exact same session.
 *
 * If a future task needs SSR-safe protection (e.g. a public-facing page
 * that must never flash protected content to a crawler), revisit with
 * `@supabase/ssr` + Proxy then — not a blocker for TASK 10/24.
 */
import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { motion } from 'motion/react';
import { useAuth } from './AuthProvider';
import { businessApi } from '@/services/api';
import { OnboardingStatusScreen } from '@/components/business/OnboardingStatusScreen';
import { OnboardingLiveScreen } from '@/components/business/OnboardingLiveScreen';
import { ProfileChangeBanner } from '@/components/business/ProfileChangeBanner';
import { GiftChangeBanner } from '@/components/business/GiftChangeBanner';
import { resolveOnboardingStep } from '@/components/business/OnboardingProgressTracker';
import { OnboardingHeader } from '@/components/business/OnboardingHeader';
import { resolveOnboardingTarget, resolveGiftStepTarget, isReusedOnboardingStepRoute, STORE_PREVIEW_ROUTE, MOLLIE_PAYMENTS_ROUTE } from './onboardingRoute';

// Direct user bug fix — AuthGuard used to keep its own one-shot, non-
// React-Query `businessCheck` state (fetched once per session, via
// `checkBusinessAccount()`, never refetched). Two real, reported
// consequences: (1) changing the notification language in Settings never
// updated this banner/screen's copy until a full reload, even though
// `useBusinessSession()` elsewhere in the app (profile page, Gift detail)
// already shares the exact same underlying data via React Query and DID
// update live; (2) after a real Mollie payment completes, this stayed
// showing the pre-payment screen (still `approved_awaiting_payment`) until
// a manual refresh, since nothing ever told it the async webhook had
// landed. Fixed by making AuthGuard read the SAME `['business-session']`
// query key `useBusinessSession()` (hooks/useBusinessSession.js) uses —
// a settings-page mutation invalidating that key now updates this
// instantly, and a `refetchInterval` here picks up an async, backend-
// driven transition (admin review, payment webhook, confirm-go-live)
// within a few seconds on its own, matching the same "poll while waiting
// on something external" convention `useSubscriptionQuery({ poll: true })`
// already established for the plan-selection page.
const BUSINESS_SESSION_QUERY_KEY = ['business-session'];
// Genuinely stable once reached — no need to keep polling a live business
// forever. Every other status is "waiting on an external decision/webhook."
const POLL_WHILE_STATUSES_ARE_TRANSITIONAL = 5000;

// Business Onboarding (Track 03, TASK 2, task 2b) — the one-time "just went
// live" celebration (board screens 13-14).
//
// ⚠️ Direct user bug fix, 2026-09-10: this used to be a per-browser
// localStorage flag. Real, reported consequence: it kept re-appearing "every
// time" the business logged in — localStorage is per-browser/per-device and
// gets wiped by a private window, cleared site data, or simply a different
// browser, none of which are rare during real testing. Fixed by moving the
// flag server-side (`partners.onboarding_live_celebrated_at`, migration 143)
// — `GET /api/business/me` now returns `onboarding_live_celebrated`
// directly, and dismissing the screen calls `POST
// /api/business/onboarding/celebrate-go-live` to persist it for good.

export function AuthGuard({ children }) {
  const { session, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!loading && !session) {
      router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`);
    }
  }, [loading, session, pathname, router]);

  // Guards against showing a PREVIOUS account's cached business-session
  // data for an instant after a sign-out/sign-in swaps the session under
  // this component — the original one-shot state tracked this via its own
  // `forSession` field; a shared, un-keyed-by-user query needs the same
  // safeguard, just done as an explicit invalidate on user-id change
  // instead (same real outcome, once resolved).
  const lastUserId = useRef(session?.user?.id ?? null);
  useEffect(() => {
    if (session?.user?.id && session.user.id !== lastUserId.current) {
      lastUserId.current = session.user.id;
      queryClient.invalidateQueries({ queryKey: BUSINESS_SESSION_QUERY_KEY });
    }
  }, [session?.user?.id, queryClient]);

  const {
    data: sessionData,
    error: sessionError,
    refetch: retryBusinessCheck,
  } = useQuery({
    queryKey: BUSINESS_SESSION_QUERY_KEY,
    queryFn: () => businessApi.getSession().then((res) => res.data),
    enabled: !!session,
    staleTime: 30 * 1000,
    retry: false, // a 403 ("not a business account") is a real, expected outcome here, not a transient failure to retry
    refetchInterval: (query) => {
      const status = query.state.data?.onboarding_status;
      return status && status !== 'live' ? POLL_WHILE_STATUSES_ARE_TRANSITIONAL : false;
    },
  });

  // Reconstructs the same 3-way outcome businessAccountCheck.js's
  // checkBusinessAccount() used to resolve to directly — kept here rather
  // than reused as this query's own `queryFn` so the shared
  // `['business-session']` cache stays the plain, RAW `GET /api/business/me`
  // shape every other consumer (`useBusinessSession()`, the profile/Gift
  // Detail pages) already expects, not wrapped in a `{status, ...}` object.
  const businessCheck = sessionError
    ? { status: sessionError.response?.status === 403 ? 'not-business' : 'unknown' }
    : sessionData
      ? { status: 'business', ...sessionData }
      : null;

  // Onboarding Journey UX Refresh (2026-09-17) — the real forced sequential
  // wizard: computed unconditionally (before any early return below) since
  // it drives a `useEffect`, which React requires to run every render, not
  // just once the earlier "not a business account"/loading checks have
  // passed. `resolveOnboardingTarget` is the single source of truth for
  // "which one route is this business allowed to be on right now" — see
  // that file's own doc comment.
  const onboardingTarget =
    businessCheck?.status === 'business' && businessCheck.onboarding_status && businessCheck.onboarding_status !== 'live'
      ? resolveOnboardingTarget({ status: businessCheck.onboarding_status, pathname, readiness: businessCheck.onboarding_readiness, searchParams, storePreviewAvailable: businessCheck.store_preview_available })
      : null;

  useEffect(() => {
    if (onboardingTarget) {
      router.replace(onboardingTarget);
    }
  }, [onboardingTarget, router]);

  if (loading || (session && !businessCheck)) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <motion.p
          className="text-sm text-muted-foreground"
          animate={{ opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          Loading…
        </motion.p>
      </div>
    );
  }

  if (!session) {
    // Redirect is in flight (see effect above) — render nothing rather
    // than a flash of protected UI.
    return null;
  }

  if (businessCheck.status === 'not-business') {
    // The real, explicit outcome for a signed-in customer account visiting
    // /business directly (task brief's own required case) — not a redirect
    // loop: sending them back to /sign-in would just bounce them straight
    // back here with the identical session.
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center"
      >
        <p className="text-sm font-medium">This account isn&apos;t registered as a Localgifts business account.</p>
        <p className="max-w-xs text-sm text-muted-foreground">
          You&apos;re signed in as a customer. Continue to the Localgifts app, or sign in with a different account.
        </p>
        <div className="mt-2 flex gap-2">
          <a href="/discover" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            Go to Localgifts
          </a>
          <a href="/sign-in?next=/business" className="rounded-md border px-4 py-2 text-sm font-medium">
            Sign in as business
          </a>
        </div>
      </motion.div>
    );
  }

  if (businessCheck.status === 'unknown') {
    // Network/backend hiccup checking role — NOT the same as "not a
    // business account" (we genuinely don't know), so this deliberately
    // does not show the message above, and does not silently grant access
    // to protected merchant data either. A retry, not a redirect.
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center"
      >
        <p className="text-sm font-medium">Could not verify your account.</p>
        <p className="max-w-xs text-sm text-muted-foreground">Check your connection and try again.</p>
        <motion.button whileTap={{ scale: 0.97 }} type="button" onClick={retryBusinessCheck} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
          Try again
        </motion.button>
      </motion.div>
    );
  }

  // Onboarding Journey UX Refresh (2026-09-17) — the real forced,
  // sequential onboarding wizard the project owner asked for after
  // reviewing the mockup, REPLACING the old "dashboard + persistent
  // banner" design (2026-09-07 fix, now superseded — see git history, not
  // repeated here since it no longer reflects how this works). A business
  // that hasn't reached `live` gets NO dashboard access at all — it is
  // always on exactly one of: the real Business-details page, the real
  // Gift-creation wizard, or one of the two new dedicated onboarding
  // routes (`/business/onboarding/review`, `/business/onboarding/
  // activate`) — `onboardingTarget` (computed above, before any early
  // return) already redirected away from anywhere else; by the time we
  // reach here, `pathname` IS the one correct route, or a redirect is
  // already in flight.
  if (businessCheck.status === 'business' && businessCheck.onboarding_status && businessCheck.onboarding_status !== 'live') {
    const status = businessCheck.onboarding_status;

    if (onboardingTarget) {
      // Redirect in flight (effect above) — render a plain loading state
      // rather than a flash of whatever this route would otherwise show.
      return (
        <div className="flex min-h-screen items-center justify-center">
          <p className="text-sm text-muted-foreground">Loading…</p>
        </div>
      );
    }

    if (isReusedOnboardingStepRoute(pathname)) {
      // The real, existing Business-details (`/business/more/profile`) or
      // Gift-creation (`/business/gifts*`) pages — reused as-is (not
      // rebuilt as separate onboarding-only forms, see onboardingRoute.js's
      // own doc comment), wrapped with the same top progress tracker every
      // other onboarding screen shows, so the business always sees where
      // it is in the 5-step journey even on these two reused pages.
      const { current, completed, variant } = resolveOnboardingStep({
        status,
        businessComplete: businessCheck.onboarding_readiness?.business_complete ?? false,
        // #33: the Gift maker's step 3 is the Review step of the journey (updated reference: tracker on "Beoordeling")
        giftComplete: (businessCheck.onboarding_readiness?.gift_complete ?? false) || pathname === '/business/gifts/create/preview',
        payoutComplete: businessCheck.onboarding_readiness?.payout_complete ?? false,
        payoutRejected: businessCheck.onboarding_readiness?.payout_verification_status === 'rejected',
      });
      // Direct user report ("I am not able to go to prev step") — a
      // completed step here is always safely revisitable per
      // `resolveOnboardingTarget`'s own back-navigation rule, so make the
      // tracker's own Business/First Gift dots real links back to them —
      // the one place this journey's progress is shown on every screen.
      const stepHref = (step) => {
        if (step === 'business') return '/business/more/profile';
        if (step === 'first_gift') return resolveGiftStepTarget(businessCheck.onboarding_readiness);
        return null;
      };
      return (
        <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip">
          <OnboardingHeader
            current={current}
            completed={completed}
            variant={variant}
            locale={businessCheck.locale}
            getStepHref={stepHref}
            note={status === 'changes_required' ? businessCheck.changes_requested_note : null}
          />
          {/* motion.dev, direct user request (2026-09-22) — the reused
              Business-details/Gift-wizard content now gets a real entrance
              on mount. Keyed by `pathname` so moving between steps (e.g.
              the tracker's own "Business" link back, or the wizard's
              details→rules→preview progression) replays it as a genuine
              transition each time, not just once ever.
              Opacity ONLY, deliberately no `y`/transform here — the
              Business-details page's own floating "Save and continue" bar
              is `position: fixed` (confirmed live), and a transformed
              ancestor creates a new containing block that would reposition
              a fixed descendant relative to THIS div instead of the real
              viewport, breaking it. A real, checked risk, not an oversight. */}
          <motion.div
            key={pathname}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="flex flex-1 min-h-0 flex-col"
          >
            {children}
          </motion.div>
        </div>
      );
    }

    // Real, direct user bug fix, found live ("choose a plan button is
    // doing nothing"): this fallback's own comment claimed it only ever
    // runs for `/business/onboarding/review` or `/business/onboarding/
    // activate` — but `onboardingTarget` being null ALSO covers the one
    // other real exception `resolveOnboardingTarget` grants:
    // `approved_awaiting_payment` + any `/business/activation/*` path
    // (the actual Mollie plan-selection/checkout page this screen's own
    // "Choose a plan" button links to). That path isn't a "reused step
    // route" either (`isReusedOnboardingStepRoute` only matches profile/
    // gifts), so it fell all the way through to here and got the SAME
    // status screen re-rendered instead of the real page — the URL bar
    // changed (confirmed live: the click's own `router.push` genuinely
    // fired), but `children` was never rendered, so the click looked like
    // it "did nothing." Fixed with the same exception check
    // `resolveOnboardingTarget` itself uses, kept in sync by using the
    // identical condition rather than a second hand-written one.
    // Mollie Connect: the Payments page (only ever allowed here during approved_awaiting_payment / paid_awaiting_activation).
    if (pathname.startsWith('/business/activation') || pathname === STORE_PREVIEW_ROUTE || pathname === MOLLIE_PAYMENTS_ROUTE) {
      return children;
    }

    // `/business/onboarding/review` or `/business/onboarding/activate` —
    // both dedicated routes whose real page.js only exists to satisfy
    // Next's router (see those files' own doc comments); the actual
    // content is this one shared component, driven entirely by the real
    // onboarding_status.
    return <OnboardingStatusScreen businessCheck={businessCheck} />;
  }

  // Business Onboarding (Track 03, TASK 2, task 2b) — the one-time "just
  // went live" celebration. Gated on `onboarding_revision` being a real
  // number (task 2a's new GET /api/business/me field) — an admin-created
  // partner (`onboarding_status: 'live'` from day one, migration 136's own
  // default) has NO `partner_onboarding_reviews` row at all and must never
  // see this; only a business that genuinely went through THIS
  // self-registration pipeline has one.
  if (
    businessCheck.status === 'business' &&
    businessCheck.onboarding_status === 'live' &&
    businessCheck.onboarding_revision != null &&
    !businessCheck.onboarding_live_celebrated
  ) {
    return (
      <OnboardingLiveScreen
        gift={businessCheck.onboarding_gift}
        onContinue={() => {
          // Optimistic — flips the cached flag immediately so the screen
          // doesn't flash again during the click-to-navigate transition;
          // the POST below persists it server-side for real.
          queryClient.setQueryData(BUSINESS_SESSION_QUERY_KEY, (prev) =>
            prev ? { ...prev, onboarding_live_celebrated: true } : prev
          );
          businessApi.celebrateGoLive().catch((err) => {
            console.error('[AuthGuard] celebrateGoLive error:', err);
          });
        }}
      />
    );
  }

  // Direct client request (2026-09-16) — a live business's own pending/
  // changes-requested/rejected/approved material-profile-change banner
  // (ProfileChangeBanner.jsx's own doc comment has the full flow). A
  // separate, genuinely ongoing lifecycle from the one-time onboarding
  // banner above it, so it's its own component rather than folded in —
  // renders nothing at all when there's no active/undismissed request.
  return (
    <>
      <ProfileChangeBanner />
      <GiftChangeBanner />
      {children}
    </>
  );
}
