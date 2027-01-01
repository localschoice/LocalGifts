import { apiFetch } from "@/lib/api";

/** Selected · Haarlem 30 (client, 28 Dec 2026): personal invitation links for the 30 prospect businesses, their personal offers and their replies. */
export const selectedService = {
  list: () => apiFetch("/api/admin/selected"),
  issue: (slug, { days, isTest, replace }) =>
    apiFetch(`/api/admin/selected/${encodeURIComponent(slug)}/link`, {
      method: "POST",
      body: JSON.stringify({ days, is_test: isTest, replace }),
    }),
  revoke: (id) => apiFetch(`/api/admin/selected/links/${id}/revoke`, { method: "POST" }),
  preview: (slug, { offer = false } = {}) => apiFetch(`/api/admin/selected/${encodeURIComponent(slug)}/preview${offer ? "?offer=1" : ""}`),
  changeOffer: (slug, { op, version, months }) =>
    apiFetch(`/api/admin/selected/${encodeURIComponent(slug)}/offer`, {
      method: "POST",
      body: JSON.stringify({ op, version, ...(op === "edit" ? { months } : {}) }),
    }),
  offerHistory: (slug) => apiFetch(`/api/admin/selected/${encodeURIComponent(slug)}/offer-history`),
  replies: () => apiFetch("/api/admin/selected-replies"),
  updateReply: (id, patch) => apiFetch(`/api/admin/selected-replies/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteTestData: () => apiFetch("/api/admin/selected-test-data", { method: "DELETE" }),
  // Client 29 Dec 2026: replies recorded by staff, erasing contact details now, and staff access per business.
  recordContact: (slug, body) =>
    apiFetch(`/api/admin/selected/${encodeURIComponent(slug)}/contacts`, { method: "POST", body: JSON.stringify(body) }),
  eraseContacts: (slug) => apiFetch(`/api/admin/selected/${encodeURIComponent(slug)}/erase-contacts`, { method: "POST" }),
  team: () => apiFetch("/api/admin/selected-team"),
  setTeamMember: (adminId, { access, slugs }) =>
    apiFetch(`/api/admin/selected-team/${adminId}`, { method: "PUT", body: JSON.stringify({ access, slugs }) }),
  // Client package 30 Dec 2026: Mailbeheer (edit, preview and send the personal invitation email per business).
  mail: (slug) => apiFetch(`/api/admin/selected-mail/${encodeURIComponent(slug)}`),
  saveMail: (slug, { version, values }) =>
    apiFetch(`/api/admin/selected-mail/${encodeURIComponent(slug)}`, { method: "PUT", body: JSON.stringify({ version, values }) }),
  previewMail: (slug, values) =>
    apiFetch(`/api/admin/selected-mail/${encodeURIComponent(slug)}/preview`, { method: "POST", body: JSON.stringify({ values }) }),
  mailPagePreview: (slug, version) => apiFetch(`/api/admin/selected-mail/${encodeURIComponent(slug)}/page-preview?version=${version}`),
  sendMail: (slug, { version, isTest, replace }) =>
    apiFetch(`/api/admin/selected-mail/${encodeURIComponent(slug)}/send`, { method: "POST", body: JSON.stringify({ version, is_test: isTest, replace }) }),
  reconcileMail: (slug, { version, outcome }) =>
    apiFetch(`/api/admin/selected-mail/${encodeURIComponent(slug)}/reconcile`, { method: "POST", body: JSON.stringify({ version, outcome }) }),
  // Client 1 Jan 2027: follow-up emails with the same personal link.
  followUp: (slug) => apiFetch(`/api/admin/selected-mail/${encodeURIComponent(slug)}/follow-up`),
  previewFollowUp: (slug, { subject, body }) =>
    apiFetch(`/api/admin/selected-mail/${encodeURIComponent(slug)}/follow-up/preview`, { method: "POST", body: JSON.stringify({ subject, body }) }),
  sendFollowUp: (slug, { mailVersion, subject, body, to }) =>
    apiFetch(`/api/admin/selected-mail/${encodeURIComponent(slug)}/follow-up/send`, {
      method: "POST", body: JSON.stringify({ mail_version: mailVersion, subject, body, to }),
    }),
  reconcileFollowUp: (slug, { id, outcome }) =>
    apiFetch(`/api/admin/selected-mail/${encodeURIComponent(slug)}/follow-up/reconcile`, { method: "POST", body: JSON.stringify({ id, outcome }) }),
  // Client 1 Jan 2027: add, edit, replace, remove and restore businesses (managers).
  businesses: () => apiFetch("/api/admin/selected-businesses"),
  changeBusiness: (body) => apiFetch("/api/admin/selected-businesses", { method: "POST", body: JSON.stringify(body) }),
};
