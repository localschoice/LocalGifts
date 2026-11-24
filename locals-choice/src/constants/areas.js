// Locals Choice has launched in exactly one Area so far — Haarlem & Coast. Every
// other Area returned by GET /api/areas is "coming soon": shown for visibility but
// not (yet) selectable. Single source of truth for that slug — previously redefined
// locally in LocationContext.js and AreaHaarlemCoast.js; also used by
// AreasCitiesFields.js's onboarding/Settings Area picker.
export const LIVE_AREA_SLUG = "haarlem-coast";
