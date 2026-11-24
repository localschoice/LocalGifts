// Resolves an activity item's target_type/target_id/target_params into an
// { page, data } pair usable with App.js's onNavigate(page, scrollId, data).
// Returns null when the item has nothing to link to.
export function resolveActivityTarget(item) {
  const { target_type: type, target_id: id, target_params: params = {} } = item;

  switch (type) {
    case "benefit": {
      const locationSlug = params.location_slug || params.locationSlug;
      const dealId = params.deal_id || id;
      if (!locationSlug || !dealId) return { page: "member-benefits" };
      return { page: "benefit-details", data: { locationSlug, id: dealId } };
    }
    case "location": {
      const locationSlug = params.location_slug || params.locationSlug;
      if (!locationSlug) return null;
      return { page: "location-details", data: { slug: locationSlug } };
    }
    case "pass":
      return { page: "pass-details" };
    case "credit":
      return { page: "my-referrals" };
    case "account":
      return { page: "settings" };
    default:
      return null;
  }
}
