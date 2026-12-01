import { apiFetch } from "@/lib/api";

/** Ontdek stories + collections (migrations 251 / 259): stories per region, their slides (photos / videos of LIVE Gifts) and collection Gifts. */
export const discoverThemesService = {
  list: () => apiFetch("/api/admin/discover-themes"),
  get: (id) => apiFetch(`/api/admin/discover-themes/${id}`),
  create: (body) => apiFetch("/api/admin/discover-themes", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => apiFetch(`/api/admin/discover-themes/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id) => apiFetch(`/api/admin/discover-themes/${id}`, { method: "DELETE" }),
  searchGifts: (id, q) => apiFetch(`/api/admin/discover-themes/${id}/gift-search?q=${encodeURIComponent(q ?? "")}`),
  addPosts: (id, giftId, photoUrls, videoUrl = null) => apiFetch(`/api/admin/discover-themes/${id}/posts`, { method: "POST", body: JSON.stringify({ gift_id: giftId, photo_urls: photoUrls, ...(videoUrl ? { video_url: videoUrl } : {}) }) }),
  // 1 Dec 2026 (migration 259): Reset now (every visitor sees the story fresh) and the collection page's Gifts in order.
  reset: (id) => apiFetch(`/api/admin/discover-themes/${id}/reset`, { method: "POST", body: "{}" }),
  setGifts: (id, giftIds) => apiFetch(`/api/admin/discover-themes/${id}/gifts`, { method: "PUT", body: JSON.stringify({ gift_ids: giftIds }) }),
  orderPosts: (id, postIds) => apiFetch(`/api/admin/discover-themes/${id}/posts/order`, { method: "PUT", body: JSON.stringify({ post_ids: postIds }) }),
  updatePost: (id, postId, body) => apiFetch(`/api/admin/discover-themes/${id}/posts/${postId}`, { method: "PATCH", body: JSON.stringify(body) }),
  removePost: (id, postId) => apiFetch(`/api/admin/discover-themes/${id}/posts/${postId}`, { method: "DELETE" }),
  uploadImage: (file) => {
    const fd = new FormData();
    fd.append("image", file);
    return apiFetch("/api/admin/discover-themes/upload-image", { method: "POST", body: fd });
  },
};
