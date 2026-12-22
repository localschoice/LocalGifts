/**
 * API Client for the LG Business backend.
 *
 * Rewritten for TASK 10 (Phase 4) — the old version assumed a custom
 * cookie-based JWT (`lg_business_token`, via src/lib/auth/cookies.ts) that
 * does not match the real backend at all. Real auth is Supabase Auth; the
 * real backend contract (BACKEND/middleware/requirePartnerAuth.js) accepts
 * `Authorization: Bearer <supabase_access_token>` as an explicit fallback
 * to its normal cookie flow — that's the mechanism this client uses.
 *
 * The old file also shipped hardcoded endpoint-wrapper objects
 * (`giftsAPI`, `ordersAPI`, `refundsAPI`, etc.) pointing at routes that
 * never existed on the real backend (`/api/lg/gifts`, `/api/lg/orders`,
 * `/api/lg/refunds` — the real routes are business/location-scoped, e.g.
 * `/api/business/locations/:locationId/lg/gifts`, see
 * BACKEND/API_DOCS_LG.md §9/§11/§14/§22). Deliberately NOT rebuilt at the
 * time (TASK 10) — each later Phase 4 task adds its own real endpoint
 * calls here, against API_DOCS_LG.md's actual documented routes, as it
 * builds that area's real content. `locationsApi`/`businessApi` and
 * `lgGiftsApi` below are TASK 11's — Sales/Redeem/More still have nothing
 * here yet, by the same reasoning; add theirs when those tasks arrive.
 */
import axios from 'axios';
import { supabase } from '@/lib/supabase/client';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attach the current Supabase access token to every request. Reads the
// session fresh each time (supabase.auth.getSession() resolves instantly
// from the SDK's in-memory/localStorage state — it does not make a network
// call unless the token is actually expired, in which case the SDK itself
// refreshes it first) rather than caching a token here, so a background
// refresh is always reflected on the very next request.
apiClient.interceptors.request.use(async (config) => {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// A 401 from the backend means the token Supabase gave us was rejected
// (expired past refresh, or genuinely invalid) — sign out client-side too,
// so the app's own auth state matches reality, then send the user back to
// sign-in. Does NOT distinguish 403 ("authenticated but not a business
// account") from 401 here — that's a real, different error the login page
// itself checks explicitly at sign-in time (see app/(auth)/sign-in), and a
// 403 during normal app use should surface as an in-page error, not force
// a sign-out.
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401 && typeof window !== 'undefined') {
      await supabase.auth.signOut();
      // A hard navigation, not useRouter().push() — intentional, not an
      // oversight (this runs outside any React component, so no router
      // instance is available here anyway). A session-invalidating 401 is
      // exactly the case where a full reload's guaranteed clean slate
      // (React Query cache, any in-memory state) is preferable to a
      // client-side transition that could carry stale state forward.
      // ⚠️ TASK 24: retargeted from the retired /business/sign-in to the
      // unified /sign-in, with a `next` so re-auth lands back in /business.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = '/sign-in?next=/business';
    }
    return Promise.reject(error);
  }
);

// ─── Business-level (TASK 11) ──────────────────────────────────────────────
// GET /api/business/locations (business.controller.js:listLocations) and
// the two gate-status checks the Gifts area needs — see
// src/lib/errors.js:describeGiftsGateError for how the three distinct 403
// codes these can produce are turned into distinct UI messages.

export const businessApi = {
  // TASK 35 (Phase 8) — the one unauthenticated business endpoint; no
  // token gets attached regardless (a fresh signup has no session yet),
  // reusing this same `apiClient` is still correct since the request
  // interceptor only ADDS a header when a session exists.
  register: (payload) => apiClient.post('/api/business/register', payload),
  submitOnboarding: () => apiClient.post('/api/business/onboarding/submit'),
  // Direct user bug fix — marks the one-time "You're live!" screen as seen,
  // server-side (see AuthGuard.jsx for why this replaced a localStorage flag).
  celebrateGoLive: () => apiClient.post('/api/business/onboarding/celebrate-go-live'),
  // A3: the private Store Page preview (saved business + first Gift), owner only.
  getStorePreview: () => apiClient.get('/api/business/onboarding/store-preview'),
  listLocations: () => apiClient.get('/api/business/locations'),
  getCapabilities: () => apiClient.get('/api/business/capabilities'),
  // GET /api/business/me (business.controller.js:getSession) — echoes
  // { role, permissions, partnerId } from requirePartnerAuth. TASK 13 needs
  // `role` to decide whether to even show the delivery-correction action
  // (Owner/Manager only, rule 38) — the backend's 403 is still the real
  // enforcement either way (see business.lg.sales.controller.js's inline
  // owner_or_manager_only check), this is only a UX convenience.
  getSession: () => apiClient.get('/api/business/me'),
  // Subscriptions & Billing — BACKEND/API_DOCS_LG.md §18.
  getSubscription: () => apiClient.get('/api/business/subscription'),
  selectPlan: (planType, termsAccepted) => apiClient.post('/api/business/subscription/select-plan', termsAccepted ? { plan_type: planType, terms_accepted: true } : { plan_type: planType }),
  discardPaymentAttempt: () => apiClient.post('/api/business/subscription/discard-attempt'),
  cancelSubscription: () => apiClient.post('/api/business/subscription/cancel'),
  listInvoices: (params) => apiClient.get('/api/business/subscription/invoices', { params }),
};

// ─── Categories (Public) — BACKEND/API_DOCS.md §33 ─────────────────────────
// Direct user request (2026-09-07): the business signup form's Category
// picker was a hardcoded 7-option list — should read the real,
// admin-managed category list instead. Public, no auth.
export const categoriesApi = {
  list: () => apiClient.get('/api/categories'),
};

// Review #20 - the public Give taxonomy (its `attribute_groups` are the
// central, Admin-managed Gift attributes the Create/Edit Gift form offers).
export const giveTaxonomyApi = {
  get: () => apiClient.get('/api/lg/give/taxonomy'),
};

// ─── Geocoding (direct user request, 2026-09-07) ───────────────────────────
// A thin proxy to Nominatim — see BACKEND/services/geocode.service.js's own
// doc comment for why this goes through our backend rather than calling
// Nominatim directly from the browser. Public, no auth (needed pre-signup).
export const geocodeApi = {
  // With Google configured, `search` returns suggestions with `place_id` (no coordinates yet) and `place` resolves one; the session token
  // groups one typing-then-pick into a single billed Google session. Without Google, `search` returns Nominatim rows with lat/lng.
  // `extra`: e.g. { kind: 'business', lang: 'en' } (Suggest a Local Favourite searches businesses only).
  search: (q, session, extra) => apiClient.get('/api/geocode/search', { params: { q, ...(session ? { session } : {}), ...(extra || {}) } }),
  place: (placeId, session) => apiClient.get(`/api/geocode/place/${encodeURIComponent(placeId)}`, { params: session ? { session } : {} }),
  reverse: (lat, lng) => apiClient.get('/api/geocode/reverse', { params: { lat, lng } }),
  nearestCity: (lat, lng) => apiClient.get('/api/geocode/nearest-city', { params: { lat, lng } }),
};

// ─── Gifts (TASK 11) — BACKEND/API_DOCS_LG.md §9 ───────────────────────────
// Every call here is location-scoped and sits behind THREE gates
// (requireGiftsCapability, requireActiveSubscription, requirePartnerPermission
// ('lg_gifts')) — a 403 from any of these must be handled with a distinct
// message, not a generic "forbidden" (see src/lib/errors.js).

function idempotencyHeaders() {
  // requireIdempotencyKey.js reads req.headers['idempotency-key'] — exact
  // header name confirmed against that file, not assumed from convention.
  return { 'Idempotency-Key': crypto.randomUUID() };
}

export const lgGiftsApi = {
  // "Can be used for" (Rules step) — this location's own subcategories,
  // same pattern as menuApi.categories.
  categories: (locationId) => apiClient.get(`/api/business/locations/${locationId}/lg/gift-categories`),
  list: (locationId) => apiClient.get(`/api/business/locations/${locationId}/lg/gifts`),
  // Multipart upload — no Idempotency-Key (not a listed idempotent command,
  // and by nature each upload should create a genuinely new stored file,
  // same reasoning as `duplicate` above). Returns { url }.
  uploadImage: (locationId, file) => {
    const formData = new FormData();
    formData.append('image', file);
    return apiClient.post(`/api/business/locations/${locationId}/lg/gifts/image`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  // #9 Gift video: signed direct upload to private storage, then server-side validation (MP4, <= 15 s, <= 20 MB). Returns { url, playback_url, duration_seconds }.
  startVideoUpload: (locationId, file) =>
    apiClient.post(`/api/business/locations/${locationId}/lg/gifts/video/start`, { content_type: file.type, size_bytes: file.size }),
  completeVideoUpload: (locationId, videoId) =>
    apiClient.post(`/api/business/locations/${locationId}/lg/gifts/video/complete`, { video_id: videoId }),
  get: (locationId, giftId) => apiClient.get(`/api/business/locations/${locationId}/lg/gifts/${giftId}`),
  create: (locationId, payload) => apiClient.post(`/api/business/locations/${locationId}/lg/gifts`, payload),
  update: (locationId, giftId, payload) =>
    apiClient.patch(`/api/business/locations/${locationId}/lg/gifts/${giftId}`, payload),
  publish: (locationId, giftId) =>
    apiClient.post(`/api/business/locations/${locationId}/lg/gifts/${giftId}/publish`, {}, { headers: idempotencyHeaders() }),
  pause: (locationId, giftId) =>
    apiClient.post(`/api/business/locations/${locationId}/lg/gifts/${giftId}/pause`, {}, { headers: idempotencyHeaders() }),
  // "Resume" (paused -> published) is the SAME endpoint as publish — no
  // separate route exists (confirmed: API_DOCS_LG.md §9 states publish IS
  // the resume path, and ALLOWED_STATUS_TRANSITIONS in
  // business.lg.service.js only ever maps paused -> published via this
  // one transition function). No separate `resume` export here on purpose
  // — callers use `lgGiftsApi.publish` for both.
  duplicate: (locationId, giftId) =>
    apiClient.post(`/api/business/locations/${locationId}/lg/gifts/${giftId}/duplicate`),
  // Real, direct user-found gap: nothing anywhere let a business delete a
  // duplicate draft Gift — see business.lg.service.js:deleteGift's own doc
  // comment for the real safety scope (draft only, zero real purchases).
  remove: (locationId, giftId) =>
    apiClient.delete(`/api/business/locations/${locationId}/lg/gifts/${giftId}`),
  // Pre-launch QA fix (point 7) — Gift-side counterpart of profileApi's own
  // pending/changes_requested/rejected/approved material-change banner data
  // source, scoped by locationId (a location can have multiple Gifts).
  getChangeRequest: (locationId) => apiClient.get(`/api/business/locations/${locationId}/lg/gift-change-request`),
  dismissChangeRequest: (locationId, requestId) =>
    apiClient.post(`/api/business/locations/${locationId}/lg/gift-change-request/${requestId}/dismiss`),
  // Review-doc item 6 ("LG Card") — "Accept LG Card: Yes/No" per-location
  // setting, same get/update shape as profileApi.
  getCardSettings: (locationId) => apiClient.get(`/api/business/locations/${locationId}/lg/card-settings`),
  updateCardSettings: (locationId, payload) =>
    apiClient.patch(`/api/business/locations/${locationId}/lg/card-settings`, payload),
};

// ─── Sales (TASK 13) — BACKEND/API_DOCS_LG.md §25 (list/detail/correct-
// delivery) + §22 (refund, TASK 7's endpoint, reused as-is here) ──────────
// List/detail/correct-delivery are deliberately NOT behind
// requireGiftsCapability/requireActiveSubscription on the backend (an
// already-completed sale stays visible/actionable even if capability or
// billing has since lapsed — same reasoning as refund/redeem) — only
// `lg_gifts` permission gates read access, and correct-delivery is
// additionally Owner/Manager-only (403 `owner_or_manager_only` from a
// Staff session — see src/lib/errors.js:describeSalesActionError).
// Home Delivery (migration 227): settings, the request inbox and the 15-minute answer.
export const deliveryApi = {
  getSettings: (locationId) => apiClient.get(`/api/business/locations/${locationId}/lg/delivery-settings`),
  saveSettings: (locationId, body) => apiClient.put(`/api/business/locations/${locationId}/lg/delivery-settings`, body),
  listRequests: (locationId, params) => apiClient.get(`/api/business/locations/${locationId}/lg/delivery-requests`, { params }),
  getRequest: (locationId, requestId) => apiClient.get(`/api/business/locations/${locationId}/lg/delivery-requests/${requestId}`),
  respond: (locationId, requestId, body) => apiClient.post(`/api/business/locations/${locationId}/lg/delivery-requests/${requestId}/respond`, body),
  forSale: (locationId, instanceId) => apiClient.get(`/api/business/locations/${locationId}/lg/sales/${instanceId}/delivery`),
};

export const salesApi = {
  list: (locationId, params) => apiClient.get(`/api/business/locations/${locationId}/lg/sales`, { params }),
  get: (locationId, instanceId) => apiClient.get(`/api/business/locations/${locationId}/lg/sales/${instanceId}`),
  // Body: { recipientEmail? } — omit for a plain resend to the existing
  // address, include to correct it (rule 38). Idempotency-keyed — Task 12
  // revisited Task 5's original "not applicable" call now that this real
  // code path exists.
  correctDelivery: (locationId, instanceId, recipientEmail) =>
    apiClient.post(
      `/api/business/locations/${locationId}/lg/sales/${instanceId}/correct-delivery`,
      recipientEmail ? { recipientEmail } : {},
      { headers: idempotencyHeaders() }
    ),
  // TASK 7's endpoint (API_DOCS_LG.md §22) — `reason` is mandatory there,
  // not re-validated/duplicated here.
  // Refund & Resend spec (26 Nov 2026): `expectedRefundCents` is the amount the confirmation showed; the server refuses with
  // `amount_changed` when it now computes another one. `idempotencyKey` is one per opened confirmation, so a double tap acts once.
  refund: (locationId, instanceId, reason, { expectedRefundCents, idempotencyKey } = {}) =>
    apiClient.post(
      `/api/business/locations/${locationId}/lg/instances/${instanceId}/refund`,
      { ...(reason ? { reason } : {}), ...(Number.isInteger(expectedRefundCents) ? { expected_refund_cents: expectedRefundCents } : {}) },
      { headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : idempotencyHeaders() }
    ),
  // Resend to the original recipient (five-minute cooldown on the server).
  resend: (locationId, instanceId, { idempotencyKey } = {}) =>
    apiClient.post(
      `/api/business/locations/${locationId}/lg/sales/${instanceId}/resend`,
      {},
      { headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : idempotencyHeaders() }
    ),
};

// ─── Redeem (TASK 14) — BACKEND/API_DOCS_LG.md §11 (check/redeem/recent) +
// §21 (PIN verify) ───────────────────────────────────────────────────────
// Every call here accepts an explicit `authHeaders` param instead of
// relying on the module-level interceptor's Supabase-token attachment —
// mirrors the backend's own dual-auth model (middleware/
// requireRedeemAccess.js) directly: the CALLER decides which credential to
// send (a full Supabase session's implicit `{}` — the interceptor already
// attaches it — or an explicit `{ Authorization: 'Bearer <pinToken>' }`),
// same as the backend accepts either on the same route. See
// src/hooks/useRedeemAuth.js for how that decision is made once and reused
// across every call in a redeem session.
export const redeemApi = {
  // Public — no auth at all (you call this BECAUSE you have no session
  // yet). See src/lib/errors.js for how invalid_pin/rate_limited are
  // turned into UI copy.
  verifyPin: (locationId, pin) => apiClient.post('/api/lg/redeem-pin/verify', { locationId, pin }),
  checkGift: (locationId, giftIdPublic, authHeaders = {}) =>
    apiClient.get(`/api/business/locations/${locationId}/lg/scan/check-gift/${giftIdPublic}`, { headers: authHeaders }),
  // #11 (1 Dec 2026): `idempotencyKey` is one per confirm attempt (the Redeem screen keeps it until a definite answer), so a repeated tap
  // or a retry after a lost response replays the first result instead of deducting again.
  redeem: (locationId, payload, authHeaders = {}, idempotencyKey = null) =>
    apiClient.post(`/api/business/locations/${locationId}/lg/scan/redeem`, payload, {
      headers: { ...authHeaders, ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : idempotencyHeaders()) },
    }),
  recent: (locationId, params, authHeaders = {}) =>
    apiClient.get(`/api/business/locations/${locationId}/lg/scan/recent`, { params, headers: authHeaders }),
};

// ─── More area (TASK 15) ────────────────────────────────────────────────

// Business Profile — BACKEND/routes/business.js's /locations/:locationId/profile*
// routes (services/business.profile.service.js). Scope deliberately
// narrowed to the spec §9 field list this task actually asks for (name,
// address, contact, opening hours, website, photos) — the real backend
// endpoint accepts a much larger field set (discover-filter tag arrays,
// social links, coordinates, bilingual descriptions, special dates) that
// mirrors LC Business OS's own full location editor; building that whole
// surface here would be a second full task on its own, not this one's
// scope (see GUIDE.md's TASK 15 note for the explicit scoping decision).
export const profileApi = {
  get: (locationId) => apiClient.get(`/api/business/locations/${locationId}/profile`),
  update: (locationId, payload) => apiClient.patch(`/api/business/locations/${locationId}/profile`, payload),
  // Zaakvoorkeuren (client answer 10, migration 235)
  getPreferences: (locationId) => apiClient.get(`/api/business/locations/${locationId}/preferences`),
  savePreferences: (locationId, preferences) => apiClient.put(`/api/business/locations/${locationId}/preferences`, { preferences }),
  // Gebruik & Contact V2.6 (migration 271): usage defaults, Home card "Later", new-Gift shortcut, new-Gift prefill
  getUsageDefaults: (locationId) => apiClient.get(`/api/business/locations/${locationId}/usage-defaults`),
  saveUsageDefaults: (locationId, payload) => apiClient.put(`/api/business/locations/${locationId}/usage-defaults`, payload),
  deferUsageDefaults: (locationId) => apiClient.post(`/api/business/locations/${locationId}/usage-defaults/defer`),
  dismissUsageShortcut: (locationId) => apiClient.post(`/api/business/locations/${locationId}/usage-defaults/dismiss-shortcut`),
  getUsagePrefill: (locationId) => apiClient.get(`/api/business/locations/${locationId}/usage-prefill`),
  uploadImage: (locationId, file) => {
    const formData = new FormData();
    formData.append('image', file);
    return apiClient.post(`/api/business/locations/${locationId}/profile/image`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  setCoverImage: (locationId, url) => apiClient.patch(`/api/business/locations/${locationId}/profile/image/cover`, { url }),
  // #3 (24 Nov 2026): Store Page logo, shown after Admin approval
  getLogo: (locationId) => apiClient.get(`/api/business/locations/${locationId}/profile/logo`),
  uploadLogo: (locationId, file) => {
    const formData = new FormData();
    formData.append('image', file);
    return apiClient.post(`/api/business/locations/${locationId}/profile/logo`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  removeLogo: (locationId, which) => apiClient.delete(`/api/business/locations/${locationId}/profile/logo`, { params: { which } }),
  deleteImage: (locationId, url) => apiClient.delete(`/api/business/locations/${locationId}/profile/image`, { data: { url } }),
  // Direct client request (2026-09-16) — the pending/changes_requested/
  // rejected/approved material-profile-change banner's own data source.
  getChangeRequest: (locationId) => apiClient.get(`/api/business/locations/${locationId}/profile/change-request`),
  dismissChangeRequest: (locationId, requestId) => apiClient.post(`/api/business/locations/${locationId}/profile/change-request/${requestId}/dismiss`),
};

// A4 Store Page management: weekly hours, dated exceptions, gallery, Photo Menu and Structured Menu.
const imageForm = (file, fields = {}) => {
  const formData = new FormData();
  formData.append('image', file);
  Object.entries(fields).forEach(([key, value]) => { if (value != null) formData.append(key, value); });
  return formData;
};
const multipart = { headers: { 'Content-Type': 'multipart/form-data' } };

export const storeContentApi = {
  getHours: (locationId) => apiClient.get(`/api/business/locations/${locationId}/hours`),
  saveHours: (locationId, payload) => apiClient.put(`/api/business/locations/${locationId}/hours`, payload),
  listExceptions: (locationId) => apiClient.get(`/api/business/locations/${locationId}/special-dates`),
  createException: (locationId, payload) => apiClient.post(`/api/business/locations/${locationId}/special-dates`, payload),
  updateException: (locationId, id, payload) => apiClient.patch(`/api/business/locations/${locationId}/special-dates/${id}`, payload),
  deleteException: (locationId, id) => apiClient.delete(`/api/business/locations/${locationId}/special-dates/${id}`),

  getGallery: (locationId) => apiClient.get(`/api/business/locations/${locationId}/gallery`),
  uploadGalleryPhoto: (locationId, file, fields) => apiClient.post(`/api/business/locations/${locationId}/gallery`, imageForm(file, fields), multipart),
  updateGalleryPhoto: (locationId, payload) => apiClient.patch(`/api/business/locations/${locationId}/gallery`, payload),
  reorderGallery: (locationId, urls) => apiClient.put(`/api/business/locations/${locationId}/gallery/order`, { urls }),
  replaceGalleryPhoto: (locationId, url, file) => apiClient.post(`/api/business/locations/${locationId}/gallery/replace`, imageForm(file, { url }), multipart),
  deleteGalleryPhoto: (locationId, url) => apiClient.delete(`/api/business/locations/${locationId}/gallery`, { data: { url } }),

  getMenuPhotos: (locationId) => apiClient.get(`/api/business/locations/${locationId}/menu-photos`),
  uploadMenuPhoto: (locationId, file, fields) => apiClient.post(`/api/business/locations/${locationId}/menu-photos`, imageForm(file, fields), multipart),
  updateMenuPhoto: (locationId, id, payload) => apiClient.patch(`/api/business/locations/${locationId}/menu-photos/${id}`, payload),
  reorderMenuPhotos: (locationId, ids) => apiClient.put(`/api/business/locations/${locationId}/menu-photos/order`, { ids }),
  replaceMenuPhoto: (locationId, id, file) => apiClient.post(`/api/business/locations/${locationId}/menu-photos/${id}/replace`, imageForm(file), multipart),
  deleteMenuPhoto: (locationId, id) => apiClient.delete(`/api/business/locations/${locationId}/menu-photos/${id}`),

  getStructuredMenu: (locationId) => apiClient.get(`/api/business/locations/${locationId}/structured-menu`),
  createMenuDraft: (locationId) => apiClient.post(`/api/business/locations/${locationId}/structured-menu/draft`),
  saveMenuDraft: (locationId, revisionId, payload) => apiClient.put(`/api/business/locations/${locationId}/structured-menu/revisions/${revisionId}`, payload),
  submitMenuDraft: (locationId, revisionId) => apiClient.post(`/api/business/locations/${locationId}/structured-menu/revisions/${revisionId}/submit`, { confirmed: true }),
  // Developer Addendum 16 Nov (point 2): which approved formats the public page shows: 'both' | 'photos' | 'list'.
  setMenuVisibility: (locationId, visibility) => apiClient.put(`/api/business/locations/${locationId}/menu-visibility`, { visibility }),
};

// Team & Access — existing endpoints (business-scoped, no :locationId).
export const teamApi = {
  list: () => apiClient.get('/api/business/team'),
  invite: (payload) => apiClient.post('/api/business/team/invite', payload),
  resendInvite: (memberId) => apiClient.post(`/api/business/team/${memberId}/resend-invite`),
  update: (memberId, payload) => apiClient.patch(`/api/business/team/${memberId}`, payload),
  remove: (memberId) => apiClient.delete(`/api/business/team/${memberId}`),
};

// Redeem PIN MANAGEMENT (Owner: generate/rotate/view metadata) — distinct
// from redeemApi.verifyPin above (that's the PIN *consumption* side, TASK
// 14, unauthenticated by design). This is the Owner-only management side,
// built for the first time in TASK 15 (Gap 2) — the backend has existed
// since Task 6 but had no frontend at all.
export const redeemPinManagementApi = {
  getMetadata: (locationId) => apiClient.get(`/api/business/locations/${locationId}/redeem-pin`),
  generateOrRotate: (locationId) => apiClient.post(`/api/business/locations/${locationId}/redeem-pin`),
};

// Payments & Payouts — existing endpoints.
export const payoutsApi = {
  getDetails: () => apiClient.get('/api/business/payout-details'),
  updateDetails: (payload) => apiClient.patch('/api/business/payout-details', payload),
  getSummary: () => apiClient.get('/api/business/payouts/summary'),
  listBatches: () => apiClient.get('/api/business/payouts/batches'),
};

// Mollie Connect (8 Dec 2026): the business links its own Mollie account; Gift payments go straight to it. Connect / disconnect are
// owner only on the server (403 owner_only). `connect` returns { url } on Mollie, the page then navigates there.
export const mollieConnectApi = {
  getStatus: () => apiClient.get('/api/business/mollie'),
  connect: (flow: 'connect' | 'create') => apiClient.post('/api/business/mollie/connect', { flow }),
  sync: () => apiClient.post('/api/business/mollie/sync'),
  disconnect: () => apiClient.delete('/api/business/mollie'),
};

// Pre-launch QA fix (point 27, "Complete money flow") — LocalGifts payouts.
// Bank details (payoutsApi.getDetails/updateDetails above) are shared
// across both products — deliberately reused, not duplicated here.
export const lgPayoutsApi = {
  getSummary: () => apiClient.get('/api/business/lg-payouts/summary'),
  listBatches: () => apiClient.get('/api/business/lg-payouts/batches'),
  listUnredeemed: () => apiClient.get('/api/business/lg-payouts/unredeemed'),
  requestPayout: (amountCents: number) => apiClient.post('/api/business/lg-payouts/request', { amount_cents: amountCents }),
  cancelRequest: (batchId: string) => apiClient.post(`/api/business/lg-payouts/batches/${batchId}/cancel`),
  getFinance: (locationId) => apiClient.get(`/api/business/locations/${locationId}/lg-finance`),
};

// Notifications & Language — TASK 8's endpoint, unused by this frontend
// until now.
export const notificationPreferencesApi = {
  get: () => apiClient.get('/api/business/notification-preferences'),
  update: (payload) => apiClient.patch('/api/business/notification-preferences', payload),
};

// Reviews (TASK 15, Gap 1 — new backend endpoint).
export const reviewsApi = {
  list: (locationId, params) => apiClient.get(`/api/business/locations/${locationId}/lg/reviews`, { params }),
};

// Haarlem pilot (10 Dec 2026): Meer -> Klanten (owners and managers), period = 7d | 30d | 90d | 365d.
export const customersApi = {
  get: (locationId, period, sort = 'recent') => apiClient.get(`/api/business/locations/${locationId}/customers`, { params: { period, sort } }),
};

// Business Promote & Sales Pack — one permanent link + QR (see
// business.promote.controller.js's own header comment for why this isn't
// gated by requireGiftsCapability/requireActiveSubscription).
export const promoteApi = {
  get: (locationId) => apiClient.get(`/api/business/locations/${locationId}/promote`),
};

// Menu / Price List — business management (create/edit/delete/toggle items).
// Open to any authenticated partner; no additional capability gate.
export const menuApi = {
  // Admin-managed subcategories for this location's own main category —
  // see MenuItemForm.jsx for the hardcoded-list fallback.
  categories: (locationId)           => apiClient.get(`/api/business/locations/${locationId}/menu-categories`),
  list:   (locationId)               => apiClient.get(`/api/business/locations/${locationId}/menu-items`),
  create: (locationId, payload)      => apiClient.post(`/api/business/locations/${locationId}/menu-items`, payload),
  update: (locationId, itemId, payload) => apiClient.put(`/api/business/locations/${locationId}/menu-items/${itemId}`, payload),
  toggle: (locationId, itemId)       => apiClient.patch(`/api/business/locations/${locationId}/menu-items/${itemId}/toggle`),
  delete: (locationId, itemId)       => apiClient.delete(`/api/business/locations/${locationId}/menu-items/${itemId}`),
  uploadImage: (locationId, itemId, file) => {
    const formData = new FormData();
    formData.append('image', file);
    return apiClient.post(
      `/api/business/locations/${locationId}/menu-items/${itemId}/image`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
  },
};

// Help/Privacy/Account — only `requestDeletion` is a real endpoint here;

// see src/app/(protected)/(shell)/more/help/page.js's own doc comment for
// the honest disclosure on data-download (no such mechanism exists
// anywhere in this backend, for any account type) and why this is a
// location-removal REQUEST, not "close business account" (the spec's own
// wording) — a real, confirmed naming/scope mismatch, not assumed.
export const settingsApi = {
  requestLocationDeletion: (locationId, payload) => apiClient.post(`/api/business/locations/${locationId}/deletion-request`, payload),
};
