import { apiFetch } from "../lib/api";

export const preferencesService = {
  get: () => apiFetch("/api/customer/preferences"),
  update: (patch) =>
    apiFetch("/api/customer/preferences", {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),
};
