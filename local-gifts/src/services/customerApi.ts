/**
 * API client for the customer-facing LocalGifts backend calls (TASK 22,
 * Part 1). Mirrors src/services/api.ts's own Bearer-token pattern (TASK 10)
 * exactly for the token-attachment mechanism — same reasoning, same
 * `customerSupabase.auth.getSession()` per-request read — but deliberately
 * does NOT mirror its 401 interceptor's forced sign-out + hard redirect to
 * a sign-in page. That's correct for the merchant app (every route there
 * is auth-gated, a 401 always means "this session is dead, restart"), but
 * wrong here: most of this app's endpoints are guest-accessible by design
 * (spec §8), and even the auth-gated ones (My Gifts/Given/Favorites) should
 * surface a 401 as "not signed in" for the calling page/hook to render its
 * own sign-in prompt — never a full-app forced redirect that would be
 * jarring on, say, an anonymous visitor's Discover page.
 *
 * ⚠️ TASK 24 (Unified Login): `customerSupabase` now points at the SAME
 * shared client `services/api.ts`'s own `apiClient` reads
 * (`src/lib/supabase/client.js`) — `customerClient.js` was deleted. See
 * CustomerAuthProvider.jsx's own updated header comment for the full
 * reasoning; this file's `customerSupabase` name is kept as an alias so
 * nothing below it needed to change.
 */
import axios from 'axios';
import { supabase as customerSupabase } from '@/lib/supabase/client';
import { withTracking } from '@/lib/tracking';
import { giftAccessHeaderFor, GIFT_ACCESS_HEADER } from '@/lib/giftAccess';
import { isKidsPath, KIDS_API_PARAMS } from '@/lib/kids/world';
import { getChildSessionToken, CHILD_SESSION_HEADER } from '@/lib/kids/childSession';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const KIDS_CATALOGUE_PATHS = [
  /^\/api\/lg\/gifts(\/[^/]+)?$/,
  /^\/api\/lg\/places$/,
  /^\/api\/lg\/locations\/[^/]+$/,
  /^\/api\/lg\/collections\/[^/]+$/,
  /^\/api\/lg\/discover\/themes$/,
  /^\/api\/lg\/occasion-pages(\/[^/]+)?$/,
  /^\/api\/lg\/home\/carousels$/,
  /^\/api\/lg\/voor-jou\/suggestions$/,
  /^\/api\/lg\/give\/(results|results-by-category|match|match3|counts3|places)$/,
];

function isKidsCatalogueRequest(url?: string) {
  if (typeof window === 'undefined' || !url) return false;
  if (!isKidsPath(window.location.pathname)) return false;
  const path = url.split('?')[0].replace(/^https?:\/\/[^/]+/, '');
  return KIDS_CATALOGUE_PATHS.some((re) => re.test(path));
}

export const customerApiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attaches the current customer session's access token when one exists —
// never required (guest calls simply go out with no Authorization header,
// which every guest-accessible endpoint already expects).
customerApiClient.interceptors.request.use(async (config) => {
  const { data } = await customerSupabase.auth.getSession();
  const token = data.session?.access_token;
  // Kids phase 2: while a child-session token is stored, requests never carry an adult bearer (the parent gate signs an adult in just
  // before resolving its intent; nothing else may go out with both). The intent resolve call is the one adult call in that window and
  // goes with the adult bearer only.
  const childToken = getChildSessionToken();
  const resolvingIntent = /^\/api\/lg\/me\/family\/intents\/[^/]+\/resolve$/.test(String(config.url).split('?')[0]);
  if (token && (!childToken || resolvingIntent)) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Gift security (7 Dec 2026): a shared Gift's device session (after the correct Receipt code) goes with every request for that Gift link
  // Kids world (phase 1): every catalogue request made from a /kids page carries world=kids, so the server only returns Kids-eligible Gifts and places
  if (isKidsCatalogueRequest(config.url)) {
    // Give in Kids = a child picks a present for an adult: Gifts Admin marked display-safe (kids_use=display), not child-use
    const give = /^\/api\/lg\/give\//.test(String(config.url));
    config.params = { ...(config.params || {}), ...KIDS_API_PARAMS, ...(give ? { kids_use: 'display' } : {}) };
  }
  // Kids phase 2: in child mode the device holds no adult session; the child-session token goes with every request instead
  if (childToken && !resolvingIntent) {
    config.headers[CHILD_SESSION_HEADER] = childToken;
  }
  const giftAccess = giftAccessHeaderFor(config.url);
  if (giftAccess) {
    config.headers[GIFT_ACCESS_HEADER] = giftAccess;
  }
  return config;
});

// ─── Customer-scoped endpoints (TASK 20/21) ─────────────────────────────────
// Each area's own later build task (Discover, Checkout, My Gifts, etc.)
// should extend this object with its own real calls against
// BACKEND/API_DOCS_LG.md's actual documented routes — same convention
// api.ts itself established for the merchant app.

// TASK 25 — Idempotency-Key generation for the ONE real checkout mutation
// (`pay`) that needs it. Mirrors services/api.ts's own `idempotencyHeaders()`
// exactly (same header name, confirmed against
// `middleware/requireIdempotencyKey.js`) — create/update intent are freely
// re-postable (TASK 18's own doc comment: they never touch Mollie), so this
// is deliberately NOT applied to those, only to `pay`.
function idempotencyHeaders() {
  return { 'Idempotency-Key': crypto.randomUUID() };
}

export const lgCustomerApi = {
  // TASK 21 — Discover
  // config: e.g. { signal } so a newer location / filter aborts the older request (brief 1 Dec #2: no stale results)
  discoverGifts: (params, config = {}) => customerApiClient.get('/api/lg/gifts', { params, ...config }),
  // LocalGifts for Kids (migration 270): global switch + whether the selected region is live for Kids.
  kidsStatus: (params) => customerApiClient.get('/api/lg/kids/status', { params }),
  // Give Home V15 (migration 229): Admin-managed occasion pages and their eligible linked Gifts.
  occasionPages: () => customerApiClient.get('/api/lg/occasion-pages'),
  occasionPage: (key, params) => customerApiClient.get(`/api/lg/occasion-pages/${encodeURIComponent(key)}`, { params }),
  // #37 (migration 238): the two homepage Gift carousels { seasonal, evergreen }, each null when hidden.
  homeCarousels: (params) => customerApiClient.get('/api/lg/home/carousels', { params }),
  // Haarlem pilot "Voor jou" (migration 268): suggestions (guest + signed in), the one proactive question, events and the Q03 answer.
  voorJouSuggestions: (params) => customerApiClient.get('/api/lg/voor-jou/suggestions', { params }),
  voorJouQuestion: (params) => customerApiClient.get('/api/lg/me/voor-jou/question', { params }),
  postQuestionEvent: (body) => customerApiClient.post('/api/lg/me/questions/events', body),
  postReturnFeedback: (body) => customerApiClient.post('/api/lg/me/return-feedback', body),
  // Discover theme circles (migration 251): published themes of the selected region with their available posts.
  discoverThemes: (params) => customerApiClient.get('/api/lg/discover/themes', { params }),
  // Shoppable collections (brief 1 Dec 2026, #10): one active story's collection page (header + Gift cards, location / distance / sort only).
  collection: (slug, params) => customerApiClient.get(`/api/lg/collections/${encodeURIComponent(slug)}`, { params }),
  discoverPlaces: (params, config = {}) => customerApiClient.get('/api/lg/places', { params, ...config }),
  referenceLocation: () => customerApiClient.get('/api/lg/reference-location'),
  // Nationwide regions with their places (30 Nov 2026, migration 252): the location selector.
  regions: () => customerApiClient.get('/api/lg/regions'),
  // UXUI pack §15 ("Profile") — Preferences (location + interests).
  cities: () => customerApiClient.get('/api/lg/cities'),
  preferences: () => customerApiClient.get('/api/lg/me/preferences'),
  updatePreferences: (fields) => customerApiClient.patch('/api/lg/me/preferences', fields),
  // Review #19 - consumer onboarding (status/step/selections live in the database)
  onboarding: () => customerApiClient.get('/api/lg/me/onboarding'),
  startOnboarding: () => customerApiClient.post('/api/lg/me/onboarding/start'),
  // Google sign-up: language + Terms for a new Google account ("Almost there" step)
  googleTermsStatus: () => customerApiClient.get('/api/auth/google/status'),
  completeGoogleSignUp: (body) => customerApiClient.post('/api/auth/google/complete', body),
  saveOnboarding: (body) => customerApiClient.patch('/api/lg/me/onboarding', body),
  completeOnboarding: () => customerApiClient.post('/api/lg/me/onboarding/complete'),
  skipOnboarding: () => customerApiClient.post('/api/lg/me/onboarding/skip'),
  // "LG - Review 300926.pdf" §4 — the /business marketing page's Day One QR.
  marketingQr: () => customerApiClient.get('/api/lg/marketing-qr'),
  // Review #30 - Coming Soon
  earlyAccess: (body) => customerApiClient.post('/api/lg/early-access', body),
  earlyAccessUnsubscribe: (token) => customerApiClient.get('/api/lg/early-access/unsubscribe', { params: { token } }),
  localTip: (body) => customerApiClient.post('/api/lg/local-tips', body),
  contact: (body) => customerApiClient.post('/api/contact', body),
  // Second filter level (direct user request) — the public main-category
  // + subcategory tree (routes/categories.js), reused here purely to read
  // off which subcategories belong to whichever main `category` chip is
  // currently active. Same public endpoint the business signup form and
  // Give's admin taxonomy view already use.
  categories: () => customerApiClient.get('/api/categories'),
  giftDetail: (id, params) => customerApiClient.get(`/api/lg/gifts/${id}`, { params }), // TASK 23 — params: { lat, lng } for distance_m
  placeDetail: (id, params) => customerApiClient.get(`/api/lg/locations/${id}`, { params }),
  // Store Page "Schrijf een review" (27 Nov 2026): { state: sign_in | no_used_gift | can_review | reviewed, review_token? }
  placeReviewAccess: (id) => customerApiClient.get(`/api/lg/locations/${id}/review-access`),

  // Give track 01 (new Implementation-Ready Pack) — TASK 1-3 backend, this
  // app's own separate flow from Discover above (API_DOCS_LG.md §30-32).
  giveTaxonomy: () => customerApiClient.get('/api/lg/give/taxonomy'),
  getOccasions: () => customerApiClient.get('/api/lg/occasions'), // Gift Reveal V10 occasion picker (checkout Personalise)
  giveTaxonomy3: () => customerApiClient.get('/api/lg/give/taxonomy3'), // Give 2.0 / GMC R2 canonical taxonomy
  giveResults: (params) => customerApiClient.get('/api/lg/give/results', { params }),
  giveResultsByCategory: (params) => customerApiClient.get('/api/lg/give/results-by-category', { params }),
  giveMatch: (params) => customerApiClient.get('/api/lg/give/match', { params }), // #52 Give 2.0
  giveMatch3: (params, config = {}) => customerApiClient.get('/api/lg/give/match3', { params, ...config }), // Give 2.0 / GMC R2 results
  giveCounts3: (params, config = {}) => customerApiClient.get('/api/lg/give/counts3', { params, ...config }), // Give 1.0 Step 2 live counts
  givePlaces: (params) => customerApiClient.get('/api/lg/give/places', { params }),

  // TASK 25 — Checkout (TASK 18's real CheckoutIntent lifecycle, API_DOCS_LG.md §5)
  // Tracking option B: withTracking adds the visitor's consent + campaign source (only when a tracking env var is set).
  createCheckoutIntent: (body) => customerApiClient.post('/api/lg/checkout/intent', withTracking(body)),
  updateCheckoutIntent: (intentId, body) => customerApiClient.patch(`/api/lg/checkout/intent/${intentId}`, withTracking(body)),
  getCheckoutIntent: (intentId) => customerApiClient.get(`/api/lg/checkout/intent/${intentId}`),
  getCheckoutPaymentMethods: () => customerApiClient.get('/api/lg/checkout/payment-methods'),
  payCheckoutIntent: (intentId, body = {}) => customerApiClient.post(`/api/lg/checkout/intent/${intentId}/pay`, body, { headers: idempotencyHeaders() }),
  // LocalGifts 1.0 section 7: the video goes straight to private storage (see lib/uploadVideo.js); the API only issues the link and validates.
  videoUploadStart: (body: { intent_id?: string; content_type: string; size_bytes: number }) => customerApiClient.post('/api/lg/video-upload/start', body),
  videoUploadComplete: (body: { intent_id?: string; asset_id: string }) => customerApiClient.post('/api/lg/video-upload/complete', body),
  checkoutStatus: (paymentId) => customerApiClient.get(`/api/lg/checkout/${paymentId}/status`),
  // Gift Wrapped 2.0 (#52 part B)
  cardTemplates: () => customerApiClient.get('/api/lg/card-templates'), // LocalGifts 1.0 section 6, A1: the Gift Card templates + card moments
  wrappedVibes: (params) => customerApiClient.get('/api/lg/wrapped/vibes', { params }),
  getWrappedStory: (intentId) => customerApiClient.get(`/api/lg/checkout/intent/${intentId}/wrapped`),
  getVideoPlayback: (intentId: string) => customerApiClient.get(`/api/lg/checkout/intent/${intentId}/video-playback`),
  saveWrappedStory: (intentId, body) => customerApiClient.put(`/api/lg/checkout/intent/${intentId}/wrapped`, body),

  // TASK 20 — Identity & Ownership (requireCustomerAuth-gated on the backend)
  myGifts: (params) => customerApiClient.get('/api/lg/me/gifts', { params }),
  myGiftDetail: (instanceId) => customerApiClient.get(`/api/lg/me/gifts/${instanceId}`), // TASK 27, Part A
  myGiftRedemptionStatus: (instanceId) => customerApiClient.get(`/api/lg/me/gifts/${instanceId}/redemption-status`), // additional task #3 (30 Nov): polled while the QR is shown
  // Haarlem pilot (10 Dec 2026): the owner's device saw the redemption (verified redeemer) + the Q04 contact permission card.
  myGiftRedemptionConfirmed: (instanceId, body) => customerApiClient.post(`/api/lg/me/gifts/${instanceId}/redemption-confirmed`, body),
  myGiftContactQuestion: (instanceId, body) => customerApiClient.post(`/api/lg/me/gifts/${instanceId}/contact-question`, body),
  myGiftContactConsent: (instanceId, body) => customerApiClient.post(`/api/lg/me/gifts/${instanceId}/contact-consent`, body),
  myContactConsents: () => customerApiClient.get('/api/lg/me/contact-consents'),
  changeContactConsent: (consentId, frequency) => customerApiClient.patch(`/api/lg/me/contact-consents/${encodeURIComponent(consentId)}`, { frequency }),
  withdrawContactConsent: (consentId) => customerApiClient.post(`/api/lg/me/contact-consents/${encodeURIComponent(consentId)}/withdraw`),
  resubscribeContactConsent: (consentId, body) => customerApiClient.post(`/api/lg/me/contact-consents/${encodeURIComponent(consentId)}/resubscribe`, body),
  myGiftVoucherDownload: (instanceId) => customerApiClient.get(`/api/lg/me/gifts/${instanceId}/voucher-download`), // 27 Nov 2026: status checked before every card download
  given: (params) => customerApiClient.get('/api/lg/me/given', { params }),
  givenDetail: (instanceId) => customerApiClient.get(`/api/lg/me/given/${instanceId}`), // TASK 28, Part A
  resendDelivery: (instanceId, recipientEmail) => customerApiClient.post(
    `/api/lg/me/gifts/${instanceId}/resend`,
    recipientEmail ? { recipient_email: recipientEmail } : {},
    { headers: idempotencyHeaders() } // TASK 28 — a real email send, same Idempotency-Key posture as correct-delivery's merchant/admin callers
  ),
  // Review #1 - the recipient's optional reaction, shown to the sender
  reactToGift: (instanceId, body) => customerApiClient.post(`/api/lg/me/gifts/${instanceId}/reaction`, body),
  rescheduleGift: (instanceId, scheduledAt) => customerApiClient.patch(`/api/lg/me/gifts/${instanceId}/schedule`, { scheduled_at: scheduledAt }),
  cancelSchedule: (instanceId) => customerApiClient.post(`/api/lg/me/gifts/${instanceId}/cancel-schedule`),
  claimReceivedGift: (secureToken) => customerApiClient.post(`/api/lg/reveal/${secureToken}/claim`),
  // Gift security (7 Dec 2026): "New code" for a shared Gift (signed-in sender, until the Gift is saved)
  renewReceiptCode: (instanceId) => customerApiClient.post(`/api/lg/me/given/${instanceId}/receipt-code`),

  // Review-doc item 6 ("LG Card") — same shapes as the gift checkout/
  // identity endpoints directly above, pointed at the card-specific routes.
  cardDenominations: () => customerApiClient.get('/api/lg/cards/denominations'),
  createCardCheckoutIntent: (body) => customerApiClient.post('/api/lg/cards/checkout/intent', body),
  updateCardCheckoutIntent: (intentId, body) => customerApiClient.patch(`/api/lg/cards/checkout/intent/${intentId}`, body),
  getCardCheckoutIntent: (intentId) => customerApiClient.get(`/api/lg/cards/checkout/intent/${intentId}`),
  payCardCheckoutIntent: (intentId) => customerApiClient.post(`/api/lg/cards/checkout/intent/${intentId}/pay`, {}, { headers: idempotencyHeaders() }),
  cardCheckoutStatus: (paymentId) => customerApiClient.get(`/api/lg/cards/checkout/${paymentId}/status`),
  cardReveal: (secureToken) => customerApiClient.get(`/api/lg/cards/reveal/${secureToken}`),
  cardRevealTeaser: (secureToken) => customerApiClient.get(`/api/lg/cards/reveal/${secureToken}/teaser`),
  claimReceivedCard: (secureToken) => customerApiClient.post(`/api/lg/cards/${secureToken}/claim`),
  myCards: (params) => customerApiClient.get('/api/lg/me/cards', { params }),
  myCardDetail: (cardId) => customerApiClient.get(`/api/lg/me/cards/${cardId}`),

  // TASK 20 — Favorites (pre-existing /api/likes, widened for 'gift')
  listLikes: (type) => customerApiClient.get('/api/likes', { params: type ? { type } : undefined }),
  listLikedIds: () => customerApiClient.get('/api/likes/ids'),
  like: (entityType, entityId, meta = {}) =>
    customerApiClient.post('/api/likes', {
      entity_type: entityType,
      entity_id: entityId,
      ...(meta.person_name ? { person_name: meta.person_name } : {}),
      ...(meta.occasion_key ? { occasion_key: meta.occasion_key } : {}),
    }),
  // Review #10 - change who / which occasion a saved favorite is for
  updateLike: (entityType, entityId, meta = {}) =>
    customerApiClient.patch(`/api/likes/${entityType}/${entityId}`, {
      person_name: meta.person_name ?? null,
      occasion_key: meta.occasion_key ?? null,
    }),
  unlike: (entityType, entityId) => customerApiClient.delete(`/api/likes/${entityType}/${entityId}`),

  // Likes & Wishlist V3 (1 Dec 2026): the signed-in customer's Wishlist (max nine) and its share link; the shared view is public.
  wishlist: () => customerApiClient.get('/api/lg/me/wishlist'),
  addWish: (giftId, replaceItemId = null) =>
    customerApiClient.post('/api/lg/me/wishlist/items', { gift_id: giftId, ...(replaceItemId ? { replace_item_id: replaceItemId } : {}) }),
  removeWishItem: (itemId) => customerApiClient.delete(`/api/lg/me/wishlist/items/${encodeURIComponent(itemId)}`),
  removeWishForGift: (giftId) => customerApiClient.delete(`/api/lg/me/wishlist/gift/${encodeURIComponent(giftId)}`),
  unlikeWithWishes: (giftId) => customerApiClient.delete(`/api/lg/me/wishlist/source/${encodeURIComponent(giftId)}`),
  shareWishlist: () => customerApiClient.post('/api/lg/me/wishlist/share'),
  revokeWishlistShare: () => customerApiClient.delete('/api/lg/me/wishlist/share'),
  sharedWishlist: (token) => customerApiClient.get(`/api/lg/wishlist-share/${encodeURIComponent(token)}`),

  // Reveal (guest-accessible, no auth attached even if signed in)
  reveal: (secureToken) => customerApiClient.get(`/api/lg/reveal/${secureToken}`),
  revealRedemptionStatus: (secureToken) => customerApiClient.get(`/api/lg/reveal/${secureToken}/redemption-status`), // additional task #3 (30 Nov)
  revealRedemptionConfirmed: (secureToken, body) => customerApiClient.post(`/api/lg/reveal/${secureToken}/redemption-confirmed`, body), // Haarlem pilot Q04
  revealContactQuestion: (secureToken, body) => customerApiClient.post(`/api/lg/reveal/${secureToken}/contact-question`, body),
  revealContactConsent: (secureToken, body) => customerApiClient.post(`/api/lg/reveal/${secureToken}/contact-consent`, body),
  // Haarlem pilot Q04: the verification link and the secure no-login unsubscribe (one business only).
  confirmContactConsent: (token) => customerApiClient.post('/api/lg/contact-consents/confirm', { token }),
  contactUnsubscribeInfo: (token) => customerApiClient.get('/api/lg/contact-consents/unsubscribe', { params: { token } }),
  contactUnsubscribe: (token) => customerApiClient.post('/api/lg/contact-consents/unsubscribe', { token }),
  revealVoucherDownload: (secureToken) => customerApiClient.get(`/api/lg/reveal/${secureToken}/voucher-download`), // 27 Nov 2026: same check through a Gift link
  // Voucher Strategy 1.0: the purchase-specific terms page. Needs no account.
  giftTerms: (termsToken) => customerApiClient.get(`/api/lg/gift-terms/${termsToken}`),
  // Item 7 (pre-reveal page) — sender/recipient/message only; never the
  // gift's name/image/value/QR/code. Fetched on landing; the full `reveal`
  // call above is only made once the recipient actually taps Unwrap.
  revealTeaser: (secureToken) => customerApiClient.get(`/api/lg/reveal/${secureToken}/teaser`),
  // Gift security (7 Dec 2026): the recipient enters the shared Gift's Receipt code -> { access_token, expires_at } for this device
  verifyReceiptCode: (secureToken, code) => customerApiClient.post(`/api/lg/reveal/${secureToken}/receipt-code`, { code }),
  // 23 Nov 2026 purchase flow: a Self Receive Gift's Reveal-only share link (the Reveal, never the QR / Gift code / ownership).
  revealShare: (shareToken) => customerApiClient.get(`/api/lg/reveal-share/${encodeURIComponent(shareToken)}`),
  // 30 Nov 2026: the Reveal recipient opened the emailed link (marks the Reveal only, never the Gift)
  revealShareOpened: (shareToken) => customerApiClient.post(`/api/lg/reveal-share/${encodeURIComponent(shareToken)}/opened`),
  // Home Delivery (migration 227): the recipient's delivery request through the original Gift link (no account needed).
  revealDelivery: (secureToken) => customerApiClient.get(`/api/lg/reveal/${secureToken}/delivery`),
  createRevealDelivery: (secureToken, body) => customerApiClient.post(`/api/lg/reveal/${secureToken}/delivery`, body),
  cancelRevealDelivery: (secureToken, body) => customerApiClient.post(`/api/lg/reveal/${secureToken}/delivery/cancel`, body), // answer 14
  lookupRevealDeliveryAddress: (secureToken, postcode, houseNumber) => customerApiClient.get(`/api/lg/reveal/${secureToken}/delivery/address`, { params: { postcode, house_number: houseNumber } }),
  // Home Delivery: is this four-digit postcode inside the restaurant's delivery area? (yes / no only)
  giftDeliveryCheck: (giftId, pc4) => customerApiClient.get(`/api/lg/gifts/${giftId}/delivery-check`, { params: { pc4 } }),

  // Reviews (TASK 19 — token-gated, guest-accessible)
  reviewContext: (reviewToken) => customerApiClient.get(`/api/lg/reviews/${reviewToken}`),
  submitReview: (reviewToken, body) => customerApiClient.post(`/api/lg/reviews/${reviewToken}`, body),

  // TASK 31 — Profile / Account Details / Settings
  me: () => customerApiClient.get('/api/customer/me'), // LC-shared endpoint (customer.controller.js) — a genuine identity read, reused rather than duplicated
  updateProfile: (fields) => customerApiClient.patch('/api/lg/me/profile', fields),
  getSettings: () => customerApiClient.get('/api/lg/me/settings'),
  updateSettings: (fields) => customerApiClient.patch('/api/lg/me/settings', fields),

  // Privacy choices (2026-09-21) — both pre-existing, real LC-shared
  // endpoints (customer.controller.js / customer.address.controller.js),
  // not previously wrapped on the frontend. `deleteAccount` does not delete
  // anything immediately — it files a pending request for admin review (see
  // that controller's own doc comment); `clearActiveAddress` removes the
  // one real piece of precise location data this app persists server-side
  // (session-scoped "currently in use" address, distinct from named
  // `saved_addresses`, which this page does not touch).
  deleteAccount: (fields) => customerApiClient.delete('/api/customer/me', { data: fields }),
  clearActiveAddress: () => customerApiClient.delete('/api/customer/active-address'),

  // TASK 32R follow-up — the LG CMS as the live, real source of UI copy
  // (see LocalizationProvider.jsx's own doc comment for the non-blocking
  // design: this is fetched in the background, never gates rendering).
  cms: (locale) => customerApiClient.get('/api/lg/cms', { params: { locale } }),

  // Menu — public read-only price list page (no auth required).
  locationMenu: (locationId) => customerApiClient.get(`/api/lg/locations/${locationId}/menu`),

  // Review-doc item 7 ("Gift Calendar") — getCalendar is guest-viewable
  // (holidays only); everything else requires a real account. `month`
  // ("YYYY-MM", direct user request for a real month-grid view) returns
  // every occurrence in that whole month; omitted = "what's coming up next".
  getCalendar: (month) => customerApiClient.get('/api/lg/calendar', { params: month ? { month } : undefined }),
  // LocalGifts 1.0 section 9: people are created once and reused by every occasion and every year.
  listPeople: () => customerApiClient.get('/api/lg/me/calendar/people'),
  createPerson: (body) => customerApiClient.post('/api/lg/me/calendar/people', body),
  updatePerson: (personId, body) => customerApiClient.patch(`/api/lg/me/calendar/people/${personId}`, body),
  deletePerson: (personId) => customerApiClient.delete(`/api/lg/me/calendar/people/${personId}`),
  // The in-app Gift Calendar reminders live in the customer's activity feed (type lg_calendar_reminder).
  listCalendarReminders: () => customerApiClient.get('/api/activities', { params: { type: 'lg_calendar_reminder', limit: 20 } }),
  markActivityRead: (id) => customerApiClient.post(`/api/activities/${id}/read`),
  markAllActivitiesRead: () => customerApiClient.post('/api/activities/read-all'),
  listPersonalDates: () => customerApiClient.get('/api/lg/me/calendar/dates'),
  createPersonalDate: (body) => customerApiClient.post('/api/lg/me/calendar/dates', body),
  updatePersonalDate: (dateId, body) => customerApiClient.patch(`/api/lg/me/calendar/dates/${dateId}`, body),
  deletePersonalDate: (dateId) => customerApiClient.delete(`/api/lg/me/calendar/dates/${dateId}`),
  getHolidayPreferences: () => customerApiClient.get('/api/lg/me/calendar/holiday-preferences'),
  setHolidayPreference: (holidayId, enabled) => customerApiClient.put(`/api/lg/me/calendar/holiday-preferences/${holidayId}`, { enabled }),
  getReminderSettings: () => customerApiClient.get('/api/lg/me/calendar/reminder-settings'),
  updateReminderSettings: (body) => customerApiClient.patch('/api/lg/me/calendar/reminder-settings', body),
};

