// Brand artwork paths and their target sizes (client brief "Header, navigation & logos", 27 Nov 2026).
//
// The *-trim files are the client's official logo pack (14 Dec 2026, LocalGifts_Official_Logo_Pack, light/ and dark/), already cropped
// to the artwork: a width set on them is the visible artwork width the brief measures ("excluding file padding"). The *-dark files are
// the pack's dark versions (white wordmark, red unchanged), for the dark theme.

export const CONSUMER_LOGO = {
  light: '/brand/localgifts-logo-trim.svg',
  dark: '/brand/localgifts-logo-trim-dark.svg',
  ratio: 326 / 1421, // height / width of the artwork (wordmark viewBox)
};

// Full-screen loading screens: the logo with the slogan, 240 px wide (24 px clear on each side on narrow phones).
// 14 Dec 2026: the official logo pack's tagline artwork (light / dark), cropped to the artwork like the other -trim files.
export const LOADING_LOGO = {
  light: '/brand/localgifts-logo-slogan-refined-trim.svg',
  dark: '/brand/localgifts-logo-slogan-refined-trim-dark.svg',
  ratio: 485 / 1590,
  alt: 'LocalGifts - De mooiste cadeaus, van dichtbij.',
};

// Target visible widths in CSS px.
export const LOGO_WIDTH = {
  consumerHeaderPhone: 117, // 30% of a 390 px viewport
  signIn: 168,
  loading: 240,
  businessHeaderPhone: 125, // 32% of a 390 px viewport
};
