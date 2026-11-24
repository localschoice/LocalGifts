import { apiFetch } from "../lib/api";

export const customerPlacesService = {
  // GET /api/customer/places?category=<slug> — union of locations the member
  // has liked and/or ordered from, scoped to that category. Auth-gated.
  list: (categorySlug) => {
    const q = categorySlug ? `?category=${encodeURIComponent(categorySlug)}` : "";
    return apiFetch(`/api/customer/places${q}`);
  },
};
