'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { teamApi, redeemPinManagementApi } from '@/services/api';

const TEAM_KEY = ['business', 'team'];

export function useTeamList() {
  return useQuery({
    queryKey: TEAM_KEY,
    queryFn: () => teamApi.list().then((res) => res.data),
  });
}

export function useInviteMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => teamApi.invite(payload).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TEAM_KEY }),
  });
}

export function useResendInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberId) => teamApi.resendInvite(memberId).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TEAM_KEY }),
  });
}

export function useUpdateMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, payload }) => teamApi.update(memberId, payload).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TEAM_KEY }),
  });
}

export function useRemoveMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberId) => teamApi.remove(memberId).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TEAM_KEY }),
  });
}

// ─── Redeem PIN management (TASK 15, Gap 2) ────────────────────────────

export function useRedeemPinMetadata(locationId) {
  return useQuery({
    queryKey: ['redeem-pin-metadata', locationId],
    queryFn: () => redeemPinManagementApi.getMetadata(locationId).then((res) => res.data),
    enabled: !!locationId,
  });
}

export function useGenerateOrRotateRedeemPin(locationId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => redeemPinManagementApi.generateOrRotate(locationId).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['redeem-pin-metadata', locationId] }),
  });
}
