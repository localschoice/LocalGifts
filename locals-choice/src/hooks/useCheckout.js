import { useMutation, useQuery } from "@tanstack/react-query";
import { checkoutService } from "../services/checkoutService";

export function useCheckout() {
  return useMutation({
    mutationFn: (data) => checkoutService.initiate(data),
    onSuccess: ({ checkoutUrl }) => {
      window.location.href = checkoutUrl;
    },
  });
}

export function useCodePreview(code, passType, billingOption) {
  return useQuery({
    queryKey: ["checkout", "preview", code, passType, billingOption ?? null],
    queryFn: () => checkoutService.preview(code, passType, billingOption),
    enabled: !!code && !!passType,
    retry: false,
    staleTime: 60 * 1000,
  });
}
