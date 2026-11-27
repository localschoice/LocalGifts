'use client';

/**
 * BusinessAccountGuard — pre-launch QA checklist item 2 ("User/Business
 * recognition and routing"). Closes a real, confirmed gap: the reverse
 * case (a signed-in customer visiting /business/*) is already fully
 * blocked by AuthGuard.jsx with a dedicated "not a business account"
 * screen, but nothing on the customer side ever checked role at all — a
 * signed-in business/partner account could browse the entire customer
 * shell (Discover/Give/Gift/Given/Favorites/Profile) with zero warning.
 *
 * Confirmed this was a real gap, not an intentional "business owners can
 * browse as customers" decision, before building anything: grepped
 * docs/ and git history for prior discussion of this — none exists. The
 * one place the codebase DOES make a deliberate choice here is
 * app/(customer)/sign-in/page.js, whose own doc comment states a business
 * account is *always* routed to /business right after signing in (even
 * when `next` points at a customer path) — i.e. the existing, intentional
 * design already treats "business account → business app" as the default,
 * this guard just closes the gap for the OTHER way a business session can
 * end up on a customer route: navigating there directly by URL/bookmark/
 * link after that initial sign-in, which the sign-in page's own redirect
 * can't catch.
 *
 * Scope decision (deliberate, not a blanket guess): guards the (shell)
 * group only — Discover/Give/Home/Gift(My Gifts+Given)/Favorites/Profile,
 * the exact tab-bar app a business account has no legitimate reason to be
 * using, mirroring AuthGuard's own scope (all of /business/(protected),
 * i.e. everything except sign-in and the separate PIN-based /redeem mode).
 * Deliberately NOT extended to checkout/gift-detail/place-detail
 * (app/(customer)/checkout, /gift/[id], /place/[id]) or the reveal/review
 * token links — those are guest-accessible, non-personalized product
 * surfaces with no role-specific data to protect (no RequireCustomerSession
 * gate exists on them today either), and a business account opening one
 * (e.g. a shared gift link) is a harmless, plausible thing to do, unlike
 * seeing the personalized tab shell that implies "you are shopping here."
 *
 * Reuses checkBusinessAccount() (shared with AuthGuard.jsx and the unified
 * sign-in page) — not a second implementation — and the same
 * `['business-session']` React Query cache key AuthGuard/useBusinessSession
 * already use, so no duplicate request fires for an account that's
 * genuinely mid-navigation between the two apps.
 *
 * Only ever calls the business-check endpoint when a customer session
 * exists (`enabled: !!session`) — services/api.ts's own response
 * interceptor hard-redirects to /sign-in on ANY 401 from this endpoint,
 * which would incorrectly fire for a signed-out guest browsing the shell
 * with no session at all (the overwhelmingly common case).
 *
 * UX deliberately mirrors AuthGuard's own choice of a static message +
 * explicit buttons, NOT a silent `router.replace` — AuthGuard's own doc
 * comments explain why: an automatic bounce back to a route the visitor
 * just came from risks a redirect loop and never explains what happened;
 * a business owner who typed a customer URL on purpose gets a clear reason
 * and a real choice, not a page that vanishes out from under them.
 */
import { useQuery } from '@tanstack/react-query';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { LOGO_WIDTH } from '@/lib/brandAssets';
import { motion, AnimatePresence } from 'motion/react';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { businessApi } from '@/services/api';
import { useLocalization } from '@/providers/LocalizationProvider';

const BUSINESS_SESSION_QUERY_KEY = ['business-session'];

export function BusinessAccountGuard({ children }) {
  const { session, loading: authLoading } = useCustomerAuth();
  const { t } = useLocalization();

  const { data: sessionData, error: sessionError } = useQuery({
    queryKey: BUSINESS_SESSION_QUERY_KEY,
    queryFn: () => businessApi.getSession().then((res) => res.data),
    enabled: !!session,
    staleTime: 30 * 1000,
    retry: false, // a 403 ("not a business account", the expected case for a real customer) is not a transient failure to retry
  });

  // Real bug, direct user report ("logged out but /discover still shows
  // the business-account block screen until I refresh"): `enabled:
  // !!session` above only stops a REFETCH once `session` goes null after
  // sign-out — it does nothing to the query's already-cached `sessionData`
  // from before that sign-out, which stays in memory and kept making this
  // evaluate true. Gating on `session` here too (not just the query
  // result) means a sign-out is reflected immediately, without needing a
  // manual page refresh to clear the stale cache.
  const isBusiness = !!session && !sessionError && !!sessionData;

  // While a session exists but the business-check hasn't resolved yet,
  // render nothing rather than flash real customer shell content at a
  // business account for an instant.
  const isLoading = authLoading || (session && !sessionData && !sessionError);

  // Review-doc item 13 ("Intro / Initial Loading") — direct user request:
  // this plain text "Loading…" pulse was the actual screen shown on every
  // real initial app load (this guard wraps the whole (shell) route group,
  // see this file's own header comment), replaced with the branded LG
  // logo + a gentle scale pulse, per spec. Default (overlapping) AnimatePresence
  // mode, not "wait" — the real page is already mounted underneath while
  // the loading screen fades out on top of it, so the swap reads as one
  // continuous crossfade rather than a blank gap followed by a cut.
  return (
    <AnimatePresence initial={false}>
      {isLoading ? (
        <motion.div
          key="loading"
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="flex h-dvh items-center justify-center bg-background px-6"
        >
          <motion.div
            animate={{ scale: [1, 1.08, 1] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            {/* 27 Nov 2026 brief: full-screen loading = the slogan logo at 240 px */}
            <BrandLogo art="slogan" width={`min(${LOGO_WIDTH.loading}px, calc(100vw - 48px))`} testId="loading-logo" />
          </motion.div>
        </motion.div>
      ) : isBusiness ? (
        <motion.div
          key="business-block"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className="flex h-dvh flex-col items-center justify-center gap-3 px-6 text-center"
        >
          <p className="text-sm font-medium">{t('acct.biz.title', 'You’re signed in as a LocalGifts business account.')}</p>
          <p className="max-w-xs text-sm text-muted-foreground">
            {t('acct.biz.text', 'Continue to your Business Dashboard, or sign in with a different account to shop as a customer.')}
          </p>
          <div className="mt-2 flex gap-2">
            <a href="/business" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
              {t('acct.biz.dashboard', 'Go to Business Dashboard')}
            </a>
            <a href="/sign-in" className="rounded-md border px-4 py-2 text-sm font-medium">
              {t('acct.biz.signin', 'Sign in as customer')}
            </a>
          </div>
        </motion.div>
      ) : (
        <motion.div key="content" style={{ display: 'contents' }}>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
