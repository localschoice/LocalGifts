/**
 * LocalGifts contact details (client brief 31 Dec 2026, "Website footer" + "Selected email"): one set of Admin fields used by the
 * Coming Soon page (NL and EN) and by every Selected invitation email. Stored in site_settings under `site_contact`.
 *
 * The postcode in the default address is the one in the client's brief; the website Contact page says 1017 BS. Admin can correct it.
 */
export const DEFAULT_SITE_CONTACT = Object.freeze({
  email: 'info@localgifts.nl',
  phone: '085 333 2115',
  address: 'Herengracht 449a, 1017 BR Amsterdam',
  website: 'www.localgifts.nl',
});

export const SITE_CONTACT_LIMITS = Object.freeze({ email: 120, phone: 30, address: 160, website: 100 });

export class SiteContactError extends Error {
  constructor(field, code) {
    super(`${field}: ${code}`);
    this.field = field;
    this.code = code;
  }
}

const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i;
const PHONE_RE = /^\+?[0-9 ()-]{6,30}$/;
const WEBSITE_RE = /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s<>"']*)?$/i;

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

/** Validates and tidies Admin input. Every field is required: the client says showing these details is mandatory. */
export function normalizeSiteContact(input = {}) {
  const out = {};
  for (const field of Object.keys(DEFAULT_SITE_CONTACT)) {
    const value = clean(input[field]);
    if (!value) throw new SiteContactError(field, 'required');
    if (value.length > SITE_CONTACT_LIMITS[field]) throw new SiteContactError(field, 'too_long');
    out[field] = value;
  }
  if (!EMAIL_RE.test(out.email)) throw new SiteContactError('email', 'invalid');
  const digits = out.phone.replace(/\D/g, '');
  if (!PHONE_RE.test(out.phone) || digits.length < 9 || digits.length > 15) throw new SiteContactError('phone', 'invalid');
  if (!WEBSITE_RE.test(out.website)) throw new SiteContactError('website', 'invalid');
  return out;
}

/** A stored value that is missing or no longer valid falls back to the defaults, so the page and the emails always show something. */
export function siteContactOrDefault(stored) {
  try { return normalizeSiteContact({ ...DEFAULT_SITE_CONTACT, ...(stored && typeof stored === 'object' ? stored : {}) }); }
  catch { return { ...DEFAULT_SITE_CONTACT }; }
}

/** Dutch numbers: 085 333 2115 -> +31853332115; 0031… -> +31…; an international +… number stays as written. */
export function telHref(phone) {
  let digits = String(phone ?? '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = '+' + digits.slice(1).replace(/\+/g, '');
  else if (digits.startsWith('00')) digits = '+' + digits.slice(2);
  else if (digits.startsWith('0')) digits = '+31' + digits.slice(1);
  return `tel:${digits}`;
}

export function websiteHref(website) {
  const value = String(website ?? '').trim();
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

/** The display value without a scheme or trailing slash (www.localgifts.nl). */
export function websiteLabel(website) {
  return String(website ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export function siteContactLinks(contact) {
  return { mailto: `mailto:${contact.email}`, tel: telHref(contact.phone), web: websiteHref(contact.website), webLabel: websiteLabel(contact.website) };
}
