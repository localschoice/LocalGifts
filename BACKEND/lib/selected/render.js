// LocalGifts Selected · Haarlem 30 (client package, 28 Dec 2026): the 30 invitation records and the single-business page renderer,
// ported from the package's server/render.mjs. Static assets are served by the Next.js app at /selected/static/*.
import { createHash } from 'node:crypto';
import records from './haarlem30.nl.json' with { type: 'json' };
import { PAGE_TEMPLATE } from './pageTemplate.js';

// The client's 30 records, unchanged. The live list (SELECTED_RECORDS / bySlug) is these plus the Admin's changes from
// lg_selected_businesses (client, 1 Jan 2027, migration 283): edited, added and removed businesses. applyRegistry() refreshes
// the live list in place (services/lg.selected.businesses.service.js), so every reader keeps the same objects.
export const STATIC_RECORDS = records;
export const SELECTED_RECORDS = [...records];
export const bySlug = new Map(records.map((z) => [z.slug, z]));

/** rows: lg_selected_businesses rows ({ slug, record, status }). Static records without a row stay as they are. */
export function applyRegistry(rows) {
  const changed = new Map((rows || []).map((r) => [r.slug, r]));
  const list = records.filter((z) => !changed.has(z.slug));
  for (const r of changed.values()) if (r.status === 'active' && r.record?.slug === r.slug) list.push(r.record);
  list.sort((a, b) => a.candidateId - b.candidateId || a.slug.localeCompare(b.slug));
  SELECTED_RECORDS.length = 0;
  SELECTED_RECORDS.push(...list);
  bySlug.clear();
  for (const z of list) bySlug.set(z.slug, z);
}
export const esc = (x) => String(x).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
export const digest = (value) => createHash('sha256').update(value).digest('hex');
// Any change to a record's content changes its revision, which retires links issued for the older text.
export const revision = (z) => digest(JSON.stringify(z));
const BASE = '/selected/static/';

// The name on the envelope: one line, or two balanced lines for names over 19 characters (also used by envelopeArt.js).
export function handwritingLabels(name) {
  let labels = [name];
  if (name.length > 19 && name.includes(' ')) {
    const words = name.split(' ');
    const pairs = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
    const diff = (p) => Math.abs(p[0].length - p[1].length);
    labels = pairs.sort((a, b) => diff(a) - diff(b))[0];
  }
  return labels;
}

function handwriting(name) {
  const labels = handwritingLabels(name);
  const size = Math.min(labels.length === 1 ? 48 : 34, 432 / Math.max(...labels.map((x) => x.length)));
  return '<svg viewBox="0 0 480 600" aria-hidden="true"><g transform="translate(257,395) rotate(-9) skewX(9)"><g transform="translate(-13,-46)" stroke="#936c35" stroke-width="1.45" fill="none" stroke-linejoin="round"><path d="M1 8H25V14H1ZM3 14V26H23V14M13 8V26M13 8C4 8 3 2 7 2Q11 2 13 8C15 2 19 0 21 3Q23 8 13 8Z"/></g>'
    + labels.map((text, i) => '<text x="0" y="' + (labels.length === 1 ? 24 : 9 + i * size * 0.99).toFixed(1) + '" font-size="' + size.toFixed(1) + '" text-anchor="middle">' + esc(text) + '</text>').join('')
    + '</g></svg>';
}

/**
 * direct: the personal link (submits to the server). preview: staff preview in the package's offline mode (no submit script; the
 * send buttons only open a mail draft, nothing is stored). offer: the released personal offer terms (publicTerms). Client package
 * 30 Dec 2026: the terms open only at #aanbod on the personal link; the plain link always opens the invitation. In a staff preview
 * the same page with the interest button disabled. texts: the Admin ideas-page texts (client, 31 Dec 2026); without them app.js keeps
 * the client's own wording.
 */
export function renderPage(z, { direct = false, draftId = '', preview = false, offer = null, texts = null } = {}) {
  const v = { ...z.invitation, formats: z.proposals.map((p) => p.story), gifts: z.proposals.map(({ gift }) => ({ name: gift.name, text: gift.text })) };
  if (v.name !== z.business.name || v.key !== z.slug) throw Error('Mismatched invitation');
  if (![...v.images, v.hero].every((p) => /^[a-z0-9-]+\.webp$/.test(p))) throw Error('Unexpected image name');
  if (v.hero === 'toujours.webp' && z.slug !== '01-toujours') throw Error('Use an unmarked envelope');
  if (direct && !preview) Object.assign(v, { direct: true, local: false, draftId, proposalKeys: z.proposals.map((p) => p.key) });
  if (preview) v.preview = true;
  if (direct && offer) v.offer = offer;
  // Ideas-page questions, answers and buttons from Admin (lib/selected/pageTexts.js), already in this invitation's jij/jullie form.
  if (texts) v.texts = texts;
  const tags = {
    TITLE: esc(v.name), BASE, HERO: v.hero,
    ADDRESS: v.hero === 'toujours.webp' ? '' : handwriting(v.name),
    JSON: JSON.stringify(v).replaceAll('<', '\\u003c'),
    // terms.js (the released offer, opened with #aanbod on the personal link) is included only when an offer is released.
    DIRECT: (direct && !preview ? `<script defer src="${BASE}direct.js"></script>` : '') + (direct && offer ? `<script defer src="${BASE}terms.js"></script>` : ''),
  };
  return PAGE_TEMPLATE.replace(/@@([A-Z]+)@@/g, (_, name) => tags[name]);
}

export function unavailablePage(temporary = false) {
  const headline = temporary ? 'De uitnodiging kan nu niet worden geladen.' : 'Deze uitnodiging is niet meer beschikbaar.';
  return `<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>LocalGifts Selected</title><link rel="stylesheet" href="${BASE}style.css"><main class="wrap"><div class="pageTitle"><div class="kicker">LocalGifts Selected</div><h1>${headline}</h1><p>Neem contact op met het Partnerteam.</p></div>${temporary ? '<a href="" class="primary">Opnieuw proberen</a>' : ''}<a class="contactlink" href="tel:+31853332115">085 333 2115</a><a class="contactlink" href="mailto:info@localgifts.nl">info@localgifts.nl</a></main></html>`;
}
