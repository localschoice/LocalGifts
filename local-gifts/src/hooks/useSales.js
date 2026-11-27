'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { salesApi } from '@/services/api';

const keys = {
  list: (locationId, params) => ['sales', locationId, 'list', params ?? {}],
  detail: (locationId, instanceId) => ['sales', locationId, 'detail', instanceId],
};

/** @param {object} [params] - { filter, page, limit, start_date, end_date } — see API_DOCS_LG.md §25 */
export function useSalesList(locationId, params) {
  return useQuery({
    queryKey: keys.list(locationId, params),
    queryFn: () => salesApi.list(locationId, params).then((res) => res.data),
    enabled: !!locationId,
  });
}

/** While a refund waits for the payment provider or a resend cooldown runs, the page asks again by itself (Refund & Resend spec). */
const WAITING_REFRESH_MS = 15000;

export function useSaleDetail(locationId, instanceId) {
  return useQuery({
    queryKey: keys.detail(locationId, instanceId),
    queryFn: () => salesApi.get(locationId, instanceId).then((res) => res.data),
    enabled: !!locationId && !!instanceId,
    refetchInterval: (query) => {
      const sale = query.state.data;
      return sale?.refund?.state === 'pending' || sale?.actions?.resend_unavailable === 'cooldown' ? WAITING_REFRESH_MS : false;
    },
  });
}

/**
 * Rule 39/40: after a real correction/resend, the instance's
 * recipient_email/status/delivery_history genuinely changed on the
 * backend — invalidate both the detail (this specific sale) and the list
 * (its status/badge may now read differently, e.g. delivery_failed ->
 * delivered) so the UI reflects reality without a manual reload.
 */
export function useCorrectDelivery(locationId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ instanceId, recipientEmail }) =>
      salesApi.correctDelivery(locationId, instanceId, recipientEmail).then((res) => res.data),
    onSuccess: (data, { instanceId }) => {
      queryClient.invalidateQueries({ queryKey: keys.detail(locationId, instanceId) });
      queryClient.invalidateQueries({ queryKey: ['sales', locationId, 'list'] });
    },
  });
}

export function useRefundSale(locationId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ instanceId, reason, expectedRefundCents, idempotencyKey }) =>
      salesApi.refund(locationId, instanceId, reason, { expectedRefundCents, idempotencyKey }).then((res) => ({ ...res.data, httpStatus: res.status })),
    // A refusal can also change what the page shows (amount changed, someone else acted): refresh either way.
    onSettled: (data, error, { instanceId }) => {
      queryClient.invalidateQueries({ queryKey: keys.detail(locationId, instanceId) });
      queryClient.invalidateQueries({ queryKey: ['sales', locationId, 'list'] });
    },
  });
}

export function useResendSale(locationId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ instanceId, idempotencyKey }) => salesApi.resend(locationId, instanceId, { idempotencyKey }).then((res) => res.data),
    onSettled: (data, error, { instanceId }) => {
      queryClient.invalidateQueries({ queryKey: keys.detail(locationId, instanceId) });
      queryClient.invalidateQueries({ queryKey: ['sales', locationId, 'list'] });
    },
  });
}
