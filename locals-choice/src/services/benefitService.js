import { apiFetch } from "../lib/api";

export const benefitService = {
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/benefits${q ? `?${q}` : ""}`);
  },
};
