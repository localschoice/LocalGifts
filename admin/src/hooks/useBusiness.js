import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { keys } from "@/lib/query/keys";
import { businessService } from "@/services/businessService";

export function useBusinessLocations() {
  return useQuery({
    queryKey: keys.business.locations(),
    queryFn: () => businessService.locations(),
  });
}

// Own role/permissions — rarely changes mid-session (only if an Owner edits
// this member's role while they're logged in), so a long staleTime avoids
// refetching on every nav click while the sidebar/layout guard read it.
export function useBusinessSession({ enabled = true } = {}) {
  return useQuery({
    queryKey: keys.business.session(),
    queryFn: () => businessService.session(),
    staleTime: 5 * 60 * 1000,
    enabled,
  });
}

// Public list of admin-managed main categories (Food & Drink, Services, …).
// Used as the offer's top-level category — read-only here, managed from
// the admin app's own Categories page.
export function useOfferMainCategories() {
  return useQuery({
    queryKey: keys.business.mainCategories(),
    queryFn: () => businessService.mainCategories(),
    select: (data) => (Array.isArray(data) ? data.filter((c) => c.is_active !== false) : []),
    staleTime: 5 * 60 * 1000,
  });
}

// Public areas-with-nested-cities list, used by the Profile page's Address
// section for the same Area → City cascading select admin's LocationForm uses.
export function useLocationAreas() {
  return useQuery({
    queryKey: keys.business.areas(),
    queryFn: () => businessService.areas(),
    select: (data) => (Array.isArray(data) ? data : []),
    staleTime: 5 * 60 * 1000,
  });
}

// ---------- offer categories ----------

export function useOfferCategories(locationId) {
  return useQuery({
    queryKey: keys.business.offerCategories(locationId),
    queryFn: () => businessService.listOfferCategories(locationId),
    enabled: !!locationId,
  });
}

export function useCreateOfferCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, data }) => businessService.createOfferCategory(locationId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.offerCategories(locationId) });
    },
  });
}

export function useUpdateOfferCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, categoryId, data }) =>
      businessService.updateOfferCategory(locationId, categoryId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.offerCategories(locationId) });
    },
  });
}

export function useDeleteOfferCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, categoryId }) =>
      businessService.deleteOfferCategory(locationId, categoryId),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.offerCategories(locationId) });
    },
  });
}

// ---------- offers ----------

export function useOffers(locationId) {
  return useQuery({
    queryKey: keys.business.offers(locationId),
    queryFn: () => businessService.listOffers(locationId),
    enabled: !!locationId,
  });
}

export function useCreateOffer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, data }) => businessService.createOffer(locationId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.offers(locationId) });
    },
  });
}

export function useUpdateOffer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, offerId, data }) =>
      businessService.updateOffer(locationId, offerId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.offers(locationId) });
    },
  });
}

export function useToggleOfferActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, offerId }) => businessService.toggleOfferActive(locationId, offerId),
    onMutate: async ({ locationId, offerId }) => {
      await qc.cancelQueries({ queryKey: keys.business.offers(locationId) });
      const previous = qc.getQueryData(keys.business.offers(locationId));
      qc.setQueryData(keys.business.offers(locationId), (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((o) => (o.id === offerId ? { ...o, active: !o.active } : o));
      });
      return { previous };
    },
    onError: (_err, { locationId }, context) => {
      if (context?.previous) qc.setQueryData(keys.business.offers(locationId), context.previous);
    },
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.offers(locationId) });
    },
  });
}

export function useToggleOfferAvailability() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, offerId }) =>
      businessService.toggleOfferAvailability(locationId, offerId),
    onMutate: async ({ locationId, offerId }) => {
      await qc.cancelQueries({ queryKey: keys.business.offers(locationId) });
      const previous = qc.getQueryData(keys.business.offers(locationId));
      qc.setQueryData(keys.business.offers(locationId), (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((o) => (o.id === offerId ? { ...o, is_available: !o.is_available } : o));
      });
      return { previous };
    },
    onError: (_err, { locationId }, context) => {
      if (context?.previous) qc.setQueryData(keys.business.offers(locationId), context.previous);
    },
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.offers(locationId) });
    },
  });
}

export function useDeleteOffer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, offerId }) => businessService.deleteOffer(locationId, offerId),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.offers(locationId) });
    },
  });
}

export function useUploadOfferImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, offerId, file }) =>
      businessService.uploadOfferImage(locationId, offerId, file),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.offers(locationId) });
    },
  });
}

export function useDeleteOfferImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, offerId }) => businessService.deleteOfferImage(locationId, offerId),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.offers(locationId) });
    },
  });
}

// ---------- availability & fulfilment ----------

export function useFulfilment(locationId) {
  return useQuery({
    queryKey: keys.business.fulfilment(locationId),
    queryFn: () => businessService.getFulfilment(locationId),
    enabled: !!locationId,
  });
}

export function useUpdateFulfilment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, data }) => businessService.updateFulfilment(locationId, data),
    onMutate: async ({ locationId, data }) => {
      await qc.cancelQueries({ queryKey: keys.business.fulfilment(locationId) });
      const previous = qc.getQueryData(keys.business.fulfilment(locationId));
      qc.setQueryData(keys.business.fulfilment(locationId), (old) => (old ? { ...old, ...data } : old));
      return { previous };
    },
    onError: (_err, { locationId }, context) => {
      if (context?.previous) qc.setQueryData(keys.business.fulfilment(locationId), context.previous);
    },
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.fulfilment(locationId) });
    },
  });
}

// Zone definitions are Admin-only now (see Admin → Delivery Areas) — the
// one thing a partner can still edit is minimum order per assigned zone.
export function useUpdateZoneMinimumOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, zoneId, minimumOrderAmount }) =>
      businessService.updateZoneMinimumOrder(locationId, zoneId, minimumOrderAmount),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.fulfilment(locationId) });
    },
  });
}

export function useSetBusyMode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, enabled }) => businessService.setBusyMode(locationId, enabled),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.fulfilment(locationId) });
    },
  });
}

export function useUpdateZoneFreeDelivery() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, zoneId, enabled, threshold }) =>
      businessService.updateZoneFreeDelivery(locationId, zoneId, { enabled, threshold }),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.fulfilment(locationId) });
    },
  });
}

// ---------- orders ----------

// Live-updated via Supabase Realtime (useOrdersBoardRealtime, called from
// the page) — this interval is only a fallback in case that subscription
// silently drops (tab backgrounded, network blip), not the primary signal.
export function useOrders(locationId, status) {
  return useQuery({
    queryKey: keys.business.orders(locationId, status),
    queryFn: () => businessService.listOrders(locationId, status),
    enabled: !!locationId,
    refetchInterval: 60000,
  });
}

// Live-updated via Supabase Realtime (useOrderRealtime, called from the
// page) — same fallback-only interval as useOrders above.
export function useOrder(orderId) {
  return useQuery({
    queryKey: keys.business.order(orderId),
    queryFn: () => businessService.getOrder(orderId),
    enabled: !!orderId,
    refetchInterval: 60000,
  });
}

export function useUpdateOrderStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, status, table_number }) => businessService.updateOrderStatus(orderId, status, table_number),
    onSuccess: (_, { orderId }) => {
      qc.invalidateQueries({ queryKey: keys.business.order(orderId) });
      qc.invalidateQueries({ queryKey: ["business", "orders"] });
      // A decline records a refund, which changes the Finance page's
      // totals — invalidate broadly since we don't know the locationId here.
      qc.invalidateQueries({ queryKey: ["business", "finance"] });
    },
  });
}

// ---------- finance ----------

export function useFinance(locationId, params) {
  return useQuery({
    queryKey: keys.business.finance(locationId, params),
    queryFn: () => businessService.getFinance(locationId, params),
    enabled: !!locationId,
  });
}

// ---------- settings ----------

export function useBusinessSettings(locationId) {
  return useQuery({
    queryKey: keys.business.settings(locationId),
    queryFn: () => businessService.getSettings(locationId),
    enabled: !!locationId,
  });
}

export function useUpdateBusinessSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, data }) => businessService.updateSettings(locationId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.settings(locationId) });
    },
  });
}

export function useDeactivateLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId }) => businessService.deactivateLocation(locationId),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.settings(locationId) });
      qc.invalidateQueries({ queryKey: keys.business.locations() });
    },
  });
}

export function useReactivateLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId }) => businessService.reactivateLocation(locationId),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.settings(locationId) });
      qc.invalidateQueries({ queryKey: keys.business.locations() });
    },
  });
}

export function useRequestLocationDeletion() {
  return useMutation({
    mutationFn: ({ locationId, data }) => businessService.requestLocationDeletion(locationId, data),
  });
}

// ---------- benefits ----------

// Returns { location, deals } — the location's own channel flags travel
// alongside so the shared DealForm can gate Channels the same way it does
// for admins (admin/locations/[id] passes `location` from useLocation()).
export function useBenefits(locationId) {
  return useQuery({
    queryKey: keys.business.benefits(locationId),
    queryFn: () => businessService.listBenefits(locationId),
    enabled: !!locationId,
  });
}

export function useCreateBenefit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, data }) => businessService.createBenefit(locationId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.benefits(locationId) });
    },
  });
}

export function useUpdateBenefit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, dealId, data }) =>
      businessService.updateBenefit(locationId, dealId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.benefits(locationId) });
    },
  });
}

export function useSetBenefitStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, dealId, status }) =>
      businessService.setBenefitStatus(locationId, dealId, status),
    onMutate: async ({ locationId, dealId, status }) => {
      await qc.cancelQueries({ queryKey: keys.business.benefits(locationId) });
      const previous = qc.getQueryData(keys.business.benefits(locationId));
      qc.setQueryData(keys.business.benefits(locationId), (old) => {
        if (!old || !Array.isArray(old.deals)) return old;
        return { ...old, deals: old.deals.map((d) => (d.id === dealId ? { ...d, management_status: status } : d)) };
      });
      return { previous };
    },
    onError: (_err, { locationId }, context) => {
      if (context?.previous) qc.setQueryData(keys.business.benefits(locationId), context.previous);
    },
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.benefits(locationId) });
    },
  });
}

export function useUploadBenefitImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, dealId, file }) =>
      businessService.uploadBenefitImage(locationId, dealId, file),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.benefits(locationId) });
    },
  });
}

export function useDeleteBenefitImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, dealId }) => businessService.deleteBenefitImage(locationId, dealId),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.benefits(locationId) });
    },
  });
}

// ---------- Localgifts ----------

export function useLgGifts(locationId) {
  return useQuery({
    queryKey: keys.business.lgGifts(locationId),
    queryFn: () => businessService.listLgGifts(locationId),
    enabled: !!locationId,
  });
}

export function useLgGift(locationId, giftId) {
  return useQuery({
    queryKey: keys.business.lgGift(locationId, giftId),
    queryFn: () => businessService.getLgGift(locationId, giftId),
    enabled: !!locationId && !!giftId,
  });
}

export function useCreateLgGift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, data }) => businessService.createLgGift(locationId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.lgGifts(locationId) });
    },
  });
}

export function useUpdateLgGift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, giftId, data }) => businessService.updateLgGift(locationId, giftId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.lgGifts(locationId) });
    },
  });
}

// publish/pause/duplicate share the same optimistic-update shape as
// useSetBenefitStatus above — each only touches `status` (or adds a row, for
// duplicate) so a full refetch on success is enough; onMutate would add
// complexity for little payoff here since LG's list is small per location.
export function usePublishLgGift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, giftId }) => businessService.publishLgGift(locationId, giftId),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.lgGifts(locationId) });
    },
  });
}

export function usePauseLgGift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, giftId }) => businessService.pauseLgGift(locationId, giftId),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.lgGifts(locationId) });
    },
  });
}

export function useDuplicateLgGift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, giftId }) => businessService.duplicateLgGift(locationId, giftId),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.lgGifts(locationId) });
    },
  });
}

export function useLgDashboard(locationId) {
  return useQuery({
    queryKey: keys.business.lgDashboard(locationId),
    queryFn: () => businessService.getLgDashboard(locationId),
    enabled: !!locationId,
  });
}

// ---------- Localgifts — Scan & Redeem ----------

export function useLgScanCheck(locationId, giftIdPublic, { enabled = true } = {}) {
  return useQuery({
    queryKey: keys.business.lgScanCheck(locationId, giftIdPublic),
    queryFn: () => businessService.checkLgScanGift(locationId, giftIdPublic),
    enabled: !!locationId && !!giftIdPublic && enabled,
    retry: false,
  });
}

export function useRedeemLgScanGift() {
  return useMutation({
    mutationFn: ({ locationId, data }) => businessService.redeemLgScanGift(locationId, data),
  });
}

export function useLgScanRecent(locationId, params = {}) {
  return useQuery({
    queryKey: keys.business.lgScanRecent(locationId, params),
    queryFn: () => businessService.getLgScanRecent(locationId, params),
    enabled: !!locationId,
  });
}

// ---------- profile ----------

export function useLocationProfile(locationId) {
  return useQuery({
    queryKey: keys.business.profile(locationId),
    queryFn: () => businessService.getProfile(locationId),
    enabled: !!locationId,
  });
}

export function useUpdateLocationProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, data }) => businessService.updateProfile(locationId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.profile(locationId) });
    },
  });
}

export function useUploadProfileImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, file }) => businessService.uploadProfileImage(locationId, file),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.profile(locationId) });
    },
  });
}

export function useDeleteProfileImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, url }) => businessService.deleteProfileImage(locationId, url),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.profile(locationId) });
    },
  });
}

export function useSetCoverImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, url }) => businessService.setCoverImage(locationId, url),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.profile(locationId) });
    },
  });
}

export function useSpecialDates(locationId) {
  return useQuery({
    queryKey: keys.business.specialDates(locationId),
    queryFn: () => businessService.listSpecialDates(locationId),
    enabled: !!locationId,
  });
}

export function useCreateSpecialDate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, data }) => businessService.createSpecialDate(locationId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.specialDates(locationId) });
    },
  });
}

export function useUpdateSpecialDate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, dateId, data }) => businessService.updateSpecialDate(locationId, dateId, data),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.specialDates(locationId) });
    },
  });
}

export function useDeleteSpecialDate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ locationId, dateId }) => businessService.deleteSpecialDate(locationId, dateId),
    onSuccess: (_, { locationId }) => {
      qc.invalidateQueries({ queryKey: keys.business.specialDates(locationId) });
    },
  });
}

// ---------- claims ----------

// Live-updated via Supabase Realtime (useClaimsBoardRealtime, called from
// the page) — this interval is only a fallback in case that subscription
// silently drops (tab backgrounded, network blip), not the primary signal.
export function useClaims(locationId) {
  return useQuery({
    queryKey: keys.business.claims(locationId),
    queryFn: () => businessService.listClaims(locationId),
    enabled: !!locationId,
    refetchInterval: 60000,
    select: (data) => data?.claims ?? [],
  });
}

export function useAcceptClaim() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ claimId, tableNumber }) => businessService.acceptClaim(claimId, tableNumber),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["business", "claims"] });
    },
  });
}

export function useRejectClaim() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ claimId, tableNumber }) => businessService.rejectClaim(claimId, tableNumber),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["business", "claims"] });
    },
  });
}

// ---------- team & access ----------

export function useTeam() {
  return useQuery({
    queryKey: keys.business.team(),
    queryFn: () => businessService.listTeam(),
    select: (data) => data?.members ?? [],
  });
}

export function useInviteTeamMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => businessService.inviteTeamMember(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.business.team() });
    },
  });
}

export function useResendTeamInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (memberId) => businessService.resendTeamInvite(memberId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.business.team() });
    },
  });
}

export function useUpdateTeamMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, data }) => businessService.updateTeamMember(memberId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.business.team() });
    },
  });
}

export function useRemoveTeamMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (memberId) => businessService.removeTeamMember(memberId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.business.team() });
    },
  });
}

// ---------- payout details & manual payouts ----------

export function usePayoutDetails() {
  return useQuery({
    queryKey: keys.business.payoutDetails(),
    queryFn: () => businessService.getPayoutDetails(),
  });
}

export function useUpdatePayoutDetails() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => businessService.updatePayoutDetails(data),
    onSuccess: () => {
      // Verification resets on every edit, which also changes the payable
      // figure's trustworthiness — bust all three together.
      qc.invalidateQueries({ queryKey: keys.business.payoutDetails() });
      qc.invalidateQueries({ queryKey: keys.business.payoutSummary() });
      qc.invalidateQueries({ queryKey: keys.business.payoutBatches() });
    },
  });
}

export function usePayoutSummary() {
  return useQuery({
    queryKey: keys.business.payoutSummary(),
    queryFn: () => businessService.getPayoutSummary(),
  });
}

export function usePayoutBatches() {
  return useQuery({
    queryKey: keys.business.payoutBatches(),
    queryFn: () => businessService.listPayoutBatches(),
  });
}
