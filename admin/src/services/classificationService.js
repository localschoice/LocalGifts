import { apiFetch } from "@/lib/api";

// Simplified gift mapping (27 Oct 2026): the 22 launch options and each Gift's classification.
export const classificationService = {
  options: () => apiFetch("/api/admin/classification/options"),
  createOption: (kind, data) => apiFetch(`/api/admin/classification/${kind}`, { method: "POST", body: JSON.stringify(data) }),
  updateOption: (kind, id, data) => apiFetch(`/api/admin/classification/${kind}/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  toggleOption: (kind, id) => apiFetch(`/api/admin/classification/${kind}/${id}/toggle`, { method: "PATCH" }),
  reorderOptions: (kind, ids) => apiFetch(`/api/admin/classification/${kind}/reorder`, { method: "PATCH", body: JSON.stringify({ ids }) }),
  giftClassification: (giftId) => apiFetch(`/api/admin/gift-classification/${giftId}`),
  setGiftClassification: (giftId, data) => apiFetch(`/api/admin/gift-classification/${giftId}`, { method: "PUT", body: JSON.stringify(data) }),
};
