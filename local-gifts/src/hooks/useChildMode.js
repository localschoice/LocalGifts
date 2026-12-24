'use client';

/**
 * LocalGifts for Kids phase 2: is this device in child mode, and for which child.
 *   active: a child-session token is stored · child: { id, nickname, avatar_key, age_band, birthday_day, birthday_month } once loaded
 *   · loading · expired: the server rejected the token (expired / revoked); the stored token is then cleared.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { kidsChildApi } from '@/services/kidsChildApi';
import { clearChildSession, getChildSessionToken, subscribeChildSession } from '@/lib/kids/childSession';

export const CHILD_ME_KEY = ['kids-child-me'];

export function useChildSessionToken() {
  return useSyncExternalStore(subscribeChildSession, getChildSessionToken, () => null);
}

export function useChildMode() {
  const token = useChildSessionToken();
  const query = useQuery({
    queryKey: [...CHILD_ME_KEY, token],
    queryFn: () => kidsChildApi.me().then((r) => r.data),
    enabled: !!token,
    retry: false,
    staleTime: 60_000,
  });
  const status = query.error?.response?.status;
  const expired = !!token && (status === 401 || status === 404);
  useEffect(() => {
    if (expired) clearChildSession();
  }, [expired]);
  return {
    active: !!token && !expired,
    child: query.data?.child ?? null,
    loading: !!token && query.isLoading,
    expired,
  };
}
