import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { cmsService } from "@/services/cmsService";

export function useCmsList(params = {}) {
  return useQuery({
    queryKey: keys.cms.list(params),
    queryFn: () => cmsService.list(params),
  });
}

export function useCmsEntry(key, locale) {
  return useQuery({
    queryKey: keys.cms.detail(key, locale),
    queryFn: () => cmsService.get(key, locale),
    enabled: !!key && !!locale,
  });
}

export function useUpdateCms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, locale, value }) => cmsService.update(key, locale, value),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.cms.all() });
    },
  });
}

export function useBulkUpdateCms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (updates) => cmsService.bulkUpdate(updates),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.cms.all() });
    },
  });
}
