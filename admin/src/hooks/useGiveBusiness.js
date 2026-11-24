import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { giveBusinessService } from "@/services/giveBusinessService";

// Direct user request — the Businesses directory list.
export function useGiveBusinesses(params = {}) {
  return useQuery({
    queryKey: keys.giveBusiness.list(params),
    queryFn: () => giveBusinessService.list(params),
  });
}

export function useGiveBusiness(id) {
  return useQuery({
    queryKey: keys.giveBusiness.detail(id),
    queryFn: () => giveBusinessService.get(id),
    enabled: !!id,
  });
}

export function useUpdateGiveBusinessCoordinates(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (coords) => giveBusinessService.updateCoordinates(id, coords),
    onSuccess: (data) => {
      qc.setQueryData(keys.giveBusiness.detail(id), data);
    },
  });
}

export function useUpdateGiveBusinessNotes(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (notes) => giveBusinessService.updateNotes(id, notes),
    onSuccess: (data) => {
      qc.setQueryData(keys.giveBusiness.detail(id), data);
    },
  });
}

export function useUpdateGiveBusinessFindHere(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (optionIds) => giveBusinessService.updateFindHere(id, optionIds),
    onSuccess: (data) => {
      qc.setQueryData(keys.giveBusiness.detail(id), data);
    },
  });
}

export function useUpdateGiveBusinessGooglePlace(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (placeId) => giveBusinessService.updateGooglePlace(id, placeId),
    onSuccess: (data) => {
      qc.setQueryData(keys.giveBusiness.detail(id), data);
    },
  });
}
