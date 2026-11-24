'use client';

/**
 * Review #19 - consumer onboarding state. The server (database) is the single
 * source of truth for status, step and selections; this is just a cache of
 * `GET /api/lg/me/onboarding`.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';

export const ONBOARDING_KEY = ['lg-onboarding'];

export function useOnboardingQuery() {
  const { session } = useCustomerAuth();
  return useQuery({
    queryKey: ONBOARDING_KEY,
    queryFn: () => lgCustomerApi.onboarding().then((res) => res.data),
    enabled: !!session,
    staleTime: 30 * 1000,
  });
}

function useOnboardingMutation(fn) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (arg) => fn(arg).then((res) => res.data),
    onSuccess: (data) => {
      queryClient.setQueryData(ONBOARDING_KEY, data);
      // finishing/skipping changes what Preferences and "Recommended for you" read
      queryClient.invalidateQueries({ queryKey: ['preferences'] });
      queryClient.invalidateQueries({ queryKey: ['home-popular-gifts'] });
    },
  });
}

export const useSaveOnboarding = () => useOnboardingMutation((body) => lgCustomerApi.saveOnboarding(body));
export const useCompleteOnboarding = () => useOnboardingMutation(() => lgCustomerApi.completeOnboarding());
export const useSkipOnboarding = () => useOnboardingMutation(() => lgCustomerApi.skipOnboarding());
