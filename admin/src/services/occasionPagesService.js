import { apiFetch } from "@/lib/api";

/** Give Home V15 occasion pages (migration 229). */
export const occasionPagesService = {
  list: () => apiFetch("/api/admin/give/occasion-pages"),
  get: (id) => apiFetch(`/api/admin/give/occasion-pages/${id}`),
  create: (body) => apiFetch("/api/admin/give/occasion-pages", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => apiFetch(`/api/admin/give/occasion-pages/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  setGifts: (id, giftIds) => apiFetch(`/api/admin/give/occasion-pages/${id}/gifts`, { method: "PUT", body: JSON.stringify({ gift_ids: giftIds }) }),
  searchGifts: (q) => apiFetch(`/api/admin/give/occasion-pages/gift-search?q=${encodeURIComponent(q)}`),
  uploadImage: (file) => {
    const fd = new FormData();
    fd.append("image", file);
    return apiFetch("/api/admin/give/occasion-pages/upload-image", { method: "POST", body: fd });
  },
};
