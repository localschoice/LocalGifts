import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { inquiryService } from "@/services/inquiryService";

export function useInquiries(params = {}) {
  return useQuery({
    queryKey: keys.inquiries.list(params),
    queryFn: () => inquiryService.list(params),
  });
}

export function useUpdateInquiryStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }) => inquiryService.updateStatus(id, status),

    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: keys.inquiries.all() });
      const previousData = qc.getQueriesData({ queryKey: keys.inquiries.all() });
      qc.setQueriesData({ queryKey: keys.inquiries.all() }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((item) => item.id === id ? { ...item, status, read: true } : item);
      });
      return { previousData };
    },

    onError: (_err, _vars, context) => {
      context?.previousData?.forEach(([queryKey, data]) => {
        qc.setQueryData(queryKey, data);
      });
    },

    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.inquiries.all() });
    },
  });
}

export function useMarkInquiryRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => inquiryService.markRead(id),

    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: keys.inquiries.all() });
      const previousData = qc.getQueriesData({ queryKey: keys.inquiries.all() });
      qc.setQueriesData({ queryKey: keys.inquiries.all() }, (old) => {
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
      qc.invalidateQueries({ queryKey: keys.inquiries.all() });
      qc.invalidateQueries({ queryKey: keys.dashboard.all() });
    },
  });
}
