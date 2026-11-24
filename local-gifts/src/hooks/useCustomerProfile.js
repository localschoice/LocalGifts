'use client';

/**
 * TASK 31 — Profile / Account Details / Settings data hooks (the CUSTOMER
 * app's own profile concern — name/email/locale/notification settings).
 *
 * Deliberately named `useCustomerProfile.js`, not `useProfile.js` — a real
 * mistake caught and fixed while building this: `useProfile.js` already
 * existed as the MERCHANT app's own hook (`useProfile`/`useUpdateProfile`/
 * `useUploadProfileImage`/etc., a business location's photo/profile
 * management, `src/app/business/.../more/profile/page.js`) and a first
 * pass here overwrote it by not checking for an existing file first. Fully
 * restored from git before this file was created — see that page's own
 * import, unchanged and still pointing at the original `useProfile.js`.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { lgCustomerApi } from '@/services/customerApi';

export function useMeQuery() {
  const { session } = useCustomerAuth();
  return useQuery({
    queryKey: ['me'],
    queryFn: () => lgCustomerApi.me().then((res) => res.data),
    enabled: !!session,
  });
}

export function useUpdateProfileMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fields) => lgCustomerApi.updateProfile(fields).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });
}

export function useSettingsQuery() {
  const { session } = useCustomerAuth();
  return useQuery({
    queryKey: ['settings'],
    queryFn: () => lgCustomerApi.getSettings().then((res) => res.data),
    enabled: !!session,
  });
}

export function useUpdateSettingsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fields) => lgCustomerApi.updateSettings(fields).then((res) => res.data),
    onSuccess: (data) => queryClient.setQueryData(['settings'], data), // the response IS the new authoritative state — no need to refetch
  });
}

// UXUI pack §15 ("Profile") — Preferences (location + interests), direct
// user request. Same shape as Settings above.
export function usePreferencesQuery() {
  const { session } = useCustomerAuth();
  return useQuery({
    queryKey: ['preferences'],
    queryFn: () => lgCustomerApi.preferences().then((res) => res.data),
    enabled: !!session,
  });
}

export function useUpdatePreferencesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fields) => lgCustomerApi.updatePreferences(fields).then((res) => res.data),
    onSuccess: (data) => queryClient.setQueryData(['preferences'], data),
  });
}

// Public (no session required) — the real "Haarlem & Coast" city list for
// the Preferences location picker.
export function useHaarlemCoastCitiesQuery() {
  return useQuery({
    queryKey: ['haarlem-coast-cities'],
    queryFn: () => lgCustomerApi.cities().then((res) => res.data.cities),
    staleTime: 60 * 60 * 1000, // an hour — this list changes rarely, no reason to refetch on every mount
  });
}

// Privacy choices (2026-09-21) — real, pre-existing backend endpoints
// (see customerApi.js's own comment), not previously wrapped as hooks.
export function useDeleteAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fields) => lgCustomerApi.deleteAccount(fields).then((res) => res.data),
    // The request is pending, not completed — `profiles.status` flips to
    // 'deletion_requested' server-side, so refetching `me` is what surfaces
    // that (not an optimistic local update, which would show a completed
    // state that hasn't actually happened).
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });
}

export function useClearActiveAddressMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => lgCustomerApi.clearActiveAddress().then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });
}
