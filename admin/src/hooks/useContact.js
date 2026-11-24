import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { contactService } from "@/services/contactService";

export function useContact(params = {}) {
  return useQuery({
    queryKey: keys.contact.list(params),
    queryFn: () => contactService.list(params),
  });
}

export function useMarkContactRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => contactService.markRead(id),

    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: keys.contact.all() });
      const previousData = qc.getQueriesData({ queryKey: keys.contact.all() });
      qc.setQueriesData({ queryKey: keys.contact.all() }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((item) => item.id === id ? { ...item, read: true } : item);
      });
      return { previousData };
    },

    onError: (_err, _id, context) => {
      context?.previousData?.forEach(([queryKey, data]) => {
        qc.setQueryData(queryKey, data);
      });
    },

    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.contact.all() });
      qc.invalidateQueries({ queryKey: keys.dashboard.all() });
    },
  });
}
