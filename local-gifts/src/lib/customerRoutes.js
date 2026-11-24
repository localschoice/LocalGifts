/**
 * src/lib/customerRoutes.js — TASK 22, Part 2. The canonical spec §3 route
 * key → real URL mapping for the customer app. `docs/LG_USER_APP_GUIDE.md`'s
 * own route table and every stub page's mock image are both generated/read
 * from this one file (scripts/generate-customer-stubs.mjs) — kept in one
 * place so app code and docs can never silently drift apart. `mock`
 * filenames verified directly against the real `public/lg-mock/` listing,
 * not assumed from the spec's own screen numbering (which does not exactly
 * match the shipped filenames — e.g. spec screen "checkout.payment" is
 * numbered 008 in both, but "checkout.success.sent" is spec screen 009
 * while its mock file is `009_07A_Confirmation_Sent.png`, an internal
 * mock-deck numbering that doesn't line up 1:1 with §3's own IDs past
 * screen 004 — filenames below are copy-pasted from a real `ls`, not
 * pattern-guessed).
 *
 * Consolidation pattern, applied consistently (stated once, here, not
 * repeated ad hoc per route): a spec screen ID that is really a TYPE or
 * STATUS variant of another screen (e.g. gift.offer/gift.value — the same
 * gift, just rendered differently by its `type`) shares ONE real URL with
 * its sibling(s), rendered conditionally at runtime — never a separate
 * static route per variant, since which variant applies is only knowable
 * from real data, not from the URL alone. Every screen listed below still
 * gets its own row (so the spec's full 55-screen count is traceable), but
 * `url` repeats across siblings that share one route. Tab-shaped groups
 * (Discover Gifts/Places/Search, My Gifts Active/Used, Given
 * All/Scheduled, Favorites Gifts/Places) get one URL per tab — the base
 * URL is always the spec's own stated default tab (§2/§20.1) — rather than
 * a single URL with query-param tab state, matching how the spec itself
 * numbers each tab as its own distinct screen ID.
 *
 * `guestAccessible: false` marks the screens that need a real signed-in
 * customer session — matches exactly what TASK 20's backend already
 * requires (`requireCustomerAuth`-gated `GET /api/lg/me/gifts` /
 * `GET /api/lg/me/given`, the claim endpoint) — not a separately-invented
 * policy. Guest-accessible screens are the spec's own explicit
 * guarantees: §8 guest checkout, §10 token-gated reveal, §14 token-gated
 * review, plus Discover/Gift/Place detail (no auth concept applies there
 * at all).
 */

export const CUSTOMER_ROUTES = [
  // ── Discover (§20.1: default tab = Gifts, Haarlem, 10km) ──────────────
  // real: true (TASK 23) — hand-built real pages, excluded from the generator.
  { screenId: '001',  routeKey: 'discover.gifts',    url: '/discover',           mock: '001_01A_Discover_Gifts.png',      title: 'Discover — Gifts',    guestAccessible: true, real: true },
  { screenId: '001B', routeKey: 'discover.places',   url: '/discover/places',    mock: '001B_01B_Discover_Places.png',    title: 'Discover — Places',   guestAccessible: true, real: true },
  { screenId: '001C', routeKey: 'discover.search',   url: '/discover/search',    mock: '001C_01C_Discover_Search.png',    title: 'Discover — Search',   guestAccessible: true, real: true },
  { screenId: '037',  routeKey: 'discover.filters',  url: '/discover/filters',   mock: '037_K01_Filter_and_Sort.png',     title: 'Filter & Sort',       guestAccessible: true, real: true },
  { screenId: '038',  routeKey: 'discover.location', url: '/discover/location',  mock: '038_K02_Location_and_Radius.png', title: 'Location & Radius',   guestAccessible: true, real: true },

  // ── Gift / Place detail (type-consolidated — see file header) ─────────
  { screenId: '002', routeKey: 'gift.offer',   url: '/gift/[id]',  mock: '002_02_Gift_Detail_Offer.png', title: 'Gift Detail — Offer', guestAccessible: true, real: true },
  { screenId: '003', routeKey: 'gift.value',   url: '/gift/[id]',  mock: '003_03_Gift_Detail_Value.png', title: 'Gift Detail — Value', guestAccessible: true, real: true },
  { screenId: '004', routeKey: 'place.detail', url: '/place/[id]', mock: '004_04_Place_Detail.png',      title: 'Place Detail',        guestAccessible: true, real: true },

  // ── Checkout (§7/§8 — guest checkout always works, TASK 18's CheckoutIntent) ──
  // real: true (TASK 25) — hand-built real pages.
  //
  // ⚠️ TASK 25 correction to 009/010/011's own TASK 22 stub mapping: those
  // three were originally keyed by giftId (`/checkout/[giftId]/success/...`,
  // matching 005-008's own shape) — but `payCheckoutIntent`'s real Mollie
  // `redirectUrl` only ever carries `payment_id` in its query string (Mollie
  // itself supplies no way to also carry a giftId back), so a giftId-keyed
  // confirmation URL is unreachable from a real payment redirect. Corrected
  // to ONE real, payment_id-keyed URL (`/checkout/thank-you`, a type-
  // consolidated route exactly like `gift.offer`/`gift.value` share one URL)
  // — which variant to render is decided live from what
  // `GET /api/lg/checkout/:payment_id/status` reports (`is_gift`/
  // `delivery_mode`, added by this same task), not from the URL. See
  // CURRENT_TASK_PROMPT.md's own "A real routing mismatch" section — this
  // is that fix, stated plainly as a correction, not a silent edit.
  { screenId: '005', routeKey: 'checkout.personalise.now',    url: '/checkout/[giftId]/personalise/now',    mock: '005_05A_Personalise_Send_Now.png',   title: 'Personalise — Send now',   guestAccessible: true, real: true },
  { screenId: '006', routeKey: 'checkout.personalise.later',  url: '/checkout/[giftId]/personalise/later',  mock: '006_05B_Personalise_Send_Later.png', title: 'Personalise — Send later', guestAccessible: true, real: true },
  { screenId: '007', routeKey: 'checkout.personalise.self',   url: '/checkout/[giftId]/personalise/self',   mock: '007_05C_Personalise_Myself.png',     title: 'Personalise — Myself',     guestAccessible: true, real: true },
  { screenId: '008', routeKey: 'checkout.payment',            url: '/checkout/[giftId]/payment',            mock: '008_06_Payment.png',                 title: 'Payment',                   guestAccessible: true, real: true },
  { screenId: '009', routeKey: 'checkout.success.sent',       url: '/checkout/thank-you',                   mock: '009_07A_Confirmation_Sent.png',      title: 'Confirmation — Sent',       guestAccessible: true, real: true },
  { screenId: '010', routeKey: 'checkout.success.scheduled',  url: '/checkout/thank-you',                   mock: '010_07B_Confirmation_Scheduled.png', title: 'Confirmation — Scheduled',  guestAccessible: true, real: true },
  { screenId: '011', routeKey: 'checkout.success.self',       url: '/checkout/thank-you',                   mock: '011_07C_Confirmation_Myself.png',    title: 'Confirmation — Myself',     guestAccessible: true, real: true },

  // ── Given (sender-side — needs a real session) — real: true (TASK 28) ──
  { screenId: '012', routeKey: 'given.list',              url: '/my-gifts/given',                mock: '012_08_Given_Overview.png',        title: 'Given overview',            guestAccessible: false, real: true },
  { screenId: '013', routeKey: 'given.scheduled',         url: '/my-gifts/given/scheduled',      mock: '013_08A_Given_Scheduled.png',      title: 'Given — Scheduled',         guestAccessible: false, real: true },
  { screenId: '014', routeKey: 'given.sent',              url: '/given/[instanceId]',            mock: '014_09A_Given_Gift_Sent.png',      title: 'Given Gift — Sent',         guestAccessible: false, real: true },
  { screenId: '015', routeKey: 'given.scheduled.detail',  url: '/given/[instanceId]',            mock: '015_09B_Given_Gift_Scheduled.png', title: 'Given Gift — Scheduled',    guestAccessible: false, real: true },
  { screenId: '053', routeKey: 'gift.cancel',             url: '/given/[instanceId]/cancel',     mock: '053_K17_Cancel_Confirmation.png',  title: 'Cancel Scheduled Delivery', guestAccessible: false, real: true },
  { screenId: '054', routeKey: 'gift.resend',             url: '/given/[instanceId]/resend',     mock: '054_K18_Resend_Confirmation.png',  title: 'Resend Gift',               guestAccessible: false, real: true },
  { screenId: '055', routeKey: 'gift.reschedule',         url: '/given/[instanceId]/reschedule', mock: '055_K19_Reschedule_Confirmation.png', title: 'Reschedule Gift',        guestAccessible: false, real: true },

  // ── Receive / Reveal (§10 — token-gated, guest-accessible by design) ──
  // Path prefix `/gifts/reveal/...`, not `/reveal/...` — REQUIRED, not a
  // style choice: BACKEND/lib/email.js:sendLgGiftReceivedEmail already
  // builds real recipient emails as `${FRONTEND_URL}/gifts/reveal/${secureToken}`
  // (confirmed by reading the real, live template — this task can't change
  // backend code, so the frontend route must match what's already being
  // emailed, not the other way around).
  // real: true (TASK 26) — hand-built real pages.
  { screenId: '016', routeKey: 'receive.landing',      url: '/gifts/reveal/[token]',      mock: '016_10_Gift_Received_Landing.png', title: 'Gift Received Landing', guestAccessible: true, real: true },
  { screenId: '017', routeKey: 'receive.reveal.offer', url: '/gifts/reveal/[token]/gift', mock: '017_11A_Gift_Reveal_Offer.png',    title: 'Gift Reveal — Offer',   guestAccessible: true, real: true },
  { screenId: '018', routeKey: 'receive.reveal.value', url: '/gifts/reveal/[token]/gift', mock: '018_11B_Gift_Reveal_Value.png',    title: 'Gift Reveal — Value',   guestAccessible: true, real: true },

  // ── My Gifts (owned — needs a real session, TASK 20 GET /api/lg/me/gifts) ──
  { screenId: '019', routeKey: 'mygift.offer',         url: '/my-gifts/[instanceId]',     mock: '019_12_My_Gift_Offer.png',      title: 'My Gift, Offer',      guestAccessible: false },
  { screenId: '020', routeKey: 'mygift.offer.use',     url: '/my-gifts/[instanceId]/use', mock: '020_13_Use_Gift_Offer.png',     title: 'Use Gift, Offer',     guestAccessible: false },
  { screenId: '021', routeKey: 'mygift.value',         url: '/my-gifts/[instanceId]',     mock: '021_14_My_Gift_Value.png',      title: 'My Gift, Value',      guestAccessible: false },
  { screenId: '022', routeKey: 'mygift.value.use',     url: '/my-gifts/[instanceId]/use', mock: '022_15_Use_Gift_Value.png',     title: 'Use Gift, Value',     guestAccessible: false },
  { screenId: '023', routeKey: 'mygift.value.partial', url: '/my-gifts/[instanceId]',     mock: '023_16_Value_Partially_Used.png', title: 'Value partially used', guestAccessible: false },
  { screenId: '024', routeKey: 'mygift.offer.used',    url: '/my-gifts/[instanceId]',     mock: '024_17A_Offer_Fully_Used.png',  title: 'Offer fully used',     guestAccessible: false },
  { screenId: '025', routeKey: 'mygift.value.used',    url: '/my-gifts/[instanceId]',     mock: '025_17B_Value_Fully_Used.png',  title: 'Value fully used',     guestAccessible: false },
  // UXUI pack §13 — these two routes were restructured into 4 real tabs
  // (Received/Bought/Given/History); URLs updated below to the real
  // current destinations. `/my-gifts/used` now redirects to
  // `/my-gifts/history` (not a 1:1 rename — History also covers terminal
  // Given/received Gifts "Used" never did).
  { screenId: '026', routeKey: 'mygifts.received',     url: '/my-gifts',                  mock: '026_18A_My_Gifts_Active.png',   title: 'My Gifts, Received',  guestAccessible: false },
  { screenId: '027', routeKey: 'mygifts.history',      url: '/my-gifts/history',          mock: '027_18B_My_Gifts_Used.png',     title: 'My Gifts, History',   guestAccessible: false },
  // Status-variant read-only state screens — conditionally rendered by
  // /my-gifts/[instanceId] itself (expired/refunded/used are My-Gifts-side
  // statuses) or /given/[instanceId] (scheduled is a Given-side, pre-delivery
  // status — a recipient can't view a gift that hasn't been revealed yet,
  // REVEALABLE_STATUSES excludes 'scheduled', confirmed in TASK 17/21).
  { screenId: '049', routeKey: 'gift.scheduled', url: '/given/[instanceId]',    mock: '049_K13_Scheduled_Gift.png',    title: 'Scheduled Gift',    guestAccessible: false, real: true },
  { screenId: '050', routeKey: 'gift.expired',   url: '/my-gifts/[instanceId]', mock: '050_K14_Gift_Expired.png',      title: 'Gift Expired',      guestAccessible: false },
  { screenId: '051', routeKey: 'gift.refunded',  url: '/my-gifts/[instanceId]', mock: '051_K15_Gift_Refunded.png',     title: 'Gift Refunded',     guestAccessible: false },
  { screenId: '052', routeKey: 'gift.used',      url: '/my-gifts/[instanceId]', mock: '052_K16_Gift_Already_Used.png', title: 'Gift Already Used', guestAccessible: false },

  // ── Favorites (needs a real session — likes are customer_id-scoped) ───
  { screenId: '028', routeKey: 'favorites.gifts',  url: '/favorites',        mock: '028_19A_Favorites_Gifts.png',  title: 'Favorites — Gifts',  guestAccessible: false, real: true },
  { screenId: '029', routeKey: 'favorites.places', url: '/favorites/places', mock: '029_19B_Favorites_Places.png', title: 'Favorites — Places', guestAccessible: false, real: true },

  // ── Auth (§13 — always guest-accessible, that's the point) ────────────
  // real: true — hand-built real pages (Part 1's own auth mechanism, not
  // stub content), excluded from scripts/generate-customer-stubs.mjs's
  // output so re-running the generator never overwrites them.
  { screenId: '030', routeKey: 'auth.signin', url: '/sign-in',         mock: '030_20A_Sign_In.png',        title: 'Sign in',         guestAccessible: true, real: true },
  { screenId: '031', routeKey: 'auth.create', url: '/sign-up',         mock: '031_20B_Create_Account.png', title: 'Create account',  guestAccessible: true, real: true },
  { screenId: '047', routeKey: 'auth.forgot', url: '/forgot-password', mock: '047_K11_Forgot_Password.png', title: 'Forgot Password', guestAccessible: true, real: true },
  { screenId: '048', routeKey: 'auth.reset',  url: '/reset-password',  mock: '048_K12_Reset_Password.png',  title: 'Reset Password',  guestAccessible: true, real: true },

  // ── Profile / Support (needs a real session — account-scoped data) ────
  { screenId: '032', routeKey: 'profile.home',     url: '/profile',          mock: '032_21_Profile.png',          title: 'Profile',         guestAccessible: false, real: true },
  { screenId: '033', routeKey: 'profile.details',  url: '/profile/details',  mock: '033_22_Account_Details.png',  title: 'Account details', guestAccessible: false, real: true },
  { screenId: '034', routeKey: 'profile.settings', url: '/profile/settings', mock: '034_23_Settings.png',         title: 'Settings',        guestAccessible: false, real: true },
  { screenId: '035', routeKey: 'support',          url: '/support',          mock: '035_24_Help_and_Support.png', title: 'Help & Support',  guestAccessible: true, real: true }, // reasonably guest-reachable even pre-account

  // ── Review (§14 — token-gated, guest-accessible) ────────────────────────
  // Path prefix `/gifts/review/...` — same reasoning as reveal above:
  // BACKEND/lib/email.js's review-invite email already builds
  // `${FRONTEND_URL}/gifts/review/${reviewToken}` (confirmed by reading
  // the real template), so the route must match it.
  { screenId: '036', routeKey: 'review', url: '/gifts/review/[reviewToken]', mock: '036_25_Review_After_Use.png', title: 'Review after use', guestAccessible: true, real: true },

  // ── Shared states (§16 — primarily rendered INLINE within their real
  // host screen; each also gets its own dedicated stub route here, per
  // this task's own instruction that every §3 route resolves for real —
  // see docs/LG_USER_APP_GUIDE.md for which host screen each embeds in) ──
  { screenId: '039', routeKey: 'state.empty_results',   url: '/state/empty-results',   mock: '039_K03_Empty_Results.png',     title: 'Empty Results',     guestAccessible: true },
  { screenId: '040', routeKey: 'state.empty_favorites', url: '/state/empty-favorites', mock: '040_K04_No_Favorites.png',      title: 'No Favorites',      guestAccessible: true },
  { screenId: '041', routeKey: 'state.empty_mygifts',   url: '/state/empty-my-gifts',  mock: '041_K05_No_My_Gifts.png',       title: 'No My Gifts',       guestAccessible: true },
  { screenId: '042', routeKey: 'state.loading',         url: '/state/loading',         mock: '042_K06_Loading.png',           title: 'Loading',           guestAccessible: true },
  { screenId: '043', routeKey: 'state.error',           url: '/state/error',           mock: '043_K07_Generic_Error.png',     title: 'Generic Error',     guestAccessible: true },
  { screenId: '044', routeKey: 'state.invalid_link',    url: '/state/invalid-link',    mock: '044_K08_Invalid_Gift_Link.png', title: 'Invalid Gift Link', guestAccessible: true },
  { screenId: '045', routeKey: 'state.payment_failed',  url: '/state/payment-failed',  mock: '045_K09_Payment_Failed.png',    title: 'Payment Failed',    guestAccessible: true },
  { screenId: '046', routeKey: 'state.delivery_failed', url: '/state/delivery-failed', mock: '046_K10_Delivery_Failed.png',   title: 'Delivery Failed',   guestAccessible: true },
];

export function getRouteByKey(routeKey) {
  return CUSTOMER_ROUTES.find((r) => r.routeKey === routeKey);
}
