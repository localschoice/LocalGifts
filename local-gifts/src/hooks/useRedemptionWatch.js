'use client';

/**
 * Additional task #3 (30 Nov 2026, "Redemption Confirmation"): while the QR / code is on screen, ask the light redemption-status
 * endpoint every few seconds whether staff committed a redemption, so the phone can show the success screen.
 *
 * - TanStack Query's `refetchInterval` with `refetchIntervalInBackground: false` pauses the polling while the tab is hidden and resumes
 *   on return (plus an immediate refetch on focus). No realtime channel is used anywhere in the customer app, so none is added.
 * - A new redemption = `redemption_count` above the baseline: the count the page already knew (`initialCount`, e.g. the Gift detail's
 *   own `redemptions.length`) or, without one, the first answer of this watch. So opening an already partly used Gift never fires.
 * - Once armed (a usable QR / code was on screen), the watch keeps running even if the page's own data changes underneath, so a page
 *   refetch that already shows "used" cannot swallow the success screen. Polling stops once the Gift is no longer usable (fully
 *   redeemed, expired, refunded, ...) or the link is refused.
 *
 * @param {object} p
 * @param {string} [p.instanceId]   the signed-in owner's Gift
 * @param {string} [p.revealToken]  the Gift link token (recipient / guest holder)
 * @param {boolean} p.enabled       only while a usable QR / code is actually shown
 * @param {number|null} [p.initialCount]
 * @returns {{ event: object|null, dismiss: () => void }} event = the status answer that showed the new redemption
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';

export const REDEMPTION_POLL_MS = 4000;
const LIVE_STATUSES = ['active', 'delivered', 'partially_redeemed'];

export function useRedemptionWatch({ instanceId, revealToken, enabled, initialCount = null }) {
  const id = instanceId || revealToken;
  const [baseline, setBaseline] = useState(null);
  const [event, setEvent] = useState(null);
  const [armed, setArmed] = useState(false);
  if (enabled && !armed && id) setArmed(true);

  const query = useQuery({
    queryKey: ['redemption-status', instanceId ? 'me' : 'reveal', id],
    queryFn: () => (instanceId ? lgCustomerApi.myGiftRedemptionStatus(instanceId) : lgCustomerApi.revealRedemptionStatus(revealToken)).then((res) => res.data),
    enabled: !!id && armed,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      if (status && !LIVE_STATUSES.includes(status)) return false;
      if ([403, 404].includes(q.state.error?.response?.status)) return false;
      return REDEMPTION_POLL_MS;
    },
    refetchIntervalInBackground: false,
  });

  // "Adjust state during render" (no effect): compare each answer with the last known count.
  const data = query.data;
  if (data && typeof data.redemption_count === 'number') {
    if (baseline === null) {
      const start = typeof initialCount === 'number' ? initialCount : data.redemption_count;
      if (data.redemption_count > start) setEvent(data);
      setBaseline(data.redemption_count);
    } else if (data.redemption_count > baseline) {
      setEvent(data);
      setBaseline(data.redemption_count);
    }
  }

  return { event, dismiss: () => setEvent(null) };
}
