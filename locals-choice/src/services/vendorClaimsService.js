import { apiFetch } from "../lib/api";

export const vendorClaimsService = {
  getClaims: (dashboardToken, locationId, dateFilter) => {
    const params = new URLSearchParams();
    if (locationId)  params.set("location_id",  locationId);
    if (dateFilter)  params.set("date_filter",   dateFilter);
    const q = params.toString() ? `?${params}` : "";
    return apiFetch(`/api/vendor/claims/${dashboardToken}${q}`);
  },
  acceptClaim: (dashboardToken, claimId, tableNumber) =>
    apiFetch(`/api/vendor/claims/${dashboardToken}/${claimId}/accept`, {
      method: "PATCH",
      body: JSON.stringify({ table_number: tableNumber || undefined }),
    }),
  rejectClaim: (dashboardToken, claimId, tableNumber) =>
    apiFetch(`/api/vendor/claims/${dashboardToken}/${claimId}/reject`, {
      method: "PATCH",
      body: JSON.stringify({ table_number: tableNumber || undefined }),
    }),
};
