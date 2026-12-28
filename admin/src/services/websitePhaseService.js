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

/** Coming Soon "For businesses" button (client, 28 Dec 2026): one switch for NL and EN, off by default. */
export const comingSoonBusinessButtonService = {
  get: () => apiFetch("/api/admin/coming-soon-business-button"),
  set: (show) => apiFetch("/api/admin/coming-soon-business-button", { method: "PUT", body: JSON.stringify({ show }) }),
};
