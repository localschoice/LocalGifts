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

/** LocalGifts contact details (client brief 31 Dec 2026): one setting for the Coming Soon page (NL/EN) and every Selected email. */
export const siteContactService = {
  get: () => apiFetch("/api/admin/site-contact"),
  set: (value) => apiFetch("/api/admin/site-contact", { method: "PUT", body: JSON.stringify({ value }) }),
};

/** Selected Haarlem 30 ideas-page questions, answers and buttons (client, 31 Dec 2026): one set for all businesses, jullie + jij. */
export const selectedPageTextsService = {
  get: () => apiFetch("/api/admin/selected-page-texts"),
  set: (value) => apiFetch("/api/admin/selected-page-texts", { method: "PUT", body: JSON.stringify({ value }) }),
};
