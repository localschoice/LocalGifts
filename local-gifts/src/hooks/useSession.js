'use client';

import { useQuery } from '@tanstack/react-query';
import { businessApi } from '@/services/api';
import { BUSINESS_SESSION_QUERY_KEY } from './useBusinessSession';

/**
 * GET /api/business/me — `{ role, permissions, partnerId }`, per this
 * session's own real access (requirePartnerAuth). TASK 13 needs `role` to
 * decide whether to show the Sale Detail's delivery-correction action
 * (Owner/Manager only, rule 38) — the backend's own inline check is the
 * real enforcement regardless; this is a UX convenience only.
 *
 * Logout/resume fix, direct project request — real bug found: this used to
 * query the exact same `GET /api/business/me` endpoint under its OWN cache
 * key (`['business', 'me']`), separate from `useBusinessSession`'s
 * `['business-session']` (which AuthGuard.jsx invalidates on account
 * switch). Since this key was never invalidated on sign-out/sign-in, role/
 * permissions from a PREVIOUS account could keep showing role-gated UI
 * (e.g. "Team & security") for up to this query's own 5-minute staleTime
 * after a different account logged in on the same browser tab — a real
 * stale-cross-account-data bug, not just a display quirk. Fixed by reusing
 * the SAME key/data instead of a second, independently-cached copy.
 */
export function useSession() {
  return useQuery({
    queryKey: BUSINESS_SESSION_QUERY_KEY,
    queryFn: () => businessApi.getSession().then((res) => res.data),
    staleTime: 5 * 60 * 1000, // role rarely changes mid-session; no need to refetch aggressively
  });
}
