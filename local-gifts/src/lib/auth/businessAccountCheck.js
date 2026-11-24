/**
 * TASK 24 (Unified Login) — the one real "is this signed-in session a
 * business account" check, shared by the unified /sign-in page AND
 * AuthGuard (see that file for why AuthGuard needs this too, not just a
 * session check, now that the customer and merchant apps share ONE
 * Supabase client/session).
 *
 * Uses `GET /api/business/me` (`businessApi.getSession` in services/api.ts,
 * `business.controller.js:getSession`), NOT `GET /api/business/capabilities`
 * — investigated per the task brief's own instruction to confirm which is
 * actually correct: `/capabilities` answers "does this business have the
 * gifts capability enabled" (a feature-flag question, `getPartnerCapabilities`),
 * a genuinely different question from "is this session even a business
 * account at all". `/me` is the direct echo of what `requirePartnerAuth`
 * itself resolved (role/permissions/partnerId) and 403s with exactly
 * `{ error: 'forbidden' }` for a valid session with no partner link — the
 * real, minimal check this task needs. The merchant sign-in page (TASK 10)
 * used `/capabilities` for this same purpose; that was a slightly-wrong
 * choice this task corrects, not a precedent to keep copying.
 */
import { businessApi } from '@/services/api';

/**
 * Never throws. Returns one of:
 *   { status: 'business', role, permissions, partnerId }  — real business account
 *   { status: 'not-business' }                              — the real, expected 403
 *   { status: 'unknown' }                                    — network/backend
 *     unreachable, or an unexpected response shape. Callers MUST decide
 *     their own fallback for this case — see the two real callers
 *     (app/(customer)/sign-in/page.js, AuthGuard.jsx) for why they choose
 *     different fallbacks (a fresh sign-in proceeds as customer rather than
 *     blocking; an already-signed-in AuthGuard visit shows a retry, since
 *     silently granting or denying protected merchant data on an unknown
 *     result would be wrong either way).
 */
export async function checkBusinessAccount() {
  try {
    const res = await businessApi.getSession();
    return { status: 'business', ...res.data };
  } catch (err) {
    if (err.response?.status === 403) return { status: 'not-business' };
    console.error('[checkBusinessAccount] could not verify business status (non-fatal — caller decides fallback):', err.message);
    return { status: 'unknown' };
  }
}
