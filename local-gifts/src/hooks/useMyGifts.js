'use client';

/**
 * TASK 27 — My Gifts list + single owned-gift detail hooks.
 *
 * `useMyGiftDetailQuery`'s `staleTime: 0` is a deliberate override of
 * QueryProvider's global 30s default (`src/lib/query/QueryProvider.jsx`) —
 * this is the ONE query in the app that needs to notice a change made by a
 * DIFFERENT device (staff redeeming on their own device while the customer
 * is still looking at this screen), so "stale after 30s" would leave a
 * 30-second window where the displayed balance/status could be wrong. The
 * app already relies on TanStack Query's own default
 * `refetchOnWindowFocus: true` globally (confirmed — nothing in this
 * codebase disables it), which is exactly the right mechanism for "customer
 * shows QR, staff scans on their own device, customer looks back at their
 * phone" — a real browser/tab focus event, not an invented polling loop.
 * With `staleTime: 0`, every focus-regain triggers a real refetch, not just
 * ones after 30s have passed.
 */
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';

export function useMyGiftsQuery(tab, filter = 'active') {
  return useQuery({
    queryKey: ['my-gifts', tab, filter],
    queryFn: () => lgCustomerApi.myGifts({ tab, filter }).then((res) => res.data),
  });
}

// Additional task #3 (30 Nov 2026): a QR screen that runs hooks/useRedemptionWatch.js passes `watched: true`. The watch is then the live
// mechanism and this query must not refetch on focus by itself: it would swap the QR screen for the Used state before the watch shows
// the success screen. The screen invalidates this query itself once the customer continues.
export function useMyGiftDetailQuery(instanceId, { live = false, watched = false } = {}) {
  return useQuery({
    queryKey: ['my-gift-detail', instanceId],
    queryFn: () => lgCustomerApi.myGiftDetail(instanceId).then((res) => res.data),
    enabled: !!instanceId,
    staleTime: live ? 0 : 30_000,
    ...(watched ? { refetchOnWindowFocus: false } : {}),
  });
}
