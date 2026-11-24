import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

/**
 * A Redeem PIN session (Phase 4, TASK 14) — a completely separate
 * credential from the Supabase session AuthProvider/AuthGuard manage
 * (see src/lib/auth/AuthProvider.jsx). Deliberately its OWN lightweight
 * store, not folded into anything Supabase-related:
 *   - It's a self-issued JWT (`BACKEND/services/redeemPin.service.js`),
 *     not a Supabase access token — the Supabase SDK's own session
 *     machinery (onAuthStateChange, autoRefreshToken) has no idea this
 *     credential exists and must never be asked to manage it.
 *   - It carries only `{ locationId }` (see the real JWT claims,
 *     `middleware/requireRedeemPinAuth.js`) — no profileId/partnerId, so
 *     nothing else in this app should ever read a "current user" out of
 *     it.
 *   - It's short-lived (10h server-side, `REDEEM_PIN_TOKEN_TTL`) and
 *     scoped to exactly one location, fixed at verification time — unlike
 *     locationStore, a PIN session's location is never switchable.
 *
 * `expiresAt` is a client-side approximation (verification time + 10h,
 * matching the server's own fixed TTL — the verify response only returns
 * `{ token }`, no explicit expiry) used only to proactively clear a
 * visibly-stale session from the UI; the backend's own verification is
 * always the real authority regardless (an already-expired token native to
 * a real request will just 401, handled the same way as any other auth
 * failure on these routes — see src/hooks/useRedeemAuth.js).
 *
 * Persisted to localStorage (not sessionStorage) — this is meant to live
 * on a shared physical terminal across many separate redemption sessions
 * throughout a shift, closer to locationStore's "remember this device's
 * context" reasoning than the wizard draft's deliberately transient one.
 */
const TOKEN_TTL_MS = 10 * 60 * 60 * 1000; // mirrors REDEEM_PIN_TOKEN_TTL server-side

export const useRedeemPinStore = create(
  persist(
    (set) => ({
      token: null,
      locationId: null,
      expiresAt: null,
      setSession: (token, locationId) => set({ token, locationId, expiresAt: Date.now() + TOKEN_TTL_MS }),
      clearSession: () => set({ token: null, locationId: null, expiresAt: null }),
    }),
    {
      name: 'lg-redeem-pin-session',
      storage: createJSONStorage(() => localStorage),
    }
  )
);

/** True only while a token exists AND our client-side TTL estimate hasn't passed. */
export function isRedeemPinSessionValid(state) {
  return Boolean(state.token && state.expiresAt && state.expiresAt > Date.now());
}
