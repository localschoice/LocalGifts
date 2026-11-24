import * as benefitsService from '../services/benefits.service.js';
import { isDealEligible } from '../services/eligibility.service.js';
import { getCustomerMatchContext, scoreMatch } from '../services/matching.service.js';

const parseBool = (value) => {
  if (value === undefined) return undefined;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return undefined;
};

export const mapBenefit = (location, deal, featuredId, locale = 'nl') => ({
  id: deal.id,
  title: locale === 'en'
    ? (deal.title_en || deal.title_nl || deal.title)
    : (deal.title_nl || deal.title_en || deal.title),
  description: locale === 'en'
    ? (deal.description_en || deal.description_nl || deal.description)
    : (deal.description_nl || deal.description_en || deal.description),
  deal_type: deal.deal_type,
  location_id: location.id,
  location_slug: location.slug,
  location_name: location.name,
  location_city: location.city_name ?? location.city,
  category: location.primary_label?.name ?? location.category ?? null,
  image: deal.image_url ?? null,
  action_type: deal.action_type ?? 'scan',
  spend_threshold: deal.spend_threshold ?? null,
  trigger_moment: deal.trigger_moment ?? null,
  valid_when: deal.valid_when ?? null,
  valid_days: deal.valid_days ?? null,
  valid_time_start: deal.valid_time_start ?? null,
  valid_time_end: deal.valid_time_end ?? null,
  usage_limit_type: deal.usage_limit_type ?? 'once',
  terms: deal.terms ?? null,
  benefit: deal.benefit,
  benefit_type: deal.benefit_type ?? 'fixed',
  benefit_value: deal.benefit_value ?? null,
  checkpoints: deal.checkpoints ?? null,
  start_date: deal.start_date ?? null,
  end_date: deal.end_date ?? null,
  visibility: deal.visibility ?? 'public',
  featured: deal.id === featuredId,
  dine_in_available: deal.dine_in_available ?? false,
  pickup_available: deal.pickup_available ?? false,
  delivery_available: deal.delivery_available ?? false,
  funding_source: deal.funding_source ?? 'location_funded',
  management_status: deal.management_status ?? 'active',
  order_application_status: deal.order_application_status ?? 'available',
  usage_limit_count: deal.usage_limit_count ?? null,
});

export const getActiveBenefits = async (req, res, next) => {
  try {
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 8));
    const featuredFilter = parseBool(req.query.featured);
    const { locale = 'nl', category } = req.query;

    const [locations, featuredId, ctx] = await Promise.all([
      benefitsService.getActiveLocationsWithDeals(),
      benefitsService.getFeaturedBenefitId(),
      getCustomerMatchContext(req.customer?.customerId),
    ]);

    // Category-scoped feed for the "Relevant now" carousel (My LC category
    // detail view) — matches against the location's main category slug, same
    // as the `category_group` field already exposed on /api/locations.
    const scopedLocations = category
      ? locations.filter((location) => location.main_category?.slug === category)
      : locations;

    let items = scopedLocations.flatMap((location) =>
      (location.deals || [])
        .filter(isDealEligible)
        .map((deal) => ({
          benefit: mapBenefit(location, deal, featuredId, locale),
          match: scoreMatch({ location, deal, ...ctx }),
        }))
    );

    // Featured first, then (if logged in) relevance, then most recently added.
    items.sort((a, b) => {
      const featuredDiff = Number(b.benefit.featured) - Number(a.benefit.featured);
      if (featuredDiff !== 0) return featuredDiff;
      if (ctx.isLoggedIn) return b.match.score - a.match.score;
      return 0;
    });
    items = items.map(({ benefit }) => benefit);

    if (featuredFilter !== undefined) {
      items = items.filter((b) => b.featured === featuredFilter);
    }

    const total_count = items.length;
    items = items.slice(0, limit);

    res.status(200).json({ items, total_count });
  } catch (error) {
    next(error);
  }
};
