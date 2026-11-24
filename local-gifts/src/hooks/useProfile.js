'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { profileApi } from '@/services/api';

const key = (locationId) => ['profile', locationId];

export function useProfile(locationId) {
  return useQuery({
    queryKey: key(locationId),
    queryFn: () => profileApi.get(locationId).then((res) => res.data),
    enabled: !!locationId,
  });
}

export function useUpdateProfile(locationId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => profileApi.update(locationId, payload).then((res) => res.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key(locationId) });
      // Direct client request (2026-09-16) — an update may have just
      // created/merged a pending material-change request; refresh the
      // banner immediately rather than waiting on its own poll/refetch.
      queryClient.invalidateQueries({ queryKey: changeRequestKey(locationId) });
    },
  });
}

export const changeRequestKey = (locationId) => ['profile-change-request', locationId];

/**
 * The pending/changes_requested/rejected/approved-not-yet-dismissed change
 * request, if any — the banner's own data source. Polls while there's an
 * active (non-terminal) request so a resolution shows up without a manual
 * refresh, same "poll while waiting on an external decision" convention
 * AuthGuard.jsx's own onboarding-status query already uses.
 */
export function useProfileChangeRequest(locationId) {
  return useQuery({
    queryKey: changeRequestKey(locationId),
    queryFn: () => profileApi.getChangeRequest(locationId).then((res) => res.data),
    enabled: !!locationId,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && ['pending', 'changes_requested'].includes(status) ? 5000 : false;
    },
  });
}

export function useDismissProfileChangeRequest(locationId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (requestId) => profileApi.dismissChangeRequest(locationId, requestId).then((res) => res.data),
    // Direct user request (2026-09-16) — optimistic: the banner disappears
    // the instant the X is clicked, not after the round trip. Rolls back
    // to whatever was cached before if the request actually fails, same
    // pattern usePartners.js's own useUpdatePartnerVerification uses.
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: changeRequestKey(locationId) });
      const previous = queryClient.getQueryData(changeRequestKey(locationId));
      queryClient.setQueryData(changeRequestKey(locationId), null);
      return { previous };
    },
    onError: (err, requestId, context) => {
      if (context) queryClient.setQueryData(changeRequestKey(locationId), context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: changeRequestKey(locationId) }),
  });
}

export function useUploadProfileImage(locationId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file) => profileApi.uploadImage(locationId, file).then((res) => res.data),
    // A photo change of a live business may have opened or changed a review request.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key(locationId) });
      queryClient.invalidateQueries({ queryKey: changeRequestKey(locationId) });
    },
  });
}

export function useSetCoverImage(locationId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (url) => profileApi.setCoverImage(locationId, url).then((res) => res.data),
    // A photo change of a live business may have opened or changed a review request.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key(locationId) });
      queryClient.invalidateQueries({ queryKey: changeRequestKey(locationId) });
    },
  });
}

export function useDeleteProfileImage(locationId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (url) => profileApi.deleteImage(locationId, url).then((res) => res.data),
    // A photo change of a live business may have opened or changed a review request.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key(locationId) });
      queryClient.invalidateQueries({ queryKey: changeRequestKey(locationId) });
    },
  });
}
