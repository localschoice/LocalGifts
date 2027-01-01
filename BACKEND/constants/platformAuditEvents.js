/**
 * constants/platformAuditEvents.js
 *
 * Give Admin (track 02) — TASK 1. A SEPARATE action vocabulary from
 * constants/auditEvents.js's `AUDIT_ACTION`, matching the separate table
 * (`give_admin_audit_events`, migration 139) it's written into.
 *
 * Why a new file rather than extending `AUDIT_ACTION` in place: that file's
 * own vocabulary is scoped to `audit_events` — a business-scoped
 * (`partner_id NOT NULL`) table — and its own header comments/`ENTITY_TYPE`
 * list are written entirely in terms of partner-owned entities (gifts, team
 * members, subscriptions). Mixing a platform-wide (no-partner) action list
 * into that same object would blur the exact distinction TASK 1's own brief
 * draws between the two tables. A parallel, equally small file mirrors
 * `auditEvents.js`'s own shape (a plain action-key map + a `_KEYS` array for
 * the same validate-before-insert pattern `audit.service.js` uses) without
 * conflating the two audiences.
 */

/**
 * Fixed action vocabulary for `give_admin_audit_events`. Taxonomy Settings
 * (this task) is the only real writer today — kept as its own action group
 * (not flattened) since `entity_type` is deliberately generic ("kept
 * generic for any future non-partner-scoped Give Admin action" — see the
 * migration's own header) and more platform-wide action groups are
 * expected to land here later without needing a new table.
 */
export const PLATFORM_AUDIT_ACTION = {
  // Taxonomy Settings (services/adminGive.taxonomy.service.js)
  TAXONOMY_ITEM_CREATED:    'taxonomy_item_created',
  TAXONOMY_ITEM_UPDATED:    'taxonomy_item_updated',
  TAXONOMY_ITEM_ACTIVATED:  'taxonomy_item_activated',
  TAXONOMY_ITEM_DEACTIVATED: 'taxonomy_item_deactivated',
  TAXONOMY_ITEM_REORDERED:  'taxonomy_item_reordered',
  TAXONOMY_ITEM_DELETED:    'taxonomy_item_deleted',

  // Wrapped Story Admin (services/adminWrapped.stories.service.js) - #52 Master V2
  WRAPPED_STORY_CREATED:         'wrapped_story_created',
  WRAPPED_STORY_UPDATED:         'wrapped_story_updated',
  WRAPPED_STORY_CONTENT_EDITED:  'wrapped_story_content_edited',
  WRAPPED_STORY_APPROVED:        'wrapped_story_approved',
  WRAPPED_STORY_ACTIVATED:       'wrapped_story_activated',
  WRAPPED_STORY_DEACTIVATED:     'wrapped_story_deactivated',
  WRAPPED_STORY_REVERTED:        'wrapped_story_reverted_to_draft',
  WRAPPED_STORY_IMPORTED:        'wrapped_story_imported',

  // Gift Matching Center (services/adminGive.matching.service.js)
  MATCHING_LINKS_UPDATED:        'matching_links_updated',
  MATCHING_ASSIGNMENTS_BULK:     'matching_assignments_bulk_updated',

  // Give 2.0 + GMC R2 taxonomy + Gift-to-Wish links (services/adminGive3.*.service.js)
  GIVE3_ITEM_CREATED:            'give3_item_created',
  GIVE3_ITEM_UPDATED:            'give3_item_updated',
  GIVE3_ITEM_ACTIVATED:          'give3_item_activated',
  GIVE3_ITEM_DEACTIVATED:        'give3_item_deactivated',
  GIVE3_ITEM_REORDERED:          'give3_item_reordered',
  GIVE3_LINKS_UPDATED:           'give3_links_updated',
  GIVE3_GIFT_WISHES_UPDATED:     'give3_gift_wishes_updated',
  GIVE3_GIFT_WISHES_REVIEWED:    'give3_gift_wishes_reviewed',
  GIVE3_GIFT_WISHES_PROPOSED:    'give3_gift_wishes_proposed',
  GIVE3_DATA_MAP_UPDATED:        'give3_data_map_updated',

  // Gift Card templates (services/lg.cardTemplates.service.js, LocalGifts 1.0 section 6)
  CARD_TEMPLATE_UPDATED:           'card_template_updated',
  CARD_TEMPLATE_MOMENTS_UPDATED:   'card_template_moments_updated',
  CARD_TEMPLATE_OCCASION_UPDATED:  'card_template_occasion_updated',
  CARD_TEMPLATE_OCCASION_REMOVED:  'card_template_occasion_removed',
  CARD_MOMENT_TOP3_UPDATED:        'card_moment_top3_updated',

  // Together verification (only LocalGifts Admin can verify a Gift for Together)
  TOGETHER_VERIFIED:             'together_verified',
  TOGETHER_UNVERIFIED:           'together_unverified',

  // Website launch phase PRE_LAUNCH <-> LIVE (services/websitePhase.service.js, client addendum to W04)
  WEBSITE_PHASE_CHANGED:         'website_phase_changed',
  COMING_SOON_BUSINESS_BUTTON_CHANGED: 'coming_soon_business_button_changed',
  // Contact details and Selected ideas-page texts (services/siteContent.service.js, client brief 31 Dec 2026)
  SITE_CONTACT_CHANGED:          'site_contact_changed',
  SELECTED_PAGE_TEXTS_CHANGED:   'selected_page_texts_changed',
  // Selected · Haarlem 30 businesses added, edited, replaced, removed or restored (services/lg.selected.businesses.service.js)
  SELECTED_BUSINESS_CHANGED:     'selected_business_changed',

  // Gift Reveal V10 page-1 copy per occasion (services/adminOccasionReveal.service.js)
  OCCASION_REVEAL_CREATED:       'occasion_reveal_created',
  OCCASION_REVEAL_UPDATED:       'occasion_reveal_updated',

  // LocalGifts for Kids (services/kids.service.js, migration 270)
  KIDS_SETTINGS_CHANGED:         'kids_settings_changed',
  KIDS_REGION_MODE_CHANGED:      'kids_region_mode_changed',
  KIDS_REVIEW_SAVED:             'kids_review_saved',
};

export const PLATFORM_AUDIT_ACTION_KEYS = Object.values(PLATFORM_AUDIT_ACTION);

/**
 * `entity_type` vocabulary for this table — see `auditEvents.js:ENTITY_TYPE`
 * for the equivalent on the business-scoped table. Free-text in the DB, same
 * reasoning as that file: centralized here so call sites don't hand-roll it.
 */
export const PLATFORM_ENTITY_TYPE = {
  GIVE_TAXONOMY_ITEM: 'give_taxonomy_item',
  WRAPPED_STORY: 'wrapped_story',
  GIFT: 'gift',
  GIVE_MATCHING_LINKS: 'give_matching_links',
  GIVE_MATCHING_ASSIGNMENTS: 'give_matching_assignments',
  GIVE3_ITEM: 'give3_item',
  GIVE3_GIFT_WISHES: 'give3_gift_wishes',
  CARD_TEMPLATE: 'card_template',
  WEBSITE_PHASE: 'website_phase',
  SITE_CONTENT: 'site_content',
  SELECTED_BUSINESS: 'selected_business',
  GIVE_OCCASION_REVEAL: 'give_occasion_reveal',
  KIDS_SETTINGS: 'kids_settings',
  KIDS_REGION: 'kids_region',
};
