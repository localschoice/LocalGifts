/**
 * constants/engagement.js
 *
 * Vocabulary for the Member x Location Rank + Engagement Engine (Module D,
 * 113/114_member_location_*.sql). "Rank" here is the customer-loyalty rank
 * per Member x Location — unrelated to the content-ranking rankLocationDeals()
 * in services/matching.service.js. See services/engagement.service.js.
 */

export const MEMBER_LOCATION_RANK = {
  NEW: 'new',
  VISITED: 'visited',
  RETURNED: 'returned',
  REGULAR: 'regular',
  TOP_LOCAL: 'top_local',
};

export const MEMBER_LOCATION_RANKS = Object.values(MEMBER_LOCATION_RANK);

export const MEMBER_LOCATION_ENGAGEMENT = {
  LOW: 'low',
  MID: 'mid',
  HIGH: 'high',
};

export const MEMBER_LOCATION_ENGAGEMENTS = Object.values(MEMBER_LOCATION_ENGAGEMENT);

// member_location_activity_events.source CHECK list — extending this to add
// a 4th verified source is a migration + one call site, not a redesign.
export const ACTIVITY_SOURCE = {
  ORDER: 'order',
  CHECK_IN: 'check_in',
  REDEMPTION: 'redemption',
};

export const DEFAULT_ACTIVITY_WINDOW_DAYS = 30;
