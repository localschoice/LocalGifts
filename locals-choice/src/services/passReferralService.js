import { apiFetch } from "../lib/api";

export const passReferralService = {
  getDashboard: (token) =>
    apiFetch(`/api/pass/${token}/dashboard`),

  getReferrals: (token, params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/pass/${token}/referrals${q ? `?${q}` : ""}`);
  },
};
