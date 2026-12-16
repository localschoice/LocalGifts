/**
 * constants/auditEvents.js
 *
 * Audit Logging (Phase 2, TASK 4) vocabulary — per the source spec PDF §5
 * (AuditEvent entity), §11 (which actions require one), §14.6 (AUD-01
 * acceptance test). See db/migrations/122_audit_events.sql for the full
 * schema rationale.
 */

/**
 * Fixed action vocabulary. Base list is the spec's own §11 wording
 * ("publish, pause, end, delivery correction, resend, redemption, refund,
 * role change and security change"), extended with actions that exist in
 * this codebase today but weren't in the spec's list (capability change,
 * subscription lifecycle — both introduced by Task 2/3, after this spec's
 * action list was written, but clearly fall under its "protected action"
 * intent: they gate access to the product exactly like a role change gates
 * access to a feature).
 *
 * REFUND_ISSUED was wired in Phase 3 TASK 7 (merchant-initiated refunds);
 * DELIVERY_CORRECTED was wired in Phase 4 TASK 12 (services/
 * lg.delivery.service.js:correctDelivery) — both were pre-defined here
 * ahead of their features per this file's own original note, and both
 * imported that vocabulary rather than re-deriving it, as intended.
 * GIFT_ENDED is
 * likewise defined but not wired — `services/business.lg.service.js`'s
 * `ALLOWED_STATUS_TRANSITIONS` only supports draft→published and
 * published⇄paused today; there is no "ended" state a gift can actually
 * reach, so there is no real mutation to log this against yet. Do not
 * invent a fake call site for either — see BACKEND/API_DOCS_LG.md §19 for
 * the full list of what's wired vs. pre-defined-only.
 */
export const AUDIT_ACTION = {
  // Structured Menu review, A4 (services/lg.menu.service.js, services/admin.menuReviews.service.js)
  MENU_REVISION_SUBMITTED:         'menu_revision_submitted',
  MENU_REVISION_APPROVED:          'menu_revision_approved',
  MENU_REVISION_CHANGES_REQUESTED: 'menu_revision_changes_requested',
  // Gifts (services/business.lg.service.js)
  GIFT_PUBLISHED:          'gift_published',
  GIFT_PAUSED:             'gift_paused',
  GIFT_ENDED:              'gift_ended', // pre-defined, not wired — no 'ended' transition exists yet, see note above
  GIFT_DUPLICATED:         'gift_duplicated',
  // Redemption (services/lg.scan.service.js)
  GIFT_REDEEMED:           'gift_redeemed',
  // Gift security (7 Dec 2026, services/lg.giftReceiptCode.service.js): the sender made a new Receipt code for a shared Gift (every earlier
  // code and device session stopped working), and a code that was locked after too many wrong entries. Never the code itself.
  RECEIPT_CODE_RENEWED:    'receipt_code_renewed',
  RECEIPT_CODE_LOCKED:     'receipt_code_locked',
  // Delivery correction (Phase 4, TASK 12 — services/lg.delivery.service.js)
  DELIVERY_CORRECTED:      'delivery_corrected',
  // Refund & Resend spec (26 Nov 2026): the business resend of a Gift, its start and its outcome (services/business.lg.sales.service.js:resendGiftForLocation).
  // metadata: resend_id (one per start), delivery_attempt_id (the gift_delivery_attempts row of that send).
  GIFT_RESEND_STARTED:     'gift_resend_started',
  GIFT_RESENT:             'gift_resent',
  GIFT_RESEND_FAILED:      'gift_resend_failed',
  // Team & Access (services/business.team.service.js)
  TEAM_MEMBER_INVITED:     'team_member_invited',
  TEAM_MEMBER_UPDATED:     'team_member_updated', // role/permission_templates changes — spec's "role change"
  TEAM_MEMBER_REMOVED:     'team_member_removed',
  // Business Capabilities (Task 2 — services/business.capabilities.service.js)
  CAPABILITY_CHANGED:      'capability_changed',
  // Subscriptions & Billing (Task 3 — services/lg.subscription*.service.js)
  SUBSCRIPTION_STARTED:    'subscription_started',
  SUBSCRIPTION_CANCELLED:  'subscription_cancelled',
  SUBSCRIPTION_PAST_DUE:   'subscription_past_due',
  // Merchant-initiated refunds (Phase 3, TASK 7 — services/lg.refund.service.js)
  REFUND_ISSUED:           'refund_issued',
  // Voucher Strategy 1.0: the steps around a refund, and Admin's verification of an Offer's t.w.v.
  REFUND_LOCKED:           'refund_locked',
  REFUND_FAILED:           'refund_failed',
  REFUND_LOCK_RELEASED:    'refund_lock_released',
  // Chargebacks (services/lg.chargeback.service.js): the bank reversed the payment / Mollie reversed that chargeback.
  GIFT_CHARGEBACK:          'gift_chargeback',
  GIFT_CHARGEBACK_REVERSED: 'gift_chargeback_reversed',
  // W02: what the email provider reported about a Gift email, the only proof of delivery there is (services/resendWebhook.service.js).
  // entity_type is ENTITY_TYPE.GIFT_INSTANCE, metadata holds message_id and the provider's event type.
  GIFT_EMAIL_DELIVERED:    'gift_email_delivered',
  GIFT_EMAIL_FAILED:       'gift_email_failed',
  GIFT_CODE_LOCKOUT:       'gift_code_lockout',
  GIFT_REFERENCE_VALUE_VERIFIED:   'gift_reference_value_verified',
  GIFT_REFERENCE_VALUE_UNVERIFIED: 'gift_reference_value_unverified',
  // Redeem PIN (Task 6 — services/redeemPin.service.js). §11's "...role
  // change and security change..." covers this: a PIN is a security
  // credential, and rotating it is exactly a security change.
  REDEEM_PIN_ROTATED:      'redeem_pin_rotated',
  // Give Admin (track 02, TASK 2) — Business Detail's re-geocode action
  // (services/adminGive.business.service.js). Business/location-scoped
  // (has a real partner_id, per that location's own row), unlike track 02
  // TASK 1's taxonomy actions — those go through the SEPARATE
  // `give_admin_audit_events` table (migration 139), never this one. See
  // that migration's own header comment for the full reasoning on why the
  // two tables exist.
  LOCATION_COORDINATES_CORRECTED: 'location_coordinates_corrected',
  // "Admin full manual control over ALL Business data" — the generic admin
  // Locations edit endpoint (`PUT /api/admin/locations/:id`, used by both
  // the main admin Locations directory AND (once wired) the Onboarding
  // Review page) previously logged NOTHING at all — a real, confirmed gap
  // against "for important/sensitive changes, maintain an audit trail
  // showing what changed, old/new value, date/time, Business or Admin."
  // Mirrors GIFT_BASE_FIELDS_UPDATED's own before/after-diff shape exactly.
  LOCATION_FIELDS_UPDATED: 'location_fields_updated',
  // Same requirement, for the two real gaps found while building this:
  // admin directly correcting/entering payout (bank) details on the
  // business's behalf (not just verifying/rejecting what they submitted),
  // and admin directly correcting subscription/plan data.
  PAYOUT_DETAILS_ADMIN_EDITED: 'payout_details_admin_edited',
  SUBSCRIPTION_ADMIN_EDITED: 'subscription_admin_edited',
  // Client doc "LG - Review" point 4 — Admin changing a business's primary
  // account language (partners.locale, migration 160).
  PARTNER_LOCALE_UPDATED: 'partner_locale_updated',
  // Give Admin (track 02, TASK 3) — Gift Detail + Give Settings
  // (services/adminGive.gift.service.js). Business/gift-scoped (real
  // partner_id via the gift's own location), same audit_events table as
  // everything above — never TASK 1's platform table.
  //
  // GIFT_BASE_FIELDS_UPDATED covers price/validity/type/etc edits made
  // through this admin view — a REAL, disclosed gap found while building
  // this: `business.lg.service.js:updateGift()` (reused here as-is, per
  // this task's own instruction not to fork it) has never logged an audit
  // event at all, on EITHER the merchant or admin path — this task's own
  // audit requirement only covers admin's own actions, so the missing
  // audit call is added here at the admin-service layer, not by editing
  // the shared `updateGift()` (which would also change merchant-side
  // behavior, outside this task's scope). Status transitions (publish/
  // pause) are NOT duplicated here — `setGiftStatus()` already logs
  // GIFT_PUBLISHED/GIFT_PAUSED itself, reused as-is.
  GIFT_BASE_FIELDS_UPDATED: 'gift_base_fields_updated',
  GIVE_CATEGORY_ASSIGNED:   'give_category_assigned',
  GIFT_CLASSIFIED:          'gift_classified', // Simplified gift mapping (27 Oct 2026): Admin set a Gift's categories, moments and interests
  GIVE_PREFERENCES_UPDATED: 'give_preferences_updated',
  GIVE_OCCASIONS_UPDATED:   'give_occasions_updated',
  GIVE_GOAL_WISHES_UPDATED: 'give_goal_wishes_updated', // #52 Give 2.0 - goal/wish tagging
  GIVE_WISHES_UPDATED:      'give_wishes_updated', // Review-doc item 15 ("Give Flow — Gift Wishes")
  // Review #10 - Admin changed a Gift's or a business's consumer availability state (live / stopped_for_sale / not_redeemable).
  AVAILABILITY_CHANGED:     'availability_changed',
  // Onboarding State Machine Rework (Tracks 03+04, TASK 1) — every
  // partners.onboarding_status transition now gets a real audit_events row
  // (previously: none of approve/request-changes/reject logged anything —
  // see services/admin.partners.service.js's own doc comments on each).
  // entity_type is ENTITY_TYPE.ONBOARDING, entity_id is the relevant
  // partner_onboarding_reviews.id (migration 142) where one exists.
  ONBOARDING_SUBMITTED:          'onboarding_submitted',
  ONBOARDING_APPROVED:           'onboarding_approved',
  ONBOARDING_CHANGES_REQUESTED:  'onboarding_changes_requested',
  ONBOARDING_REJECTED:           'onboarding_rejected',
  // Direct project-owner request (2026-09-18) — `rejected` was genuinely
  // terminal in the app (no resubmit path, confirmed at both the backend
  // guard level and the admin UI's own "This is terminal" copy) with no
  // way back if the business convinces an admin otherwise off-platform
  // (a phone call, an email — the real scenario this was requested for).
  // `reopenOnboarding` (admin.partners.service.js) is the one new edge
  // this adds: `rejected` -> `in_review`, admin-only, logged here.
  ONBOARDING_REOPENED:           'onboarding_reopened',
  // acceptCurrentOnboardingData (admin.partners.service.js) — an admin
  // accepted material changes made after approval as a new approved revision.
  ONBOARDING_CHANGES_ACCEPTED:   'onboarding_changes_accepted',
  // confirmGoLive's own transition, approved_awaiting_payment/
  // paid_awaiting_activation -> live — distinct from ONBOARDING_APPROVED
  // (that's the earlier in_review -> approved_awaiting_payment step).
  ONBOARDING_ACTIVATED:          'onboarding_activated',
  // Selected Partners (15 Dec 2026, services/selectedPartnerOffer.service.js): the annual offer Admin assigns at approval,
  // a deliberate reissue before payment, and an alert for an inconsistent snapshot or a payment for a superseded offer.
  PARTNER_OFFER_ASSIGNED:        'partner_offer_assigned',
  PARTNER_OFFER_REISSUED:        'partner_offer_reissued',
  PARTNER_OFFER_ALERT:           'partner_offer_alert',
  PARTNER_OFFER_EMAIL_RESENT:    'partner_offer_email_resent',
  // Onboarding Admin (Track 04, TASK 6) — closes a real, confirmed gap:
  // `services/admin.lg.service.js:approveGiftReview`/`rejectGiftReview`
  // (TASK 37's per-Gift review queue for a `live` business's Gifts AFTER
  // onboarding) wrote no audit_events row at all before this. Deliberately
  // distinct from GIFT_PUBLISHED above — that action means "this Gift's
  // own status changed" (fired by setGiftStatus for a normal merchant/admin
  // publish too); these mean "an admin resolved a REVIEW decision," the
  // same distinction ONBOARDING_APPROVED draws from GIFT_PUBLISHED for the
  // onboarding Gift's own auto-publish.
  GIFT_REVIEW_APPROVED: 'gift_review_approved',
  GIFT_REVIEW_REJECTED: 'gift_review_rejected',
  // Direct client request (2026-09-16) — ongoing, post-live moderation of
  // a business's material profile fields (name/category/address/
  // coordinates). services/locationProfileChange.service.js. entity_type
  // is ENTITY_TYPE.LOCATION, entity_id is the
  // location_profile_change_requests.id.
  PROFILE_CHANGE_SUBMITTED:         'profile_change_submitted',
  PROFILE_CHANGE_APPROVED:          'profile_change_approved',
  PROFILE_CHANGE_REJECTED:          'profile_change_rejected',
  PROFILE_CHANGE_CHANGES_REQUESTED: 'profile_change_changes_requested',
  PROFILE_CHANGE_WITHDRAWN:         'profile_change_withdrawn',
  // Pre-launch QA fix (point 7) — the Gift-side counterpart of
  // PROFILE_CHANGE_*, same reasoning: ongoing, post-live moderation of a
  // Gift's material fields (price/value/category/terms/validity).
  // services/giftChange.service.js. entity_type is ENTITY_TYPE.GIFT,
  // entity_id is the gift_change_requests.id.
  GIFT_CHANGE_SUBMITTED:         'gift_change_submitted',
  GIFT_CHANGE_APPROVED:          'gift_change_approved',
  GIFT_CHANGE_REJECTED:          'gift_change_rejected',
  GIFT_CHANGE_CHANGES_REQUESTED: 'gift_change_changes_requested',
  GIFT_CHANGE_WITHDRAWN:         'gift_change_withdrawn',
  // #3 (24 Nov 2026) Store Page logo: business upload -> Admin approve / reject, or Admin sets / removes it directly.
  // services/business.logo.service.js. entity_type is ENTITY_TYPE.LOCATION.
  LOGO_SUBMITTED:    'logo_submitted',
  LOGO_APPROVED:     'logo_approved',
  LOGO_REJECTED:     'logo_rejected',
  LOGO_SET_BY_ADMIN: 'logo_set_by_admin',
  LOGO_REMOVED:      'logo_removed',
  // Google listing links (client answer 4, 30 Nov 2026; services/googlePlaceLinks.service.js, migration 253). entity_type LOCATION.
  GOOGLE_LINK_AUTO_LINKED:  'google_link_auto_linked',
  GOOGLE_LINK_SUGGESTED:    'google_link_suggested',
  GOOGLE_LINK_APPROVED:     'google_link_approved',
  GOOGLE_LINK_REJECTED:     'google_link_rejected',
  GOOGLE_LINK_UNLINKED:     'google_link_unlinked',
  GOOGLE_LINK_SET_BY_ADMIN: 'google_link_set_by_admin',
  // Pre-launch QA fix (point 42) — Admin hiding/unhiding an obviously
  // abusive/spam customer review (`gift_reviews`, migration 154). Distinct
  // from GIFT_REVIEW_APPROVED/REJECTED above — those resolve a MERCHANT's
  // request to publish a Gift; this moderates a CUSTOMER's post-redemption
  // rating. entity_type is ENTITY_TYPE.CUSTOMER_REVIEW, entity_id is the
  // gift_reviews.id.
  CUSTOMER_REVIEW_HIDDEN:   'customer_review_hidden',
  CUSTOMER_REVIEW_UNHIDDEN: 'customer_review_unhidden',
  // Pre-launch QA fix (point 30, "Post-payment failure recovery") — an
  // admin manually re-triggered post-payment processing for an LG Gift
  // payment that Mollie confirmed paid but whose gift_instances row never
  // got created the first time (services/admin.lg.service.js:
  // retryStuckLgPayment). entity_type is ENTITY_TYPE.GIFT_INSTANCE,
  // entity_id is the newly-created gift_instances row's own id.
  LG_PAYMENT_PROCESSING_RETRIED: 'lg_payment_processing_retried',
  // Admin-Assisted Onboarding (Bug #11)
  ASSISTED_ONBOARDING_DRAFT_SAVED: 'assisted_onboarding_draft_saved',
  PARTNER_CREATED:                 'partner_created',
  PARTNER_UPDATED:                 'partner_updated',
  PARTNER_INVITED:                 'partner_invited',
  // LocalGifts 1.0 ("Manage payouts", "Audit logs and recovery actions"): every step of a payout, so who requested, approved, paid or cancelled
  // money is always on record. entity_type is ENTITY_TYPE.PAYOUT_BATCH (entity_id = lg_payout_batches.id) except the two bank-details actions
  // (ENTITY_TYPE.PAYOUT_DETAILS). LG_PAYOUT_REQUESTED is the business asking (actor: the business user); the rest are Admin.
  LG_PAYOUT_REQUESTED:          'lg_payout_requested',
  LG_PAYOUT_REQUEST_CANCELLED:  'lg_payout_request_cancelled',
  LG_PAYOUT_BATCH_CREATED:      'lg_payout_batch_created',
  LG_PAYOUT_BATCH_PAID:         'lg_payout_batch_paid',
  LG_PAYOUT_BATCH_CANCELLED:    'lg_payout_batch_cancelled',
  PAYOUT_DETAILS_VERIFIED:      'payout_details_verified',
  PAYOUT_DETAILS_REJECTED:      'payout_details_rejected',
};

export const AUDIT_ACTION_KEYS = Object.values(AUDIT_ACTION);

/**
 * Who performed the action. The spec's §5 field list just says `actor_id`
 * with no enumerated actor-type vocabulary; this codebase's own role
 * vocabulary (owner/manager/staff — see constants/teamPermissions.js) is
 * the natural source for `business_*`. `business_staff` is an addition
 * beyond what earlier task briefs suggested (which only listed owner/
 * manager/admin/system) — added because gift publish/pause/duplicate can
 * genuinely be performed by a Staff member holding the `lg_gift_manager`
 * template, and collapsing that into 'system' or 'business_manager' would
 * misrepresent who actually acted. `system` covers webhook-triggered
 * events with no human actor (e.g. Mollie marking a subscription past_due)
 * AND unauthenticated actions with no business-user session to attribute
 * (e.g. a gift redeemed via the public, scan_token-gated flow with no
 * login — routes/lg.scan.js) — the public-redemption case is a real
 * "unauthenticated but not automated" gap the spec doesn't address, and
 * `system` is the closest available bucket rather than inventing a sixth
 * category for one edge case; see services/lg.scan.service.js's
 * `logAuditEvent` call for the reasoning inline.
 */
export const ACTOR_TYPE = {
  BUSINESS_OWNER:    'business_owner',
  BUSINESS_MANAGER:  'business_manager',
  BUSINESS_STAFF:    'business_staff',
  ADMIN:             'admin',
  SYSTEM:            'system',
  // Task 6 addition — a redemption performed under a valid Redeem PIN
  // session. Deliberately its OWN value, not folded into SYSTEM (which
  // would wrongly imply no one identifiable was involved — a PIN session
  // is scoped to a specific location and requires an Owner to have issued
  // it) or BUSINESS_STAFF (which would wrongly imply a full staff login
  // occurred — a PIN session has no profileId at all, see
  // middleware/requireRedeemPinAuth.js). See db/migrations/124_redeem_pins.sql
  // for the corresponding audit_events.actor_type CHECK widening.
  REDEEM_PIN_STAFF:  'redeem_pin_staff',
  // TASK 28 addition — a signed-in CUSTOMER correcting their own Given
  // gift's recipient email (services/lg.customer.service.js, via the
  // shared correctDelivery() core). Every other value here describes a
  // merchant/platform-side actor; this is a genuinely new kind, not a
  // reuse of any existing bucket — same reasoning REDEEM_PIN_STAFF used
  // to justify its own addition rather than folding into SYSTEM/
  // BUSINESS_STAFF. See db/migrations/133_lg_given_actions.sql for the
  // corresponding audit_events.actor_type CHECK widening.
  CUSTOMER:          'customer',
};

export const ACTOR_TYPE_KEYS = Object.values(ACTOR_TYPE);

/**
 * Maps req.partner.role (from middleware/requirePartnerAuth.js — 'owner' |
 * 'manager' | 'staff') to an ACTOR_TYPE. Centralized here so every call
 * site derives this the same way.
 */
export function actorTypeFromPartnerRole(role) {
  if (role === 'owner') return ACTOR_TYPE.BUSINESS_OWNER;
  if (role === 'manager') return ACTOR_TYPE.BUSINESS_MANAGER;
  if (role === 'staff') return ACTOR_TYPE.BUSINESS_STAFF;
  return ACTOR_TYPE.SYSTEM;
}

/**
 * `entity_type` — what the event is about. Free-text in the DB (no CHECK
 * constraint, unlike `actor_type` — new entity types will keep appearing
 * as more of the product is built, and a migration per new type isn't
 * worth it), but centralized here so every call site uses the same string.
 */
export const ENTITY_TYPE = {
  MENU_REVISION: 'menu_revision',
  GIFT:          'gift',
  GIFT_INSTANCE: 'gift_instance',
  TEAM_MEMBER:   'team_member',
  CAPABILITY:    'business_capability',
  SUBSCRIPTION:  'subscription',
  REDEEM_PIN:    'redeem_pin',
  // Give Admin (track 02, TASK 2) — a location, targeted by its own re-geocode action.
  LOCATION:      'location',
  PAYOUT_DETAILS: 'payout_details',
  PAYOUT_BATCH:   'payout_batch',
  // Client doc "LG - Review" point 4 — a partner account-level field
  // (locale) that isn't specifically onboarding-lifecycle-shaped.
  PARTNER:       'partner',
  // Onboarding State Machine Rework (Tracks 03+04, TASK 1) — a partner's
  // onboarding lifecycle. entity_id is the relevant
  // partner_onboarding_reviews.id (migration 142) where one exists, else
  // the partner_id itself (confirmGoLive has no single review row it's
  // resolving — it may finalize a review from a prior revision).
  ONBOARDING:    'onboarding',
  // Pre-launch QA fix (point 42) — a customer's post-redemption gift_reviews row.
  CUSTOMER_REVIEW: 'gift_review',
};
