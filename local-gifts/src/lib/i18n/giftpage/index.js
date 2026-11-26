// Gift Page refinement V2 (client pack 25 Nov 2026, "LocalGifts_GiftPage_Developer_Pack_FINAL_V2"): the four information blocks, the
// t.w.v. line, the person count and the conditional "enjoy together" line. Dutch follows the client's copy table; English keeps the
// existing approved wording where the app already had it (pf.usage.*, gift.a2.*), and the brief's translation where it did not.
// New keys (gp.*), so no older CMS row overrides them. Registered in ../index.js.
const en = {
  'gp.worth': 'Worth {amount}',
  'gp.persons_one': 'For 1 person',
  'gp.persons': 'For {n} people',

  'gp.where.title': 'Where to use',
  'gp.mode.on_site': 'In store',
  'gp.mode.pickup': 'Pickup',
  'gp.mode.delivery': 'Delivery',
  'gp.mode.at_home': 'At home',
  'gp.reservation.required': 'Reservation required',
  'gp.reservation.none': 'No reservation required',
  'gp.delivery.area': 'Within the delivery area',
  'gp.delivery.check_title': 'Where would you like it delivered?',
  'gp.delivery.postcode': 'Postcode',
  'gp.delivery.check': 'Check',

  'gp.included.sub': 'See what this Gift includes.',
  'gp.terms.sub': 'View the terms of this Gift.',
  'gp.terms.reservation': 'Reservation required.',
  'gp.terms.extra': 'Additional terms',
  'gp.menu.title': 'Menu & Prices',
  'gp.menu.sub': 'View the menu, prices and all photos.',
  'gp.menu.open': 'Open {name} full size',
  'gp.menu.fallback_name': 'Menu',
  'gp.menu.selected': 'Selected for this Gift',
  'gp.place.sub': 'Address, reviews and more.',

  'gp.self_hint_plain': 'For personal use.',
};

const nl = {
  'gp.worth': 't.w.v. {amount}',
  'gp.persons_one': 'Voor 1 persoon',
  'gp.persons': 'Voor {n} personen',

  'gp.where.title': 'Waar te gebruiken',
  'gp.mode.on_site': 'In de zaak',
  'gp.mode.pickup': 'Afhalen',
  'gp.mode.delivery': 'Bezorging',
  'gp.mode.at_home': 'Aan huis',
  'gp.reservation.required': 'Reserveren vereist',
  'gp.reservation.none': 'Geen reservering vereist',
  'gp.delivery.area': 'Binnen het bezorggebied',
  'gp.delivery.check_title': 'Waar wil je laten bezorgen?',
  'gp.delivery.postcode': 'Postcode',
  'gp.delivery.check': 'Controleer',

  'gp.included.sub': 'Bekijk wat er bij deze Gift hoort.',
  'gp.terms.sub': 'Bekijk de voorwaarden van deze Gift.',
  'gp.terms.reservation': 'Reserveren vereist.',
  'gp.terms.extra': 'Aanvullende voorwaarden',
  'gp.menu.title': 'Menu & Prijzen',
  'gp.menu.sub': "Bekijk het menu, de prijzen en alle foto's.",
  'gp.menu.open': 'Open {name} op volledig formaat',
  'gp.menu.fallback_name': 'Menu',
  'gp.menu.selected': 'Gekozen voor deze Gift',
  'gp.place.sub': 'Adres, reviews en meer.',

  'gp.self_hint_plain': 'Voor eigen gebruik.',
};

const giftpage = { en, nl };
export default giftpage;
