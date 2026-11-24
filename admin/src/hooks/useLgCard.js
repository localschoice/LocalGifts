import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { lgCardService } from "@/services/lgCardService";

// Review-doc item 6 ("LG Card") — admin denomination management + card
// ledger hooks. Plain inline query keys (not added to lib/query/keys.js's
// shared registry) — scoped to just this one new page, same lightweight
// precedent lgPayoutService's own hooks already use for a few of their
// simpler queries.

export function useLgCardDenominations() {
  return useQuery({
    queryKey: ["lg-card-denominations"],
    queryFn: () => lgCardService.listDenominations(),
  });
}

export function useUpdateLgCardDenomination() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ valueCents, patch }) => lgCardService.updateDenomination(valueCents, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lg-card-denominations"] }),
  });
}

export function useLgCards(params = {}) {
  return useQuery({
    queryKey: ["lg-cards", params],
    queryFn: () => lgCardService.listCards(params),
  });
}

export function useLgCard(id) {
  return useQuery({
    queryKey: ["lg-card", id],
    queryFn: () => lgCardService.getCard(id),
    enabled: !!id,
  });
}
