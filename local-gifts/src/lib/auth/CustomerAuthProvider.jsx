'use client';

/**
 * CustomerAuthProvider — TASK 22, Part 1. Customer-facing auth, reusing the
 * merchant app's own proven architecture (src/lib/auth/AuthProvider.jsx,
 * TASK 10) but pointed at the real customer endpoints, NOT the merchant's
 * partner ones — spec-required, and a real functional difference, not just
 * naming: see the design-decision comments on signIn/register below.
 *
 * Session mechanism (shared reasoning with the merchant app): this
 * backend's httpOnly `customer_token`/`customer_refresh_token` cookies
 * (`BACKEND/middleware/requireCustomerAuth.js`) are scoped to the backend's
 * own origin and, confirmed in local dev, don't reliably attach to a
 * genuinely cross-origin fetch/XHR call (SameSite=Lax only attaches on
 * top-level navigation, not on API calls from a separate frontend origin —
 * same conclusion TASK 10 reached for the merchant app). The real
 * integration point is the same one TASK 10 already proved works:
 * `requireCustomerAuth` explicitly accepts an `Authorization: Bearer
 * <token>` fallback (re-read directly, not assumed symmetric with
 * `requirePartnerAuth` — confirmed present, `middleware/requireCustomerAuth.js:26-28`).
 *
 * ⚠️ TASK 24 update: this used to import a SEPARATE Supabase client
 * (`customerClient.js`, its own `localStorage` key) specifically to avoid a
 * customer/merchant session collision in one browser. TASK 24 (Unified
 * Login) found that "collision" was solving a problem that doesn't really
 * exist — a business owner signing in here and at `/business` is the SAME
 * Supabase identity wearing two role hats, not two different accounts, per
 * `requirePartnerAuth`/`requireCustomerAuth` resolving the identical
 * session (confirmed by reading both middleware files). `customerClient.js`
 * was deleted; this now imports the ONE shared client
 * (`src/lib/supabase/client.js`, the merchant app's own since TASK 10),
 * aliased to keep this file's own variable name (`customerSupabase`)
 * unchanged everywhere below — a sign-in here is now the exact same
 * session `useAuth()`/AuthGuard see, with no explicit sync code needed.
 *

 * ── Register vs. Login: a real, deliberate architecture split ──
 *
 * REGISTER calls the backend's real `POST /api/auth/register`
 * (`BACKEND/controllers/customer.auth.controller.js:register`) — NOT a
 * direct client-side `customerSupabase.auth.signUp()`. This is required,
 * not stylistic: the backend endpoint does real work a direct Supabase
 * signup would skip entirely — inserting the `profiles` row, sending the
 * verification email, and firing `claimGuestGiftPurchases` (TASK 20,
 * AUTH-01). No session is returned (the account is unconfirmed until the
 * emailed link is used) — this function only reports success/failure.
 *
 * LOGIN is a deliberate hybrid, reasoned explicitly (don't assume one
 * "obviously correct" approach):
 *   1. `customerSupabase.auth.signInWithPassword()` is the REAL, primary
 *      session source — this is what gives a genuine Supabase session with
 *      a refresh_token and the SDK's own `autoRefreshToken`, so a customer
 *      isn't forced to re-authenticate every hour. The backend's own
 *      `POST /api/auth/login` JSON response only ever returns
 *      `access_token`/`expires_in` — no `refresh_token` (only set as an
 *      httpOnly cookie, which — per the reasoning above — this frontend
 *      can't reliably rely on either) — so building session persistence
 *      SOLELY off that response would mean forced re-login on every token
 *      expiry, a real UX regression this task should not introduce.
 *   2. A fire-and-forget call to the backend's real `POST /api/auth/login`
 *      ALSO happens alongside it, purely to trigger AUTH-01's
 *      login-triggered guest-purchase claim (TASK 20 — closes the gap
 *      where an account existed before a later guest purchase under its
 *      email). Its response is not awaited for the sign-in itself to
 *      succeed, and a failure here is logged, never surfaced as a sign-in
 *      error — the client-side Supabase call above is already the real
 *      source of truth for whether sign-in succeeded.
 *   This does mean a login performs two password-grant checks (one via
 *   the backend, one via the client SDK) — a deliberate, stated trade-off,
 *   not an oversight; both hit the same underlying Supabase project so
 *   there's no correctness risk, only one extra network round trip.
 *
 * ── Guest-to-signed-in merge (TASK 29) ──
 *
 * When a session is newly established for an account that has local guest
 * favorites (`guestFavoritesStore`), push each item to the real API
 * (`POST /api/likes`) then clear the store.
 *
 * Hook point, deliberately NOT event-name-dependent: `maybeMerge()` below
 * is called from BOTH places this provider can ever learn a real session
 * exists — the initial `getSession()` resolution AND every
 * `onAuthStateChange` callback — guarded by one `mergeFiredRef` so only the
 * first of the two to observe a non-null session actually proceeds.
 * Earlier drafts of this tried to distinguish a genuine "just signed in"
 * event (`SIGNED_IN`) from a merely-restored existing session
 * (`INITIAL_SESSION`, which this SDK version does emit — confirmed by
 * grepping the installed `@supabase/supabase-js` bundle directly rather
 * than assumed) and gate the merge on the former only. That's the wrong
 * bar: this task's own brief explicitly requires "session restored on page
 * load" to ALSO trigger a merge attempt — the real-world case being a
 * PARTIAL failure last time (see below) leaving guest items un-cleared, and
 * a plain reload (no fresh sign-in, no `SIGNED_IN` event, just the SDK
 * restoring an already-valid session from storage) is exactly when that
 * retry needs to happen. Gating on event name would silently skip that
 * retry forever. Firing from both call sites, order-independent, covers
 * every "this provider now knows about a real session" case in one place
 * with no reliance on which of the two async paths resolves first.
 *
 * Partial failure posture (TASK 29 decision, stated explicitly): use
 * `Promise.allSettled` — push all items, then clear the store only if ALL
 * settled as fulfilled. On any rejection, log failures and leave the store
 * intact for retry next sign-in/reload (see above — this is exactly what
 * makes that retry path necessary, not just theoretical). `POST /api/likes`
 * is idempotent (confirmed: likes.service.js uses `upsert` with
 * `ON CONFLICT DO UPDATE`) so a retry re-posts already-merged items
 * harmlessly — nothing is silently lost, and no client-side dedup against
 * existing server favorites is needed before pushing.
 */
import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase as customerSupabase } from '@/lib/supabase/client';
import { lgCustomerApi } from '@/services/customerApi';
import { useGuestFavoritesStore } from '@/stores/guestFavoritesStore';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const CustomerAuthContext = createContext(null);

export function CustomerAuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  // TASK 29 — fires the merge exactly once per mount, from whichever of
  // getSession()/onAuthStateChange first observes a real session. A ref
  // (not state) — this guard never needs to trigger a re-render, and
  // reading/writing it from inside these callbacks (not during render) is
  // safe, same ref-based single-fire pattern TASK 26's own
  // `autoClaimTriedRef` established.
  const mergeFiredRef = useRef(false);

  function maybeMerge(newSession) {
    if (!newSession || mergeFiredRef.current) return;
    mergeFiredRef.current = true;
    mergeGuestFavorites(queryClient).catch((err) => {
      console.error('[CustomerAuthProvider] guest-favorites merge error (non-fatal):', err.message);
    });
  }

  useEffect(() => {
    let active = true;

    customerSupabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
      maybeMerge(data.session);
    });

    const { data: subscription } = customerSupabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setLoading(false);
      if (newSession) {
        maybeMerge(newSession);
      } else {
        // Zero ghost states on unauth/signout
        queryClient.removeQueries({ queryKey: ['liked-ids'] });
        queryClient.removeQueries({ queryKey: ['favorites'] });
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [queryClient]);

  const signIn = useCallback(async (email, password) => {
    // Primary: real Supabase session, client-side (see doc comment above).
    const { data, error } = await customerSupabase.auth.signInWithPassword({ email, password });
    if (error) throw error;

    // Secondary, fire-and-forget: the real backend login endpoint, purely
    // for its AUTH-01 claim side effect. Never blocks/fails the sign-in.
    fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }).catch((err) => console.error('[CustomerAuthProvider] backend login side-effect call failed (non-fatal):', err.message));

    return data.session;
  }, []);

  /**
   * Calls the REAL backend registration endpoint — see this file's own
   * header comment for why this can't be a direct client-side
   * `customerSupabase.auth.signUp()` call. Returns the backend's response
   * body ({ id, name, email, locale } on success); throws on failure. No
   * session results from this — the account needs email verification first.
   */
  const register = useCallback(async ({ name, email, password, locale = 'en', termsAccepted }) => {
    const res = await fetch(`${API_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, locale, termsAccepted }),
    });
    const body = await res.json();
    if (!res.ok) {
      const err = new Error(body?.message || 'Registration failed');
      err.status = res.status;
      err.body = body;
      throw err;
    }
    return body;
  }, []);

  const forgotPassword = useCallback(async (email) => {
    const res = await fetch(`${API_URL}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    return res.json(); // always a generic success message — see the backend's own no-enumeration design (TASK 17)
  }, []);

  /**
   * Direct user bug fix (2026-09-15): the "unverified, resend on re-signup"
   * path (`registerCustomer`'s own doc comment) was already fixed and is
   * confirmed working — but a customer who instead tries to LOG IN with an
   * unconfirmed account (rather than re-registering) hit a real dead end:
   * the sign-in page told them "check your inbox" with literally no way to
   * trigger a fresh link from there, which is exactly what read as "stuck"
   * (their original link may have already expired). This wires the
   * existing `POST /api/auth/resend-verification` endpoint (already used by
   * the standalone "didn't get the email" flow) into that same error state.
   * Always returns a generic message, same no-enumeration design as
   * forgotPassword above.
   */
  const resendVerification = useCallback(async (email) => {
    const res = await fetch(`${API_URL}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    return res.json();
  }, []);

  /**
   * TASK 31 (Part A) — completes the token-based recovery flow. `accessToken`
   * comes from the URL HASH fragment the reset email links to
   * (`{FRONTEND_URL}/reset-password#access_token=...&type=recovery` — see
   * `services/customer.auth.service.js:sendPasswordReset`'s own doc
   * comment). Same raw-`fetch` pattern `register`/`forgotPassword` already
   * use here (not `customerApiClient` — this call has no session yet, the
   * whole point of the flow), matching this file's own established
   * convention rather than inventing a new one.
   *
   * Deliberately NOT the same mechanism as Account Details' "Change
   * password" (Part C) — that's a signed-in user changing their own
   * password via a direct `customerSupabase.auth.updateUser()` call, no
   * token/recovery-link involved at all. Two genuinely different flows;
   * this function is only ever used by the Reset Password page.
   */
  const resetPassword = useCallback(async (tokenOrPayload, password) => {
    let payload = { password };
    if (typeof tokenOrPayload === 'object' && tokenOrPayload !== null) {
      payload = { ...tokenOrPayload, password };
    } else if (typeof tokenOrPayload === 'string') {
      if (tokenOrPayload.includes('.')) {
        payload.access_token = tokenOrPayload;
      } else {
        payload.token_hash = tokenOrPayload;
      }
    }
    const res = await fetch(`${API_URL}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    if (!res.ok) {
      const err = new Error(body?.message || 'Password reset failed');
      err.status = res.status;
      err.body = body;
      throw err;
    }
    return body;
  }, []);

  /**
   * TASK 31 (Part C) — Account Details' "Change" password action. A
   * genuinely different mechanism from `resetPassword` above: this is a
   * SIGNED-IN customer changing their own password using their active
   * session as proof of identity (Supabase Auth's own standard approach —
   * no recovery token, no old-password re-entry needed), via a direct
   * client-side `updateUser()` call. Does NOT go through
   * `POST /api/auth/reset-password` — that endpoint is specifically for
   * the token-based recovery flow and has no session context at all.
   */
  const changePassword = useCallback(async (password) => {
    const { error } = await customerSupabase.auth.updateUser({ password });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    await customerSupabase.auth.signOut();
    queryClient.removeQueries({ queryKey: ['liked-ids'] });
    queryClient.removeQueries({ queryKey: ['favorites'] });
  }, [queryClient]);

  const value = {
    session,
    user: session?.user ?? null,
    accessToken: session?.access_token ?? null,
    loading,
    signIn,
    register,
    forgotPassword,
    resendVerification,
    resetPassword,
    changePassword,
    signOut,
  };

  return <CustomerAuthContext.Provider value={value}>{children}</CustomerAuthContext.Provider>;
}

/**
 * TASK 29 — the actual merge: reads guest favorites from the store (outside
 * React's render cycle, via Zustand's getState() — safe here since this is
 * called from an event callback, not during render), pushes each item to
 * the real API, then clears the store only if all pushes succeeded.
 */
async function mergeGuestFavorites(queryClient) {
  // Read the store's current state outside React (Zustand's own static API).
  const { items, clearAll } = useGuestFavoritesStore.getState();

  if (!items || items.length === 0) {
    return; // nothing to push — guest had no favorites, skip quietly
  }

  console.log(`[CustomerAuthProvider] merging ${items.length} guest favorite(s) to server…`);

  const results = await Promise.allSettled(
    items.map((item) =>
      lgCustomerApi.like(item.target_type, item.target_id, { person_name: item.person_name, occasion_key: item.occasion_key })
    )
  );

  const failed = results.filter((r) => r.status === 'rejected');
  if (failed.length > 0) {
    console.warn(
      `[CustomerAuthProvider] ${failed.length}/${items.length} guest favorite(s) failed to push — store NOT cleared; will retry next sign-in.`,
      failed.map((r) => r.reason?.message)
    );
    return;
  }

  // All succeeded — clear the guest store and invalidate queries so UI immediately reflects merged state
  clearAll();
  console.log('[CustomerAuthProvider] guest favorites merged and local store cleared.');
  if (queryClient) {
    queryClient.invalidateQueries({ queryKey: ['liked-ids'] });
    queryClient.invalidateQueries({ queryKey: ['favorites'] });
  }
}

/**
 * useCustomerAuth() — deliberately NOT paired with a blanket route guard
 * (unlike the merchant app's AuthGuard). Spec §8: guest checkout / Discover
 * / Gift Detail / receive-reveal / review must all work with zero forced
 * sign-in. Individual pages/components call this hook directly and decide
 * for themselves whether to show real content, a "sign in to see this"
 * prompt, or proceed as guest — see src/components/customer/RequireCustomerSession.jsx
 * for the one reusable building block this task provides for the pages
 * that DO need a real session (My Gifts/Given/Favorites/Profile).
 */
export function useCustomerAuth() {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) throw new Error('useCustomerAuth must be used within a CustomerAuthProvider');
  return ctx;
}
