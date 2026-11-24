/**
 * constants/give3Taxonomy.js
 *
 * Give 2.0 + GMC "R2" Final Development Master (20 Oct 2026) - the approved canonical taxonomy, Phase 1 / Phase 2 data:
 * 9 goals, 19 subgoals, 30 Wishes (public four-character string codes, leading zeros kept), 135 primary links (default top 3 +
 * other primary), 57 additional links, relationships (incl. Vrienden), occasions, participant options, the six optional
 * refinement groups, 16 cuisines. Dutch labels are authoritative (client document). ENGLISH LABELS ARE OUR TRANSLATIONS and need
 * client review before production.
 *
 * This file is only the seed source of truth. At runtime the taxonomy is read from the database (give3_* tables, migration 190),
 * which Admin edits; nothing in the customer app hard-codes it. `validateGive3Taxonomy()` re-checks the document's own validations.
 */

export const GIVE3_WISH_CATEGORIES = [
  { code: '0100', nl: 'Eten & drinken', en: 'Food & drink' },
  { code: '0200', nl: 'Ontspanning', en: 'Relaxation' },
  { code: '0300', nl: 'Belevenissen', en: 'Experiences' },
  { code: '0400', nl: 'Producten', en: 'Products' },
  { code: '0500', nl: 'Services', en: 'Services' },
];

// [code, Dutch (official), English (translation, to review)]
export const GIVE3_WISHES = [
  ['0101', 'Samen uit eten', 'Dining out together'],
  ['0102', 'Lunch of brunch', 'Lunch or brunch'],
  ['0103', 'High tea', 'High tea'],
  ['0104', 'Koffie & iets lekkers', 'Coffee & a treat'],
  ['0105', 'Een proeverij', 'A tasting'],
  ['0106', 'Iets lekkers voor thuis', 'Something tasty for home'],
  ['0107', 'Samen thuis genieten', 'Enjoying it together at home'],
  ['0201', 'Massage', 'Massage'],
  ['0202', 'Wellness of sauna', 'Wellness or sauna'],
  ['0203', 'Selfcare thuis', 'Self-care at home'],
  ['0204', 'Beautybehandeling', 'Beauty treatment'],
  ['0301', 'Dagje uit', 'Day out'],
  ['0302', 'Creatieve workshop', 'Creative workshop'],
  ['0303', 'Sportieve activiteit', 'Sporty activity'],
  ['0304', 'Buitenavontuur', 'Outdoor adventure'],
  ['0305', 'Theater, film of muziek', 'Theatre, film or music'],
  ['0306', 'Museum & cultuur', 'Museum & culture'],
  ['0307', 'Spel & plezier', 'Games & fun'],
  ['0308', 'Fotoshoot', 'Photo shoot'],
  ['0309', 'Kookworkshop', 'Cooking workshop'],
  ['0401', 'Bloemen', 'Flowers'],
  ['0402', 'Verrassingspakket', 'Surprise package'],
  ['0403', 'Persoonlijk cadeau', 'Personalised gift'],
  ['0404', 'Kleine attentie', 'Small gesture'],
  ['0405', 'Mode & accessoires', 'Fashion & accessories'],
  ['0406', 'Wonen & interieur', 'Home & interior'],
  ['0407', 'Lokaal handgemaakt', 'Local handmade'],
  ['0408', 'Zelf iets kiezen', 'Choose something yourself'],
  ['0501', 'Kapper of barber', 'Hairdresser or barber'],
  ['0502', 'Praktische service', 'Practical service'],
];

// Wish -> category is its first two digits + '00'.
export const wishCategoryCode = (wishCode) => `${wishCode.slice(0, 2)}00`;

// [key, Dutch, English]
export const GIVE3_GOALS = [
  ['celebrate', 'Iets te vieren', 'Something to celebrate'],
  ['success', 'Een succes belonen', 'Reward a success'],
  ['love', 'Liefde laten voelen', 'Show love'],
  ['appreciation', 'Waardering laten zien', 'Show appreciation'],
  ['support', 'Er voor iemand zijn', 'Be there for someone'],
  ['boost', 'Een boost geven', 'Give a boost'],
  ['luck', 'Geluk meegeven', 'Wish good luck'],
  ['surprise', 'Zomaar blij maken', 'Just make someone happy'],
  ['together', 'Samen genieten', 'Enjoy together'],
];

/**
 * Subgoals with their approved Wish links. `top3` = default display priority (first three), `others` = the remaining primary
 * Wishes (all immediately available), `additional` = the approved extra Wishes shown under "Bekijk meer passende wensen".
 * Display order inside a route is neutral and unchanged (no automatic reshuffling).
 */
export const GIVE3_SUBGOALS = [
  { key: 'birthday', goal: 'celebrate', nl: 'Verjaardag', en: 'Birthday', top3: ['0402', '0307', '0101'], others: ['0103', '0202', '0301', '0408'], additional: ['0305', '0302', '0403'] },
  { key: 'holiday', goal: 'celebrate', nl: 'Feestdag', en: 'Holiday', top3: ['0402', '0107', '0106'], others: ['0103', '0401', '0404', '0408'], additional: ['0105', '0307', '0407'] },
  { key: 'milestone', goal: 'celebrate', nl: 'Mijlpaal', en: 'Milestone', top3: ['0403', '0308', '0101'], others: ['0202', '0301', '0407', '0408'], additional: ['0302', '0305', '0105'] },
  { key: 'achievement', goal: 'success', nl: 'Prestatie', en: 'Achievement', top3: ['0403', '0301', '0202'], others: ['0101', '0304', '0402', '0408'], additional: ['0303', '0305', '0308'] },
  { key: 'perseverance', goal: 'success', nl: 'Doorzettingsvermogen', en: 'Perseverance', top3: ['0201', '0202', '0203'], others: ['0106', '0204', '0403', '0408'], additional: ['0301', '0404', '0501'] },
  { key: 'romantic_gesture', goal: 'love', nl: 'Romantisch gebaar', en: 'Romantic gesture', top3: ['0101', '0107', '0202'], others: ['0201', '0308', '0401', '0403'], additional: ['0105', '0305', '0103'] },
  { key: 'someone_dear', goal: 'love', nl: 'Iemand dierbaar', en: 'Someone dear', top3: ['0403', '0401', '0301'], others: ['0102', '0103', '0404', '0408'], additional: ['0101', '0201', '0407'] },
  { key: 'say_thanks', goal: 'appreciation', nl: 'Dankjewel zeggen', en: 'Say thank you', top3: ['0404', '0401', '0103'], others: ['0104', '0106', '0201', '0402'], additional: ['0102', '0403', '0407'] },
  { key: 'give_recognition', goal: 'appreciation', nl: 'Erkenning geven', en: 'Give recognition', top3: ['0403', '0402', '0101'], others: ['0202', '0301', '0407', '0408'], additional: ['0302', '0105', '0305'] },
  { key: 'difficult_time', goal: 'support', nl: 'Moeilijke periode', en: 'A difficult time', top3: ['0201', '0404', '0401'], others: ['0104', '0106', '0203', '0403'], additional: ['0202', '0103', '0408'] },
  { key: 'show_support', goal: 'support', nl: 'Hart onder de riem', en: 'Show your support', top3: ['0403', '0404', '0106'], others: ['0104', '0107', '0301', '0401'], additional: ['0203', '0202', '0408'] },
  { key: 'cheer_up', goal: 'boost', nl: 'Even opbeuren', en: 'Cheer someone up', top3: ['0402', '0307', '0104'], others: ['0107', '0301', '0302', '0404'], additional: ['0305', '0103', '0401'] },
  { key: 'encourage', goal: 'boost', nl: 'Aanmoedigen', en: 'Encourage', top3: ['0303', '0302', '0403'], others: ['0301', '0304', '0309', '0408'], additional: ['0307', '0101', '0402'] },
  { key: 'new_start', goal: 'luck', nl: 'Nieuwe start', en: 'A new start', top3: ['0403', '0407', '0408'], others: ['0301', '0302', '0402', '0502'], additional: ['0406', '0401', '0202'] },
  { key: 'exciting_moment', goal: 'luck', nl: 'Spannend moment', en: 'An exciting moment', top3: ['0404', '0201', '0104'], others: ['0202', '0203', '0301', '0403'], additional: ['0307', '0106', '0401'] },
  { key: 'just_because', goal: 'surprise', nl: 'Gewoon omdat het kan', en: 'Just because', top3: ['0402', '0408', '0106'], others: ['0103', '0104', '0401', '0501'], additional: ['0201', '0305', '0307'] },
  { key: 'thought_of_you', goal: 'surprise', nl: 'Ik dacht aan jou', en: 'Thinking of you', top3: ['0404', '0401', '0403'], others: ['0104', '0106', '0406', '0407', '0405'], additional: ['0308', '0103', '0305'] },
  { key: 'time_for_each_other', goal: 'together', nl: 'Tijd voor elkaar', en: 'Time for each other', top3: ['0101', '0202', '0102'], others: ['0103', '0107', '0301', '0309'], additional: ['0305', '0306', '0105'] },
  { key: 'experience_together', goal: 'together', nl: 'Samen iets meemaken', en: 'Experience something together', top3: ['0302', '0307', '0304'], others: ['0105', '0301', '0305', '0306', '0308'], additional: ['0303', '0309', '0101'] },
];

// Optional "Met wie?" parts (Refinement Group 1). Buyer participation ("Ik ga zelf mee") is a tri-state checkbox, not an option list.
export const GIVE3_RELATIONSHIPS = [
  ['partner', 'Partner', 'Partner'],
  ['mother_figure', 'Moeder(figuur)', 'Mother (figure)'],
  ['father_figure', 'Vader(figuur)', 'Father (figure)'],
  ['child', 'Kind', 'Child'],
  ['family', 'Familie', 'Family'],
  ['friend', 'Vriend(in)', 'Friend'],
  ['friends', 'Vrienden', 'Friends'], // distinct from Vriend(in); never sets a participant count
  ['colleague', 'Collega', 'Colleague'],
  ['myself', 'Voor mezelf', 'For myself'],
  ['someone_else', 'Iemand anders', 'Someone else'],
];

export const GIVE3_OCCASIONS = [
  ['birthday', 'Verjaardag', 'Birthday'],
  ['christmas', 'Kerst', 'Christmas'],
  ['valentines', 'Valentijn', "Valentine's Day"],
  ['mothers_day', 'Moederdag', "Mother's Day"],
  ['fathers_day', 'Vaderdag', "Father's Day"],
  ['anniversary', 'Jubileum', 'Anniversary'],
  ['thanks', 'Bedankt', 'Thank you'],
  ['new_start', 'Nieuwe start', 'New start'],
  ['just_because', 'Zomaar', 'Just because'],
  ['other', 'Andere gelegenheid', 'Another occasion'],
];

export const GIVE3_PARTICIPANT_OPTIONS = [
  ['one', '1 persoon', '1 person'],
  ['two', '2 personen', '2 people'],
  ['three_four', '3–4 personen', '3–4 people'],
  ['five_plus', '5 of meer', '5 or more'],
  ['unknown', 'Nog niet bekend', 'Not known yet'],
];

// Refinement groups 2-6 (group 1 "Met wie?" is the three option lists above + the buyer-joining checkbox).
export const GIVE3_REFINEMENT_GROUPS = [
  { key: 'vibe', nl: 'Sfeer & Beleving', en: 'Atmosphere & Experience', values: [
    ['relax', 'Even ontspannen', 'Relax a little'], ['cosy', 'Gezellig genieten', 'Cosy enjoyment'], ['romantic', 'Romantisch', 'Romantic'],
    ['luxury', 'Luxe & bijzonder', 'Luxurious & special'], ['surprising', 'Verrassend', 'Surprising'], ['active_fun', 'Actief plezier', 'Active fun'],
    ['adventure', 'Op avontuur', 'Adventurous'], ['creative', 'Iets creatiefs', 'Something creative'],
  ] },
  { key: 'interest', nl: 'Interesse', en: 'Interest', values: [
    ['good_food', 'Lekker eten', 'Good food'], ['coffee_sweet', 'Koffie & zoet', 'Coffee & sweets'], ['drinks', 'Borrelen', 'Drinks & socialising'],
    ['beauty', 'Beauty', 'Beauty'], ['sport', 'Sport', 'Sports'], ['fashion', 'Mode', 'Fashion'], ['home', 'Wonen', 'Home'], ['making', 'Maken', 'Making'],
    ['practical', 'Praktisch', 'Practical'],
  ] },
  { key: 'where', nl: 'Waar?', en: 'Where?', values: [
    ['at_home', 'Thuis', 'At home'], ['on_location', 'Op locatie', 'On location'], ['indoors', 'Binnen', 'Indoors'], ['outdoors', 'Buiten', 'Outdoors'],
  ] },
  { key: 'planning', nl: 'Planning', en: 'Planning', values: [
    ['last_minute', 'Last minute', 'Last minute'], ['flexible', 'Flexibel', 'Flexible'], ['booking_ok', 'Reserveren is prima', 'Booking is fine'],
    ['weekdays', 'Doordeweeks', 'Weekdays'], ['weekend', 'Weekend', 'Weekend'],
  ] },
  { key: 'gift_kind', nl: 'Soort cadeau', en: 'Type of gift', values: [
    ['experience', 'Belevenis', 'Experience'], ['product', 'Product', 'Product'], ['pampering', 'Verwenmoment', 'Pampering moment'],
    ['food_drink', 'Eten & drinken', 'Food & drink'], ['service', 'Service', 'Service'],
  ] },
];

// Cuisines appear only after Interesse -> Lekker eten ("good_food") is explicitly selected; OR within selected cuisines.
export const GIVE3_CUISINE_PARENT = { group: 'interest', value: 'good_food' };
export const GIVE3_CUISINES = [
  ['italian', 'Italiaans', 'Italian'], ['japanese', 'Japans', 'Japanese'], ['thai', 'Thais', 'Thai'], ['indonesian', 'Indonesisch', 'Indonesian'],
  ['surinamese', 'Surinaams', 'Surinamese'], ['indian', 'Indiaas', 'Indian'], ['turkish', 'Turks', 'Turkish'], ['greek', 'Grieks', 'Greek'],
  ['french', 'Frans', 'French'], ['chinese', 'Chinees', 'Chinese'], ['korean', 'Koreaans', 'Korean'], ['vietnamese', 'Vietnamees', 'Vietnamese'],
  ['spanish', 'Spaans', 'Spanish'], ['mexican', 'Mexicaans', 'Mexican'], ['american', 'Amerikaans', 'American'], ['mediterranean', 'Mediterraan', 'Mediterranean'],
];

export const GIVE3_MAX_EXPLICIT_WISHES = 5;

/** The document's own validations (chapters 3-6). Returns a list of problems; empty = valid. */
export function validateGive3Taxonomy() {
  const problems = [];
  const wishCodes = GIVE3_WISHES.map((w) => w[0]);
  const wishSet = new Set(wishCodes);
  if (GIVE3_GOALS.length !== 9) problems.push(`goals: expected 9, got ${GIVE3_GOALS.length}`);
  if (GIVE3_SUBGOALS.length !== 19) problems.push(`subgoals: expected 19, got ${GIVE3_SUBGOALS.length}`);
  if (wishSet.size !== 30 || wishCodes.length !== 30) problems.push('wishes: expected 30 unique codes');
  if (!wishCodes.every((c) => /^\d{4}$/.test(c))) problems.push('wish codes must be four-character strings');
  const cats = new Set(GIVE3_WISH_CATEGORIES.map((c) => c.code));
  for (const c of wishCodes) if (!cats.has(wishCategoryCode(c))) problems.push(`wish ${c} has no category`);
  const goals = new Set(GIVE3_GOALS.map((g) => g[0]));
  let primary = 0; let additional = 0;
  const used = new Set();
  for (const s of GIVE3_SUBGOALS) {
    if (!goals.has(s.goal)) problems.push(`${s.key}: unknown goal ${s.goal}`);
    const route = [...s.top3, ...s.others];
    if (s.top3.length !== 3) problems.push(`${s.key}: default top 3 must have 3 codes`);
    if (route.length !== 7 && route.length !== 8) problems.push(`${s.key}: expected 7 or 8 primary Wishes, got ${route.length}`);
    if (new Set(route).size !== route.length) problems.push(`${s.key}: duplicate code in the route`);
    if (s.additional.length !== 3) problems.push(`${s.key}: expected 3 additional Wishes`);
    if (s.additional.some((c) => route.includes(c))) problems.push(`${s.key}: additional Wish overlaps a primary Wish`);
    for (const c of [...route, ...s.additional]) if (!wishSet.has(c)) problems.push(`${s.key}: unknown Wish ${c}`);
    route.forEach((c) => used.add(c));
    primary += route.length; additional += s.additional.length;
  }
  if (primary !== 135) problems.push(`primary links: expected 135, got ${primary}`);
  if (additional !== 57) problems.push(`additional links: expected 57, got ${additional}`);
  if (GIVE3_SUBGOALS.filter((s) => s.top3.length + s.others.length === 8).map((s) => s.key).sort().join() !== 'experience_together,thought_of_you') problems.push('exactly "Ik dacht aan jou" and "Samen iets meemaken" have 8 Wishes');
  for (const c of wishCodes) if (!used.has(c)) problems.push(`wish ${c} is not used by any subgoal`);
  if (!GIVE3_SUBGOALS.find((s) => s.key === 'thought_of_you').others.includes('0405')) problems.push('0405 must be reachable through "Ik dacht aan jou"');
  if (GIVE3_REFINEMENT_GROUPS.length !== 5) problems.push('refinement groups 2-6: expected 5');
  if (GIVE3_CUISINES.length !== 16) problems.push('cuisines: expected 16');
  if (GIVE3_RELATIONSHIPS.length !== 10) problems.push('relationships: expected 10 (incl. Vrienden)');
  if (GIVE3_OCCASIONS.length !== 10) problems.push('occasions: expected 10');
  if (GIVE3_PARTICIPANT_OPTIONS.length !== 5) problems.push('participant options: expected 5');
  return problems;
}
