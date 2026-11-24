/**
 * #67 FINAL V5 (client 24 Nov 2026, replaces V4 and the 19/23 Nov sentence builder): Give results - "Waarom dit cadeau past".
 * A deterministic explanation layer on top of the existing Give matching; it never filters or re-ranks anything.
 *
 * For each result we walk the ordered V5 launch library and take the FIRST enabled record that is eligible:
 *   - every user selection the record lists was actually chosen (an interest chip or a Step 2 option; never inferred from another one);
 *   - every listed selection has its own current, verified Gift-specific evidence (see EVIDENCE below - what Admin confirmed for THIS
 *     Gift; business-wide data never counts on its own).
 * The record's exact NL/EN sentence and its one or two chips are returned with the same id in both languages. "Perfecte match" is only
 * possible for D01, D02, D11 and D22 (two independent verified reasons); every other record, and no record at all, keeps the default
 * "Voor jou gevonden" badge. Without an eligible record there is no explanation and no chips.
 *
 * Evidence and freshness (mapping, 24 Nov 2026): the only Gift-specific verified data this platform holds are
 *   - `interestKeys`  Interests Admin assigned to the Gift (gift_give_interests),
 *   - `optionTags`    Step 2 options Admin confirmed for the Gift ("kind:key"; gift_give_options + give3_gift_cuisines),
 *   - `gift_type`     Choice (value) or Surprise (offer).
 * Admin confirmation is current until Admin removes it; a switched-off option no longer loads (fetchGive3Candidates), and a live Gift's
 * customer-visible changes go through review first (approval rule, 6 Nov). There is no per-option expiry date in the data, so "stale" =
 * removed / switched off. Records whose condition needs data we do not hold stay disabled (D06: exclusive use of the private room).
 * The 53 inactive reference records of V5 are not loaded at runtime (all inactive by the brief).
 */

export const WHY_LIBRARY_VERSION = 'V5-2026-11-24';

// Admin-confirmed offers that prove a claim. "Gift redeems for food; drink-only is insufficient": drinks / tastings never count as food.
const FOOD_OFFERS = ['breakfast', 'lunch_brunch', 'dinner', 'high_tea', 'coffee_cake', 'bakery_treats'];
const RELAX_OFFERS = ['massage', 'spa_wellness'];
const ACTIVE_OFFERS = ['active_sports', 'outdoor_adventure'];
const EXPERIENCE_OFFERS = ['day_out', 'workshops', 'creative_activities', 'culture_entertainment', 'active_sports', 'outdoor_adventure'];
const PRODUCT_OFFERS = ['flowers_plants', 'fashion_accessories', 'jewellery', 'home_interiors', 'delicacies', 'books_hobbies', 'handmade_personalised'];

const has = (g, tag) => g.optionTags.has(tag);
const anyOffer = (g, list) => list.some((k) => g.optionTags.has(`offer:${k}`));
const interest = (g, k) => g.interestKeys.has(k);

/** Selection id -> how it is chosen in the Give query. */
const SELECTED = {
  food: (q) => q.prefs.has('food'),
  together: (q) => q.prefs.has('together'),
  relax: (q) => q.prefs.has('relax'),
  active: (q) => q.prefs.has('sport'),
  experience: (q) => q.prefs.has('experience'),
  tangible: (q) => q.prefs.has('physical'),
  choice: (q) => q.prefs.has('value'),
  workshop: (q) => q.s2('offer').has('workshops'),
  dinner: (q) => q.s2('offer').has('dinner'),
  massage: (q) => q.s2('offer').has('massage'),
  italian: (q) => q.s2('cuisine').has('italian'),
  japanese: (q) => q.s2('cuisine').has('japanese'),
  indonesian: (q) => q.s2('cuisine').has('indonesian'),
  surinamese: (q) => q.s2('cuisine').has('surinamese'),
  indian: (q) => q.s2('cuisine').has('indian'),
  turkish: (q) => q.s2('cuisine').has('turkish'),
  waterfront: (q) => q.s2('environment').has('water'),
  nature: (q) => q.s2('environment').has('nature'),
  terrace: (q) => q.s2('facility').has('terrace'),
  private_room: (q) => q.s2('facility').has('private_room'),
};

/** Selection id -> the verified Gift-specific evidence it needs (independent per selection). */
export const EVIDENCE = {
  food: (g) => anyOffer(g, FOOD_OFFERS),
  together: (g) => has(g, 'who:for_two'), // "explicitly suitable for two" = Admin-confirmed "Met wie? Voor twee"
  relax: (g) => anyOffer(g, RELAX_OFFERS),
  relax_interest: (g) => interest(g, 'relax'),
  active: (g) => anyOffer(g, ACTIVE_OFFERS),
  active_interest: (g) => interest(g, 'sport'),
  experience: (g) => anyOffer(g, EXPERIENCE_OFFERS),
  experience_interest: (g) => interest(g, 'experience'),
  tangible: (g) => g.gift_type === 'offer' && anyOffer(g, PRODUCT_OFFERS), // a physical item included; credit alone never counts
  choice: (g) => g.gift_type === 'value',
  workshop: (g) => has(g, 'offer:workshops'),
  dinner: (g) => has(g, 'offer:dinner'),
  dinner_for_two: (g) => g.gift_type === 'offer' && has(g, 'offer:dinner') && has(g, 'who:for_two'),
  massage: (g) => has(g, 'offer:massage'),
  italian: (g) => has(g, 'cuisine:italian'),
  japanese: (g) => has(g, 'cuisine:japanese'),
  indonesian: (g) => has(g, 'cuisine:indonesian'),
  surinamese: (g) => has(g, 'cuisine:surinamese'),
  indian: (g) => has(g, 'cuisine:indian'),
  turkish: (g) => has(g, 'cuisine:turkish'),
  waterfront: (g) => has(g, 'environment:water'),
  nature: (g) => has(g, 'environment:nature'),
  terrace: (g) => has(g, 'facility:terrace'),
  private_room: () => false, // D06 needs EXCLUSIVE use; no such verified field exists
};

const CHIP = {
  food: ['Eten & drinken', 'Food & Drinks'], together: ['Samen genieten', 'Enjoy Together'], relax: ['Ontspanning', 'Relaxation'],
  active: ['Iets actiefs', 'Something Active'], workshop: ['Workshop', 'Workshop'], italian: ['Italiaans', 'Italian'],
  japanese: ['Japans & sushi', 'Japanese & Sushi'], indonesian: ['Indonesisch', 'Indonesian'], surinamese: ['Surinaams', 'Surinamese'],
  indian: ['Indiaas', 'Indian'], turkish: ['Turks', 'Turkish'], dinner: ['Diner', 'Dinner'], massage: ['Massage', 'Massage'],
  waterfront: ['Aan het water', 'Waterfront'], terrace: ['Terras', 'Outdoor Seating'], private_room: ['Privéruimte', 'Private Space'],
  experience: ['Belevenissen', 'Experiences'], nature: ['In de natuur', 'Natural Setting'], tangible: ['Iets tastbaars', 'Something Tangible'],
  choice: ['Zelf kiezen', 'Choice'],
};

/**
 * The 25 V5 launch candidates in priority order. `select` = the user selections (= the chips), `proof` = the evidence ids that must ALL
 * hold. `enabled: false` = not mapped to verified data (kept for the report, never shown).
 */
export const WHY_LIBRARY = [
  { id: 'D01', perfect: true, select: ['food', 'together'], proof: ['food', 'together'], nl: 'Heerlijk samen genieten van lekker eten.', en: 'Enjoy great food together.' },
  { id: 'D02', perfect: true, select: ['relax', 'together'], proof: ['relax', 'together'], nl: 'Samen ontspannen en helemaal tot rust komen.', en: 'Unwind and relax together.' },
  { id: 'D11', perfect: true, select: ['active', 'together'], proof: ['active', 'together'], nl: 'Samen actief bezig zijn en genieten van elkaars gezelschap.', en: 'Enjoy being active and spending time together.' },
  { id: 'D22', perfect: true, select: ['workshop', 'together'], proof: ['workshop', 'together'], nl: 'Samen iets nieuws ontdekken tijdens een workshop.', en: 'Discover something new together at a workshop.' },
  { id: 'K01', select: ['italian'], proof: ['italian'], nl: 'Met dit cadeau kun je genieten van de Italiaanse keuken.', en: 'You can use this gift for Italian cuisine.' },
  { id: 'K02', select: ['japanese'], proof: ['japanese'], nl: 'Met dit cadeau kun je Japans eten.', en: 'You can enjoy Japanese food with this gift.' },
  { id: 'K05', select: ['indonesian'], proof: ['indonesian'], nl: 'Met dit cadeau kun je genieten van de Indonesische keuken.', en: 'You can use this gift for Indonesian cuisine.' },
  { id: 'K06', select: ['surinamese'], proof: ['surinamese'], nl: 'Met dit cadeau kun je genieten van de Surinaamse keuken.', en: 'You can use this gift for Surinamese cuisine.' },
  { id: 'K07', select: ['indian'], proof: ['indian'], nl: 'Met dit cadeau kun je genieten van de Indiase keuken.', en: 'You can use this gift for Indian cuisine.' },
  { id: 'K08', select: ['turkish'], proof: ['turkish'], nl: 'Met dit cadeau kun je genieten van de Turkse keuken.', en: 'You can use this gift for Turkish cuisine.' },
  { id: 'G01', select: ['workshop'], proof: ['workshop'], nl: 'Een leuke kans om iets nieuws te ontdekken tijdens een workshop.', en: 'A chance to discover something new at a workshop.' },
  { id: 'D23', select: ['dinner', 'together'], proof: ['dinner_for_two'], nl: 'Samen aan tafel voor een heerlijk diner voor twee.', en: 'Sit down together for a lovely dinner for two.' },
  { id: 'G02', select: ['dinner'], proof: ['dinner'], nl: 'Een heerlijk diner om naar uit te kijken.', en: 'A delicious dinner to look forward to.' },
  { id: 'G03', select: ['massage'], proof: ['massage'], nl: 'Een fijn moment van ontspanning met een massage.', en: 'A relaxing moment with a massage.' },
  { id: 'D04', select: ['food', 'waterfront'], proof: ['food', 'waterfront'], nl: 'Genieten van lekker eten op een mooie plek aan het water.', en: 'Enjoy great food in a lovely waterfront setting.' },
  { id: 'D05', select: ['food', 'terrace'], proof: ['food', 'terrace'], nl: 'Heerlijk genieten van lekker eten op het terras.', en: 'Enjoy great food on the terrace.' },
  { id: 'D06', enabled: false, blocked: 'exclusive use of the private room is not a verified field', select: ['relax', 'private_room'], proof: ['relax', 'private_room'], nl: 'Heerlijk ontspannen in een eigen privéruimte.', en: 'Unwind in the comfort of a private space.' },
  { id: 'D07', select: ['experience', 'nature'], proof: ['experience', 'nature'], nl: 'Een bijzondere ervaring midden in de natuur.', en: 'A special experience surrounded by nature.' },
  { id: 'S01', select: ['food'], proof: ['food'], nl: 'Een cadeau om van lekker eten te genieten.', en: 'A gift for enjoying good food.' },
  { id: 'S02', select: ['relax'], proof: ['relax_interest'], nl: 'Een heerlijk moment om helemaal tot rust te komen.', en: 'A lovely moment to unwind.' },
  { id: 'S03', select: ['experience'], proof: ['experience_interest'], nl: 'Een belevenis om naar uit te kijken.', en: 'An experience to look forward to.' },
  { id: 'S04', select: ['tangible'], proof: ['tangible'], nl: 'Een tastbaar cadeau om blij van te worden.', en: 'A tangible gift to brighten their day.' },
  { id: 'S05', select: ['together'], proof: ['together'], nl: 'Een fijn moment om samen van te genieten.', en: 'A lovely moment to enjoy together.' },
  { id: 'S06', select: ['active'], proof: ['active_interest'], nl: 'Voor iemand die graag actief bezig is.', en: 'For someone who loves staying active.' },
  { id: 'S07', select: ['choice'], proof: ['choice'], nl: 'Zo kan de ontvanger zelf iets leuks uitkiezen.', en: 'Let them choose something they’ll love.' },
];

const asSet = (v) => (v instanceof Set ? v : new Set(v ?? []));

/** Which record (if any) explains this Gift for this query. Exported for the tests and the Admin report. */
export function selectWhyRecord(gift, query) {
  const g = { gift_type: gift?.gift_type ?? gift?.type ?? null, optionTags: asSet(gift?.optionTags), interestKeys: asSet(gift?.interestKeys) };
  const q = { prefs: asSet(query?.preferenceKeys), s2: (dim) => asSet(query?.step2?.[dim]) };
  for (const rec of WHY_LIBRARY) {
    if (rec.enabled === false) continue;
    if (!rec.select.every((s) => SELECTED[s](q))) continue;
    if (!rec.proof.every((p) => EVIDENCE[p](g))) continue;
    return rec;
  }
  return null;
}

/**
 * @param row    a matchGive3 row ({ gift: { gift_id, gift_type, optionTags, interestKeys } })
 * @param query  the validated Give query ({ preferenceKeys, step2: { [dim]: Set } })
 * @returns {{ badge: 'perfect'|'found', rule_id: string|null, version: string, reasons: {type,key,label_nl,label_en}[], sentence: {nl,en}|null }}
 */
export function buildMatchResult(row, query) {
  const rec = selectWhyRecord(row?.gift, query);
  if (!rec) return { badge: 'found', rule_id: null, version: WHY_LIBRARY_VERSION, reasons: [], sentence: null };
  return {
    badge: rec.perfect ? 'perfect' : 'found',
    rule_id: rec.id,
    version: WHY_LIBRARY_VERSION,
    reasons: rec.select.map((s) => ({ type: 'chip', key: s, label_nl: CHIP[s][0], label_en: CHIP[s][1] })),
    sentence: { nl: rec.nl, en: rec.en },
  };
}
