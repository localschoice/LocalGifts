import { useQuery, useMutation } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { giftService } from "../services/giftService";

// Localgifts — the public gift-card site. See services/giftService.js.

export function useGifts(params = {}) {
  return useQuery({
    queryKey: keys.gifts.list(params),
    queryFn: () => giftService.listGifts(params),
  });
}

export function useGift(id) {
  return useQuery({
    queryKey: keys.gifts.detail(id),
    queryFn: () => giftService.getGift(id),
    enabled: !!id,
    retry: false,
  });
}

export function useGiftLocation(id) {
  return useQuery({
    queryKey: keys.gifts.location(id),
    queryFn: () => giftService.getLocation(id),
    enabled: !!id,
    retry: false,
  });
}

export function useGiftCheckout() {
  return useMutation({
    mutationFn: (body) => giftService.checkout(body),
  });
}

// Confirmation-page poll. Mollie webhooks are typically near-instant but not
// guaranteed — poll while pending, stop once terminal, and cap retries in
// the calling page rather than polling forever (API_DOCS.md buyer flow).
export function useGiftCheckoutStatus(paymentId, { enabled = true } = {}) {
  return useQuery({
    queryKey: keys.gifts.checkoutStatus(paymentId),
    queryFn: () => giftService.getCheckoutStatus(paymentId),
    enabled: !!paymentId && enabled,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && status !== "pending" ? false : 2000;
    },
    retry: false,
  });
}

export function useGiftReveal(secureToken) {
  return useQuery({
    queryKey: keys.gifts.reveal(secureToken),
    queryFn: () => giftService.getReveal(secureToken),
    enabled: !!secureToken,
    retry: false,
  });
}

export function useGiftScan(scanToken, giftIdPublic, { enabled = true } = {}) {
  return useQuery({
    queryKey: keys.gifts.scan(scanToken, giftIdPublic),
    queryFn: () => giftService.getScanGift(scanToken, giftIdPublic),
    enabled: !!scanToken && !!giftIdPublic && enabled,
    retry: false,
  });
}

export function useRedeemGift() {
  return useMutation({
    mutationFn: (body) => giftService.redeem(body),
  });
}

export function useRecentRedemptions(scanToken, params = {}) {
  return useQuery({
    queryKey: keys.gifts.scanRecent(scanToken, params),
    queryFn: () => giftService.getScanRecent(scanToken, params),
    enabled: !!scanToken,
  });
}

export function useGiftReview(reviewToken) {
  return useQuery({
    queryKey: keys.gifts.review(reviewToken),
    queryFn: () => giftService.getReview(reviewToken),
    enabled: !!reviewToken,
    retry: false,
  });
}

export function useSubmitGiftReview(reviewToken) {
  return useMutation({
    mutationFn: (body) => giftService.submitReview(reviewToken, body),
  });
}
