import { apiFetch } from "@/lib/api";

/** Discover theme circles (migration 251): themes per region and their posts (photos of LIVE Gifts) in Admin order. */
export const discoverThemesService = {
  list: () => apiFetch("/api/admin/discover-themes"),
  get: (id) => apiFetch(`/api/admin/discover-themes/${id}`),
  create: (body) => apiFetch("/api/admin/discover-themes", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => apiFetch(`/api/admin/discover-themes/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id) => apiFetch(`/api/admin/discover-themes/${id}`, { method: "DELETE" }),
  searchGifts: (id, q) => apiFetch(`/api/admin/discover-themes/${id}/gift-search?q=${encodeURIComponent(q ?? "")}`),
  addPosts: (id, giftId, photoUrls) => apiFetch(`/api/admin/discover-themes/${id}/posts`, { method: "POST", body: JSON.stringify({ gift_id: giftId, photo_urls: photoUrls }) }),
  orderPosts: (id, postIds) => apiFetch(`/api/admin/discover-themes/${id}/posts/order`, { method: "PUT", body: JSON.stringify({ post_ids: postIds }) }),
  updatePost: (id, postId, body) => apiFetch(`/api/admin/discover-themes/${id}/posts/${postId}`, { method: "PATCH", body: JSON.stringify(body) }),
  removePost: (id, postId) => apiFetch(`/api/admin/discover-themes/${id}/posts/${postId}`, { method: "DELETE" }),
  uploadImage: (file) => {
    const fd = new FormData();
    fd.append("image", file);
    return apiFetch("/api/admin/discover-themes/upload-image", { method: "POST", body: fd });
  },
};
