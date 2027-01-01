import * as mollieConnectController from "../controllers/mollieConnect.controller.js";
import { Router } from "express";
import multer from "multer";
import { requireAdmin } from "../middleware/requireAdmin.js";
import { login, me, logout } from "../controllers/admin.controller.js";

import * as adminLocationsController from "../controllers/admin.locations.controller.js";
import * as logoController from "../controllers/business.logo.controller.js";
import * as adminDealsController from "../controllers/admin.deals.controller.js";
import * as adminContactController from "../controllers/admin.contact.controller.js";
import * as adminInquiriesController from "../controllers/admin.inquiries.controller.js";
import * as adminPassesController from "../controllers/admin.passes.controller.js";
import * as adminLgController from "../controllers/admin.lg.controller.js";
import * as adminLgCardController from "../controllers/admin.lgCard.controller.js";
import * as adminCustomersController from "../controllers/admin.customers.controller.js";
import * as adminPartnersController from "../controllers/admin.partners.controller.js";
import * as adminSelectedPartnersController from "../controllers/admin.selectedPartners.controller.js";
import * as kidsController from "../controllers/kids.controller.js";
import * as adminCapabilitiesController from "../controllers/admin.capabilities.controller.js";
import * as adminSubscriptionsController from "../controllers/admin.subscriptions.controller.js";
import * as adminAuditController from "../controllers/admin.audit.controller.js";
import { requireIdempotencyKey } from "../middleware/requireIdempotencyKey.js";
import { IDEMPOTENT_COMMAND } from "../constants/idempotency.js";
import * as adminCmsController from "../controllers/admin.cms.controller.js";
import * as adminDashboardController from "../controllers/admin.dashboard.controller.js";
import * as adminActionsController from "../controllers/admin.actions.controller.js";
import * as adminTaxonomyImpactController from "../controllers/admin.taxonomyImpact.controller.js";
import * as adminFeaturedLocationController from "../controllers/admin.featured-location.controller.js";
import * as websitePhaseController from "../controllers/websitePhase.controller.js";
import * as siteContentController from "../controllers/siteContent.controller.js";
import * as selectedController from "../controllers/lg.selected.controller.js";
import { selectedRegistryMiddleware } from "../services/lg.selected.businesses.service.js";
import * as adminFeaturedDealsController from "../controllers/admin.featured-deals.controller.js";
import * as adminFeaturedBenefitController from "../controllers/admin.featured-benefit.controller.js";
import * as adminCategoryLabelsController from "../controllers/admin.category-labels.controller.js";
import * as adminMainCategoriesController from "../controllers/admin.main-categories.controller.js";
import * as adminAreasController from "../controllers/admin.areas.controller.js";
import * as adminCitiesController from "../controllers/admin.cities.controller.js";
import * as adminGiveTaxonomyController from "../controllers/admin.give-taxonomy.controller.js";
import * as occasionPagesController from "../controllers/lg.occasionPages.controller.js";
import * as homeCarouselsController from "../controllers/lg.homeCarousels.controller.js";
import * as discoverThemesController from "../controllers/lg.discoverThemes.controller.js";
import * as adminOccasionRevealController from "../controllers/admin.occasion-reveal.controller.js";
import * as adminAvailabilityController from "../controllers/admin.availability.controller.js";
import * as adminGiveBusinessController from "../controllers/admin.give-business.controller.js";
import * as adminGiveGiftController from "../controllers/admin.give-gift.controller.js";
import * as adminGiveOverviewController from "../controllers/admin.give-overview.controller.js";
import * as adminClassificationController from "../controllers/admin.classification.controller.js";
import * as adminWrappedController from "../controllers/admin.wrapped.controller.js";
import * as adminDeliveryAreasController from "../controllers/admin.deliveryAreas.controller.js";
import * as adminScanLogsController from "../controllers/admin.scan-logs.controller.js";
import * as adminDealUsagesController from "../controllers/admin.deal-usages.controller.js";
import * as adminClaimsController from "../controllers/admin.claims.controller.js";
import * as adminPlaceTipsController from "../controllers/admin.place-tips.controller.js";
import * as adminInitiativeTipsController from "../controllers/admin.initiative-tips.controller.js";
import * as adminDeletionRequestsController from "../controllers/admin.deletion-requests.controller.js";
import * as adminPayoutsController from "../controllers/admin.payouts.controller.js";
import * as adminLgPayoutsController from "../controllers/admin.lgPayouts.controller.js";
import * as adminMemberRelationshipsController from "../controllers/admin.member-relationships.controller.js";
import * as adminOnboardingReviewsController from "../controllers/admin.onboarding-reviews.controller.js";
import * as adminLocationProfileChangesController from "../controllers/admin.locationProfileChanges.controller.js";
import * as adminGiftChangesController from "../controllers/admin.giftChanges.controller.js";
import * as adminMenuReviewsController from "../controllers/admin.menuReviews.controller.js";
import * as adminGiftCalendarController from "../controllers/admin.giftCalendar.controller.js";
import * as adminGoogleLinksController from "../controllers/admin.googleLinks.controller.js";
import * as adminCardTemplatesController from "../controllers/admin.cardTemplates.controller.js";
import * as adminAssistedOnboardingController from "../controllers/admin.assistedOnboarding.controller.js";
import * as comingSoonController from "../controllers/lg.comingSoon.controller.js";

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

const menuUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    if (["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Invalid file type. Accepted: JPEG, PNG, WebP, PDF"));
    }
  },
});

const menuUploadMiddleware = (req, res, next) => {
  menuUpload.single("file")(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ error: "File exceeds 10MB limit" });
      }
      return res.status(400).json({ error: err.message });
    } else if (err) {
      return res.status(400).json({ error: err.message });
    }
    next();
  });
};

// Dashboard
router.get("/dashboard", requireAdmin, adminDashboardController.getDashboard);

// Action Center (one unified work queue)
router.get("/actions", requireAdmin, adminActionsController.getActions);

// Taxonomy impact preview (counts of Gifts/businesses using a category, preference or occasion)
router.get("/taxonomy/impact", requireAdmin, adminTaxonomyImpactController.getImpact);

// Auth routes
router.post("/login", login);
router.get("/me", requireAdmin, me);

// Client report 2026-11-02 ("Admin panel keeps freezing") — admin UI crash
// reports (src/lib/reportClientError.js), written to the runtime log so a
// frontend crash is visible next to the API calls around it. Admin-only and
// size-capped; nothing is stored.
router.post("/client-errors", requireAdmin, (req, res) => {
  const { message, digest, stack, path, boundary } = req.body ?? {};
  console.error("[admin-client-error]", JSON.stringify({
    admin: req.admin.sub,
    path: String(path ?? "").slice(0, 200),
    boundary: String(boundary ?? "").slice(0, 40),
    message: String(message ?? "").slice(0, 500),
    digest: digest ? String(digest).slice(0, 100) : undefined,
    stack: String(stack ?? "").slice(0, 2000),
  }));
  res.status(204).end();
});
router.post("/logout", requireAdmin, logout);

// Main categories routes
router.post("/categories/upload-image", requireAdmin, uploadMiddleware, adminMainCategoriesController.uploadCategoryImage);
router.get("/main-categories", requireAdmin, adminMainCategoriesController.getMainCategories);
router.post("/main-categories", requireAdmin, adminMainCategoriesController.createMainCategory);
router.patch("/main-categories/reorder", requireAdmin, adminMainCategoriesController.reorderMainCategories);
router.put("/main-categories/:id", requireAdmin, adminMainCategoriesController.updateMainCategory);
router.patch("/main-categories/:id/toggle", requireAdmin, adminMainCategoriesController.toggleMainCategory);
router.delete("/main-categories/:id", requireAdmin, adminMainCategoriesController.deleteMainCategory);

// Category labels (subcategories) routes
router.get("/category-labels", requireAdmin, adminCategoryLabelsController.getLabels);
router.post("/category-labels", requireAdmin, adminCategoryLabelsController.createLabel);
router.patch("/category-labels/reorder", requireAdmin, adminCategoryLabelsController.reorderLabels);
router.put("/category-labels/:id", requireAdmin, adminCategoryLabelsController.updateLabel);
router.patch("/category-labels/:id/toggle", requireAdmin, adminCategoryLabelsController.toggleLabel);
router.delete("/category-labels/:id", requireAdmin, adminCategoryLabelsController.deleteLabel);

// Give Admin — Taxonomy Settings (track 02, TASK 1). Same REST shape as
// main-categories/category-labels above (list/create/reorder/update/toggle/
// delete) — `reorder` registered ahead of `/:id` so Express doesn't treat
// "reorder" as an :id param, same ordering main-categories already uses.
router.get("/give/taxonomy", requireAdmin, adminGiveTaxonomyController.getTaxonomy);
router.post("/give/taxonomy", requireAdmin, adminGiveTaxonomyController.createTaxonomyItem);
router.patch("/give/taxonomy/reorder", requireAdmin, adminGiveTaxonomyController.reorderTaxonomyItems);
router.put("/give/taxonomy/:id", requireAdmin, adminGiveTaxonomyController.updateTaxonomyItem);
router.patch("/give/taxonomy/:id/toggle", requireAdmin, adminGiveTaxonomyController.toggleTaxonomyItem);
router.post("/give/taxonomy/:id/reassign", requireAdmin, adminGiveTaxonomyController.reassignWish); // Review #12
// Gift Reveal V10 — page-1 copy per occasion, edited from the same Taxonomy screen (migration 219)
router.get("/give/occasion-reveal", requireAdmin, adminOccasionRevealController.listOccasionReveal);
router.put("/give/occasion-reveal/:itemId", requireAdmin, adminOccasionRevealController.saveOccasionReveal);
// Give Home V15 — occasion pages (migration 229): list / create / edit, link + order Gifts, tile / banner upload (existing storage)
router.get("/give/occasion-pages", requireAdmin, occasionPagesController.adminList);
router.post("/give/occasion-pages", requireAdmin, occasionPagesController.adminCreate);
router.get("/give/occasion-pages/gift-search", requireAdmin, occasionPagesController.adminSearchGifts);
router.post("/give/occasion-pages/upload-image", requireAdmin, uploadMiddleware, occasionPagesController.adminUploadImage);
router.get("/give/occasion-pages/:id", requireAdmin, occasionPagesController.adminGet);
router.patch("/give/occasion-pages/:id", requireAdmin, occasionPagesController.adminUpdate);
router.put("/give/occasion-pages/:id/gifts", requireAdmin, occasionPagesController.adminSetGifts);
// #37 Homepage carousels (migration 238): one seasonal (MM-DD window) + one evergreen row, Admin-linked Gifts in manual order.
// Gift search and image upload reuse the occasion-pages handlers (same search, same image storage).
router.get("/home/carousels", requireAdmin, homeCarouselsController.adminList);
router.post("/home/carousels", requireAdmin, homeCarouselsController.adminCreate);
router.get("/home/carousels/gift-search", requireAdmin, occasionPagesController.adminSearchGifts);
router.post("/home/carousels/upload-image", requireAdmin, uploadMiddleware, occasionPagesController.adminUploadImage);
router.get("/home/carousels/:id", requireAdmin, homeCarouselsController.adminGet);
router.patch("/home/carousels/:id", requireAdmin, homeCarouselsController.adminUpdate);
router.put("/home/carousels/:id/gifts", requireAdmin, homeCarouselsController.adminSetGifts);
// Discover theme circles (migration 251): themes per region, posts = photos of LIVE Gifts in Admin order. Thumbnail upload reuses the
// occasion-pages handler (same image storage).
router.get("/discover-themes", requireAdmin, discoverThemesController.adminList);
router.post("/discover-themes", requireAdmin, discoverThemesController.adminCreate);
router.post("/discover-themes/upload-image", requireAdmin, uploadMiddleware, occasionPagesController.adminUploadImage);
router.get("/discover-themes/:id", requireAdmin, discoverThemesController.adminGet);
router.patch("/discover-themes/:id", requireAdmin, discoverThemesController.adminUpdate);
router.delete("/discover-themes/:id", requireAdmin, discoverThemesController.adminDelete);
router.get("/discover-themes/:id/gift-search", requireAdmin, discoverThemesController.adminSearchGifts);
router.post("/discover-themes/:id/posts", requireAdmin, discoverThemesController.adminAddPosts);
router.put("/discover-themes/:id/posts/order", requireAdmin, discoverThemesController.adminOrderPosts);
router.patch("/discover-themes/:id/posts/:postId", requireAdmin, discoverThemesController.adminUpdatePost);
router.delete("/discover-themes/:id/posts/:postId", requireAdmin, discoverThemesController.adminDeletePost);
// 1 Dec 2026 (migration 259): Reset now (all visitors see the story fresh) and the collection page's Gifts.
router.post("/discover-themes/:id/reset", requireAdmin, discoverThemesController.adminReset);
router.put("/discover-themes/:id/gifts", requireAdmin, discoverThemesController.adminSetGifts);

// Review #10 - consumer availability states (live / stopped_for_sale / not_redeemable) on a business or a Gift
router.get("/availability/location/:id", requireAdmin, adminAvailabilityController.getLocation);
router.put("/availability/location/:id", requireAdmin, adminAvailabilityController.setLocation);
router.post("/availability/location/:id/close", requireAdmin, adminAvailabilityController.closeLocation);
router.get("/availability/gift/:id", requireAdmin, adminAvailabilityController.getGift);
router.put("/availability/gift/:id", requireAdmin, adminAvailabilityController.setGift);
router.delete("/give/taxonomy/:id", requireAdmin, adminGiveTaxonomyController.deleteTaxonomyItem);

// Give Admin — Business Detail (track 02, TASK 2).
// Direct user request — a real browse/search directory for both, living in
// the Give section's own nav instead of only reachable via a "Give →" link
// on /admin/locations and /admin/lg (track 02 TASK 6's own nav-gap fix,
// now superseded by this).
router.get("/give/businesses", requireAdmin, adminGiveBusinessController.listBusinesses);
router.get("/give/business/:id", requireAdmin, adminGiveBusinessController.getBusinessDetail);
router.patch("/give/business/:id/coordinates", requireAdmin, adminGiveBusinessController.updateBusinessCoordinates);
router.patch("/give/business/:id/notes", requireAdmin, adminGiveBusinessController.updateBusinessNotes);
router.patch("/give/business/:id/find-here", requireAdmin, adminGiveBusinessController.updateBusinessFindHere);
router.patch("/give/business/:id/google-place", requireAdmin, adminGiveBusinessController.updateBusinessGooglePlace);

// Give Admin — Gift Detail + Give Settings (track 02, TASK 3).
router.get("/give/gifts", requireAdmin, adminGiveGiftController.listGifts);
router.get("/give/gifts/:id", requireAdmin, adminGiveGiftController.getGiftDetail);
router.patch("/give/gifts/:id", requireAdmin, adminGiveGiftController.updateBaseFields);
router.patch("/give/gifts/:id/status", requireAdmin, adminGiveGiftController.setStatus);
router.put("/give/gifts/:id/occasions", requireAdmin, adminGiveGiftController.setOccasions);

// Simplified gift mapping (27 Oct 2026): the launch options (4 categories, 9 moments, 9 interests) and each Gift's classification.
router.get("/classification/options", requireAdmin, adminClassificationController.getOptions);
router.patch("/classification/:kind/reorder", requireAdmin, adminClassificationController.reorderOptions);
router.post("/classification/:kind", requireAdmin, adminClassificationController.createOption);
router.put("/classification/:kind/:id", requireAdmin, adminClassificationController.updateOption);
router.patch("/classification/:kind/:id/toggle", requireAdmin, adminClassificationController.toggleOption);
router.get("/gift-classification/:id", requireAdmin, adminClassificationController.getGiftClass);
router.put("/gift-classification/:id", requireAdmin, adminClassificationController.putGiftClass);

// Give Admin — Give Overview (track 02, TASK 4). Read-only.
router.get("/give/overview", requireAdmin, adminGiveOverviewController.getGiveOverview);




// Wrapped Story Admin + Together review (#52 Master V2). Import is declared before the /:id routes.
router.get("/wrapped/vibes", requireAdmin, adminWrappedController.getVibes);
router.get("/wrapped/stories", requireAdmin, adminWrappedController.listStories);
router.post("/wrapped/stories/import", requireAdmin, adminWrappedController.importStories);
router.post("/wrapped/stories", requireAdmin, adminWrappedController.createStory);
router.get("/wrapped/stories/:id", requireAdmin, adminWrappedController.getStory);
router.patch("/wrapped/stories/:id", requireAdmin, adminWrappedController.updateStory);
router.put("/wrapped/stories/:id/content/:locale", requireAdmin, adminWrappedController.saveContent);
router.post("/wrapped/stories/:id/content/:locale/:action", requireAdmin, adminWrappedController.transition);
router.get("/wrapped/together-review", requireAdmin, adminWrappedController.listTogetherReview);
router.post("/wrapped/together-review/:giftId/verify", requireAdmin, adminWrappedController.verifyTogether);
router.post("/wrapped/together-review/:giftId/unverify", requireAdmin, adminWrappedController.unverifyTogether);

// Area routes
router.get("/areas", requireAdmin, adminAreasController.getAreas);
router.post("/areas", requireAdmin, adminAreasController.createArea);
router.put("/areas/:id", requireAdmin, adminAreasController.updateArea);
router.patch("/areas/:id/toggle", requireAdmin, adminAreasController.toggleArea);
router.delete("/areas/:id", requireAdmin, adminAreasController.deleteArea);

// City routes
router.get("/cities", requireAdmin, adminCitiesController.getCities);
router.post("/cities", requireAdmin, adminCitiesController.createCity);
router.put("/cities/:id", requireAdmin, adminCitiesController.updateCity);
router.patch("/cities/:id/toggle", requireAdmin, adminCitiesController.toggleCity);
router.delete("/cities/:id", requireAdmin, adminCitiesController.deleteCity);

// Central Delivery Area routes — reusable area definitions (radius from an
// Area/City center, or postcodes), assignable to many locations with
// per-location fee/minimum order/ETA/enabled/priority.
router.get("/delivery-areas", requireAdmin, adminDeliveryAreasController.listDeliveryAreas);
router.post("/delivery-areas", requireAdmin, adminDeliveryAreasController.createDeliveryArea);
router.get("/delivery-areas/:id", requireAdmin, adminDeliveryAreasController.getDeliveryArea);
router.put("/delivery-areas/:id", requireAdmin, adminDeliveryAreasController.updateDeliveryArea);
router.patch("/delivery-areas/:id/toggle", requireAdmin, adminDeliveryAreasController.toggleDeliveryArea);
router.delete("/delivery-areas/:id", requireAdmin, adminDeliveryAreasController.deleteDeliveryArea);
router.get("/delivery-areas/:id/eligible-locations", requireAdmin, adminDeliveryAreasController.listEligibleLocations);
router.get("/delivery-areas/:id/locations", requireAdmin, adminDeliveryAreasController.listAssignedLocations);
router.post("/delivery-areas/:id/locations", requireAdmin, adminDeliveryAreasController.assignLocations);
router.patch("/delivery-areas/:id/locations/:locationId", requireAdmin, adminDeliveryAreasController.updateAssignment);
router.delete("/delivery-areas/:id/locations/:locationId", requireAdmin, adminDeliveryAreasController.removeAssignment);
router.post("/delivery-areas/:id/locations/bulk-remove", requireAdmin, adminDeliveryAreasController.bulkRemoveAssignments);

// Gift Calendar — holidays (review-doc item 7, direct user request: "a
// place in admin they can add or remove dates like the Holidays").
router.get("/calendar-holidays", requireAdmin, adminGiftCalendarController.listHolidays);
router.get("/calendar-holidays/date-gaps", requireAdmin, adminGiftCalendarController.annualDateGaps);
router.post("/calendar-holidays", requireAdmin, adminGiftCalendarController.createHoliday);
router.put("/calendar-holidays/:id", requireAdmin, adminGiftCalendarController.updateHoliday);
router.delete("/calendar-holidays/:id", requireAdmin, adminGiftCalendarController.removeHoliday);

// Gift Cards - the card templates (LocalGifts 1.0 section 6/14, A1): content, versions, Moment + occasion links
router.get("/card-templates", requireAdmin, adminCardTemplatesController.listCardTemplates);
router.put("/card-templates/:id", requireAdmin, adminCardTemplatesController.updateCardTemplate);
router.put("/card-templates/:id/moments", requireAdmin, adminCardTemplatesController.setCardTemplateMoments);
router.post("/card-templates/:id/occasions", requireAdmin, adminCardTemplatesController.upsertCardTemplateOccasion);
router.delete("/card-templates/:id/occasions", requireAdmin, adminCardTemplatesController.removeCardTemplateOccasion);
router.put("/card-moments/:id/cards", requireAdmin, adminCardTemplatesController.setCardMomentTop3);

// Locations routes
router.get("/locations", requireAdmin, adminLocationsController.getLocations);
router.post("/locations", requireAdmin, adminLocationsController.createLocation);
router.put("/locations/:id", requireAdmin, adminLocationsController.updateLocation);
router.patch("/locations/:id/toggle", requireAdmin, adminLocationsController.toggleLocation);
router.post("/locations/:id/images", requireAdmin, uploadMiddleware, adminLocationsController.uploadImage);
router.delete("/locations/:id/images", requireAdmin, adminLocationsController.deleteImage);
// #3 (24 Nov 2026): Store Page logo - review queue, approve / reject (reason required), Admin set / replace / remove (migration 239)
router.get("/logos/pending", requireAdmin, logoController.adminListPending);
// Google listing links (client answer 4, 30 Nov 2026, migration 253)
router.get("/google-links", requireAdmin, adminGoogleLinksController.listGoogleLinks);
router.post("/google-links/:linkId/decision", requireAdmin, adminGoogleLinksController.decideGoogleLink);
router.get("/locations/:id/google-links", requireAdmin, adminGoogleLinksController.getLocationGoogleLinks);
router.get("/locations/:id/logo", requireAdmin, logoController.adminGetLogo);
router.post("/locations/:id/logo/review", requireAdmin, logoController.adminReviewLogo);
router.post("/locations/:id/logo", requireAdmin, uploadMiddleware, logoController.adminUploadLogo);
router.delete("/locations/:id/logo", requireAdmin, logoController.adminRemoveLogo);

// Delivery areas assigned to a location — priority ordering for overlaps
router.get("/locations/:id/delivery-areas", requireAdmin, adminDeliveryAreasController.listLocationDeliveryAreas);
router.patch("/locations/:id/delivery-areas/priority", requireAdmin, adminDeliveryAreasController.reorderLocationPriority);

// Location menu routes
router.post("/locations/:id/menu/images", requireAdmin, menuUploadMiddleware, adminLocationsController.uploadMenuImage);
router.delete("/locations/:id/menu/images", requireAdmin, adminLocationsController.deleteMenuImage);
router.post("/locations/:id/menu/pdf", requireAdmin, menuUploadMiddleware, adminLocationsController.uploadMenuPdf);
router.delete("/locations/:id/menu/pdf", requireAdmin, adminLocationsController.deleteMenuPdf);
router.put("/locations/:id/menu/link", requireAdmin, adminLocationsController.setMenuLink);
router.delete("/locations/:id/menu/link", requireAdmin, adminLocationsController.deleteMenuLink);

// Deals routes
router.get("/locations/:locationId/deals", requireAdmin, adminDealsController.getDeals);
router.post("/locations/:locationId/deals", requireAdmin, adminDealsController.createDeal);
router.put("/locations/:locationId/deals/:dealId", requireAdmin, adminDealsController.updateDeal);
router.patch("/locations/:locationId/deals/:dealId/toggle", requireAdmin, adminDealsController.toggleDeal);
router.post("/locations/:locationId/deals/:dealId/image", requireAdmin, uploadMiddleware, adminDealsController.uploadDealImage);
router.delete("/locations/:locationId/deals/:dealId/image", requireAdmin, adminDealsController.deleteDealImage);

// Contact routes
router.get("/contact", requireAdmin, adminContactController.getContactSubmissions);
router.patch("/contact/:id/read", requireAdmin, adminContactController.markContactRead);

// Inquiries routes
router.get("/inquiries", requireAdmin, adminInquiriesController.getInquirySubmissions);
router.patch("/inquiries/:id/read", requireAdmin, adminInquiriesController.markInquiryRead);
router.patch("/inquiries/:id/status", requireAdmin, adminInquiriesController.updateInquiryStatus);

// Partner management routes
router.post("/partners", requireAdmin, adminPartnersController.createPartnerHandler);
router.get("/partners", requireAdmin, adminPartnersController.listPartners);
router.get("/partners/:id", requireAdmin, adminPartnersController.getPartnerDetail);
router.patch("/partners/:id/toggle", requireAdmin, adminPartnersController.togglePartner);
router.post("/partners/:id/send-dashboard-email", requireAdmin, adminPartnersController.sendDashboardEmailHandler);
router.post("/partners/:id/resend-invite", requireAdmin, adminPartnersController.resendInviteHandler);

// TASK 36 (Phase 8, part 2) — merchant self-registration onboarding review.
// See the Phase 8 onboarding design notes for the full state machine.
router.patch("/partners/:id/verification", requireAdmin, adminPartnersController.updateVerificationHandler);
router.patch("/partners/:id/locale", requireAdmin, adminPartnersController.updateLocaleHandler);
router.post("/partners/:id/approve", requireAdmin, adminPartnersController.approveOnboardingHandler);
router.post("/partners/:id/request-changes", requireAdmin, adminPartnersController.requestChangesHandler);
router.post("/partners/:id/reject", requireAdmin, adminPartnersController.rejectOnboardingHandler);
router.post("/partners/:id/reopen", requireAdmin, adminPartnersController.reopenOnboardingHandler);
router.post("/partners/:id/accept-current-data", requireAdmin, adminPartnersController.acceptCurrentDataHandler);

// Onboarding State Machine Rework (Tracks 03+04, TASK 1) — the new manual
// "Confirm Go Live" gate between payment (paid_awaiting_activation) and live.
router.post("/partners/:id/confirm-go-live", requireAdmin, adminPartnersController.confirmGoLiveHandler);
// Selected Partners (15 Dec 2026): offer per business, reissue before payment, emails, reminders, follow-up and report.
router.get("/partners/:id/offer", requireAdmin, adminSelectedPartnersController.getPartnerOffer);
router.post("/partners/:id/offer/reissue", requireAdmin, adminPartnersController.reissueOfferHandler);
router.get("/selected-partners/offers", requireAdmin, adminSelectedPartnersController.listOfferOptions);
router.post("/selected-partners/emails/:emailId/resend", requireAdmin, adminSelectedPartnersController.resendEmail);
router.get("/selected-partners/settings", requireAdmin, adminSelectedPartnersController.getSettings);
router.put("/selected-partners/settings", requireAdmin, adminSelectedPartnersController.putSettings);

// LocalGifts for Kids, phase 0 (migration 270): global switch + threshold, per-region mode, Gift review queue.
router.get("/kids/settings", requireAdmin, kidsController.getSettings);
router.put("/kids/settings", requireAdmin, kidsController.putSettings);
router.patch("/kids/regions/:id", requireAdmin, kidsController.patchRegion);
router.get("/kids/reviews", requireAdmin, kidsController.getReviewQueue);
router.get("/kids/reviews/:giftId", requireAdmin, kidsController.getGiftReview);
router.put("/kids/reviews/:giftId", requireAdmin, kidsController.putGiftReview);
router.get("/selected-partners/follow-up", requireAdmin, adminSelectedPartnersController.followUp);
router.get("/selected-partners/report", requireAdmin, adminSelectedPartnersController.report);
router.get("/partners/:id/mollie", requireAdmin, mollieConnectController.adminGetPartnerMollie);
router.post("/partners/:id/mollie/sync", requireAdmin, mollieConnectController.adminSyncPartnerMollie);

// Onboarding Admin (Track 04, TASK 3) — Review Queue (list/triage view).
// Deliberately its own route namespace (/onboarding/*, not nested under
// /partners/*) — mirrors Give Admin's own /give/* namespace precedent
// (track 02) rather than growing the existing /partners/* surface further.
router.get("/onboarding/reviews", requireAdmin, adminOnboardingReviewsController.listReviewQueue);
// Onboarding Admin (Track 04, TASK 4) — Review Detail (the "DECIDE" half).
router.get("/onboarding/reviews/:partnerId", requireAdmin, adminOnboardingReviewsController.getReviewDetail);
router.get("/onboarding/reviews/:partnerId/store-preview", requireAdmin, adminOnboardingReviewsController.getStorePreviewForAdmin);

// Admin-Assisted Onboarding (Bug #11) — Quick Add → account/details → first Gift → joint review → subscription payment link/verification → Admin Confirm Go Live.
router.get("/onboarding/assisted/options", requireAdmin, adminAssistedOnboardingController.getOptions);
router.get("/onboarding/assisted/drafts", requireAdmin, adminAssistedOnboardingController.listDrafts);
router.get("/onboarding/assisted/drafts/:partnerId", requireAdmin, adminAssistedOnboardingController.getDraft);
router.post("/onboarding/assisted/save-draft", requireAdmin, adminAssistedOnboardingController.saveDraft);
router.post("/onboarding/assisted/:partnerId/submit-and-approve", requireAdmin, adminAssistedOnboardingController.submitAndApprove);
router.post("/onboarding/assisted/:partnerId/payment-link", requireAdmin, adminAssistedOnboardingController.generatePaymentLink);
router.post("/onboarding/assisted/:partnerId/verify-payment", requireAdmin, adminAssistedOnboardingController.verifyPayment);
router.post("/onboarding/assisted/:partnerId/handover", requireAdmin, adminAssistedOnboardingController.handover);

// Direct client request (2026-09-16) — ongoing, post-live moderation of a
// business's material profile-field changes (name/category/address/
// coordinates). Own namespace, same reasoning as /onboarding/* above —
// this is a genuinely separate lifecycle from the initial onboarding
// review, not a variant of it.
router.get("/profile-changes", requireAdmin, adminLocationProfileChangesController.listChangeRequests);
router.get("/profile-changes/:id", requireAdmin, adminLocationProfileChangesController.getChangeRequestDetail);
router.post("/profile-changes/:id/approve", requireAdmin, adminLocationProfileChangesController.approveChangeRequest);
router.post("/profile-changes/:id/reject", requireAdmin, adminLocationProfileChangesController.rejectChangeRequest);
router.post("/profile-changes/:id/request-changes", requireAdmin, adminLocationProfileChangesController.requestChangeUpdates);

// Pre-launch QA fix (point 7) — Gift-side counterpart, same shape.
router.get("/gift-changes", requireAdmin, adminGiftChangesController.listChangeRequests);
router.get("/gift-changes/:id", requireAdmin, adminGiftChangesController.getChangeRequestDetail);
router.post("/gift-changes/:id/approve", requireAdmin, adminGiftChangesController.approveChangeRequest);
router.post("/gift-changes/:id/reject", requireAdmin, adminGiftChangesController.rejectChangeRequest);
router.post("/gift-changes/:id/request-changes", requireAdmin, adminGiftChangesController.requestChangeUpdates);

// A4 Structured Menu review. Separate from the business + first-Gift review above.
router.get("/menu-reviews", requireAdmin, adminMenuReviewsController.listMenuReviews);
router.get("/menu-reviews/:id", requireAdmin, adminMenuReviewsController.getMenuReview);
router.post("/menu-reviews/:id/approve", requireAdmin, adminMenuReviewsController.approveMenuReview);
router.post("/menu-reviews/:id/request-changes", requireAdmin, adminMenuReviewsController.requestMenuChanges);

// Business Capabilities (Phase 2, TASK 2) — per-business product access,
// separate from the staff-level permission_templates system.
router.get("/partners/:id/capabilities", requireAdmin, adminCapabilitiesController.getCapabilities);
router.patch("/partners/:id/capabilities/:capability", requireAdmin, adminCapabilitiesController.updateCapability);

// Subscriptions & Billing (Phase 2, TASK 3) — admin read-only visibility.
router.get("/partners/:id/subscription", requireAdmin, adminSubscriptionsController.getPartnerSubscription);
router.post("/partners/:id/subscription/cancel", requireAdmin, adminSubscriptionsController.cancelPartnerSubscription);

// Audit Logging (Phase 2, TASK 4) — admin read-only.
router.get("/partners/:id/audit-events", requireAdmin, adminAuditController.getPartnerAuditEvents);
// LocalGifts 1.0 LG Admin: the global audit log (all businesses + platform-wide Give Admin actions), read-only.
router.get("/audit-log/options", requireAdmin, adminAuditController.getAuditLogFilterOptions);
router.get("/audit-log", requireAdmin, adminAuditController.getAuditLog);

// Customer management routes
router.get("/customers", requireAdmin, adminCustomersController.listCustomers);
router.get("/customers/:id", requireAdmin, adminCustomersController.getCustomerDetail);
router.patch("/customers/:id/locale", requireAdmin, adminCustomersController.updateLocale);

// CMS management routes — bulk before /:key to avoid param shadowing
router.get("/cms", requireAdmin, adminCmsController.getAdminContent);
router.put("/cms/bulk", requireAdmin, adminCmsController.bulkUpdateContent);
router.put("/cms/:key", requireAdmin, adminCmsController.updateContent);

// Featured location routes
// Website launch phase (W04 addendum): the PRE_LAUNCH / LIVE switch.
router.get("/website-phase", requireAdmin, websitePhaseController.getAdminWebsitePhase);
router.put("/website-phase", requireAdmin, websitePhaseController.putAdminWebsitePhase);
router.get("/coming-soon-business-button", requireAdmin, websitePhaseController.getAdminComingSoonBusinessButton);
router.put("/coming-soon-business-button", requireAdmin, websitePhaseController.putAdminComingSoonBusinessButton);
router.get("/site-contact", requireAdmin, siteContentController.getAdminSiteContact);
router.put("/site-contact", requireAdmin, siteContentController.putAdminSiteContact);
router.get("/selected-page-texts", requireAdmin, siteContentController.getAdminSelectedPageTexts);
router.put("/selected-page-texts", requireAdmin, siteContentController.putAdminSelectedPageTexts);
// LocalGifts Selected · Haarlem 30 (client, 28 Dec 2026): personal invitation links and replies.
// Selected · Haarlem 30: the live business list (client's 30 plus Admin changes, migration 283) is refreshed before these routes.
router.use(["/selected", "/selected-mail", "/selected-replies", "/selected-team", "/selected-test-data", "/selected-businesses"], selectedRegistryMiddleware);
router.get("/selected-businesses", requireAdmin, selectedController.adminBusinesses);
router.post("/selected-businesses", requireAdmin, selectedController.adminChangeBusiness);
router.get("/selected", requireAdmin, selectedController.adminList);
router.post("/selected/:slug/link", requireAdmin, selectedController.adminIssue);
router.get("/selected/:slug/preview", requireAdmin, selectedController.adminPreview);
router.post("/selected/:slug/offer", requireAdmin, selectedController.adminChangeOffer);
router.get("/selected/:slug/offer-history", requireAdmin, selectedController.adminOfferHistory);
router.post("/selected/links/:id/revoke", requireAdmin, selectedController.adminRevoke);
router.get("/selected-replies", requireAdmin, selectedController.adminReplies);
router.patch("/selected-replies/:id", requireAdmin, selectedController.adminUpdateReply);
router.delete("/selected-test-data", requireAdmin, selectedController.adminDeleteTestData);
router.post("/selected/:slug/contacts", requireAdmin, selectedController.adminRecordContact);
router.post("/selected/:slug/erase-contacts", requireAdmin, selectedController.adminEraseContacts);
router.get("/selected-team", requireAdmin, selectedController.adminTeam);
router.put("/selected-team/:adminId", requireAdmin, selectedController.adminSetTeamMember);
// Selected Mailbeheer (client package, 30 Dec 2026): edit, preview and send the personal invitation email per business.
router.get("/selected-mail/:slug", requireAdmin, selectedController.adminMailLoad);
router.put("/selected-mail/:slug", requireAdmin, selectedController.adminMailSave);
router.post("/selected-mail/:slug/preview", requireAdmin, selectedController.adminMailPreview);
router.get("/selected-mail/:slug/page-preview", requireAdmin, selectedController.adminMailPagePreview);
router.post("/selected-mail/:slug/send", requireAdmin, selectedController.adminMailSend);
router.post("/selected-mail/:slug/reconcile", requireAdmin, selectedController.adminMailReconcile);
router.get("/selected-mail/:slug/follow-up", requireAdmin, selectedController.adminFollowUpState);
router.post("/selected-mail/:slug/follow-up/preview", requireAdmin, selectedController.adminFollowUpPreview);
router.post("/selected-mail/:slug/follow-up/send", requireAdmin, selectedController.adminFollowUpSend);
router.post("/selected-mail/:slug/follow-up/reconcile", requireAdmin, selectedController.adminFollowUpReconcile);

router.get("/featured-location", requireAdmin, adminFeaturedLocationController.getFeatured);
router.put("/featured-location", requireAdmin, adminFeaturedLocationController.setFeatured);
router.delete("/featured-location", requireAdmin, adminFeaturedLocationController.clearFeatured);

// Featured deals routes
router.get("/featured-deals", requireAdmin, adminFeaturedDealsController.listFeaturedDeals);
router.post("/featured-deals", requireAdmin, adminFeaturedDealsController.createFeaturedDeal);
router.put("/featured-deals/:id", requireAdmin, adminFeaturedDealsController.updateFeaturedDeal);
router.patch("/featured-deals/:id/toggle", requireAdmin, adminFeaturedDealsController.toggleFeaturedDeal);
router.delete("/featured-deals/:id", requireAdmin, adminFeaturedDealsController.deleteFeaturedDeal);

// Featured benefit routes (homepage) — admin picks one existing active deal
// to feature, same pattern as Featured Location. Deals themselves are
// managed under Locations > Deals, not here.
router.get("/benefits", requireAdmin, adminFeaturedBenefitController.listBenefits);
router.get("/featured-benefit", requireAdmin, adminFeaturedBenefitController.getFeatured);
router.put("/featured-benefit", requireAdmin, adminFeaturedBenefitController.setFeatured);
router.delete("/featured-benefit", requireAdmin, adminFeaturedBenefitController.clearFeatured);

// Scan log routes
router.get("/scan-logs",    requireAdmin, adminScanLogsController.listScanLogs);
router.get("/deal-usages", requireAdmin, adminDealUsagesController.listDealUsages);
router.get("/claims",      requireAdmin, adminClaimsController.listClaims);

// Place tip routes
router.get("/place-tips", requireAdmin, adminPlaceTipsController.getPlaceTips);
router.patch("/place-tips/:id/status", requireAdmin, adminPlaceTipsController.updatePlaceTipStatus);
router.delete("/place-tips/:id", requireAdmin, adminPlaceTipsController.deletePlaceTip);

// Initiative tip routes
router.get("/initiative-tips", requireAdmin, adminInitiativeTipsController.getInitiativeTips);
router.patch("/initiative-tips/:id/status", requireAdmin, adminInitiativeTipsController.updateInitiativeTipStatus);
router.delete("/initiative-tips/:id", requireAdmin, adminInitiativeTipsController.deleteInitiativeTip);

router.get("/deletion-requests", requireAdmin, adminDeletionRequestsController.listDeletionRequests);
router.post("/deletion-requests/:id/approve", requireAdmin, adminDeletionRequestsController.approveDeletionRequest);
router.post("/deletion-requests/:id/reject", requireAdmin, adminDeletionRequestsController.rejectDeletionRequest);

// Vendor Manual Payout routes — cross-vendor overview, drill-in detail,
// bank-details verification, and payout batch lifecycle (create → mark
// paid, or cancel while still pending). Batches are per-partner, not
// per-location — see payout_batches (109_payout_batches.sql).
router.get("/payouts", requireAdmin, adminPayoutsController.listOverview);
router.get("/payouts/:partnerId", requireAdmin, adminPayoutsController.getDetail);
router.post("/payouts/:partnerId/verify", requireAdmin, adminPayoutsController.verify);
router.post("/payouts/:partnerId/batches", requireAdmin, adminPayoutsController.createBatch);
router.post("/payouts/batches/:batchId/mark-paid", requireAdmin, adminPayoutsController.markPaid);
router.post("/payouts/batches/:batchId/cancel", requireAdmin, adminPayoutsController.cancelBatch);

// Pre-launch QA fix (point 27, "Complete money flow") — LocalGifts payouts,
// same shape as LC's own directly above. Kept as a separate route prefix
// (not a `?product=` query param on the existing one) so both admin lists
// can be fetched/cached independently — matches this admin app's own
// convention (see e.g. lg vs. LC reviews being separate endpoints too).
router.get("/lg-payouts", requireAdmin, adminLgPayoutsController.listOverview);
router.get("/lg-payouts/:partnerId", requireAdmin, adminLgPayoutsController.getDetail);
router.post("/lg-payouts/:partnerId/verify", requireAdmin, adminLgPayoutsController.verify);
router.post("/lg-payouts/:partnerId/reject", requireAdmin, adminLgPayoutsController.reject);
router.put("/lg-payouts/:partnerId/details", requireAdmin, adminLgPayoutsController.adminEditDetails);
router.post("/lg-payouts/:partnerId/batches", requireAdmin, adminLgPayoutsController.createBatch);
router.post("/lg-payouts/batches/:batchId/mark-paid", requireAdmin, adminLgPayoutsController.markPaid);
router.post("/lg-payouts/batches/:batchId/cancel", requireAdmin, adminLgPayoutsController.cancelBatch);

// Member x Location Rank + Engagement routes (Module D) — see
// services/engagement.service.js for the naming-collision note vs.
// matching.service.js's content-ranking "rank". Admin-only, no
// customer/vendor-facing equivalent exists (see brief §6).
router.get("/member-relationships", requireAdmin, adminMemberRelationshipsController.listMemberRelationships);
router.get("/member-relationships/:id", requireAdmin, adminMemberRelationshipsController.getMemberRelationshipDetail);
router.patch("/member-relationships/:id/rank", requireAdmin, adminMemberRelationshipsController.updateMemberRelationshipRank);

// Pass management routes
router.get("/passes", requireAdmin, adminPassesController.listPasses);
router.get("/passes/:id", requireAdmin, adminPassesController.getPassDetail);
router.post("/passes/:id/resend-email", requireAdmin, adminPassesController.resendEmail);

// Localgifts admin extension (brief §10) — bolted onto LC Admin rather than
// a separate app; only LG-specific panels needed to manage gifts,
// transactions, delivery issues, redemptions, refunds, and reviews.
router.get("/lg/gifts", requireAdmin, adminLgController.listGiftTemplates);
router.get("/lg/instances", requireAdmin, adminLgController.listInstances);
router.get("/lg/instances/:id", requireAdmin, adminLgController.getInstanceDetail);
router.post("/lg/instances/:id/resend-delivery", requireAdmin, adminLgController.resendDelivery);
router.post("/lg/instances/:id/notify-sender", requireAdmin, adminLgController.notifySender);
// Idempotency Keys (Phase 2, TASK 5) — retrofits refundInstance's existing
// state-machine-only protection (can't refund an already-refunded
// instance) up to the spec's "retry with the same key returns the
// original result" bar. See controllers/admin.lg.controller.js:refund.
router.post("/lg/instances/:id/refund", requireAdmin, requireIdempotencyKey(IDEMPOTENT_COMMAND.REFUND_SALE), adminLgController.refund);
router.get("/lg/deliveries", requireAdmin, adminLgController.getDeliveries);
router.get("/lg/attention", requireAdmin, adminLgController.getAttentionFeed);
router.post("/lg/payments/:id/retry", requireAdmin, adminLgController.retryStuckPayment);
router.get("/lg/reviews", requireAdmin, adminLgController.listReviews);
router.post("/lg/reviews/:id/hide", requireAdmin, adminLgController.hideReview);
router.post("/lg/reviews/:id/unhide", requireAdmin, adminLgController.unhideReview);

// Review-doc item 6 ("LG Card") — denomination/price management + card ledger.
router.get("/lg-cards/denominations", requireAdmin, adminLgCardController.listDenominations);
router.patch("/lg-cards/denominations/:valueCents", requireAdmin, adminLgCardController.updateDenomination);
router.get("/lg-cards", requireAdmin, adminLgCardController.listCards);
router.get("/lg-cards/:id", requireAdmin, adminLgCardController.getCardDetail);

// Critical Blocker #1 — financial overview: the authoritative cross-location
// summary Admin uses to verify figures match what Business sees.
// Separates: Payments received | Value redeemed | Payable | Payouts completed.
// Optional ?location_id= scopes to one location.
router.get("/lg/financial-overview", requireAdmin, adminLgController.getFinancialOverview);

// TASK 37 (Phase 8, part 4) — per-Gift review queue for Gifts published
// after a business's first (the first one is reviewed at the business
// level, TASK 36's Partners area). Not the same as /lg/reviews above
// (customer post-use ratings).
// Review #30 - Coming Soon: Early Access list + CSV export, and the "Recommend a Local Favorite" tips.
router.get("/lg/early-access", requireAdmin, comingSoonController.adminListEarlyAccess);
router.get("/lg/early-access/export", requireAdmin, comingSoonController.adminExportEarlyAccess);
router.get("/lg/local-tips", requireAdmin, comingSoonController.adminListLocalTips);
router.patch("/lg/local-tips/:id", requireAdmin, comingSoonController.adminSetLocalTipStatus);
router.get("/lg/gift-reviews", requireAdmin, adminLgController.listGiftReviews);
router.post("/lg/instances/:id/refund/retry", requireAdmin, adminLgController.retryRefund);
router.post("/lg/instances/:id/refund/release", requireAdmin, adminLgController.releaseRefund);
router.post("/lg/instances/:id/refund/reconcile", requireAdmin, adminLgController.reconcileRefund);
router.post("/lg/gifts/:id/reference-value", requireAdmin, adminLgController.verifyReferenceValue);
router.delete("/lg/gifts/:id/reference-value", requireAdmin, adminLgController.clearReferenceValueVerification);
router.post("/lg/gift-reviews/:id/approve", requireAdmin, adminLgController.approveGiftReview);
router.post("/lg/gift-reviews/:id/reject", requireAdmin, adminLgController.rejectGiftReview);

export default router;

