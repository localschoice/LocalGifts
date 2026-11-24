/**
 * #3 (client 24 Nov 2026): the Store Page shows the address as "street name house number, city" - no neighbourhood, district, province,
 * postcode, country or place name. Stored addresses come in several shapes:
 *   Nominatim  "B&B Bloemen, 30, Schoterweg, Frans Halsbuurt, Haarlem, Noord-Holland, Nederland, 2021 HM, Nederland"
 *   Dutch      "Kerkstraat 12, 2011 AB Haarlem" / "Brederodepad, 2042 BT Zandvoort"
 *   plain      "Engelenburg 101"
 * The city is the business's platform city when the address names it, else the place before the province / postcode. Anything that
 * cannot be read safely is shown as it was stored (never a wrong address). Route links keep using the full stored address.
 */
const NUMBER = /^\d+[a-zA-Z]?(?:[-\s/]\d+[a-zA-Z]?)?$/;
const POSTCODE = /^\d{4}\s?[A-Za-z]{2}$/;
const POSTCODE_CITY = /^(\d{4}\s?[A-Za-z]{2})\s+(.+)$/;
const STREET_NUMBER = /^(.+?\D)\s+(\d+[a-zA-Z]?(?:[-/]\d+[a-zA-Z]?)?)$/;
const REGION = /^(nederland|netherlands|the netherlands|noord-holland|north holland|zuid-holland|south holland|utrecht|flevoland|gelderland|overijssel|drenthe|friesland|fryslân|groningen|zeeland|noord-brabant|north brabant|limburg)$/i;

export function formatStoreAddress(address, cityName = null) {
  const raw = String(address ?? '').trim();
  if (!raw) return '';
  const parts = raw.split(',').map((p) => p.trim()).filter(Boolean);
  const lower = parts.map((p) => p.toLowerCase());
  const platformCity = cityName && lower.includes(String(cityName).toLowerCase()) ? cityName : null;

  let street = null;
  let city = platformCity;
  const numIdx = parts.findIndex((p) => NUMBER.test(p));
  if (numIdx >= 0 && parts[numIdx + 1] && !REGION.test(parts[numIdx + 1]) && !POSTCODE.test(parts[numIdx + 1])) {
    street = `${parts[numIdx + 1]} ${parts[numIdx]}`; // Nominatim: number, street
    if (!city) {
      const regionIdx = parts.findIndex((p, i) => i > numIdx + 1 && (REGION.test(p) || POSTCODE.test(p)));
      if (regionIdx > numIdx + 2) city = parts[regionIdx - 1];
    }
  } else {
    const sn = parts.findIndex((p) => STREET_NUMBER.test(p) && !POSTCODE_CITY.test(p));
    if (sn >= 0) street = parts[sn];
    else if (parts.length >= 2 && POSTCODE_CITY.test(parts[1])) street = parts[0]; // "Brederodepad, 2042 BT Zandvoort"
    const pc = parts.map((p) => p.match(POSTCODE_CITY)).find(Boolean);
    if (!city && pc) city = pc[2];
  }
  if (!street) return raw;
  return city && city.toLowerCase() !== street.toLowerCase() ? `${street}, ${city}` : street;
}
