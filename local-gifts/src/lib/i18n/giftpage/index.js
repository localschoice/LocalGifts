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

  // #1 (client brief 1 Dec 2026): "Dit krijg je" body lines for a Choice Gift (the credit) when the amount is or is not chosen yet.
  'gp.included.credit': 'Gift credit of {amount}',
  'gp.included.credit_choose': 'Gift credit in the amount you choose',

  // Gift page refinement (client brief 30 Nov 2026): the two purchase actions with their short ownership line, and the total.
  'gp.cta.self': 'Receive yourself',
  'gp.cta.send': 'Send a Gift',
  'gp.cta.self_hint': 'You manage the Gift.',
  'gp.cta.send_hint': 'The recipient manages the Gift.',
  'gp.total': 'Total to pay',
  'gp.total_incl': 'Including {fee} Gift service',
  'gp.service_info.label': 'What is the Gift service?',
  'gp.service_info.text': 'The Gift service covers the digital delivery of your Gift, the Gift Reveal and secure online payment.',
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

  'gp.included.credit': 'Cadeautegoed van {amount}',
  'gp.included.credit_choose': 'Cadeautegoed ter waarde van het bedrag dat je kiest',

  'gp.cta.self': 'Zelf ontvangen',
  'gp.cta.send': 'Cadeau versturen',
  'gp.cta.self_hint': 'Jij beheert de Gift.',
  'gp.cta.send_hint': 'De ontvanger beheert de Gift.',
  'gp.total': 'Totaal te betalen',
  'gp.total_incl': 'Inclusief {fee} Gift service',
  'gp.service_info.label': 'Wat is de Gift service?',
  'gp.service_info.text': 'De Gift service dekt de digitale levering van je Gift, de Gift Reveal en veilig online betalen.',
};

const giftpage = { en, nl };
export default giftpage;
