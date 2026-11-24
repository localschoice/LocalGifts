/**
 * lib/email.occasion.js
 *
 * A2 FINAL: picks the recipient copy from the occasion saved at checkout. A plain selection layer over the client's copy
 * (lib/email.occasionCopy.js), following their occasion_resolver_example.ts: an occasion that is empty or unknown uses `unknown`, and a
 * missing sender uses `unknown` with a neutral word, never a guessed name. Escaping is left to the renderer, as the example says.
 */
import occasionData from './email.occasionCopy.js';

const dictionary = occasionData.dictionary;

// The Give taxonomy saves the English label (PersonaliseScreen.jsx), and the client's alias lists miss these three spellings of their own
// occasions. Mapped here so the client's file stays unchanged; the curly apostrophe is handled in normalize().
const SAVED_LABEL_ALIASES = { 'another occasion': 'other', 'new start': 'new_start', thanks: 'thank_you' };

const normalize = (s) => String(s ?? '').normalize('NFKC').toLocaleLowerCase('nl-NL').trim().replace(/'/g, '’');

const aliases = { ...SAVED_LABEL_ALIASES };
for (const [key, entry] of Object.entries(dictionary)) {
  for (const alias of [key, ...(entry.aliases ?? [])]) aliases[normalize(alias)] = key;
}

export const resolveOccasionId = (savedOccasion) => aliases[normalize(savedOccasion)] ?? 'unknown';

/** The sender as shown to the recipient, or null when there is no name that may be shown (no name, or an email address). */
export function cleanSenderName(sender) {
  if (typeof sender !== 'string') return null;
  const name = sender.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().replace(/\s+/g, ' ').slice(0, 80);
  return name && !name.includes('@') ? name : null;
}

const capitalize = (s) => s.charAt(0).toLocaleUpperCase('nl-NL') + s.slice(1);

/**
 * @param {object} p
 * @param {'first'|'reminder'} p.phase  first = G01/G04, reminder = G02
 * @param {string|null} p.occasion      gift_instances.occasion / lg_checkout_intents.occasion
 * @param {'nl'|'en'} p.locale
 * @param {string|null} p.senderName
 * @returns {{occasionId: string, tone: string, copy: {subject: string, preheader: string, headline: string, body: string, cta: string, eyebrow: string, microcopy: string}}}
 */
export function resolveOccasionCopy({ phase, occasion, locale, senderName }) {
  const lang = locale === 'en' ? 'en' : 'nl';
  const occasionId = resolveOccasionId(occasion);
  const entry = dictionary[occasionId];
  const sender = cleanSenderName(senderName);
  const raw = sender ? entry[phase][lang] : dictionary.unknown[phase][lang];
  const name = sender ?? (lang === 'nl' ? 'de afzender' : 'the sender');
  const copy = Object.fromEntries(Object.entries(raw).map(([field, text]) => {
    const filled = String(text).replace(/\{\{sender_name\}\}/g, name);
    return [field, sender ? filled : capitalize(filled)];
  }));
  return { occasionId, tone: entry.tone, copy };
}
