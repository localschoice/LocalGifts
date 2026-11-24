import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { customerService } from "@/services/customerService";

export function useCustomers(params = {}) {
  return useQuery({
    queryKey: keys.customers.list(params),
    queryFn: () => customerService.list(params),
  });
}

export function useCustomer(id) {
  return useQuery({
    queryKey: keys.customers.detail(id),
    queryFn: () => customerService.get(id),
    enabled: !!id,
  });
}

// Client doc "LG - Review" point 4 — Admin can now change a customer's
// primary language, not just view it (CustomerDetailSheet.jsx).
export function useUpdateCustomerLocale(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (locale) => customerService.updateLocale(id, locale),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.customers.detail(id) });
      qc.invalidateQueries({ queryKey: keys.customers.lists() });
    },
  });
}
