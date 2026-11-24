/**
 * constants/activities.js
 *
 * Central catalog of activity/notification types shown in the customer's
 * activity feed. Each type maps to a fixed category/icon/color/status
 * presentation so callers only need to supply a type + title + description.
 *
 * category — groups activities in the frontend feed (filterable).
 * icon     — short identifier the frontend maps to a Lucide icon.
 * color    — short identifier the frontend maps to an accent color.
 * status   — default status badge {label, tone}; callers may override per-event
 *            (e.g. a reward moving from Pending → Approved reuses CREDIT_EARNED
 *            with a different status).
 */

export const ACTIVITY_CATEGORY = {
  PASSES:      'passes',
  BENEFITS:    'benefits',
  CREDITS:     'credits',
  ACCOUNT:     'account',
  ORDERS:      'orders',
  LOCALGIFTS:  'localgifts',
  // Business Onboarding (Track 03, TASK 2) — merchant-facing, not customer-
  // facing, but `activities` is keyed by `customer_id` = `profiles.id`, and
  // a business owner IS a `profiles` row (`partners.profile_id`) — same
  // shape reuse the task brief itself asks to confirm rather than assume.
  // No business-facing activity-feed UI reads this category today (real,
  // disclosed gap — see services/onboardingNotifications.service.js's own
  // doc comment); these rows exist for dedup bookkeeping, and the actual
  // merchant-visible notification is the real email sent alongside them.
  ONBOARDING:  'onboarding',
};

/**
 * Entity an activity deep-links to, so the frontend can route a notification
 * click to the right page. Resolved per-type in ACTIVITY_DEFINITIONS.target.
 */
export const ACTIVITY_TARGET_TYPE = {
  PASS:     'pass',
  BENEFIT:  'benefit',
  LOCATION: 'location',
  INVITE:   'invite',
  CREDIT:   'credit',
  ACCOUNT:  'account',
  ORDER:    'order',
  LG_GIFT:  'lg_gift',
};

export const ACTIVITY_TYPE = {
  PASS_PURCHASED:      'pass_purchased',
  PASS_PAYMENT_FAILED: 'pass_payment_failed',
  PASS_REFUNDED:       'pass_refunded',
  PASS_EXPIRING_SOON:  'pass_expiring_soon',
  BENEFIT_REQUESTED:   'benefit_requested',
  BENEFIT_ACCEPTED:    'benefit_accepted',
  BENEFIT_REJECTED:    'benefit_rejected',
  BENEFIT_EXPIRED:     'benefit_expired',
  CREDIT_EARNED:       'credit_earned',
  ACCOUNT_CREATED:     'account_created',
  PASSWORD_UPDATED:    'password_updated',
  ACCOUNT_DELETION_REQUESTED: 'account_deletion_requested',
  ACCOUNT_DELETION_APPROVED:  'account_deletion_approved',
  ACCOUNT_DELETION_REJECTED:  'account_deletion_rejected',
  MATCHING_BENEFIT:        'matching_benefit',
  MATCHING_LOCATION:       'matching_location',
  BENEFIT_EXPIRING_SOON:   'benefit_expiring_soon',
  ORDER_PAYMENT_COMPLETE:  'order_payment_complete',
  ORDER_ACCEPTED:          'order_accepted',
  ORDER_DECLINED:          'order_declined',
  ORDER_PREPARING:         'order_preparing',
  ORDER_READY_FOR_PICKUP:  'order_ready_for_pickup',
  ORDER_OUT_FOR_DELIVERY:  'order_out_for_delivery',
  ORDER_READY_FOR_DINE_IN: 'order_ready_for_dine_in',
  ORDER_COMPLETED:         'order_completed',
  LG_GIFT_DELIVERED:        'lg_gift_delivered',
  LG_GIFT_DELIVERY_FAILED:  'lg_gift_delivery_failed',
  LG_GIFT_REDEEMED:         'lg_gift_redeemed',
  LG_GIFT_REFUNDED:         'lg_gift_refunded',
  LG_GIFT_PAYMENT_FAILED:   'lg_gift_payment_failed',
  LG_CALENDAR_REMINDER:     'lg_calendar_reminder', // LocalGifts 1.0 section 9: "Emma's birthday is in 7 days" - the in-app Gift Calendar reminder
  LG_GIFT_CLAIMED:          'lg_gift_claimed', // TASK 20 — AUTH-01 guest-purchase attach + RCV-02 received-gift claim, both "this gift is now linked to your account"
  // Business Onboarding (Track 03, TASK 2) — the 6 real state-machine
  // transitions built in TASK 1 (services/onboardingNotifications.service.js).
  ONBOARDING_SUBMITTED:         'onboarding_submitted',
  ONBOARDING_CHANGES_REQUIRED:  'onboarding_changes_required',
  ONBOARDING_APPROVED:          'onboarding_approved',
  ONBOARDING_PAYMENT_RECEIVED:  'onboarding_payment_received',
  ONBOARDING_REJECTED:          'onboarding_rejected',
  ONBOARDING_LIVE:              'onboarding_live',
};

export const ACTIVITY_DEFINITIONS = {
  [ACTIVITY_TYPE.PASS_PURCHASED]: {
    category: ACTIVITY_CATEGORY.PASSES,
    icon:     'shopping-bag',
    color:    'blue',
    status:   { label: 'Active', tone: 'green' },
    target:   { type: ACTIVITY_TARGET_TYPE.PASS, idKey: 'pass_id' },
  },
  [ACTIVITY_TYPE.PASS_PAYMENT_FAILED]: {
    category: ACTIVITY_CATEGORY.PASSES,
    icon:     'alert-circle',
    color:    'red',
    status:   { label: 'Failed', tone: 'red' },
    target:   { type: ACTIVITY_TARGET_TYPE.PASS, idKey: 'pass_id' },
  },
  [ACTIVITY_TYPE.PASS_REFUNDED]: {
    category: ACTIVITY_CATEGORY.PASSES,
    icon:     'x-circle',
    color:    'red',
    status:   { label: 'Refunded', tone: 'red' },
    target:   { type: ACTIVITY_TARGET_TYPE.PASS, idKey: 'pass_id' },
  },
  [ACTIVITY_TYPE.PASS_EXPIRING_SOON]: {
    category: ACTIVITY_CATEGORY.PASSES,
    icon:     'clock',
    color:    'orange',
    status:   { label: 'Expiring soon', tone: 'orange' },
    target:   { type: ACTIVITY_TARGET_TYPE.PASS, idKey: 'pass_id' },
  },
  [ACTIVITY_TYPE.BENEFIT_REQUESTED]: {
    category: ACTIVITY_CATEGORY.BENEFITS,
    icon:     'clock',
    color:    'orange',
    status:   { label: 'Pending', tone: 'orange' },
    target:   { type: ACTIVITY_TARGET_TYPE.BENEFIT, idKey: 'claim_id' },
  },
  [ACTIVITY_TYPE.BENEFIT_ACCEPTED]: {
    category: ACTIVITY_CATEGORY.BENEFITS,
    icon:     'check-circle',
    color:    'green',
    status:   { label: 'Counts as used', tone: 'green' },
    target:   { type: ACTIVITY_TARGET_TYPE.BENEFIT, idKey: 'claim_id' },
  },
  [ACTIVITY_TYPE.BENEFIT_REJECTED]: {
    category: ACTIVITY_CATEGORY.BENEFITS,
    icon:     'x-circle',
    color:    'red',
    status:   { label: 'Rejected', tone: 'red' },
    target:   { type: ACTIVITY_TARGET_TYPE.BENEFIT, idKey: 'claim_id' },
  },
  [ACTIVITY_TYPE.BENEFIT_EXPIRED]: {
    category: ACTIVITY_CATEGORY.BENEFITS,
    icon:     'clock',
    color:    'neutral',
    status:   { label: 'Expired', tone: 'neutral' },
    target:   { type: ACTIVITY_TARGET_TYPE.BENEFIT, idKey: 'claim_id' },
  },
  [ACTIVITY_TYPE.CREDIT_EARNED]: {
    category: ACTIVITY_CATEGORY.CREDITS,
    icon:     'coins',
    color:    'gold',
    status:   { label: 'Pending', tone: 'orange' },
    target:   { type: ACTIVITY_TARGET_TYPE.CREDIT, idKey: 'pass_id' },
  },
  [ACTIVITY_TYPE.ACCOUNT_CREATED]: {
    category: ACTIVITY_CATEGORY.ACCOUNT,
    icon:     'user',
    color:    'blue',
    status:   { label: 'Welcome', tone: 'blue' },
    target:   { type: ACTIVITY_TARGET_TYPE.ACCOUNT, idKey: null },
  },
  [ACTIVITY_TYPE.PASSWORD_UPDATED]: {
    category: ACTIVITY_CATEGORY.ACCOUNT,
    icon:     'lock',
    color:    'blue',
    status:   { label: 'Updated', tone: 'neutral' },
    target:   { type: ACTIVITY_TARGET_TYPE.ACCOUNT, idKey: null },
  },
  [ACTIVITY_TYPE.ACCOUNT_DELETION_REQUESTED]: {
    category: ACTIVITY_CATEGORY.ACCOUNT,
    icon:     'user-x',
    color:    'orange',
    status:   { label: 'Pending review', tone: 'orange' },
    target:   { type: ACTIVITY_TARGET_TYPE.ACCOUNT, idKey: null },
  },
  [ACTIVITY_TYPE.ACCOUNT_DELETION_APPROVED]: {
    category: ACTIVITY_CATEGORY.ACCOUNT,
    icon:     'user-x',
    color:    'red',
    status:   { label: 'Deleted', tone: 'red' },
    target:   { type: ACTIVITY_TARGET_TYPE.ACCOUNT, idKey: null },
  },
  [ACTIVITY_TYPE.ACCOUNT_DELETION_REJECTED]: {
    category: ACTIVITY_CATEGORY.ACCOUNT,
    icon:     'x-circle',
    color:    'neutral',
    status:   { label: 'Rejected', tone: 'neutral' },
    target:   { type: ACTIVITY_TARGET_TYPE.ACCOUNT, idKey: null },
  },
  [ACTIVITY_TYPE.MATCHING_BENEFIT]: {
    category: ACTIVITY_CATEGORY.BENEFITS,
    icon:     'sparkles',
    color:    'gold',
    status:   { label: 'New match', tone: 'gold' },
    target:   { type: ACTIVITY_TARGET_TYPE.BENEFIT, idKey: 'deal_id' },
  },
  [ACTIVITY_TYPE.MATCHING_LOCATION]: {
    category: ACTIVITY_CATEGORY.BENEFITS,
    icon:     'map-pin',
    color:    'gold',
    status:   { label: 'New match', tone: 'gold' },
    target:   { type: ACTIVITY_TARGET_TYPE.LOCATION, idKey: 'location_id' },
  },
  [ACTIVITY_TYPE.BENEFIT_EXPIRING_SOON]: {
    category: ACTIVITY_CATEGORY.BENEFITS,
    icon:     'clock',
    color:    'orange',
    status:   { label: 'Expiring soon', tone: 'orange' },
    target:   { type: ACTIVITY_TARGET_TYPE.BENEFIT, idKey: 'deal_id' },
  },
  [ACTIVITY_TYPE.ORDER_PAYMENT_COMPLETE]: {
    category: ACTIVITY_CATEGORY.ORDERS,
    icon:     'receipt',
    color:    'blue',
    status:   { label: 'Awaiting confirmation', tone: 'orange' },
    target:   { type: ACTIVITY_TARGET_TYPE.ORDER, idKey: 'order_id' },
  },
  [ACTIVITY_TYPE.ORDER_ACCEPTED]: {
    category: ACTIVITY_CATEGORY.ORDERS,
    icon:     'check-circle',
    color:    'green',
    status:   { label: 'Accepted', tone: 'green' },
    target:   { type: ACTIVITY_TARGET_TYPE.ORDER, idKey: 'order_id' },
  },
  [ACTIVITY_TYPE.ORDER_DECLINED]: {
    category: ACTIVITY_CATEGORY.ORDERS,
    icon:     'x-circle',
    color:    'red',
    status:   { label: 'Declined & refunded', tone: 'red' },
    target:   { type: ACTIVITY_TARGET_TYPE.ORDER, idKey: 'order_id' },
  },
  [ACTIVITY_TYPE.ORDER_PREPARING]: {
    category: ACTIVITY_CATEGORY.ORDERS,
    icon:     'chef-hat',
    color:    'gold',
    status:   { label: 'Preparing', tone: 'gold' },
    target:   { type: ACTIVITY_TARGET_TYPE.ORDER, idKey: 'order_id' },
  },
  [ACTIVITY_TYPE.ORDER_READY_FOR_PICKUP]: {
    category: ACTIVITY_CATEGORY.ORDERS,
    icon:     'package-check',
    color:    'green',
    status:   { label: 'Ready for pickup', tone: 'green' },
    target:   { type: ACTIVITY_TARGET_TYPE.ORDER, idKey: 'order_id' },
  },
  [ACTIVITY_TYPE.ORDER_OUT_FOR_DELIVERY]: {
    category: ACTIVITY_CATEGORY.ORDERS,
    icon:     'bike',
    color:    'blue',
    status:   { label: 'Out for delivery', tone: 'blue' },
    target:   { type: ACTIVITY_TARGET_TYPE.ORDER, idKey: 'order_id' },
  },
  [ACTIVITY_TYPE.ORDER_READY_FOR_DINE_IN]: {
    category: ACTIVITY_CATEGORY.ORDERS,
    icon:     'utensils',
    color:    'green',
    status:   { label: 'Ready to be served', tone: 'green' },
    target:   { type: ACTIVITY_TARGET_TYPE.ORDER, idKey: 'order_id' },
  },
  [ACTIVITY_TYPE.ORDER_COMPLETED]: {
    category: ACTIVITY_CATEGORY.ORDERS,
    icon:     'check-circle',
    color:    'green',
    status:   { label: 'Completed', tone: 'green' },
    target:   { type: ACTIVITY_TARGET_TYPE.ORDER, idKey: 'order_id' },
  },
  [ACTIVITY_TYPE.LG_GIFT_DELIVERED]: {
    category: ACTIVITY_CATEGORY.LOCALGIFTS,
    icon:     'gift',
    color:    'green',
    status:   { label: 'Delivered', tone: 'green' },
    target:   { type: ACTIVITY_TARGET_TYPE.LG_GIFT, idKey: 'gift_id_public' },
  },
  [ACTIVITY_TYPE.LG_GIFT_DELIVERY_FAILED]: {
    category: ACTIVITY_CATEGORY.LOCALGIFTS,
    icon:     'alert-circle',
    color:    'orange',
    status:   { label: 'Delivery delayed', tone: 'orange' },
    target:   { type: ACTIVITY_TARGET_TYPE.LG_GIFT, idKey: 'gift_id_public' },
  },
  [ACTIVITY_TYPE.LG_GIFT_REDEEMED]: {
    category: ACTIVITY_CATEGORY.LOCALGIFTS,
    icon:     'check-circle',
    color:    'green',
    status:   { label: 'Redeemed', tone: 'green' },
    target:   { type: ACTIVITY_TARGET_TYPE.LG_GIFT, idKey: 'gift_id_public' },
  },
  [ACTIVITY_TYPE.LG_GIFT_REFUNDED]: {
    category: ACTIVITY_CATEGORY.LOCALGIFTS,
    icon:     'x-circle',
    color:    'red',
    status:   { label: 'Refunded', tone: 'red' },
    target:   { type: ACTIVITY_TARGET_TYPE.LG_GIFT, idKey: 'gift_id_public' },
  },
  [ACTIVITY_TYPE.LG_GIFT_PAYMENT_FAILED]: {
    category: ACTIVITY_CATEGORY.LOCALGIFTS,
    icon:     'alert-circle',
    color:    'red',
    status:   { label: 'Failed', tone: 'red' },
    target:   { type: ACTIVITY_TARGET_TYPE.LG_GIFT, idKey: null },
  },
  [ACTIVITY_TYPE.LG_CALENDAR_REMINDER]: {
    category: ACTIVITY_CATEGORY.LOCALGIFTS,
    icon:     'calendar',
    color:    'orange',
    status:   { label: 'Reminder', tone: 'orange' },
    target:   { type: ACTIVITY_TARGET_TYPE.ACCOUNT, idKey: null },
  },
  [ACTIVITY_TYPE.LG_GIFT_CLAIMED]: {
    category: ACTIVITY_CATEGORY.LOCALGIFTS,
    icon:     'gift',
    color:    'blue',
    status:   { label: 'Linked to account', tone: 'blue' },
    target:   { type: ACTIVITY_TARGET_TYPE.LG_GIFT, idKey: 'gift_id_public' },
  },
  // Business Onboarding (Track 03, TASK 2) — `idKey: null` (target is the
  // business owner's own account, same convention ACCOUNT_CREATED above
  // uses), since there's no dedicated onboarding-entity target type and no
  // feed UI reads `target_*` for these today anyway (see ACTIVITY_CATEGORY.
  // ONBOARDING's own doc comment).
  [ACTIVITY_TYPE.ONBOARDING_SUBMITTED]: {
    category: ACTIVITY_CATEGORY.ONBOARDING,
    icon:     'send',
    color:    'blue',
    status:   { label: 'Submitted', tone: 'blue' },
    target:   { type: ACTIVITY_TARGET_TYPE.ACCOUNT, idKey: null },
  },
  [ACTIVITY_TYPE.ONBOARDING_CHANGES_REQUIRED]: {
    category: ACTIVITY_CATEGORY.ONBOARDING,
    icon:     'alert-circle',
    color:    'orange',
    status:   { label: 'Changes requested', tone: 'orange' },
    target:   { type: ACTIVITY_TARGET_TYPE.ACCOUNT, idKey: null },
  },
  [ACTIVITY_TYPE.ONBOARDING_APPROVED]: {
    category: ACTIVITY_CATEGORY.ONBOARDING,
    icon:     'check-circle',
    color:    'green',
    status:   { label: 'Approved', tone: 'green' },
    target:   { type: ACTIVITY_TARGET_TYPE.ACCOUNT, idKey: null },
  },
  [ACTIVITY_TYPE.ONBOARDING_PAYMENT_RECEIVED]: {
    category: ACTIVITY_CATEGORY.ONBOARDING,
    icon:     'credit-card',
    color:    'blue',
    status:   { label: 'Payment received', tone: 'blue' },
    target:   { type: ACTIVITY_TARGET_TYPE.ACCOUNT, idKey: null },
  },
  [ACTIVITY_TYPE.ONBOARDING_REJECTED]: {
    category: ACTIVITY_CATEGORY.ONBOARDING,
    icon:     'x-circle',
    color:    'red',
    status:   { label: 'Not approved', tone: 'red' },
    target:   { type: ACTIVITY_TARGET_TYPE.ACCOUNT, idKey: null },
  },
  [ACTIVITY_TYPE.ONBOARDING_LIVE]: {
    category: ACTIVITY_CATEGORY.ONBOARDING,
    icon:     'party-popper',
    color:    'gold',
    status:   { label: 'Live', tone: 'green' },
    target:   { type: ACTIVITY_TARGET_TYPE.ACCOUNT, idKey: null },
  },
};
