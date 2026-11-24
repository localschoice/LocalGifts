import { apiFetch } from "@/lib/api";

/** W04 launch addendum: the public website's PRE_LAUNCH / LIVE phase. */
export const websitePhaseService = {
  get: () => apiFetch("/api/admin/website-phase"),
  set: (phase, ownerApproved) =>
    apiFetch("/api/admin/website-phase", {
      method: "PUT",
      body: JSON.stringify({ phase, confirm: phase, owner_approved: ownerApproved }),
    }),
};
