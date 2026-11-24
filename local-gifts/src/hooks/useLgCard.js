'use client';

/**
 * Review-doc item 6 ("LG Card") — customer-facing hooks: denomination
 * list, the card checkout flow, card reveal, My Cards, and claim. Mirrors
 * the existing gift checkout/useCheckoutIntent.js pattern, kept separate
 * since the card intent has no giftId to key off (see
 * hooks/useCheckoutIntent.js's own real coupling to giftId, confirmed
 * before building this).
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';
import { LG_CARD_ENABLED } from '@/lib/featureFlags';

export function useCardDenominationsQuery() {
  return useQuery({
    queryKey: ['lg-card-denominations'],
    queryFn: () => lgCustomerApi.cardDenominations().then((res) => res.data.denominations),
  });
}

export function useCreateCardCheckoutIntent() {
  return useMutation({
    mutationFn: (body) => lgCustomerApi.createCardCheckoutIntent(body).then((res) => res.data),
  });
}

export function usePayCardCheckoutIntent() {
  return useMutation({
    mutationFn: (intentId) => lgCustomerApi.payCardCheckoutIntent(intentId).then((res) => res.data),
  });
}

export function useCardCheckoutStatusQuery(paymentId, { enabled = true, refetchInterval } = {}) {
  return useQuery({
    queryKey: ['lg-card-checkout-status', paymentId],
    queryFn: () => lgCustomerApi.cardCheckoutStatus(paymentId).then((res) => res.data),
    enabled: !!paymentId && enabled,
    refetchInterval,
  });
}

export function useCardRevealQuery(secureToken, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['lg-card-reveal', secureToken],
    queryFn: () => lgCustomerApi.cardReveal(secureToken).then((res) => res.data),
    enabled: !!secureToken && enabled,
  });
}

// Direct user follow-up ("cards don't have the reveal experience like
// value/gift card") — the same teaser/full split the gift reveal flow
// already has (useReveal.js), so the closed→open unwrap animation (item
// 10) has a safe, pre-unwrap payload to render from (sender/recipient/
// message only, never value/balance/QR/history).
export function useCardRevealTeaserQuery(secureToken) {
  return useQuery({
    queryKey: ['lg-card-reveal-teaser', secureToken],
    queryFn: () => lgCustomerApi.cardRevealTeaser(secureToken).then((res) => res.data),
    enabled: !!secureToken,
  });
}

export function useClaimReceivedCard() {
  return useMutation({
    mutationFn: (secureToken) => lgCustomerApi.claimReceivedCard(secureToken).then((res) => res.data),
  });
}

// UXUI pack §13 — default updated from the old 'active' (now a stale tab
// value the backend's MY_CARDS_TAB_HANDLER doesn't recognize) to 'received',
// matching the real default MyGiftsListScreen.jsx renders.
export function useMyCardsQuery(tab = 'received') {
  return useQuery({
    queryKey: ['my-cards', tab],
    queryFn: () => lgCustomerApi.myCards({ tab }).then((res) => res.data),
    enabled: LG_CARD_ENABLED, // LG Card offline (Review #8): never even asks the server while it's off
  });
}

export function useMyCardDetailQuery(cardId) {
  return useQuery({
    queryKey: ['my-card-detail', cardId],
    queryFn: () => lgCustomerApi.myCardDetail(cardId).then((res) => res.data),
    enabled: !!cardId,
  });
}
