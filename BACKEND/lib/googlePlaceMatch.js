/**
 * Google listing match (client answer 4, 30 Nov 2026): "Link automatically, provided the business name, address and other relevant details
 * sufficiently match. If uncertain, do not link." Pure functions, no network, no database.
 *
 * scoreGoogleMatch(ours, theirs) compares a LocalGifts location with one Google place and decides:
 *   match      the name matches AND (the address matches OR the place lies within 100 m), and nothing contradicts it
 *              (no different postcode / house number, not more than 500 m away)       -> linked automatically
 *   uncertain  only the name OR only the address matches                              -> not linked; Admin can approve it
 *   no_match   anything else                                                           -> ignored
 */

const normalize = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Words that say what kind of place it is (or where), not which one. They never count as name evidence on their own.
const GENERIC_WORDS = new Set([
  'de', 'het', 'een', 'the', 'and', 'en', 'van', 'der', 'den', 'op', 'aan', 'in', 'bij', 'of', 'at', 's', 't',
  'restaurant', 'cafe', 'eetcafe', 'grand', 'bar', 'bistro', 'brasserie', 'lunchroom', 'koffie', 'coffee', 'eethuis', 'snackbar',
  'bakkerij', 'bakery', 'winkel', 'shop', 'store', 'salon', 'studio', 'kapsalon', 'kapper', 'beauty', 'spa', 'hotel', 'pizzeria',
  'bv', 'b', 'v', 'vof', 'holding', 'nl', 'nederland', 'netherlands', 'amsterdam', 'haarlem', 'utrecht', 'rotterdam', 'centrum', 'city',
]);

const distinctiveWords = (s) => normalize(s).split(' ').filter((w) => w.length >= 3 && !GENERIC_WORDS.has(w));

/** Same business name? Our whole name appears in Google's (as words), the names are equal without spaces, or most of our distinctive words appear. */
export function namesMatch(ours, theirs) {
  const a = normalize(ours); const b = normalize(theirs);
  if (!a || !b) return false;
  const ourDistinct = distinctiveWords(a);
  const compactA = a.replace(/ /g, ''); const compactB = b.replace(/ /g, '');
  if (compactA === compactB) return true;
  if (!ourDistinct.length) return false; // a purely generic name ("Bistro", "Café") is never enough
  // our name as a whole phrase inside Google's (or Google's inside ours), on word boundaries: "Level One" in "Next Level / Level One Fitclub"
  if (` ${b} `.includes(` ${a} `)) return true;
  if (distinctiveWords(b).length && ` ${a} `.includes(` ${b} `)) return true;
  // written as one word on one side: "De Zwaan" / "DeZwaan Haarlem" (at least 6 letters, so short fragments never match)
  if (compactA.length >= 6 && compactB.startsWith(compactA)) return true;
  const theirsWords = new Set(b.split(' '));
  const hits = ourDistinct.filter((w) => theirsWords.has(w)).length;
  return hits >= 1 && hits / ourDistinct.length >= 0.6;
}

const PC_RE = /\b(\d{4})\s?([a-z]{2})\b/i;
export const postcodeOf = (s) => {
  const m = String(s ?? '').match(PC_RE);
  return m ? `${m[1]}${m[2]}`.toUpperCase() : null;
};

/** House numbers in an address (postcode digits removed): "Snelly, 38, Amsterdamstraat, 2032 PR" -> {"38"}. */
const houseNumbersOf = (s) => {
  const withoutPc = String(s ?? '').replace(new RegExp(PC_RE.source, 'gi'), ' ');
  return new Set([...withoutPc.matchAll(/(?:^|[\s,])(\d{1,4})(?:\s?[a-z](?![a-z]))?(?=$|[\s,\-/])/gi)].map((m) => String(Number(m[1]))));
};

/** Google's street + house number: "Amsterdamstraat 38, 2032 PR Haarlem" -> { street: 'amsterdamstraat', number: '38' }. */
const streetOf = (formatted) => {
  const first = String(formatted ?? '').split(',')[0] ?? '';
  const m = first.match(/^(.*?[a-z].*?)\s+(\d{1,4})\s?[a-z]?(?:[\s\-/].*)?$/i);
  return m ? { street: normalize(m[1]), number: String(Number(m[2])) } : null;
};

export function metersBetween(a, b) {
  const R = 6371000; const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat); const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Address evidence. `match` = same postcode (and, when both sides have one, the same house number), or the same street and house number.
 * `conflict` = a different postcode, or the same street / postcode with a different house number.
 */
export function compareAddresses(ours, theirs) {
  const ourText = [ours?.address, ours?.postcode].filter(Boolean).join(', ');
  const ourPc = postcodeOf(ours?.postcode) ?? postcodeOf(ours?.address);
  const theirPc = postcodeOf(theirs?.address);
  const ourNumbers = houseNumbersOf(ours?.address);
  const street = streetOf(theirs?.address);
  const ourNorm = ` ${normalize(ourText)} `;
  const sameStreet = Boolean(street?.street && street.street.length >= 3 && ourNorm.includes(` ${street.street} `));
  const numberKnown = Boolean(street?.number && ourNumbers.size);
  const sameNumber = numberKnown && ourNumbers.has(street.number);
  if (ourPc && theirPc && ourPc !== theirPc) return { match: false, conflict: true };
  if (numberKnown && !sameNumber && (sameStreet || (ourPc && ourPc === theirPc))) return { match: false, conflict: true };
  if (ourPc && theirPc && ourPc === theirPc) return { match: true, conflict: false };
  if (sameStreet && sameNumber) return { match: true, conflict: false };
  return { match: false, conflict: false };
}

const NEAR_M = 100;
const FAR_M = 500;

/**
 * @param {{ name, address, postcode?, lat?, lng? }} ours   the LocalGifts location
 * @param {{ name, address, location?: {lat,lng} }} theirs  the Google place (placeStorePage shape)
 * @returns {{ decision: 'match'|'uncertain'|'no_match', score: number, reason: string, name_match: boolean, address_match: boolean, distance_m: number|null }}
 */
export function scoreGoogleMatch(ours, theirs) {
  if (!theirs) return { decision: 'no_match', score: 0, reason: 'no_details', name_match: false, address_match: false, distance_m: null };
  const nameMatch = namesMatch(ours?.name, theirs.name);
  const addr = compareAddresses(ours, theirs);
  const hasCoords = Number.isFinite(ours?.lat) && Number.isFinite(ours?.lng) && Number.isFinite(theirs.location?.lat) && Number.isFinite(theirs.location?.lng);
  const distance = hasCoords ? Math.round(metersBetween({ lat: ours.lat, lng: ours.lng }, theirs.location)) : null;
  const near = distance != null && distance <= NEAR_M;
  const far = distance != null && distance > FAR_M;
  const score = Math.round(((nameMatch ? 0.5 : 0) + (addr.match ? 0.35 : 0) + (distance == null ? 0 : distance <= 50 ? 0.15 : distance <= NEAR_M ? 0.1 : distance <= 250 ? 0.05 : 0)) * 1000) / 1000;
  const out = (decision, reason) => ({ decision, score, reason, name_match: nameMatch, address_match: addr.match, distance_m: distance });
  if (nameMatch && !far && !addr.conflict && (addr.match || near)) return out('match', addr.match ? 'name_and_address' : 'name_and_distance');
  if (nameMatch && far) return out('no_match', 'too_far');
  if (nameMatch) return out('uncertain', addr.conflict ? 'address_differs' : 'name_only');
  if (addr.match && !far) return out('uncertain', 'address_only');
  return out('no_match', 'name_differs');
}
