import { apiFetch } from "@/lib/api";

export const featuredBenefitService = {
  get: () => apiFetch("/api/admin/featured-benefit"),

  set: (benefitId) =>
    apiFetch("/api/admin/featured-benefit", {
      method: "PUT",
      body: JSON.stringify({ benefit_id: benefitId }),
    }),

  clear: () =>
    apiFetch("/api/admin/featured-benefit", { method: "DELETE" }),
};
