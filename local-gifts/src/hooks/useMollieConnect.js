'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { mollieConnectApi } from '@/services/api';
import { useSession } from '@/hooks/useSession';

/** Mollie Connect (8 Dec 2026): this business's Mollie connection status. Keyed per partner so a different account never sees it. */
export const mollieStatusKey = (partnerId) => ['mollie-connect', partnerId];

export function useMollieStatus({ enabled = true } = {}) {
  const { data: session } = useSession();
  const partnerId = session?.partnerId;
  return useQuery({
    queryKey: mollieStatusKey(partnerId),
    queryFn: () => mollieConnectApi.getStatus().then((r) => r.data),
    enabled: enabled && !!partnerId,
    retry: false,
  });
}

/** Opens Mollie (sign in to an existing account, or create one). Resolves with { url }; the caller navigates. */
export function useStartMollieConnect() {
  return useMutation({ mutationFn: (flow) => mollieConnectApi.connect(flow).then((r) => r.data) });
}

function useStatusMutation(fn) {
  const qc = useQueryClient();
  const { data: session } = useSession();
  return useMutation({
    mutationFn: () => fn().then((r) => r.data),
    onSuccess: (data) => qc.setQueryData(mollieStatusKey(session?.partnerId), data),
  });
}

/** "Vernieuwen": re-reads the status from Mollie. */
export function useSyncMollie() {
  return useStatusMutation(mollieConnectApi.sync);
}

/** Disconnect (owner only); the page asks for confirmation first. */
export function useDisconnectMollie() {
  return useStatusMutation(mollieConnectApi.disconnect);
}
