import { apiFetch } from "@/lib/api";

/** #37 Homepage carousels (migration 238): one seasonal + one evergreen Gift row on the customer Home. */
export const homeCarouselsService = {
  list: () => apiFetch("/api/admin/home/carousels"),
  get: (id) => apiFetch(`/api/admin/home/carousels/${id}`),
  create: (body) => apiFetch("/api/admin/home/carousels", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => apiFetch(`/api/admin/home/carousels/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  setGifts: (id, giftIds) => apiFetch(`/api/admin/home/carousels/${id}/gifts`, { method: "PUT", body: JSON.stringify({ gift_ids: giftIds }) }),
  searchGifts: (q) => apiFetch(`/api/admin/home/carousels/gift-search?q=${encodeURIComponent(q)}`),
  uploadImage: (file) => {
    const fd = new FormData();
    fd.append("image", file);
    return apiFetch("/api/admin/home/carousels/upload-image", { method: "POST", body: fd });
  },
};
