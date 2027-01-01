// LocalGifts Selected · Haarlem 30 · Mailbeheer (client package, 30 Dec 2026), ported from maildesk/fields.mjs.
// The only fields staff can edit per business: the email, both gifts and their stories, and the page introduction and questions.
// Identity, season, images, offer terms, permissions, token, phone and the sender address stay under server control.
import { bySlug } from './render.js';

// [path, Dutch label, max length]. `to` is the recipient and never becomes part of the invitation snapshot.
export const MAIL_FIELDS = [
  ['to', 'E-mailadres ontvanger', 254],
  ['subject', 'Onderwerp', 140],
  ['invitation.greeting', 'Aanhef', 42],
  ['invitation.intro', 'Persoonlijke tekst', 300],
  ['invitation.cta', 'Tekst op de rode knop', 55],
  ['invitation.sender', 'Naam onder de mail', 52],
  ['invitation.signature', 'Functie of team', 64],
  ...[0, 1].flatMap((i) => [
    [`proposals.${i}.gift.name`, 'Naam cadeau', 65],
    [`proposals.${i}.gift.text`, 'Wat krijgt de ontvanger?', 210],
    [`proposals.${i}.story.title`, 'Titel van het idee', 72],
    [`proposals.${i}.story.q`, 'Vraag op straat', 150],
    [`proposals.${i}.story.detail`, 'Wat filmen we?', 330],
    [`proposals.${i}.story.ending`, 'Hoe eindigt het?', 270],
  ]),
  ['invitation.subtitle', 'Kop boven de ideeën', 72],
  ['invitation.context', 'Inleiding bij de ideeën', 260],
  ['invitation.ask', 'Vraag aan de ondernemer', 180],
  ['invitation.when', 'Vraag over beschikbaarheid', 90],
  ['invitation.noteExample', 'Voorbeeld bij aanvullende wensen', 120],
];

const SUBJECTS = {
  '06-restaurant-de-molenplas': 'Dedy, jullie high tea en high wine aan het water',
  '09-olala-chocola': 'Marleen, een liefdesboodschap op een chocoladereep?',
};
export const subjectFor = (z) => z.invitation.subject || SUBJECTS[z.slug] || `${z.business.name} is één van de 30 · Geef Haarlem cadeau`;

export class MailFieldError extends Error {}
const fail = (message) => { throw new MailFieldError(message); };
const recordFor = (slug) => bySlug.get(slug) || fail('Kies een geldige zaak.');
const read = (row, path) => path.split('.').reduce((v, k) => (v == null ? v : v[k]), row);

/** The starting values for one business (no recipient). */
export function defaultMailValues(slug) {
  const row = recordFor(slug);
  const values = Object.fromEntries(MAIL_FIELDS.map(([key]) => [key, read(row, key) ?? '']));
  values.subject = subjectFor(row);
  values['invitation.sender'] = row.invitation.sender || 'Partnerteam';
  values['invitation.signature'] = row.invitation.signature || (row.invitation.sender ? 'Oprichter LocalGifts' : 'LocalGifts Selected');
  if (row.invitation.printProof) values.printProof = 'yes';
  return values;
}

export const RECIPIENT_RE = /^[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
export function validRecipient(text) {
  if (!RECIPIENT_RE.test(text) || text.includes('..')) return false;
  const [user, domain] = text.split('@');
  return user.length <= 64 && !user.startsWith('.') && !user.endsWith('.')
    && domain.split('.').every((s) => s.length <= 63 && !s.startsWith('-') && !s.endsWith('-'));
}

/** Checks one draft. Single-line text only, within each field's limit; with `sending`, the recipient is required too. */
export function normalizeMailValues(slug, values, { sending = false } = {}) {
  const spec = defaultMailValues(slug);
  if (!values || typeof values !== 'object' || Array.isArray(values)
    || Object.keys(values).length !== Object.keys(spec).length || !Object.keys(spec).every((k) => Object.hasOwn(values, k))) {
    fail('Het concept heeft een andere indeling. Open de zaak opnieuw.');
  }
  for (const [path, label, max] of MAIL_FIELDS) {
    const value = values[path];
    if (typeof value !== 'string' || !value.isWellFormed() || /[<>\u0000-\u001f\u007f]/u.test(value) || value.length > max) {
      fail(`Controleer het veld ‘${label}’. Gebruik maximaal ${max} tekens op één regel.`);
    }
    let text = value.trim();
    if (path === 'invitation.greeting') text = text.replace(/,+$/, '').trim();
    if (!text && (path !== 'to' || sending)) fail(`Vul het veld ‘${label}’ in.`);
    if (path === 'to' && text && !validRecipient(text)) fail('Vul één geldig e-mailadres in.');
    spec[path] = text;
  }
  if (spec.printProof) {
    if (!['yes', 'no'].includes(values.printProof)) fail('Controleer de proeftekst op de reep.');
    spec.printProof = values.printProof;
  }
  return spec;
}

/** The invitation record as it will be sent: the business's record with the draft's values applied. */
export function materializeMail(slug, values) {
  const clean = normalizeMailValues(slug, values);
  const row = structuredClone(recordFor(slug));
  for (const [key] of MAIL_FIELDS) {
    if (key === 'to' || key === 'subject') continue;
    const path = key.split('.');
    const last = path.pop();
    path.reduce((v, k) => v[k], row)[last] = clean[key];
  }
  row.invitation.subject = clean.subject;
  if (clean.printProof === 'no') delete row.invitation.printProof;
  for (const p of row.proposals) p.story.copy = p.story.q;
  row.campaign.title = row.proposals[1].story.title;
  return row;
}
