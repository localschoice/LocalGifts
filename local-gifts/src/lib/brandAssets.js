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
// The client will supply 06_logo_met_slogan_wit.svg; until then the existing slogan artwork is used. Swapping the file = change these paths.
export const LOADING_LOGO = {
  light: '/brand/localgifts-logo-slogan-trim.svg',
  dark: '/brand/localgifts-logo-slogan-trim-dark.svg',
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
