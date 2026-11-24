import { apiFetch } from "../lib/api";

export const forYouService = {
  // GET /api/customer/for-you?limit=&locale= — auth-gated (401 logged out),
  // items are full benefit objects (same shape as /api/benefits) plus
  // for_you_tag / for_you_tags. Pre-sorted server-side — don't re-sort.
  list: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/api/customer/for-you${q ? `?${q}` : ""}`);
  },
};
