'use client';

/** Invite V2 (1 Dec 2026): react-query hooks over lib/invite/api.js. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inviteApi } from '@/lib/invite/api';

export const inviteKeys = {
  formats: ['invite-formats'],
  mine: ['invites', 'mine'],
  one: (id) => ['invites', 'one', id],
  public: (token) => ['invite-public', token],
  ownResponse: (token) => ['invite-own-response', token],
};

/** The central format library (table lg_invite_formats; the server falls back to its bundled defaults until migration 264 runs). */
export function useInviteFormats() {
  return useQuery({
    queryKey: inviteKeys.formats,
    queryFn: () => inviteApi.formats().then((r) => r.data?.formats ?? []),
    staleTime: 10 * 60 * 1000,
  });
}

export function useMyInvites(enabled = true) {
  return useQuery({ queryKey: inviteKeys.mine, queryFn: () => inviteApi.mine().then((r) => r.data), enabled, staleTime: 0 });
}

export function useMyInvite(id, enabled = true) {
  return useQuery({
    queryKey: inviteKeys.one(id),
    queryFn: () => inviteApi.get(id).then((r) => r.data),
    enabled: enabled && !!id,
    retry: (n, err) => err?.response?.status !== 404 && n < 2,
    staleTime: 0,
  });
}

export function usePublicInvite(token) {
  return useQuery({
    queryKey: inviteKeys.public(token),
    queryFn: () => inviteApi.public(token).then((r) => r.data),
    enabled: !!token,
    retry: (n, err) => err?.response?.status !== 404 && n < 2,
    staleTime: 0,
  });
}

/** Keeps the owner detail + list fresh after any organiser mutation that returns the updated invitation. */
export function useInviteMutation(fn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars) => fn(vars).then((r) => r.data),
    onSuccess: (data) => {
      if (data?.id) qc.setQueryData(inviteKeys.one(data.id), data);
      qc.invalidateQueries({ queryKey: inviteKeys.mine });
    },
  });
}
