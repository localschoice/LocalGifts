/**
 * services/customer.forYou.service.js
 *
 * "For You" triage strip (My LC Home tab) — tags a small set of benefits as
 * new / not-yet-redeemed / update for one customer. Deliberately reuses the
 * existing benefits pipeline + matching engine + activities feed + claims
 * table instead of introducing new schema:
 *
 *   - new_benefit : unread `matching_benefit` activity (jobs/matchingNotifications.js
 *                   already writes these daily when a published deal matches
 *                   the customer's preferences/likes)
 *   - update      : unread benefit_accepted/rejected/expiring/expired activity
 *                   for a deal (status changed on something the customer engaged with)
 *   - not_redeemed: a deal the customer liked and currently qualifies for,
 *                   with no 'accepted' claim on their active pass yet
 *
 * A benefit can carry more than one reason internally, but only its
 * highest-priority tag (new > update > not_redeemed) is surfaced — this
 * keeps the strip to one clear label per card, matching the mock.
 */

import * as benefitsService from './benefits.service.js';
import { mapBenefit } from '../controllers/benefits.controller.js';
import { isDealEligible } from './eligibility.service.js';
import { getCustomerMatchContext, scoreMatch } from './matching.service.js';
import { getActivePassForCustomer, getActiveClaimsForPass } from './claim.service.js';
import { getUnreadActivityDealIdsByType } from './activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';

const UPDATE_ACTIVITY_TYPES = [
  ACTIVITY_TYPE.BENEFIT_ACCEPTED,
  ACTIVITY_TYPE.BENEFIT_REJECTED,
  ACTIVITY_TYPE.BENEFIT_EXPIRING_SOON,
  ACTIVITY_TYPE.BENEFIT_EXPIRED,
];

const TAG_PRIORITY = ['new_benefit', 'update', 'not_redeemed'];

export async function getForYou(customerId, { limit = 10, locale = 'nl' } = {}) {
  const [locations, featuredId, ctx, activePass] = await Promise.all([
    benefitsService.getActiveLocationsWithDeals(),
    benefitsService.getFeaturedBenefitId(),
    getCustomerMatchContext(customerId),
    getActivePassForCustomer(customerId),
  ]);

  const qualifying = locations.flatMap((location) =>
    (location.deals || [])
      .filter(isDealEligible)
      .map((deal) => ({ location, deal, match: scoreMatch({ location, deal, ...ctx }) }))
  ).filter(({ match }) => match.qualifies);

  const dealIds = qualifying.map(({ deal }) => deal.id);
  if (!dealIds.length) return [];

  const [claimRows, newActivities, updateActivities] = await Promise.all([
    activePass ? getActiveClaimsForPass(activePass.id, dealIds) : [],
    getUnreadActivityDealIdsByType(customerId, [ACTIVITY_TYPE.MATCHING_BENEFIT]),
    getUnreadActivityDealIdsByType(customerId, UPDATE_ACTIVITY_TYPES),
  ]);

  const redeemedDealIds = new Set(claimRows.filter((r) => r.status === 'accepted').map((r) => r.deal_id));
  const newDealIds = new Set(newActivities.map((a) => a.deal_id));
  const updateDealIds = new Set(updateActivities.map((a) => a.deal_id));

  const tagged = qualifying
    .map(({ location, deal, match }) => {
      const tags = [];
      if (newDealIds.has(deal.id)) tags.push('new_benefit');
      if (updateDealIds.has(deal.id)) tags.push('update');
      if (ctx.followedDealIds.has(deal.id) && !redeemedDealIds.has(deal.id)) tags.push('not_redeemed');
      if (!tags.length) return null;

      const primaryTag = TAG_PRIORITY.find((t) => tags.includes(t));
      return {
        ...mapBenefit(location, deal, featuredId, locale),
        for_you_tag: primaryTag,
        for_you_tags: tags,
        _score: match.score,
      };
    })
    .filter(Boolean);

  tagged.sort((a, b) => {
    const priorityDiff = TAG_PRIORITY.indexOf(a.for_you_tag) - TAG_PRIORITY.indexOf(b.for_you_tag);
    if (priorityDiff !== 0) return priorityDiff;
    return b._score - a._score;
  });

  return tagged.slice(0, limit).map(({ _score, ...item }) => item);
}
