'use client';

/**
 * TASK 30 — the review-form data hook. Token-gated, guest-accessible (§14:
 * "no account" posture) — same trust model as useReveal.js, no
 * useCustomerAuth() dependency anywhere in this file.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';

export function useReviewQuery(token) {
  return useQuery({
    queryKey: ['review', token],
    queryFn: () => lgCustomerApi.reviewContext(token).then((res) => res.data),
    enabled: !!token,
    retry: false, // a 404 (invalid token) is a real, expected outcome — never retry it as if it were transient
  });
}

export function useSubmitReviewMutation(token) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => lgCustomerApi.submitReview(token, body).then((res) => res.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['review', token] }),
  });
}
