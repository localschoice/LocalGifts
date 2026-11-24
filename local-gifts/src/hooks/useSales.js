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

export function useSaleDetail(locationId, instanceId) {
  return useQuery({
    queryKey: keys.detail(locationId, instanceId),
    queryFn: () => salesApi.get(locationId, instanceId).then((res) => res.data),
    enabled: !!locationId && !!instanceId,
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
    mutationFn: ({ instanceId, reason }) => salesApi.refund(locationId, instanceId, reason).then((res) => res.data),
    onSuccess: (data, { instanceId }) => {
      queryClient.invalidateQueries({ queryKey: keys.detail(locationId, instanceId) });
      queryClient.invalidateQueries({ queryKey: ['sales', locationId, 'list'] });
    },
  });
}
