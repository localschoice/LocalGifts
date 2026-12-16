/**
 * routes/lg.js
 *
 * Localgifts (LG) public routes — discovery, checkout, and the recipient
 * reveal page. No authentication anywhere in this file; see BACKEND/LOCALGIFTS_PLAN.md
 * §5 for the full endpoint plan (staff/merchant/admin routes are separate files).
 *
 * Routes:
 *   GET   /api/lg/gifts                       → Discover feed (Gifts) — TASK 21: location/distance, sort, filters, search
 *   GET   /api/lg/places                       → Discover feed (Places) — new, TASK 21
 *   GET   /api/lg/reference-location           → Haarlem's real reference coordinates — new, TASK 21
 *   GET   /api/lg/cities                       → real "Haarlem & Coast" city list — UXUI pack §15 (Preferences)
 *   GET   /api/lg/gifts/:id                    → Gift Detail
 *   GET   /api/lg/locations/:id                → LG-scoped business page
 *   GET   /api/lg/occasions                    → Gift Reveal V10 occasion picker (61 occasions, 9 categories)
 *   GET   /api/lg/home/carousels               → #37 homepage carousels { seasonal, evergreen } (migration 238)
 *   GET   /api/lg/give/taxonomy                → Give taxonomy (Categories/Preferences/Occasions) — TASK 1, track 01
 *   GET   /api/lg/give/results                 → Give results (Step 3 tiers/ranking/over-budget) — TASK 3, track 01
 *   GET   /api/lg/give/places                  → Give "Find a place" search (Step 2A) — TASK 3, track 01
 *   GET   /api/lg/card-templates               → the Gift Card templates + card moments (LocalGifts 1.0 §6, A1)
 *   GET   /api/lg/calendar                     → Gift Calendar moments (review-doc item 7) — guest-viewable, optionalCustomerAuth; ?month=YYYY-MM for a full month-grid view
 *   POST  /api/lg/checkout/intent              → create a CheckoutIntent (Personalise screens)
 *   PATCH /api/lg/checkout/intent/:intent_id   → update the same intent (mode changes — TASK 18)
 *   GET   /api/lg/checkout/intent/:intent_id   → resume/poll an intent
 *   POST  /api/lg/checkout/intent/:intent_id/pay → create the (one) Mollie payment for it
 *   GET   /api/lg/checkout/payment-methods     → Mollie methods enabled for one-off EUR payments
 *   GET   /api/lg/checkout/:payment_id/status  → confirmation-page poll
 *   GET   /api/lg/gift-terms/:terms_token      → purchased terms of one issued Gift
 *   GET   /api/lg/reveal/:secure_token         → recipient reveal (full — only called after Unwrap)
 *   GET   /api/lg/reveal/:secure_token/teaser  → pre-reveal teaser (item 7) — sender/recipient/message only for a live gift
 *   GET   /api/lg/reviews/:review_token        → review-form context
 *   POST  /api/lg/reviews/:review_token        → submit review
 *   POST  /api/lg/redeem-pin/verify            → exchange a location's Redeem PIN for a session token (Phase 2, TASK 6)
 *
 * TASK 18 replaced the old single-call `POST /api/lg/checkout` with the
 * intent lifecycle above — see controllers/lg.checkout.controller.js's own
 * header comment and API_DOCS_LG.md §5 for the real-behavior-change callout.
 */

import { getGive3Match, getGive3Counts } from '../controllers/lg.give3.controller.js';
import { getVoorJouSuggestionsHandler } from '../controllers/lg.voorJou.controller.js';
import { listCardTemplates, listCardMoments, DEFAULT_CARD_CODE } from '../services/lg.cardTemplates.service.js';
import { getGive3Taxonomy } from '../services/lg.give3.taxonomy.service.js';
import { listOccasionPicker } from '../services/lg.revealOccasion.service.js';
import { Router } from 'express';
import { postEarlyAccess, getEarlyAccessUnsubscribe, postLocalTip } from '../controllers/lg.comingSoon.controller.js';
import { getPublicWebsitePhase } from '../controllers/websitePhase.controller.js';
import { publicFormThrottle } from '../middleware/publicFormThrottle.js';
import { getGiftTerms } from '../controllers/lg.public.controller.js';
import { getRegionsHandler } from '../controllers/lg.regions.controller.js';
import { getStatus as kidsStatus } from '../controllers/kids.controller.js';
import { getDiscoverGifts, getDiscoverPlaces, getReferenceLocation, getCities, getMarketingQR, getGiftDetail, getLocationPage, getReveal, getRevealTeaser, getRevealShare, markRevealShareOpenedHandler, getRevealVoucherDownload } from '../controllers/lg.public.controller.js';
import {
  createCheckoutIntent,
  updateCheckoutIntent,
  getCheckoutIntent,
  payCheckoutIntent,
  lgCheckoutStatus,
  getCheckoutPaymentMethods,
} from '../controllers/lg.checkout.controller.js';
import {
  createCardCheckoutIntent,
  updateCardCheckoutIntent,
  getCardCheckoutIntent,
  payCardCheckoutIntent,
  cardCheckoutStatus,
} from '../controllers/lg.cardCheckout.controller.js';
import { getCardDenominations, getCardReveal, getCardRevealTeaser } from '../controllers/lg.card.controller.js';
import { requireLgCardEnabled } from '../middleware/requireLgCardEnabled.js';
import { getReview, postReview, getLocationReviewAccessHandler } from '../controllers/lg.review.controller.js';
import { verify as verifyRedeemPin } from '../controllers/lg.redeemPin.controller.js';
import { getTaxonomy as getGiveTaxonomy } from '../controllers/lg.give.controller.js';
import { getLocationMenu } from '../controllers/lg.menu.controller.js';
import { getCalendar } from '../controllers/giftCalendar.controller.js';
import { optionalCustomerAuth } from '../middleware/optionalCustomerAuth.js';
import { requireIdempotencyKey } from '../middleware/requireIdempotencyKey.js';
import { IDEMPOTENT_COMMAND } from '../constants/idempotency.js';
import { getVibes, getWrappedStory, putWrappedStory, getIntentVideoPlayback } from '../controllers/lg.wrapped.controller.js';
import { resolveUploadActor, startVideoUpload, completeVideoUpload } from '../services/wrapped.video.service.js';

import * as homeDelivery from '../controllers/lg.homeDelivery.controller.js';
import * as occasionPages from '../controllers/lg.occasionPages.controller.js';
import * as homeCarousels from '../controllers/lg.homeCarousels.controller.js';
import * as discoverThemes from '../controllers/lg.discoverThemes.controller.js';
import { memoryRateLimit } from '../middleware/memoryRateLimit.js';
import { getRevealRedemptionStatus } from '../controllers/lg.redemptionStatus.controller.js';
import * as contactConsent from '../controllers/lg.contactConsent.controller.js';
import { requireGiftLinkAccess } from '../middleware/requireGiftLinkAccess.js';
import { postReceiptCode } from '../controllers/lg.giftReceiptCode.controller.js';
import { getSharedWishlist } from '../controllers/lg.wishlist.controller.js';
import * as invites from '../controllers/lg.invites.controller.js';

const router = Router();
const deliveryBrake = memoryRateLimit({ windowMs: 10 * 60 * 1000, max: 60 });
// Additional task #3 (30 Nov): the Gift link's QR screen polls every few seconds while visible (~150 calls per 10 minutes per tab).
const redemptionStatusBrake = memoryRateLimit({ windowMs: 10 * 60 * 1000, max: 600 });
// Gift security (7 Dec 2026): a coarse per-address brake in front of the Receipt code check (the real limits are per Gift + per IP in the DB).
const receiptCodeBrake = memoryRateLimit({ windowMs: 10 * 60 * 1000, max: 60 });
const wishlistShareBrake = memoryRateLimit({ windowMs: 10 * 60 * 1000, max: 120 });
// Invite V2 (1 Dec 2026): public invitation reads and RSVP writes, per IP.
const inviteReadBrake = memoryRateLimit({ windowMs: 10 * 60 * 1000, max: 300 });
const inviteRespondBrake = memoryRateLimit({ windowMs: 10 * 60 * 1000, max: 20 });
const inviteEditBrake = memoryRateLimit({ windowMs: 10 * 60 * 1000, max: 60 });

// LocalGifts 1.0 section 7 (Video). The video no longer passes through this server (the API runs as a serverless function with a ~4.5 MB request
// cap, so a real video could never reach it): the browser uploads straight to private storage with a single-use signed link, then asks us to
// validate the stored file. Both calls need a signed-in customer or the id of an open checkout intent (the capability guest checkout runs on).
// Only a validated video (status 'ready') gets a URL that counts for the EUR 0.99 fee. See services/wrapped.video.service.js.
function videoUploadHandler(run) {
  return async (req, res) => {
    try {
      const actor = await resolveUploadActor({ customerId: req.customer?.customerId ?? null, intentId: req.body?.intent_id ?? null });
      return res.status(200).json(await run(req, actor));
    } catch (err) {
      if (err.status && err.code) return res.status(err.status).json({ error: err.code, message: err.message });
      console.error('[lg] video upload error:', err);
      return res.status(500).json({ error: 'upload_failed', message: 'Video upload failed' });
    }
  };
}
router.post('/video-upload/start', optionalCustomerAuth, videoUploadHandler((req, actor) => startVideoUpload({ actor, mimeType: req.body?.content_type, sizeBytes: Number(req.body?.size_bytes) })));
router.post('/video-upload/complete', optionalCustomerAuth, videoUploadHandler((req, actor) => completeVideoUpload({ actor, assetId: req.body?.asset_id })));

router.get('/gifts', getDiscoverGifts);
// Give Home V15 (migration 229): Admin-managed occasion pages (Kerst | Verjaardag | Bedankje) and their eligible linked Gifts.
router.get('/occasion-pages', occasionPages.listPublic);
router.get('/occasion-pages/:key', occasionPages.getPublic);
// #37 (migration 238): the two homepage Gift carousels (seasonal by Amsterdam date + evergreen), eligible LIVE Gifts in Admin order.
router.get('/home/carousels', homeCarousels.getPublic);
router.get('/voor-jou/suggestions', optionalCustomerAuth, getVoorJouSuggestionsHandler); // Haarlem pilot: Voor jou Gift suggestions (applied location, Q03 tie-break)
// Discover theme circles (migration 251): published themes of the selected region, only posts whose Gift is LIVE.
router.get('/discover/themes', discoverThemes.getPublic);
// Shoppable collections (brief 1 Dec 2026, #10, migration 259): one active story's collection page; Ontdek location / distance / sort only.
router.get('/collections/:slug', discoverThemes.getCollectionPublic);
router.get('/places', getDiscoverPlaces);
router.get('/reference-location', getReferenceLocation);
// Nationwide regions + places for the location selector (migration 252): region on/off is Admin's areas toggle.
router.get('/regions', getRegionsHandler);
// LocalGifts for Kids (migration 270): is the Kids world open (globally / for a region)? Drives the "for kids." entry link.
router.get('/kids/status', kidsStatus);
// UXUI pack §15 ("Profile") — the real "Haarlem & Coast" city list for
// Preferences' location picker.
router.get('/cities', getCities);
router.get('/marketing-qr', getMarketingQR); // "LG - Review 300926.pdf" §4 — /business landing page's Day One QR
router.get('/gifts/:id', getGiftDetail);
router.get('/gifts/:id/delivery-check', deliveryBrake, homeDelivery.checkGiftPc4); // Home Delivery: is this PC4 in the delivery area (yes/no only)
router.get('/locations/:id', getLocationPage);
router.get('/locations/:id/menu', getLocationMenu);
router.get('/locations/:id/review-access', optionalCustomerAuth, getLocationReviewAccessHandler); // Store Page "Schrijf een review" (27 Nov 2026)

// Give (track 01, TASK 1) — read-only taxonomy source for the customer
// flow's Step 1/2B. Admin CRUD is track 02's scope, not added here.
router.get('/give/taxonomy', getGiveTaxonomy);
// Gift Reveal V10: the occasions checkout offers (universal default, shortcuts, all 60 by category). Same Admin taxonomy as above.
router.get('/occasions', async (_req, res) => {
  try {
    res.set('Cache-Control', 'public, max-age=60');
    return res.json(await listOccasionPicker());
  } catch (err) {
    console.error('[lg] occasions error:', err);
    return res.status(500).json({ error: 'Could not load occasions' });
  }
});

// Give 2.0 + GMC R2 (Phase 2) - the new canonical taxonomy (9 goals, 19 subgoals, 30 Wishes, Met wie? options, refinements, cuisines), loaded
// dynamically from the give3_* tables. Read-only; Admin edits the data.
router.get('/give/counts3', getGive3Counts); // Give Step 2 live counts per option (10 Nov 2026), same rules as match3
router.get('/give/match3', getGive3Match); // Give 2.0 + GMC R2 matching (overall Top 3, Top 3 per main category, Best Match, above-budget alternative)
router.get('/give/taxonomy3', async (req, res, next) => {
  try {
    res.status(200).json(await getGive3Taxonomy());
  } catch (error) {
    next(error);
  }
});

// Give / GMC: the ONE matching endpoint is GET /api/lg/give/match3 above (Simplified gift mapping, 27 Oct 2026). The old results /
// results-by-category / match / places endpoints and the Give 2.0 wish engine are retired.

// LocalGifts 1.0 section 6, A1 - the Gift Card templates (titles, subtitles, suggested NL/EN messages, Moment/occasion suggestions) and the card moments.
// Public and read-only; Admin edits the data. Until migration 193 is applied there are simply no templates.
router.get('/card-templates', async (req, res, next) => {
  try {
    const [templates, moments] = await Promise.all([listCardTemplates(), listCardMoments()]);
    res.status(200).json({ templates, moments, default_template_code: DEFAULT_CARD_CODE });
  } catch (error) {
    if (/does not exist|schema cache/i.test(error.message ?? '')) return res.status(200).json({ templates: [], moments: [], default_template_code: DEFAULT_CARD_CODE });
    next(error);
  }
});

// Review-doc item 7 ("Gift Calendar") — guest-viewable (holidays only; a
// signed-in customer also gets their own personal dates + real gift
// status). optionalCustomerAuth, same posture as checkout/intent below.
router.get('/calendar', optionalCustomerAuth, getCalendar);

// optionalCustomerAuth: opportunistically sets buyer_profile_id when the
// buyer is already signed in — never required (§8: guest checkout always works).
router.get('/checkout/payment-methods', getCheckoutPaymentMethods);
router.post('/checkout/intent', optionalCustomerAuth, createCheckoutIntent);
router.patch('/checkout/intent/:intent_id', updateCheckoutIntent);
// Gift Wrapped 2.0 (#52 part B): story draft/preview for a Wrapped order, and the vibes offered.
router.get('/wrapped/vibes', getVibes);
router.get('/checkout/intent/:intent_id/wrapped', getWrappedStory);
router.put('/checkout/intent/:intent_id/wrapped', putWrappedStory);
router.get('/checkout/intent/:intent_id/video-playback', getIntentVideoPlayback);
router.get('/checkout/intent/:intent_id', getCheckoutIntent);
// The one real financial mutation in this flow — see constants/idempotency.js's
// PAY_CHECKOUT_INTENT doc comment for why create/update aren't gated the same way.
router.post('/checkout/intent/:intent_id/pay', requireIdempotencyKey(IDEMPOTENT_COMMAND.PAY_CHECKOUT_INTENT), payCheckoutIntent);

router.get('/checkout/:payment_id/status', lgCheckoutStatus);

// Review-doc item 6 ("LG Card") — same shape/posture as the gift checkout
// routes right above (optionalCustomerAuth, idempotent pay step).
router.get('/cards/denominations', requireLgCardEnabled, getCardDenominations);
router.post('/cards/checkout/intent', requireLgCardEnabled, optionalCustomerAuth, createCardCheckoutIntent);
router.patch('/cards/checkout/intent/:intent_id', requireLgCardEnabled, updateCardCheckoutIntent);
router.get('/cards/checkout/intent/:intent_id', requireLgCardEnabled, getCardCheckoutIntent);
router.post('/cards/checkout/intent/:intent_id/pay', requireLgCardEnabled, requireIdempotencyKey(IDEMPOTENT_COMMAND.PAY_CARD_CHECKOUT_INTENT), payCardCheckoutIntent);
router.get('/cards/checkout/:payment_id/status', requireLgCardEnabled, cardCheckoutStatus);
router.get('/cards/reveal/:secure_token/teaser', requireLgCardEnabled, getCardRevealTeaser);
router.get('/cards/reveal/:secure_token', requireLgCardEnabled, getCardReveal);

router.get('/gift-terms/:terms_token', getGiftTerms); // Voucher 1.0: the purchased terms; permanent, holds no credential
// Home Delivery (migration 227): the recipient's delivery request, through the original Gift link (no account).
// Gift security (7 Dec 2026): every Gift-link endpoint follows the Reveal's access rule (Receipt code session / owner only).
router.get('/reveal/:secure_token/delivery', requireGiftLinkAccess, homeDelivery.getRecipientDelivery);
router.post('/reveal/:secure_token/delivery', deliveryBrake, requireGiftLinkAccess, homeDelivery.createRecipientRequest);
router.post('/reveal/:secure_token/delivery/cancel', deliveryBrake, requireGiftLinkAccess, homeDelivery.cancelRecipientRequest); // answer 14: recipient cancels while still waiting
router.get('/reveal/:secure_token/delivery/address', deliveryBrake, requireGiftLinkAccess, homeDelivery.lookupRecipientAddress);
router.get('/reveal/:secure_token/teaser', getRevealTeaser);
router.post('/reveal/:secure_token/receipt-code', receiptCodeBrake, postReceiptCode); // Gift security: the recipient enters the Receipt code
router.get('/reveal/:secure_token/redemption-status', redemptionStatusBrake, requireGiftLinkAccess, getRevealRedemptionStatus); // additional task #3: success screen on the customer's phone
// Haarlem pilot (10 Dec 2026): Q04 contact permission after a redemption through the Gift link, and the no-login confirm / unsubscribe.
const contactConsentBrake = memoryRateLimit({ windowMs: 10 * 60 * 1000, max: 30 });
router.post('/reveal/:secure_token/redemption-confirmed', contactConsentBrake, requireGiftLinkAccess, contactConsent.postRevealRedemptionConfirmed);
router.post('/reveal/:secure_token/contact-question', contactConsentBrake, requireGiftLinkAccess, contactConsent.postRevealContactQuestion);
router.post('/reveal/:secure_token/contact-consent', contactConsentBrake, requireGiftLinkAccess, contactConsent.postRevealContactConsent);
router.post('/contact-consents/confirm', contactConsentBrake, contactConsent.postConfirmConsent);
router.get('/contact-consents/unsubscribe', contactConsentBrake, contactConsent.getUnsubscribe);
router.post('/contact-consents/unsubscribe', contactConsentBrake, contactConsent.postUnsubscribe);
router.get('/reveal/:secure_token/voucher-download', requireGiftLinkAccess, getRevealVoucherDownload); // 27 Nov 2026: current status checked on every card download
router.get('/reveal-share/:share_token', getRevealShare); // 23 Nov 2026: Self Receive Reveal-only link (no QR / code / claim)
router.post('/reveal-share/:share_token/opened', markRevealShareOpenedHandler); // 30 Nov 2026: Reveal recipient opened the emailed link (Reveal only)
router.get('/reveal/:secure_token', getReveal);
router.get('/wishlist-share/:token', wishlistShareBrake, getSharedWishlist); // Likes & Wishlist V3 (1 Dec 2026): public, no-store, noindex
// Invite V2 (1 Dec 2026): the format library and the guest side of an invitation (no account; never cached or indexed).
router.get('/invite-formats', inviteReadBrake, invites.getFormats);
router.get('/invite/:token', inviteReadBrake, invites.getPublic);
router.get('/invite/:token/response', inviteReadBrake, invites.getOwnResponse); // header X-Invite-Response-Token
router.post('/invite/:token/responses', inviteRespondBrake, invites.postResponse);
router.put('/invite/:token/response', inviteEditBrake, invites.putOwnResponse); // header X-Invite-Response-Token

router.get('/reviews/:review_token', getReview);
router.post('/reviews/:review_token', postReview);

// Redeem PIN (Phase 2, TASK 6) — no auth required to CALL this (that would
// be circular); the PIN itself is the credential, rate-limited per
// services/rateLimit.service.js.
router.post('/redeem-pin/verify', verifyRedeemPin);

// Review #30 - Coming Soon: Early Access sign-up, unsubscribe, and "Recommend a Local Favorite". No auth; the honeypot,
// validation and one-row-per-email/per-name+city rules live in services/lg.comingSoon.service.js.
router.post('/early-access', publicFormThrottle('early-access'), postEarlyAccess);
router.get('/early-access/unsubscribe', getEarlyAccessUnsubscribe);
router.post('/local-tips', publicFormThrottle('local-tips'), postLocalTip);

// W04 launch addendum - which phase the public website is in. Public read; only Admin can change it (routes/admin.js).
router.get('/website-phase', getPublicWebsitePhase);

export default router;
