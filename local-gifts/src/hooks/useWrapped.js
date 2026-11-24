'use client';

/**
 * Gift Wrapped 2.0 data hooks. `enabled` comes from the backend (LG_WRAPPED_ENABLED), so one switch controls the whole feature.
 */
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';
import { LG_WRAPPED } from '@/lib/featureFlags';

/**
 * True once Gift Wrapped is switched on (the Classic/Wrapped choice then appears at checkout). Needs BOTH the frontend flag
 * (NEXT_PUBLIC_LG_WRAPPED) and the backend flag; with the frontend flag off nothing is fetched and every order is Classic.
 */
export function useWrappedEnabled() {
  const { data } = useQuery({
    queryKey: ['wrapped-enabled'],
    queryFn: () => lgCustomerApi.wrappedVibes().then((res) => res.data),
    staleTime: 5 * 60 * 1000,
    enabled: LG_WRAPPED,
  });
  return LG_WRAPPED && data?.enabled === true;
}

/** The vibes offered for this goal/wish (rules live on the server). */
export function useWrappedVibes({ wish, locale, enabled }) {
  return useQuery({
    queryKey: ['wrapped-vibes', wish ?? null, locale ?? null],
    queryFn: () => lgCustomerApi.wrappedVibes({ wish: wish || undefined, locale: locale || undefined }).then((res) => res.data),
    enabled: !!enabled && !!wish,
    staleTime: 5 * 60 * 1000,
  });
}

/** The buyer's own uploaded video as a playable (short-lived signed) link. Only fetched when a stored video exists and no fresh link is known. */
export function useVideoPlayback(intentId, enabled) {
  return useQuery({
    queryKey: ['wrapped-video-playback', intentId],
    queryFn: () => lgCustomerApi.getVideoPlayback(intentId).then((res) => res.data),
    enabled: !!intentId && !!enabled,
    staleTime: 4 * 60 * 1000,
  });
}

/** The story the intent currently points to + what the buyer may choose (Together availability and terms). */
export function useWrappedDraft(intentId, enabled) {
  return useQuery({
    queryKey: ['wrapped-draft', intentId],
    queryFn: () => lgCustomerApi.getWrappedStory(intentId).then((res) => res.data),
    enabled: !!intentId && enabled,
    staleTime: 0,
  });
}
