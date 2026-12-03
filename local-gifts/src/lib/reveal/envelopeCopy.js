/**
 * Closed-envelope copy (Gift Reveal & Invite Integration V9, section 13, 3 Dec 2026). The text is UI, never part of the artwork:
 *   gift        Gift / Personal card / neutral Send-as-a-Gift Reveal   "Een cadeau voor jou" / "A gift for you"
 *   invitation  standalone or Gift-linked Invitation                   "Je bent uitgenodigd" / "You’re invited"
 * Sender line "Van [naam]" / "From [name]" with the real sender name.
 */
export const ENVELOPE_VARIANTS = ['gift', 'invitation'];

const TITLES = {
  gift: { nl: 'Een cadeau voor jou', en: 'A gift for you' },
  invitation: { nl: 'Je bent uitgenodigd', en: 'You’re invited' },
};

export const envelopeVariant = (v) => (v === 'invitation' ? 'invitation' : 'gift');

export function envelopeTitle(variant, locale) {
  return TITLES[envelopeVariant(variant)][locale === 'en' ? 'en' : 'nl'];
}

/** "Van Tim" / "From Tim"; null without a usable name (an e-mail address is never shown). */
export function envelopeFrom(name, locale) {
  const n = typeof name === 'string' ? name.trim() : '';
  if (!n || n.includes('@')) return null;
  return locale === 'en' ? `From ${n}` : `Van ${n}`;
}
