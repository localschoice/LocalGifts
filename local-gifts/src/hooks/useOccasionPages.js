'use client';

/** Give Home V15 occasion pages (migration 229): active occasions (hero tiles, "Alle momenten") and one occasion page. */
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';

export function useOccasionPagesQuery() {
  return useQuery({
    queryKey: ['occasion-pages'],
    queryFn: () => lgCustomerApi.occasionPages().then((res) => res.data?.occasions ?? []),
    staleTime: 60_000,
  });
}

/** `data` is null for an unknown / inactive occasion (404), so the page can show its unavailable state instead of an error. */
export function useOccasionPageQuery(key) {
  return useQuery({
    queryKey: ['occasion-page', key],
    enabled: !!key,
    staleTime: 60_000,
    retry: (count, err) => err?.response?.status !== 404 && count < 2,
    queryFn: () => lgCustomerApi.occasionPage(key).then((res) => res.data).catch((err) => {
      if (err?.response?.status === 404) return null;
      throw err;
    }),
  });
}
