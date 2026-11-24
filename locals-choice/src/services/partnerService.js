import { apiFetch } from "../lib/api";

export const partnerService = {
  getDashboard: (token) =>
    apiFetch(`/api/partner/dashboard/${token}`),

  getReferrals: (token, params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/partner/dashboard/${token}/referrals${q ? `?${q}` : ""}`);
  },
};
