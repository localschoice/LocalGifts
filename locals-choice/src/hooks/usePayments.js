import { useQuery } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { paymentsService } from "../services/paymentsService";

export function useInvoices() {
  return useQuery({
    queryKey: keys.payments.invoices(),
    queryFn: () => paymentsService.invoices(),
    retry: false,
  });
}
