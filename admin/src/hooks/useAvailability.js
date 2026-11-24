import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { availabilityService } from "@/services/availabilityService";

const key = (target, id) => ["availability", target, id];

export function useAvailability(target, id) {
  return useQuery({
    queryKey: key(target, id),
    queryFn: () => availabilityService.get(target, id),
    enabled: !!id,
  });
}

export function useSetAvailability(target, id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => availabilityService.set(target, id, body),
    onSuccess: (data) => qc.setQueryData(key(target, id), data),
  });
}

export function useCloseBusiness(id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => availabilityService.closeBusiness(id, body),
    onSuccess: (data) => qc.setQueryData(key("location", id), data),
  });
}
