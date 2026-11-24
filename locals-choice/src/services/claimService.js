import { apiFetch } from "../lib/api";

export const claimService = {
  getLocation: (scanToken, dealId) =>
    apiFetch(`/api/claim/location/${scanToken}${dealId ? `?deal_id=${encodeURIComponent(dealId)}` : ""}`),
  submitClaim: (data) =>
    apiFetch("/api/claim", { method: "POST", body: JSON.stringify(data) }),
};
