/**
 * LocalGifts contact details (client brief 31 Dec 2026): one Admin setting shared by the Coming Soon page and the Selected emails.
 * The backend sends them with GET /api/lg/website-phase (BACKEND/lib/siteContact.js has the same defaults and link rules).
 */
export const DEFAULT_SITE_CONTACT = Object.freeze({
  email: 'info@localgifts.nl',
  phone: '085 333 2115',
  address: 'Herengracht 449a, 1017 BR Amsterdam',
  website: 'www.localgifts.nl',
});

const text = (value, fallback) => (typeof value === 'string' && value.trim() ? value.trim() : fallback);

export function siteContactOrDefault(value) {
  const v = value && typeof value === 'object' ? value : {};
  return Object.fromEntries(Object.entries(DEFAULT_SITE_CONTACT).map(([key, fallback]) => [key, text(v[key], fallback)]));
}

/** 085 333 2115 -> tel:+31853332115; 0031… -> +31…; +… stays. */
export function telHref(phone) {
  let digits = String(phone ?? '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = '+' + digits.slice(1).replace(/\+/g, '');
  else if (digits.startsWith('00')) digits = '+' + digits.slice(2);
  else if (digits.startsWith('0')) digits = '+31' + digits.slice(1);
  return `tel:${digits}`;
}

export const websiteHref = (website) => (/^https?:\/\//i.test(website) ? website : `https://${website}`);
export const websiteLabel = (website) => String(website).replace(/^https?:\/\//i, '').replace(/\/$/, '');
