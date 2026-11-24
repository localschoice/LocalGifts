// Static, non-priced metadata per pass type. Price and display label come from
// GET /api/pass/types — this file only supplies what that endpoint doesn't.
export const PASS_META = {
  '3days': {
    tagline:  'Perfect for weekend trips',
    validity: 'Valid for 3 Days',
    featured: false,
    logoSrc:  '/logo-without-text.png',
    features: ['Access all partner spots', 'Unlimited QR scans', 'Exclusive local rewards'],
  },
  '3weeks': {
    tagline:  'Best for frequent explorers',
    validity: 'Valid for 3 Weeks',
    featured: true,
    logoSrc:  '/logo-without-text.png',
    features: ['Access all partner spots', 'Unlimited QR scans', 'Exclusive local rewards', 'Best overall value'],
  },
  '3months': {
    tagline:  'Made for Loyal Locals',
    validity: 'Valid for 3 Months',
    featured: false,
    logoSrc:  '/logo-without-text.png',
    features: ['Access all partner spots', 'Unlimited QR scans', 'Exclusive local rewards', 'Long-term member savings'],
  },
  '1year': {
    tagline:  'Unlimited access all year',
    validity: 'Valid for 1 Year',
    featured: false,
    logoSrc:  '/logo-without-text-white-stripe.png',
    features: ['Access all partner spots', 'Unlimited QR scans', 'Exclusive local rewards', 'Long-term member savings'],
  },
};

export const PASS_TYPE_ORDER = ['3days', '3weeks', '3months', '1year'];

export const DEFAULT_PASS_TYPE = '3weeks';

export const formatPassPrice = (priceCents) => {
  const value = priceCents / 100;
  return Number.isInteger(value) ? `€${value}` : `€${value.toFixed(2)}`;
};

// Merges GET /api/pass/types response items with the static metadata above.
// Types the API returns but that have no local metadata still render, with
// sane defaults, so a newly-added backend pass type doesn't break the UI.
export const mergePassTypes = (apiPassTypes = []) =>
  apiPassTypes
    .slice()
    .sort((a, b) => PASS_TYPE_ORDER.indexOf(a.pass_type) - PASS_TYPE_ORDER.indexOf(b.pass_type))
    .map((pt) => {
      const meta = PASS_META[pt.pass_type] ?? {};
      return {
        type:       pt.pass_type,
        name:       pt.label,
        price:      formatPassPrice(pt.price_cents),
        priceValue: pt.price_cents / 100,
        tagline:    meta.tagline ?? '',
        validity:   meta.validity ?? '',
        featured:   meta.featured ?? false,
        logoSrc:    meta.logoSrc ?? '/logo-without-text.png',
        features:   meta.features ?? [],
      };
    });
