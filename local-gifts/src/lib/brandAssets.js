// Brand artwork paths and their target sizes (client brief "Header, navigation & logos", 27 Nov 2026).
//
// The *-trim files are the client's SVGs (public/brand/localgifts-logo.svg / -slogan.svg) cropped to the artwork itself, without the
// white backdrop: a width set on them is the visible artwork width the brief measures ("excluding file padding"). The *-dark files are the
// same artwork with the black wordmark in white, for the dark theme.

export const CONSUMER_LOGO = {
  light: '/brand/localgifts-logo-trim.svg',
  dark: '/brand/localgifts-logo-trim-dark.svg',
  ratio: 360 / 1401, // height / width of the artwork
};

// Full-screen loading screens: the logo with the slogan, 240 px wide (24 px clear on each side on narrow phones).
// 30 Nov 2026: the client's refined artwork (12_Logo_Assets, transparent version), cropped to the artwork like the other -trim files; the
// -dark file has the black wordmark and slogan in white. Same artwork box as before (1401 x 468), so sizes are unchanged.
export const LOADING_LOGO = {
  light: '/brand/localgifts-logo-slogan-refined-trim.svg',
  dark: '/brand/localgifts-logo-slogan-refined-trim-dark.svg',
  ratio: 468 / 1401,
  alt: 'LocalGifts - De mooiste cadeaus, van dichtbij.',
};

// Target visible widths in CSS px.
export const LOGO_WIDTH = {
  consumerHeaderPhone: 117, // 30% of a 390 px viewport
  signIn: 168,
  loading: 240,
  businessHeaderPhone: 125, // 32% of a 390 px viewport
};
