export const keys = {
  passes: {
    all:    () => ["passes"],
    lists:  () => ["passes", "list"],
    list:   (params) => ["passes", "list", params],
    detail: (id) => ["passes", "detail", id],
  },

  customers: {
    all:    () => ["customers"],
    lists:  () => ["customers", "list"],
    list:   (params) => ["customers", "list", params],
    detail: (id) => ["customers", "detail", id],
  },

  partners: {
    all:    () => ["partners"],
    lists:  () => ["partners", "list"],
    list:   (params) => ["partners", "list", params],
    detail: (id) => ["partners", "detail", id],
    mollie: (id) => ["partners", "mollie", id],
  },

  locations: {
    all:    () => ["locations"],
    lists:  () => ["locations", "list"],
    list:   (params) => ["locations", "list", params],
    detail: (id) => ["locations", "detail", id],
    deals:  (locationId) => ["locations", "deals", locationId],
  },

  inquiries: {
    all:  () => ["inquiries"],
    list: (params) => ["inquiries", "list", params],
  },

  contact: {
    all:  () => ["contact"],
    list: (params) => ["contact", "list", params],
  },

  cms: {
    all:    () => ["cms"],
    list:   (params) => ["cms", "list", params],
    detail: (key, locale) => ["cms", "detail", key, locale],
  },

  actions: {
    all:   () => ["actions"],
    queue: () => ["actions", "queue"],
  },

  dashboard: {
    all:   () => ["dashboard"],
    stats: () => ["dashboard", "stats"],
  },

  featuredLocation: {
    all:    () => ["featuredLocation"],
    detail: () => ["featuredLocation", "detail"],
  },

  myPass: {
    all:  () => ["myPass"],
  },

  featuredDeals: {
    all:  () => ["featuredDeals"],
    list: () => ["featuredDeals", "list"],
  },

  mainCategories: {
    all:  () => ["mainCategories"],
    list: () => ["mainCategories", "list"],
  },

  categoryLabels: {
    all:  () => ["categoryLabels"],
    list: (params) => ["categoryLabels", "list", params],
  },

  areas: {
    all:  () => ["areas"],
    list: () => ["areas", "list"],
  },

  cities: {
    all:  () => ["cities"],
    list: (params) => ["cities", "list", params],
  },

  deliveryAreas: {
    all:      () => ["deliveryAreas"],
    list:     () => ["deliveryAreas", "list"],
    detail:   (id) => ["deliveryAreas", "detail", id],
    eligible: (id) => ["deliveryAreas", "eligible", id],
    assigned: (id) => ["deliveryAreas", "assigned", id],
    forLocation: (locationId) => ["deliveryAreas", "forLocation", locationId],
  },

  scanLogs: {
    all:  () => ["scanLogs"],
    list: (params) => ["scanLogs", "list", params],
  },

  dealUsages: {
    all:  () => ["dealUsages"],
    list: (params) => ["dealUsages", "list", params],
  },

  claims: {
    all:  () => ["claims"],
    list: (params) => ["claims", "list", params],
  },

  // Module D — Member x Location Rank + Engagement engine (admin-only).
  memberRelationships: {
    all:    () => ["memberRelationships"],
    list:   (params) => ["memberRelationships", "list", params],
    detail: (id) => ["memberRelationships", "detail", id],
  },

  placeTips: {
    all:  () => ["placeTips"],
    list: (params) => ["placeTips", "list", params],
  },

  initiativeTips: {
    all:  () => ["initiativeTips"],
    list: (params) => ["initiativeTips", "list", params],
  },

  benefits: {
    all:  () => ["benefits"],
    list: (params) => ["benefits", "list", params],
  },

  featuredBenefit: {
    all:    () => ["featuredBenefit"],
    detail: () => ["featuredBenefit", "detail"],
  },

  deletionRequests: {
    all:  () => ["deletionRequests"],
    list: (params) => ["deletionRequests", "list", params],
  },

  // Admin cross-vendor payout management (Vendor Manual Payout feature).
  payouts: {
    all:    () => ["payouts"],
    list:   (params) => ["payouts", "list", params ?? {}],
    detail: (partnerId) => ["payouts", "detail", partnerId],
  },

  // Pre-launch QA fix (point 27, "Complete money flow") — LocalGifts payouts.
  lgPayouts: {
    all:    () => ["lg-payouts"],
    list:   (params) => ["lg-payouts", "list", params ?? {}],
    detail: (partnerId) => ["lg-payouts", "detail", partnerId],
  },

  business: {
    all:            () => ["business"],
    locations:      () => ["business", "locations"],
    mainCategories: () => ["business", "mainCategories"],
    areas:          () => ["business", "areas"],
    offerCategories: (locationId) => ["business", "offerCategories", locationId],
    offers:         (locationId) => ["business", "offers", locationId],
    offer:          (locationId, offerId) => ["business", "offers", locationId, offerId],
    fulfilment:     (locationId) => ["business", "fulfilment", locationId],
    orders:         (locationId, status) => ["business", "orders", locationId, status ?? "active"],
    order:          (orderId) => ["business", "order", orderId],
    finance:        (locationId, params) => ["business", "finance", locationId, params ?? {}],
    settings:       (locationId) => ["business", "settings", locationId],
    benefits:       (locationId) => ["business", "benefits", locationId],
    benefit:        (locationId, dealId) => ["business", "benefits", locationId, dealId],
    profile:        (locationId) => ["business", "profile", locationId],
    specialDates:   (locationId) => ["business", "specialDates", locationId],
    claims:         (locationId) => ["business", "claims", locationId],
    team:           () => ["business", "team"],
    session:        () => ["business", "session"],
    payoutDetails:  () => ["business", "payoutDetails"],
    payoutSummary:  () => ["business", "payoutSummary"],
    payoutBatches:  () => ["business", "payoutBatches"],
    // Localgifts — Business OS gift management (BACKEND routes/business.js /lg/*)
    lgGifts:        (locationId) => ["business", "lgGifts", locationId],
    lgGift:         (locationId, giftId) => ["business", "lgGifts", locationId, giftId],
    lgDashboard:    (locationId) => ["business", "lgDashboard", locationId],
    // Localgifts — Business OS Scan & Redeem (BACKEND routes/business.js /lg/scan/*)
    lgScanCheck:    (locationId, giftIdPublic) => ["business", "lgScanCheck", locationId, giftIdPublic],
    lgScanRecent:   (locationId, params) => ["business", "lgScanRecent", locationId, params ?? {}],
  },

  // Give Admin (track 02) — Taxonomy Settings (BACKEND routes/admin.js /give/taxonomy)
  giveTaxonomy: {
    all:  () => ["giveTaxonomy"],
    list: () => ["giveTaxonomy", "list"],
  },

  // Gift Reveal V10 — page-1 copy per occasion (BACKEND routes/admin.js /give/occasion-reveal)
  occasionReveal: {
    all:  () => ["occasionReveal"],
    list: () => ["occasionReveal", "list"],
  },

  // LocalGifts 1.0 section 6/14 — Gift Card templates (BACKEND routes/admin.js /card-templates)
  cardTemplates: {
    all:  () => ["cardTemplates"],
    list: () => ["cardTemplates", "list"],
  },

  // Review-doc item 7 ("Gift Calendar") — holidays (BACKEND routes/admin.js /calendar-holidays)
  giftCalendarHolidays: {
    all:  () => ["giftCalendarHolidays"],
    list: () => ["giftCalendarHolidays", "list"],
    dateGaps: () => ["giftCalendarHolidays", "date-gaps"],
  },

  // Client answer 4 (30 Nov 2026) — Google listing links queue (BACKEND routes/admin.js /google-links)
  googleLinks: {
    all:  () => ["googleLinks"],
    list: (status) => ["googleLinks", "list", status],
  },

  // Give Admin (track 02) — Business Detail (BACKEND routes/admin.js /give/business/:id)
  giveBusiness: {
    all:    () => ["giveBusiness"],
    list:   (params) => ["giveBusiness", "list", params],
    detail: (id) => ["giveBusiness", "detail", id],
  },

  // Give Admin (track 02) — Gift Detail + Give Settings (BACKEND routes/admin.js /give/gifts/:id)
  giveGift: {
    all:    () => ["giveGift"],
    list:   (params) => ["giveGift", "list", params],
    detail: (id) => ["giveGift", "detail", id],
  },

  // Gift Matching Center (BACKEND routes/admin.js /give/matching)
  giveMatching: {
    all:         () => ["giveMatching"],
    library:     () => ["giveMatching", "library"],
    preferences: () => ["giveMatching", "preferences"],
    assignments: (params) => ["giveMatching", "assignments", params],
    history:     (limit) => ["giveMatching", "history", limit],
    simulate:    (params) => ["giveMatching", "simulate", params],
  },

  // Give 2.0 + GMC R2 (BACKEND routes/admin.js /give3/*) - taxonomy management
  give3Taxonomy: {
    all:        () => ["give3Taxonomy"],
    full:       () => ["give3Taxonomy", "full"],
    validate:   () => ["give3Taxonomy", "validate"],
    history:    (limit) => ["give3Taxonomy", "history", limit],
  },
  // Give 2.0 + GMC R2 - Gift-to-Wish links, refinement data, simulator
  give3Links: {
    all:        () => ["give3Links"],
    giftWishes: (params) => ["give3Links", "giftWishes", params],
    refinement: () => ["give3Links", "refinement"],
    cuisines:   (giftId) => ["give3Links", "cuisines", giftId],
    simulate:   (params) => ["give3Links", "simulate", params],
  },

  // Wrapped V2 - Together review (BACKEND routes/admin.js /wrapped/together-review)
  togetherReview: {
    all:  () => ["togetherReview"],
    list: (filter) => ["togetherReview", "list", filter],
  },

  // Give Admin (track 02) — Give Overview (BACKEND routes/admin.js /give/overview)
  giveOverview: {
    all: () => ["giveOverview"],
  },

  // Give Admin (track 02) — Match Preview + Inspector (BACKEND routes/admin.js /give/match-preview)
  giveMatchPreview: {
    all:  () => ["giveMatchPreview"],
    list: (params) => ["giveMatchPreview", "list", params],
  },

  // Wrapped Story Admin (#52 Master V2) (BACKEND routes/admin.js /wrapped/stories)
  wrappedStories: {
    all:    () => ["wrappedStories"],
    list:   (params) => ["wrappedStories", "list", params],
    detail: (id) => ["wrappedStories", "detail", id],
    vibes:  () => ["wrappedStories", "vibes"],
  },

  // Selected Partners (15 Dec 2026): offer per business, reminders, follow-up queue, report.
  // LocalGifts for Kids, phase 0 (BACKEND routes/admin.js /kids/*)
  kids: {
    all:      () => ["kids"],
    settings: () => ["kids", "settings"],
    reviews:  (status) => ["kids", "reviews", status],
  },

  selectedPartners: {
    all:      () => ["selectedPartners"],
    offer:    (partnerId) => ["selectedPartners", "offer", partnerId],
    settings: () => ["selectedPartners", "settings"],
    followUp: () => ["selectedPartners", "followUp"],
    report:   (params) => ["selectedPartners", "report", params],
  },

  // Selected · Haarlem 30 (BACKEND routes/admin.js /selected*): invitation links and replies
  selectedHaarlem: {
    all:     () => ["selectedHaarlem"],
    list:    () => ["selectedHaarlem", "list"],
    replies: () => ["selectedHaarlem", "replies"],
    offerHistory: (slug) => ["selectedHaarlem", "offerHistory", slug],
    team:    () => ["selectedHaarlem", "team"],
    mail:    (slug) => ["selectedHaarlem", "mail", slug],
    followUp: (slug) => ["selectedHaarlem", "followUp", slug],
    businesses: () => ["selectedHaarlem", "businesses"],
    pageTexts: () => ["selectedHaarlem", "pageTexts"],
  },

  // Contact details shown on the Coming Soon page and in the Selected emails (client brief 31 Dec 2026)
  siteContact: () => ["siteContact"],

  // Onboarding Admin (Track 04, TASK 3/4) — Review Queue + Review Detail
  // (BACKEND routes/admin.js /onboarding/reviews[/:partnerId])
  onboardingReviews: {
    all:    () => ["onboardingReviews"],
    list:   (params) => ["onboardingReviews", "list", params],
    detail: (partnerId) => ["onboardingReviews", "detail", partnerId],
  },

  // Direct client request (2026-09-16) — ongoing, post-live moderation of
  // a business's material profile-field changes.
  profileChanges: {
    all:    () => ["profileChanges"],
    list:   (params) => ["profileChanges", "list", params],
    detail: (id) => ["profileChanges", "detail", id],
  },

  // Pre-launch QA fix (point 7) — Gift-side counterpart of profileChanges.
  giftChanges: {
    all:    () => ["giftChanges"],
    list:   (params) => ["giftChanges", "list", params],
    detail: (id) => ["giftChanges", "detail", id],
  },

  // A4 Structured Menu review.
  menuReviews: {
    all:    () => ["menuReviews"],
    list:   (params) => ["menuReviews", "list", params],
    detail: (id) => ["menuReviews", "detail", id],
  },

  // LocalGifts 1.0 LG Admin - global audit log (read-only)
  auditLog: {
    all:     () => ["auditLog"],
    list:    (params) => ["auditLog", "list", params],
    options: () => ["auditLog", "options"],
  },

  // Localgifts admin extension (BACKEND routes/admin.js /lg/*)
  lg: {
    all:              () => ["lg"],
    gifts:            (params) => ["lg", "gifts", params ?? {}],
    instances:        (params) => ["lg", "instances", params ?? {}],
    instance:         (id) => ["lg", "instances", "detail", id],
    attention:        () => ["lg", "attention"],
    deliveries:       (params) => ["lg", "deliveries", params ?? {}],
    reviews:          (params) => ["lg", "reviews", params ?? {}],
    giftReviews:      (params) => ["lg", "gift-reviews", params ?? {}],
    // Critical Blocker #1 — financial overview cache key.
    // locationId=undefined = platform-wide; locationId=uuid = per-location.
    financialOverview: (locationId) => ["lg", "financial-overview", locationId ?? "all"],
  },

  // Admin-Assisted Onboarding (Bug #11)
  assistedOnboarding: {
    all:    () => ["assistedOnboarding"],
    drafts: () => ["assistedOnboarding", "drafts"],
    draft:  (partnerId) => ["assistedOnboarding", "draft", partnerId],
  },
};
