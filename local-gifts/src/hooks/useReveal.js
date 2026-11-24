'use client';

/**
 * TASK 26, extended by item 7 (pre-reveal page) — two separate queries now,
 * not one shared across phases:
 *
 * - `useRevealTeaserQuery` — fetches the safe-only teaser (sender/recipient/
 *   message, or a dead-state's full display data) the moment the page loads.
 *   Never carries the gift's name/image/value/QR/code for a live gift — see
 *   controllers/lg.public.controller.js:getRevealTeaser's own header comment
 *   for the real pre-existing gap this closes (the old shared single query
 *   below fetched the FULL payload immediately regardless of "phase",
 *   including the actual redemption QR/code, before the recipient had even
 *   seen the pre-reveal card — inspectable in devtools well before the
 *   "Unwrap" action).
 * - `useRevealQuery` — the full payload, now only ever requested once the
 *   recipient has actually tapped "Unwrap your gift" (`enabled` is the
 *   caller's own `unwrapped` boolean) — this is the real enforcement point,
 *   not just a UI nicety.
 *
 * `staleTime` kept short (not Infinity) — Part D's claim action can change
 * server-side state (recipient_profile_id) that this same query doesn't
 * itself refetch for.
 */
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';

export function useRevealTeaserQuery(token) {
  return useQuery({
    queryKey: ['reveal-teaser', token],
    queryFn: () => lgCustomerApi.revealTeaser(token).then((res) => res.data),
    enabled: !!token,
    staleTime: 30_000,
    retry: false, // a 404 (invalid token) is a real, expected outcome — never retry it as if it were a transient failure
  });
}

export function useRevealQuery(token, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['reveal', token],
    queryFn: () => lgCustomerApi.reveal(token).then((res) => res.data),
    enabled: !!token && enabled,
    staleTime: 30_000,
    retry: false,
  });
}
