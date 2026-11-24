'use client';

/**
 * Business Onboarding (Track 03, TASK 2) — a small, cacheable read of
 * `GET /api/business/me` for screens that need `locked_fields`/
 * `onboarding_revision`/`locale` but aren't AuthGuard.jsx
 * itself (which keeps its own local, non-React-Query state for historical
 * reasons — not refactored here, out of this task's scope, to avoid
 * regressing the guard's own auth-timing logic). A second network call to
 * the same cheap endpoint is an acceptable, deliberate trade-off over that
 * larger refactor.
 *
 * ⚠️ Direct user bug fix — real, reproduced live: clicking "For businesses"
 * from the customer Home page landed on /business (the public marketing
 * page, outside AuthGuard) and was IMMEDIATELY bounced to
 * /sign-in?next=/business, even as a completely clean guest with no
 * cookies/localStorage at all. Root cause: this query had no `enabled`
 * gate, unlike AuthGuard's own equivalent (`enabled: !!session`) — and
 * `BusinessLocalizationProvider` (mounted for ALL of /business/*, including
 * this public landing page) calls this hook unconditionally to resolve the
 * account's locale. For a signed-out guest that fired `GET /api/business/me`
 * with no token, got a real 401, and api.ts's own response interceptor
 * treats ANY 401 as "the session died" — sign out + hard redirect to
 * sign-in. Fixed by gating on a real Supabase session existing first, the
 * same condition AuthGuard already uses.
 */
import { useQuery } from '@tanstack/react-query';
import { businessApi } from '@/services/api';
import { useAuth } from '@/lib/auth/AuthProvider';

export const BUSINESS_SESSION_QUERY_KEY = ['business-session'];

export function useBusinessSession() {
  const { session } = useAuth();
  return useQuery({
    queryKey: BUSINESS_SESSION_QUERY_KEY,
    queryFn: () => businessApi.getSession().then((res) => res.data),
    staleTime: 30 * 1000,
    enabled: !!session,
  });
}

