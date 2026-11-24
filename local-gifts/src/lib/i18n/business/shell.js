/**
 * Business dashboard shell i18n — tab bar, the "More" hub page, the
 * (protected)/(wizard)/(shell) layout shells, and the two orphan strings on
 * the public /business landing page that have no home in that page's own
 * separate `businessLandingCopy.js` dictionary (see BusinessLandingPage.jsx's
 * own header comment for why that page carries its own local NL/EN system
 * instead of this provider — it's a pre-auth page with no business session).
 *
 * Investigated first: `(protected)/layout.js`, `(protected)/(wizard)/layout.js`,
 * `(protected)/(shell)/layout.js`, and `(auth)/sign-in/page.js` (a plain
 * `redirect()`) contain zero hardcoded user-facing strings — nothing to key
 * here for those files.
 */
const en = {
  'shell.nav.primary': 'Primary',
  'shell.nav.gifts': 'Gifts',
  'shell.nav.sales': 'Sales',
  'shell.nav.menu': 'Menu',
  'shell.nav.redeem': 'Redeem',
  'shell.nav.more': 'More',

  'shell.more.title': 'More',
  'shell.more.items.profile': 'Business profile',
  'shell.more.items.promote': 'Promote',
  'shell.more.items.team': 'Team & security',
  'shell.more.items.payouts': 'Payments & payouts',
  'shell.more.items.billing': 'Plan & billing',
  'shell.more.items.preferences': 'Notifications & language',
  'shell.more.items.reviews': 'Reviews',
  'shell.more.items.help': 'Help, privacy & account',
  'shell.more.signOut': 'Sign out',

  'shell.landing.toggleLanguage': 'Toggle language',
  'shell.landing.pause': 'Pause',
  'shell.landing.play': 'Play',
};

const nl = {
  'shell.nav.primary': 'Hoofdnavigatie',
  'shell.nav.gifts': 'Cadeaus',
  'shell.nav.sales': 'Verkopen',
  'shell.nav.menu': 'Menu',
  'shell.nav.redeem': 'Inwisselen',
  'shell.nav.more': 'Meer',

  'shell.more.title': 'Meer',
  'shell.more.items.profile': 'Bedrijfsprofiel',
  'shell.more.items.promote': 'Promoten',
  'shell.more.items.team': 'Team & beveiliging',
  'shell.more.items.payouts': 'Betalingen & uitbetalingen',
  'shell.more.items.billing': 'Abonnement & facturering',
  'shell.more.items.preferences': 'Meldingen & taal',
  'shell.more.items.reviews': 'Recensies',
  'shell.more.items.help': 'Hulp, privacy & account',
  'shell.more.signOut': 'Uitloggen',

  'shell.landing.toggleLanguage': 'Taal wisselen',
  'shell.landing.pause': 'Pauzeren',
  'shell.landing.play': 'Afspelen',
};

export default { en, nl };
