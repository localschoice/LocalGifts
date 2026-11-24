'use client';

/**
 * LocalGifts 1.0 section 6, A1 - the Gift Card templates and card moments (Admin-managed). Empty list = the card feature is not available (older
 * backend / migration not applied), in which case Personalise falls back to its plain message box.
 */
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';

export function useCardTemplates() {
  return useQuery({
    queryKey: ['card-templates'],
    queryFn: () => lgCustomerApi.cardTemplates().then((res) => res.data),
    staleTime: 5 * 60 * 1000,
  });
}
