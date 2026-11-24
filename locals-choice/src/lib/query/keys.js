export const keys = {
  locations: {
    all:    () => ["locations"],
    lists:  () => ["locations", "list"],
    list:   (params)     => ["locations", "list", params],
    detail: (id)         => ["locations", "detail", id],
    bySlug: (slug, locale) => ["locations", "detail", "slug", slug, locale],
    deals:  (locationId) => ["locations", "deals", locationId],
  },

  benefits: {
    detail: (locationSlug, dealId, locale) => ["benefits", "detail", locationSlug, dealId, locale],
    list:   (params) => ["benefits", "list", params],
  },

  areas: {
    all: () => ["areas"],
  },

  offers: {
    list: (slug, params) => ["offers", "list", slug, params],
  },

  cart: {
    all: (locale) => ["cart", "all", locale ?? "nl"],
    detail: (slug, locale) => ["cart", slug, locale ?? "nl"],
  },

  fulfilmentOptions: {
    detail: (slug, params) => ["fulfilmentOptions", slug, params],
  },

  categories: {
    all: () => ["categories"],
  },

  featuredLocation: {
    byLocale: (locale) => ["featuredLocation", locale],
  },

  passes: {
    all:    () => ["passes"],
    lists:  () => ["passes", "list"],
    list:   (params) => ["passes", "list", params],
    detail: (id)    => ["passes", "detail", id],
  },

  passTypes: {
    all: () => ["passTypes"],
  },

  membership: {
    all:    () => ["membership"],
    lists:  () => ["membership", "list"],
    list:   (params) => ["membership", "list", params],
    detail: (id)    => ["membership", "detail", id],
  },

  auth: {
    me:   () => ["auth", "me"],
    pass: () => ["auth", "pass"],
  },

  customerPass: {
    byToken: (token) => ["customerPass", "byToken", token],
  },

  validate: {
    pass: (passId) => ["validate", passId],
  },

  cms: {
    all:  () => ["cms"],
    page: (prefix, locale) => ["cms", locale, prefix],
  },

  inquiry: {
    all: () => ["inquiry"],
  },

  claim: {
    location: (scanToken, dealId) => ["claim", "location", scanToken, dealId ?? null],
  },

  vendorClaims: {
    all:      (dashboardToken)                           => ["vendorClaims", dashboardToken],
    filtered: (dashboardToken, locationId, dateFilter)   => ["vendorClaims", dashboardToken, locationId ?? null, dateFilter ?? null],
  },

  likes: {
    all:  () => ["likes"],
    list: (type) => ["likes", "list", type ?? null],
    ids:  () => ["likes", "ids"],
  },

  activities: {
    all:         ()                        => ["activities"],
    list:        (category, page, limit)   => ["activities", category ?? null, page, limit],
    unreadCount: ()                        => ["activities", "unreadCount"],
  },

  payments: {
    invoices: () => ["payments", "invoices"],
  },

  preferences: {
    get: () => ["preferences"],
  },

  orders: {
    list:   (customerId) => ["orders", "list", customerId],
    detail: (orderId) => ["orders", "detail", orderId],
  },

  address: {
    active: () => ["address", "active"],
    list:   () => ["address", "list"],
  },

  customerPlaces: {
    list: (categorySlug) => ["customerPlaces", "list", categorySlug ?? null],
  },

  forYou: {
    list: (params) => ["forYou", "list", params],
  },

  // Localgifts — the public gift-card site (BACKEND routes /api/lg/*, no
  // auth — see API_DOCS.md §38 "Localgifts (Public)").
  gifts: {
    all:            () => ["gifts"],
    list:           (params) => ["gifts", "list", params ?? {}],
    detail:         (id) => ["gifts", "detail", id],
    location:       (id) => ["gifts", "location", id],
    checkoutStatus: (paymentId) => ["gifts", "checkout", paymentId],
    reveal:         (token) => ["gifts", "reveal", token],
    scan:           (scanToken, giftIdPublic) => ["gifts", "scan", scanToken, giftIdPublic],
    scanRecent:     (scanToken, params) => ["gifts", "scan", scanToken, "recent", params ?? {}],
    review:         (token) => ["gifts", "review", token],
  },
};
