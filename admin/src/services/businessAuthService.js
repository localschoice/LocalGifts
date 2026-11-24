import { apiFetch } from "@/lib/api";

export const businessAuthService = {
  acceptInvite: ({ token, password }) =>
    apiFetch("/api/business/accept-invite", {
      method: "POST",
      body: JSON.stringify({ token, password }),
    }),
};
