import { Router } from "express";
import multer from "multer";
import { acceptInvite, register } from "../controllers/business.auth.controller.js";
import { listLocations, getSession, celebrateGoLive } from "../controllers/business.controller.js";
import { submit as submitOnboarding, storePreview, storePreviewReadOnly } from "../controllers/business.onboarding.controller.js";
import * as businessOffersController from "../controllers/business.offers.controller.js";
import * as businessAvailabilityController from "../controllers/business.availability.controller.js";
import * as businessOrdersController from "../controllers/business.orders.controller.js";
import * as businessPayoutsController from "../controllers/business.payouts.controller.js";
import * as businessLgPayoutsController from "../controllers/business.lgPayouts.controller.js";
import * as businessClaimsController from "../controllers/business.claims.controller.js";
import * as businessTeamController from "../controllers/business.team.controller.js";
import * as businessDealsController from "../controllers/business.deals.controller.js";
import * as businessProfileController from "../controllers/business.profile.controller.js";
import * as businessSettingsController from "../controllers/business.settings.controller.js";
import * as businessLgController from "../controllers/business.lg.controller.js";
import * as businessLgScanController from "../controllers/business.lg.scan.controller.js";
import * as businessCapabilitiesController from "../controllers/business.capabilities.controller.js";
import * as businessSubscriptionController from "../controllers/business.subscription.controller.js";
import * as businessRedeemPinController from "../controllers/business.redeemPin.controller.js";
import * as businessLgRefundController from "../controllers/business.lg.refund.controller.js";
import * as businessLgSalesController from "../controllers/business.lg.sales.controller.js";
import * as homeDeliveryController from "../controllers/lg.homeDelivery.controller.js";
import * as businessLgReviewsController from "../controllers/business.lg.reviews.controller.js";
import * as businessCustomersController from "../controllers/business.customers.controller.js";
import * as businessNotificationPreferencesController from "../controllers/business.notificationPreferences.controller.js";
import * as businessMenuController from "../controllers/business.menu.controller.js";
import * as businessGalleryController from "../controllers/business.gallery.controller.js";
import * as businessStoreMenuController from "../controllers/business.storeMenu.controller.js";
import * as businessPromoteController from "../controllers/business.promote.controller.js";
import * as businessLogoController from "../controllers/business.logo.controller.js";
import * as mollieConnectController from "../controllers/mollieConnect.controller.js";
import { requirePartnerAuth } from "../middleware/requirePartnerAuth.js";
import { requirePartnerPermission } from "../middleware/requirePartnerPermission.js";
import { requireBusinessCapability } from "../middleware/requireBusinessCapability.js";
import { requireActiveSubscription } from "../middleware/requireActiveSubscription.js";
import { requireIdempotencyKey } from "../middleware/requireIdempotencyKey.js";
import { requireRedeemAccess } from "../middleware/requireRedeemAccess.js";
import { CAPABILITY } from "../constants/businessCapabilities.js";
import { IDEMPOTENT_COMMAND } from "../constants/idempotency.js";
import { requireLgCardEnabled } from "../middleware/requireLgCardEnabled.js";

import { publicFormThrottle } from "../middleware/publicFormThrottle.js";
const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    if (["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Invalid file type"));
    }
  },
});

const uploadMiddleware = (req, res, next) => {
  upload.single("image")(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ error: "File exceeds 5MB limit" });
      }
      return res.status(400).json({ error: err.message });
    } else if (err) {
      return res.status(400).json({ error: err.message });
    }
    next();
  });
};

// A4 Photo Menu: a scanned menu can be larger than a gallery photo; same limit as the location-menu-photos bucket.
const menuPhotoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const menuPhotoUploadMiddleware = (req, res, next) => {
  menuPhotoUpload.single("image")(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ error: "image_too_large", message: "File exceeds 10MB limit" });
    }
    if (err) return res.status(400).json({ error: "upload_failed", message: err.message });
    next();
  });
};

router.post("/accept-invite", publicFormThrottle("business-accept-invite", { max: 10 }), acceptInvite);
// TASK 35 (Phase 8) — the ONE legitimate unauthenticated entry point into
// partner-space: self-registration. See business.auth.controller.js:register.
router.post("/register", publicFormThrottle("business-register", { max: 5 }), register);
// Ungated by page permission on purpose — the location list feeds the
// sidebar switcher every role needs regardless of which page it's on, and
// /me is how the frontend itself learns what it's allowed to see.
router.get("/locations", requirePartnerAuth, listLocations);
router.get("/me", requirePartnerAuth, getSession);

// Mollie Connect (8 Dec 2026): the business's own Mollie account. The callback is a browser redirect from Mollie (no session header).
router.get("/mollie/connect/callback", mollieConnectController.mollieConnectCallback);
router.get("/mollie", requirePartnerAuth, mollieConnectController.getMollieStatus);
router.post("/mollie/connect", requirePartnerAuth, mollieConnectController.startMollieConnect);
router.post("/mollie/sync", requirePartnerAuth, mollieConnectController.syncMollieConnection);
router.delete("/mollie", requirePartnerAuth, mollieConnectController.disconnectMollie);
// TASK 35 (Phase 8) Part C — draft/changes_required -> in_review.
router.post("/onboarding/submit", requirePartnerAuth, submitOnboarding);
// Direct user bug fix — marks the one-time "You're live!" celebration
// screen as seen, server-side (see business.controller.js:celebrateGoLive).
router.post("/onboarding/celebrate-go-live", requirePartnerAuth, celebrateGoLive);
// A3 - the private Store Page preview: owner only, read-only (see business.storePreview.service.js).
router.get("/onboarding/store-preview", requirePartnerAuth, storePreview);
router.all("/onboarding/store-preview", requirePartnerAuth, storePreviewReadOnly);

const requireMenu = requirePartnerPermission("menu");

// Offer categories
router.get("/locations/:locationId/offer-categories", requirePartnerAuth, requireMenu, businessOffersController.listOfferCategories);
router.post("/locations/:locationId/offer-categories", requirePartnerAuth, requireMenu, businessOffersController.createOfferCategory);
router.put("/locations/:locationId/offer-categories/:categoryId", requirePartnerAuth, requireMenu, businessOffersController.updateOfferCategory);
router.delete("/locations/:locationId/offer-categories/:categoryId", requirePartnerAuth, requireMenu, businessOffersController.deleteOfferCategory);

// Offers
router.get("/locations/:locationId/offers", requirePartnerAuth, requireMenu, businessOffersController.listOffers);
router.get("/locations/:locationId/offers/:offerId", requirePartnerAuth, requireMenu, businessOffersController.getOffer);
router.post("/locations/:locationId/offers", requirePartnerAuth, requireMenu, businessOffersController.createOffer);
router.put("/locations/:locationId/offers/:offerId", requirePartnerAuth, requireMenu, businessOffersController.updateOffer);
router.patch("/locations/:locationId/offers/:offerId/active", requirePartnerAuth, requireMenu, businessOffersController.toggleOfferActive);
router.patch("/locations/:locationId/offers/:offerId/availability", requirePartnerAuth, requireMenu, businessOffersController.toggleOfferAvailability);
router.delete("/locations/:locationId/offers/:offerId", requirePartnerAuth, requireMenu, businessOffersController.deleteOffer);
router.post("/locations/:locationId/offers/:offerId/image", requirePartnerAuth, requireMenu, uploadMiddleware, businessOffersController.uploadOfferImage);
router.delete("/locations/:locationId/offers/:offerId/image", requirePartnerAuth, requireMenu, businessOffersController.deleteOfferImage);

// Menu (LG price list) — open to any authenticated partner member,
// no separate permission gate (same rationale as profile routes).
router.get("/locations/:locationId/menu-categories", requirePartnerAuth, businessMenuController.getMenuCategoryOptions);
router.get("/locations/:locationId/menu-items", requirePartnerAuth, businessMenuController.listMenuItems);
router.post("/locations/:locationId/menu-items", requirePartnerAuth, businessMenuController.createMenuItem);
router.put("/locations/:locationId/menu-items/:itemId", requirePartnerAuth, businessMenuController.updateMenuItem);
router.patch("/locations/:locationId/menu-items/:itemId/toggle", requirePartnerAuth, businessMenuController.toggleMenuItem);
router.delete("/locations/:locationId/menu-items/:itemId", requirePartnerAuth, businessMenuController.deleteMenuItem);
router.post("/locations/:locationId/menu-items/:itemId/image", requirePartnerAuth, uploadMiddleware, businessMenuController.uploadMenuItemImage);

// A4 Menu & Prices. Photo Menu (no review) and Structured Menu (draft -> Admin review). Same open-to-any-member rule as the list above.
router.get("/locations/:locationId/menu-photos", requirePartnerAuth, businessStoreMenuController.listMenuPhotos);
router.post("/locations/:locationId/menu-photos", requirePartnerAuth, menuPhotoUploadMiddleware, businessStoreMenuController.uploadMenuPhoto);
router.put("/locations/:locationId/menu-photos/order", requirePartnerAuth, businessStoreMenuController.reorderMenuPhotos);
router.patch("/locations/:locationId/menu-photos/:photoId", requirePartnerAuth, businessStoreMenuController.updateMenuPhoto);
router.post("/locations/:locationId/menu-photos/:photoId/replace", requirePartnerAuth, menuPhotoUploadMiddleware, businessStoreMenuController.replaceMenuPhoto);
router.delete("/locations/:locationId/menu-photos/:photoId", requirePartnerAuth, businessStoreMenuController.deleteMenuPhoto);
router.get("/locations/:locationId/structured-menu", requirePartnerAuth, businessStoreMenuController.getStructuredMenu);
router.put("/locations/:locationId/menu-visibility", requirePartnerAuth, businessStoreMenuController.setMenuVisibility);
router.post("/locations/:locationId/structured-menu/draft", requirePartnerAuth, businessStoreMenuController.createDraft);
router.put("/locations/:locationId/structured-menu/revisions/:revisionId", requirePartnerAuth, businessStoreMenuController.saveDraft);
router.post("/locations/:locationId/structured-menu/revisions/:revisionId/submit", requirePartnerAuth, businessStoreMenuController.submitDraft);

const requireAvailability = requirePartnerPermission("availability");

// Availability & Fulfilment
router.get("/locations/:locationId/fulfilment", requirePartnerAuth, requireAvailability, businessAvailabilityController.getFulfilment);
router.patch("/locations/:locationId/fulfilment", requirePartnerAuth, requireAvailability, businessAvailabilityController.updateFulfilment);
// Zones are read-only here — definitions (radius/postcodes, fee, ETA,
// which locations) are managed by Admin under /admin/delivery-areas.
// Minimum order is the one field a partner can still tune per zone.
router.get("/locations/:locationId/fulfilment/zones", requirePartnerAuth, requireAvailability, businessAvailabilityController.listZones);
router.patch(
  "/locations/:locationId/fulfilment/zones/:zoneId/minimum-order",
  requirePartnerAuth,
  requireAvailability,
  businessAvailabilityController.updateZoneMinimumOrder,
);
// Free delivery — a threshold above which delivery is free for that zone.
router.patch(
  "/locations/:locationId/fulfilment/zones/:zoneId/free-delivery",
  requirePartnerAuth,
  requireAvailability,
  businessAvailabilityController.updateZoneFreeDelivery,
);
// Busy mode — a temporary self-service prep-time bump, toggled from the
// Overview page (see constants/fulfilment.js).
router.patch("/locations/:locationId/fulfilment/busy-mode", requirePartnerAuth, requireAvailability, businessAvailabilityController.updateBusyMode);

const requireOrders = requirePartnerPermission("orders");

// Orders — board list, detail, and accept/decline/prep/fulfil (ownership
// resolved via orders.location_id → locations.partner_id). Staff with only
// the delivery_staff template still passes requireOrders (it also unlocks
// 'orders') but gets a delivery-channel-only view/actions — see
// isDeliveryOnlyOrders, applied inside the controller/service.
router.get("/locations/:locationId/orders", requirePartnerAuth, requireOrders, businessOrdersController.listOrders);
router.get("/orders/:orderId", requirePartnerAuth, requireOrders, businessOrdersController.getOrder);
router.patch("/orders/:orderId/status", requirePartnerAuth, requireOrders, businessOrdersController.updateOrderStatus);

const requireFinance = requirePartnerPermission("finance");

// Finance & Payouts — aggregates paid orders for the location (gross,
// refunds, processing costs, net payable, transactions, refunds list).
router.get("/locations/:locationId/finance", requirePartnerAuth, requireFinance, businessOrdersController.getFinance);

// Payout details (bank account + contract) and manual-payout summary/history
// — partner-level (not per-location), reads open to any finance-permission
// team member, writes gated to the Owner inside the controller.
router.get("/payout-details", requirePartnerAuth, requireFinance, businessPayoutsController.getPayoutDetails);
router.patch("/payout-details", requirePartnerAuth, requireFinance, businessPayoutsController.updatePayoutDetails);
router.get("/payouts/summary", requirePartnerAuth, requireFinance, businessPayoutsController.getPayoutSummary);
router.get("/payouts/batches", requirePartnerAuth, requireFinance, businessPayoutsController.listPayoutBatches);

// Pre-launch QA fix (point 27, "Complete money flow") — LocalGifts payouts.
// Bank details (payout-details above) are shared across both products —
// deliberately NOT duplicated here.
router.get("/lg-payouts/summary", requirePartnerAuth, requireFinance, businessLgPayoutsController.getLgPayoutSummary);
router.get("/lg-payouts/batches", requirePartnerAuth, requireFinance, businessLgPayoutsController.listLgPayoutBatches);
router.get("/lg-payouts/unredeemed", requirePartnerAuth, requireFinance, businessLgPayoutsController.listUnredeemedGifts);
router.post("/lg-payouts/request", requirePartnerAuth, requireFinance, businessLgPayoutsController.requestLgPayout);
router.post("/lg-payouts/batches/:batchId/cancel", requirePartnerAuth, requireFinance, businessLgPayoutsController.cancelLgPayoutRequest);
router.get("/locations/:locationId/lg-finance", requirePartnerAuth, requireFinance, businessLgPayoutsController.getLgFinance);

const requireClaims = requirePartnerPermission("claims");

// Claims — physical QR benefit verification (ownership resolved via
// claims.vendor_id === partnerId, same as the old vendor dashboard).
router.get("/locations/:locationId/claims", requirePartnerAuth, requireClaims, businessClaimsController.listClaims);
router.patch("/claims/:claimId/accept", requirePartnerAuth, requireClaims, businessClaimsController.acceptClaim);
router.patch("/claims/:claimId/reject", requirePartnerAuth, requireClaims, businessClaimsController.rejectClaim);

const requireTeam = requirePartnerPermission("team");

// Team & Access — invite/manage additional Manager/Staff logins scoped to
// the caller's own partner (ownership resolved via req.partner.partnerId).
router.get("/team", requirePartnerAuth, requireTeam, businessTeamController.listTeam);
router.post("/team/invite", requirePartnerAuth, requireTeam, businessTeamController.inviteMember);
router.post("/team/:memberId/resend-invite", requirePartnerAuth, requireTeam, businessTeamController.resendInvite);
router.patch("/team/:memberId", requirePartnerAuth, requireTeam, businessTeamController.updateMember);
router.delete("/team/:memberId", requirePartnerAuth, requireTeam, businessTeamController.removeMember);

const requireBenefits = requirePartnerPermission("benefits");
const requireLgGifts = requirePartnerPermission("lg_gifts");
const requireGiftsCapability = requireBusinessCapability(CAPABILITY.GIFTS);

// Business Capabilities (Phase 2, TASK 2) — read-only for any authenticated
// business member; only admin can change these (routes/admin.js).
router.get("/capabilities", requirePartnerAuth, businessCapabilitiesController.getMyCapabilities);

// Subscriptions & Billing (Phase 2, TASK 3). Deliberately NOT gated by
// requireActiveSubscription themselves — that would make it impossible to
// ever select a first plan. Open to any authenticated business role, same
// as most Business OS actions; Owner-only enforcement (if ever wanted) is
// a requirePartnerPermission-layer decision, out of this task's scope.
router.get("/subscription", requirePartnerAuth, businessSubscriptionController.getMySubscription);
router.post("/subscription/select-plan", requirePartnerAuth, businessSubscriptionController.selectPlan);
router.post("/subscription/discard-attempt", requirePartnerAuth, businessSubscriptionController.discardAttempt); // "Start again" on an unfinished payment
router.post("/subscription/cancel", requirePartnerAuth, businessSubscriptionController.cancel);
router.get("/subscription/invoices", requirePartnerAuth, businessSubscriptionController.getInvoices);

// Localgifts — Business OS management (brief §8: Activate → Create Gift →
// Preview → Publish → Manage). Reuses the same nested-location + ownership
// pattern as Benefits above; redemption itself lives outside Business OS
// (routes/lg.scan.js, public/scan_token-based — no login needed there).
//
// Three independent gates now apply, each answering a different question,
// checked in this order:
//   1. requireGiftsCapability  — does the BUSINESS have Gifts at all (Phase 2,
//      TASK 2 — admin-controlled entitlement, coarsest-grained)
//   2. requireActiveSubscription — is the business's BILLING current (Phase 2,
//      TASK 3 — independent of capability; see middleware/requireActiveSubscription.js
//      for why a lapsed subscription must never be conflated with an
//      admin-revoked capability, or vice versa)
//   3. requireLgGifts — can THIS STAFF MEMBER use it (existing
//      permission_templates system, finest-grained, per-user)
// This ordering is a judgment call, not a hard requirement — capability
// before subscription before permission reads most naturally as
// "coarsest gate first", but all three are independent and reorderable
// without behavior change (each returns its own distinct error).
// Not applied to the scan/redeem routes below on purpose: a gift a
// customer already paid for should stay redeemable even if the business's
// Gifts capability is later revoked OR its subscription lapses.
router.get("/locations/:locationId/lg/gift-categories", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.getGiftCategoryOptions);
router.get("/locations/:locationId/lg/gifts", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.listGifts);
router.post("/locations/:locationId/lg/gifts", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.createGift);
// Image upload, deliberately NOT gift-scoped (no :giftId) — the Create Gift
// wizard collects the image in its first step, before the gift row exists
// (creation happens later, at Preview). Reuses lib/storage.js's existing
// generic uploadLocationImage() (same "location-images" bucket the
// offer/deal/profile image uploads already use) rather than a new bucket
// or a gift-specific storage helper — the function is already
// resource-agnostic (keyed by locationId + timestamp, not by what it's
// attached to).
router.post("/locations/:locationId/lg/gifts/image", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, uploadMiddleware, businessLgController.uploadGiftImage);
// #9 (migration 259): one optional Gift video, uploaded straight to private storage with a signed link, then validated (MP4, <= 15 s, <= 20 MB).
router.post("/locations/:locationId/lg/gifts/video/start", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.startGiftVideo);
router.post("/locations/:locationId/lg/gifts/video/complete", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.completeGiftVideo);
router.get("/locations/:locationId/lg/gifts/:giftId", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.getGift);
router.patch("/locations/:locationId/lg/gifts/:giftId", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.updateGift);
router.delete("/locations/:locationId/lg/gifts/:giftId", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.deleteGift);
// Idempotency Keys (Phase 2, TASK 5) — placed LAST in each chain, right
// before the controller: a request rejected by auth/capability/
// subscription/permission never reaches the point of claiming a key at
// all (that rejection is already deterministic on its own, no
// idempotent_requests row needed to make a retry behave correctly).
router.post("/locations/:locationId/lg/gifts/:giftId/publish", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, requireIdempotencyKey(IDEMPOTENT_COMMAND.PUBLISH_GIFT), businessLgController.publishGift);
router.post("/locations/:locationId/lg/gifts/:giftId/pause", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, requireIdempotencyKey(IDEMPOTENT_COMMAND.PAUSE_GIFT), businessLgController.pauseGift);
router.post("/locations/:locationId/lg/gifts/:giftId/duplicate", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.duplicateGift);
router.get("/locations/:locationId/lg/dashboard", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.getDashboard);
// Pre-launch QA fix (point 7) — Gift-side counterpart of the business
// profile's own change-request get/dismiss routes just below
// (locations/:locationId/profile/change-request). Scoped by locationId,
// not a single giftId, since a location can have multiple Gifts and the
// banner surfaces whichever one currently has an active/undismissed request.
router.get("/locations/:locationId/lg/gift-change-request", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.getGiftChangeRequest);
router.post("/locations/:locationId/lg/gift-change-request/:requestId/dismiss", requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.dismissGiftChangeRequestForBusiness);

// Review-doc item 6 ("LG Card") — "Accept LG Card" per-location setting.
router.get("/locations/:locationId/lg/card-settings", requireLgCardEnabled, requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.getLgCardSettings);
router.patch("/locations/:locationId/lg/card-settings", requireLgCardEnabled, requirePartnerAuth, requireGiftsCapability, requireActiveSubscription, requireLgGifts, businessLgController.updateLgCardSettings);

// Business Promote & Sales Pack — deliberately NOT behind requireGiftsCapability/
// requireActiveSubscription (see business.promote.controller.js's own header
// comment): the business's permanent link/QR must keep working regardless.
router.get("/locations/:locationId/promote", requirePartnerAuth, businessPromoteController.getPromote);

// Localgifts — Business OS Scan & Redeem (authenticated second path onto the
// same Check → Redeem → Done flow as the public, scan_token-gated
// routes/lg.scan.js page, which keeps working unchanged). Reuses
// services/lg.scan.service.js as-is — only the location resolution differs
// (owned location, not a scanned scan_token). Deliberately NOT gated by
// requireGiftsCapability — see note above.
//
// ⚠️ Real gap found and fixed here (Phase 4, TASK 14): check-gift and
// recent used to be requirePartnerAuth + requireLgRedeem ONLY — no Redeem
// PIN alternative, unlike the redeem mutation below. That meant a
// PIN-only session (Task 6's whole reason for existing — a counter staff
// member with no account) could POST a redemption via requireRedeemAccess
// but could never call the read-only "check" step that's supposed to run
// BEFORE it, since requirePartnerAuth rejects a self-issued Redeem PIN
// token outright (it isn't a Supabase-issued token at all — see
// middleware/requireRedeemPinAuth.js). A PIN-only frontend session had no
// working path to look up a gift before redeeming it. Widened both routes
// to requireRedeemAccess, same as redeem already used — the controller's
// checkGift/getRecentRedemptions now branch on req.redeemPin vs
// req.partner exactly like redeemGift below already did.
router.get("/locations/:locationId/lg/scan/check-gift/:giftIdPublic", requireRedeemAccess, businessLgScanController.checkGift);
router.post("/locations/:locationId/lg/scan/redeem", requireRedeemAccess, requireIdempotencyKey(IDEMPOTENT_COMMAND.REDEEM_GIFT), businessLgScanController.redeemGift);
router.get("/locations/:locationId/lg/scan/recent", requireRedeemAccess, businessLgScanController.getRecentRedemptions);

// Redeem PIN management (Phase 2, TASK 6) — Owner-only (checked inline in
// the controller, per the spec's "Owner-only team management" language for
// this same "Team & security" destination), full partner auth only — you
// can't use a PIN to generate a new PIN. Verifying/using a PIN is a
// separate, unauthenticated-by-design endpoint (POST /api/lg/redeem-pin/verify,
// routes/lg.js).
router.post("/locations/:locationId/redeem-pin", requirePartnerAuth, businessRedeemPinController.generateOrRotate);
router.get("/locations/:locationId/redeem-pin", requirePartnerAuth, businessRedeemPinController.getMetadata);

// Merchant-Initiated Refunds (Phase 3, TASK 7) — full partner session
// ONLY (never a Redeem PIN session — see controllers/business.lg.refund.controller.js's
// doc comment). Role/refund_permission check happens inside the
// controller (mirrors the redeem-pin Owner-only pattern above), not as
// separate middleware. Deliberately NOT gated by requireGiftsCapability/
// requireActiveSubscription — a merchant must still be able to refund an
// existing sale even if their current capability/subscription has since
// lapsed, same "already-purchased gift stays reachable" reasoning Tasks
// 2/3/6 already established for redemption.
router.post(
  "/locations/:locationId/lg/instances/:instanceId/refund",
  requirePartnerAuth,
  requireIdempotencyKey(IDEMPOTENT_COMMAND.REFUND_SALE),
  businessLgRefundController.refundGiftInstance
);

// Merchant Sales list + detail + delivery correction (Phase 4, TASK 12 —
// spec §7.1-§7.2). List/detail read access reuses requireLgGifts (same
// permission template that gates the rest of the Gifts management area —
// Sales is part of that same merchant area, no separate permission
// template was introduced for it just for this). Delivery correction is
// Owner/Manager only (rule 38), checked inline in the controller, same
// pattern the refund route above already established for its own
// role-gated action. Deliberately NOT gated by requireGiftsCapability/
// requireActiveSubscription on ANY of the three routes here — an
// already-completed sale must stay visible and its delivery correctable
// even if the business's current capability/subscription has since
// lapsed, the exact same "existing transaction stays actionable"
// reasoning Tasks 2/3/6/7 already established for redemption and refund.
// Home Delivery (migration 227): settings, the request inbox and the answer. Like Sales, not capability/subscription gated: an already
// sold delivery Gift must stay answerable.
router.get("/locations/:locationId/lg/delivery-settings", requirePartnerAuth, requireLgGifts, homeDeliveryController.getSettings);
router.put("/locations/:locationId/lg/delivery-settings", requirePartnerAuth, requireLgGifts, homeDeliveryController.putSettings);
router.get("/locations/:locationId/lg/delivery-requests", requirePartnerAuth, requireLgGifts, homeDeliveryController.listRequests);
router.get("/locations/:locationId/lg/delivery-requests/:requestId", requirePartnerAuth, requireLgGifts, homeDeliveryController.getRequest);
router.post("/locations/:locationId/lg/delivery-requests/:requestId/respond", requirePartnerAuth, requireLgGifts, homeDeliveryController.respond);
router.get("/locations/:locationId/lg/sales/:instanceId/delivery", requirePartnerAuth, requireLgGifts, homeDeliveryController.getSaleDelivery);
router.get("/locations/:locationId/lg/sales", requirePartnerAuth, requireLgGifts, businessLgSalesController.listSales);
router.get("/locations/:locationId/lg/sales/:instanceId", requirePartnerAuth, requireLgGifts, businessLgSalesController.getSaleDetail);
// Refund & Resend spec (26 Nov 2026): resend to the original recipient, five-minute cooldown, recorded in the Gift Journey.
router.post(
  "/locations/:locationId/lg/sales/:instanceId/resend",
  requirePartnerAuth,
  requireIdempotencyKey(IDEMPOTENT_COMMAND.RESEND_GIFT),
  businessLgSalesController.resendGift
);
router.post(
  "/locations/:locationId/lg/sales/:instanceId/correct-delivery",
  requirePartnerAuth,
  requireIdempotencyKey(IDEMPOTENT_COMMAND.CORRECT_DELIVERY),
  businessLgSalesController.correctDelivery
);

// Merchant Reviews (Phase 4, TASK 15, Gap 1) — read-only per rule 63.
// ⚠️ Revisited after a direct user request: originally gated by
// requireLgGifts (same as Sales/gift management), which meant even a
// Staff member hired only to redeem Gifts at the counter (lg_redeem_staff,
// no lg_gifts template) couldn't read customer reviews — too strict for
// content that's purely informational and read-only (rule 63 itself:
// "read-only... in 1.0", no write path exists at all here). Widened to
// requirePartnerAuth only — any authenticated team member of this
// business can read reviews, matching the same "harmless to read" posture
// GET /api/business/notification-preferences already uses. Not gated by
// requireGiftsCapability/requireActiveSubscription either, same
// "existing data stays visible" reasoning as Sales above.
router.get("/locations/:locationId/lg/reviews", requirePartnerAuth, businessLgReviewsController.listReviews);
// Haarlem pilot (10 Dec 2026): Meer -> Klanten, owners and managers only (checked in the controller).
router.get("/locations/:locationId/customers", requirePartnerAuth, businessCustomersController.getCustomers);

// Notification Preferences (Phase 3, TASK 8) — business-scoped (not
// per-location), so no :locationId in the path, matching /team and
// /subscription's business-level route shape. GET readable by any
// authenticated role; PATCH is Owner-only (checked inline in the
// controller). Not an idempotent-command per constants/idempotency.js —
// a preference update isn't in the spec's §14.1 command list and has no
// "duplicate mutation" risk the way a payment/redemption does.
router.get("/notification-preferences", requirePartnerAuth, businessNotificationPreferencesController.getPreferences);
router.patch("/notification-preferences", requirePartnerAuth, businessNotificationPreferencesController.updatePreferencesHandler);

// Benefits — the same `deals` rows admin/locations/[id]'s "Deals" tab manages
// (position 1-3 per location), scoped to the partner's own locations.
router.get("/locations/:locationId/deals", requirePartnerAuth, requireBenefits, businessDealsController.listDeals);
router.post("/locations/:locationId/deals", requirePartnerAuth, requireBenefits, businessDealsController.createDeal);
router.get("/locations/:locationId/deals/:dealId", requirePartnerAuth, requireBenefits, businessDealsController.getDeal);
router.put("/locations/:locationId/deals/:dealId", requirePartnerAuth, requireBenefits, businessDealsController.updateDeal);
router.patch("/locations/:locationId/deals/:dealId/status", requirePartnerAuth, requireBenefits, businessDealsController.setDealStatus);
router.post("/locations/:locationId/deals/:dealId/image", requirePartnerAuth, requireBenefits, uploadMiddleware, businessDealsController.uploadDealImage);
router.delete("/locations/:locationId/deals/:dealId/image", requirePartnerAuth, requireBenefits, businessDealsController.deleteDealImage);

const requireProfile = requirePartnerPermission("profile");

// Profile — partner self-management of their own location's public data
// (the same `locations` row admin/locations/[id] manages).
router.get("/locations/:locationId/profile", requirePartnerAuth, requireProfile, businessProfileController.getProfile);
router.patch("/locations/:locationId/profile", requirePartnerAuth, requireProfile, businessProfileController.updateProfile);
// Zaakvoorkeuren (client answer 10, migration 235): the 19 business-wide preferences.
router.get("/locations/:locationId/preferences", requirePartnerAuth, requireProfile, businessProfileController.getBusinessPreferences);
router.put("/locations/:locationId/preferences", requirePartnerAuth, requireProfile, businessProfileController.saveBusinessPreferences);
// Gebruik & Contact V2.6 (migration 271): usage defaults ("Zaakvoorkeuren"), Home card "Later", new-Gift shortcut, new-Gift prefill.
router.get("/locations/:locationId/usage-defaults", requirePartnerAuth, requireProfile, businessProfileController.getUsageDefaults);
router.put("/locations/:locationId/usage-defaults", requirePartnerAuth, requireProfile, businessProfileController.saveUsageDefaults);
router.post("/locations/:locationId/usage-defaults/defer", requirePartnerAuth, requireProfile, businessProfileController.deferUsageDefaults);
router.post("/locations/:locationId/usage-defaults/dismiss-shortcut", requirePartnerAuth, requireProfile, businessProfileController.dismissUsageShortcut);
router.get("/locations/:locationId/usage-prefill", requirePartnerAuth, requireProfile, businessProfileController.getGiftUsagePrefill);
// Direct client request (2026-09-16) — the pending/changes_requested/
// rejected/approved material-profile-change banner's own data source.
router.get("/locations/:locationId/profile/change-request", requirePartnerAuth, requireProfile, businessProfileController.getChangeRequest);
router.post("/locations/:locationId/profile/change-request/:requestId/dismiss", requirePartnerAuth, requireProfile, businessProfileController.dismissChangeRequestForBusiness);
router.post("/locations/:locationId/profile/image", requirePartnerAuth, requireProfile, uploadMiddleware, businessProfileController.uploadProfileImage);
router.patch("/locations/:locationId/profile/image/cover", requirePartnerAuth, requireProfile, businessProfileController.setCoverImage);
router.delete("/locations/:locationId/profile/image", requirePartnerAuth, requireProfile, businessProfileController.deleteProfileImage);
// #3 (24 Nov 2026): Store Page logo - upload for Admin review, withdraw the pending upload (?which=pending) or remove the live logo (?which=live)
router.get("/locations/:locationId/profile/logo", requirePartnerAuth, requireProfile, businessLogoController.getBusinessLogo);
router.post("/locations/:locationId/profile/logo", requirePartnerAuth, requireProfile, uploadMiddleware, businessLogoController.uploadBusinessLogo);
router.delete("/locations/:locationId/profile/logo", requirePartnerAuth, requireProfile, businessLogoController.deleteBusinessLogo);
// A4 weekly hours and gallery.
router.get("/locations/:locationId/hours", requirePartnerAuth, requireProfile, businessProfileController.getHours);
router.put("/locations/:locationId/hours", requirePartnerAuth, requireProfile, businessProfileController.updateHours);
router.get("/locations/:locationId/gallery", requirePartnerAuth, requireProfile, businessGalleryController.getGallery);
router.post("/locations/:locationId/gallery", requirePartnerAuth, requireProfile, uploadMiddleware, businessGalleryController.uploadPhoto);
router.patch("/locations/:locationId/gallery", requirePartnerAuth, requireProfile, businessGalleryController.updatePhoto);
router.put("/locations/:locationId/gallery/order", requirePartnerAuth, requireProfile, businessGalleryController.reorderPhotos);
router.post("/locations/:locationId/gallery/replace", requirePartnerAuth, requireProfile, uploadMiddleware, businessGalleryController.replacePhoto);
router.delete("/locations/:locationId/gallery", requirePartnerAuth, requireProfile, businessGalleryController.deletePhoto);
router.get("/locations/:locationId/special-dates", requirePartnerAuth, requireProfile, businessProfileController.listSpecialDates);
router.post("/locations/:locationId/special-dates", requirePartnerAuth, requireProfile, businessProfileController.createSpecialDate);
router.patch("/locations/:locationId/special-dates/:dateId", requirePartnerAuth, requireProfile, businessProfileController.updateSpecialDate);
router.delete("/locations/:locationId/special-dates/:dateId", requirePartnerAuth, requireProfile, businessProfileController.deleteSpecialDate);

const requireSettings = requirePartnerPermission("settings");

// Settings — account fields, deactivate/reactivate, and the "Request
// removal" danger-zone action (admin-reviewed, see location-deletion.service.js).
router.get("/locations/:locationId/settings", requirePartnerAuth, requireSettings, businessSettingsController.getSettings);
router.patch("/locations/:locationId/settings", requirePartnerAuth, requireSettings, businessSettingsController.updateSettings);
router.post("/locations/:locationId/deactivate", requirePartnerAuth, requireSettings, businessSettingsController.deactivate);
router.post("/locations/:locationId/reactivate", requirePartnerAuth, requireSettings, businessSettingsController.reactivate);
router.post("/locations/:locationId/deletion-request", requirePartnerAuth, requireSettings, businessSettingsController.requestDeletion);

export default router;
