/**
 * V16 copy library rules (client packs 17-18 Nov 2026, 08_DEVELOPER_BINDING_RULES + 11_STEP2_DEVELOPER_BRIEF). Pure functions only.
 *
 *   - A gift to someone else uses the 26 standard sets. A set is suggested automatically only when its occasion mapping needs no
 *     context, or only a tone (warm / playful: the buyer's own choice of tone). Sets that need a fact we do not know (partner, business
 *     relation, a baby already born, ...) are never auto-picked: they appear under "Andere tekst" and the buyer confirms them by choosing.
 *   - "Giver joins" (J01-J06): client answer 6 (19 Nov 2026) - shown only when the sender explicitly ticks "Ik doe mee" (form.giverJoins).
 *     Then the occasion's own J texts come first, followed by the rest of the six, and the first one becomes the suggestion.
 *   - Self (S01-S03): client answer 6 - the buyer may choose from the three approved self texts. Default S01.
 *   - No candidate (fallback-only occasion) = the existing live occasion copy stays the card front (nothing invented).
 *   - The front headline is always two real lines; never joined with "/".
 */
import { CARD_COPY_SETS, OCCASION_CARD_CANDIDATES } from './cardCopy35.js';

export { CARD_COPY_SETS, OCCASION_CARD_CANDIDATES };

const TONE_CONTEXTS = new Set(['tone_warm', 'tone_playful']);
const isAuto = (c) => c.context.every((x) => TONE_CONTEXTS.has(x));

/**
 * @param {string|null} occasionKey  live reveal key, e.g. "occasion.verjaardag"
 * @param {{ route?: 'gift'|'self', giverJoins?: boolean, sharedUseOk?: boolean }} opts
 * @returns {{ set: string, group: string, context: string[], auto: boolean }[]}
 */
export function candidatesFor(occasionKey, { route = 'gift', giverJoins = false, sharedUseOk = false } = {}) {
  if (route === 'self') {
    const own = (OCCASION_CARD_CANDIDATES[occasionKey] ?? []).filter((c) => c.group === 'self' && !c.context.includes('real_personal_milestone'));
    const list = own.length ? own : [{ set: 'LG-S01', group: 'self', context: [] }];
    return list.map((c) => ({ ...c, auto: true }));
  }
  return (OCCASION_CARD_CANDIDATES[occasionKey] ?? [])
    .filter((c) => c.group === 'standard' || (c.group === 'giver_joins' && giverJoins && sharedUseOk))
    .filter((c, i, all) => all.findIndex((x) => x.set === c.set) === i)
    .map((c) => ({ ...c, auto: isAuto(c) }));
}

/** The set suggested without asking (first auto candidate), or null = keep the existing occasion copy. */
export function defaultSetFor(occasionKey, opts) {
  return candidatesFor(occasionKey, opts).find((c) => c.auto)?.set ?? null;
}

/**
 * #24 (24 Nov 2026): the card front has exactly four parts, each editable on its own: Title (kicker), Main message (headline, two lines),
 * Supporting text (closing) and Sender (the signature, form.senderName). A library set's small capitals accent line ("BEWAAR DEZE MAAR")
 * is folded into the supporting text as a normal sentence, so nothing on the front is left that the buyer cannot edit.
 */
export function capsToSentence(text) {
  const s = String(text ?? '').trim();
  if (!s) return '';
  const lower = s === s.toUpperCase() ? s.toLowerCase() : s;
  const out = lower.charAt(0).toUpperCase() + lower.slice(1);
  return /[.!?…]$/.test(out) ? out : `${out}.`;
}
export function supportingOf(front) {
  if (!front) return '';
  return [capsToSentence(front.accent), front.closing?.trim() || ''].filter(Boolean).join(' ');
}

/** Front (2A) of a set in a locale: { kicker, headline: [l1, l2], accent: '', closing } (accent folded into closing) or null. */
export function frontOf(setId, locale) {
  const f = CARD_COPY_SETS[setId]?.front?.[locale === 'en' ? 'en' : 'nl'];
  return f ? { kicker: f.kicker, headline: [f.headline[0], f.headline[1]], accent: '', closing: supportingOf(f) } : null;
}

/** Suggested back (2B) of a set, optionally a named back variant (pluralRecipients, oneParent, weddingAnniversary). */
export function backOf(setId, locale, variant = null) {
  const s = CARD_COPY_SETS[setId];
  if (!s) return null;
  const loc = locale === 'en' ? 'en' : 'nl';
  return (variant && s.backVariants?.[variant]?.[loc]) || s.back?.[loc] || null;
}

/** The back texts offered under "Andere tekst" on the Kaart tab: the set's own suggestion plus its approved variants. */
export function backOptionsOf(setId, locale) {
  const s = CARD_COPY_SETS[setId];
  if (!s) return [];
  return [{ variant: null, text: backOf(setId, locale) }, ...Object.keys(s.backVariants ?? {}).map((v) => ({ variant: v, text: backOf(setId, locale, v) }))];
}

// The Reveal's own page-1 sentence (GiftRevealV10 s1Description), used as the occasion front's supporting text.
const OCCASION_SUPPORTING = {
  nl: (name) => (name ? `Een bericht. Een verrassing. Alleen voor jou, ${name}.` : 'Een bericht. Een verrassing. Alleen voor jou.'),
  en: (name) => (name ? `A message. A surprise. Just for you, ${name}.` : 'A message. A surprise. Just for you.'),
};
const occasionCopy = (occasionRow, locale) => occasionRow?.copy?.[locale === 'en' ? 'en' : 'nl'] ?? occasionRow?.copy?.nl ?? null;

/**
 * #24: the occasion's own approved texts (V11, Admin-managed) are the default card: the front = overline / two headline lines / the page-1
 * sentence (client mock 04: "EEN ECHT BEDANKJE / Alleen dankjewel / voelde te weinig / Een bericht. ..."), the back = preview label +
 * preview text. The library sets are the alternatives under "Andere tekst".
 */
export function frontFromOccasion(occasionRow, locale, name = null) {
  const oc = occasionCopy(occasionRow, locale);
  if (!oc || !(oc.overline || oc.headline_black)) return null;
  const supporting = OCCASION_SUPPORTING[locale === 'en' ? 'en' : 'nl'](name?.trim() || null);
  return { kicker: oc.overline ?? '', headline: [oc.headline_black ?? '', oc.headline_accent ?? ''], accent: '', closing: supporting, fromOccasion: true };
}
export function backFromOccasion(occasionRow, locale) {
  const oc = occasionCopy(occasionRow, locale);
  return oc && (oc.preview_text || oc.preview_label) ? { label: oc.preview_label ?? '', text: oc.preview_text ?? '' } : null;
}
/** "Andere tekst" option id for the occasion's own texts (never sent to the server: the snapshot's set_id is then null). */
export const OCCASION_SET = 'occasion';

const sameFront = (a, b) => !!a && !!b && a.kicker === b.kicker && a.headline[0] === b.headline[0] && a.headline[1] === b.headline[1] && a.accent === b.accent && a.closing === b.closing;
export { sameFront };

// Gift Flow V4.4 p.2 - the 10 approved emoji, exact Unicode; fist bump and folded hands have five skin tones (medium by default).
export const SKIN_TONES = ['\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'];
export const DEFAULT_EMOJI = '♡';
export const EMOJI_OPTIONS = [
  { key: 'heart', base: '♡' },
  { key: 'mending', base: '❤️‍\u{1FA79}' },
  { key: 'fist', base: '\u{1F44A}', tones: true },
  { key: 'hundred', base: '\u{1F4AF}' },
  { key: 'grin', base: '\u{1F601}' },
  { key: 'smile', base: '☺️' },
  { key: 'pray', base: '\u{1F64F}', tones: true },
  { key: 'hug', base: '\u{1F917}' },
  { key: 'tree', base: '\u{1F384}' },
  { key: 'snow', base: '❄️' },
];
/** The value stored for an option: toned emoji get the medium tone unless another tone was chosen. */
export const emojiValue = (opt, tone = SKIN_TONES[2]) => (opt.tones ? `${opt.base}${tone}` : opt.base);
export const ALL_EMOJI = EMOJI_OPTIONS.flatMap((o) => (o.tones ? SKIN_TONES.map((s) => `${o.base}${s}`) : [o.base]));

/**
 * Everything the checkout card editor and the saved snapshot need, from the form and the selected occasion row.
 * form: { cardSetId, cardFront, frontEdited, backVariant, cardLabel, cardName, personalMessage, recipientName, forWhom }
 */
export const JOIN_SETS = ['LG-J01', 'LG-J02', 'LG-J03', 'LG-J04', 'LG-J05', 'LG-J06'];
export const SELF_SETS = ['LG-S01', 'LG-S02', 'LG-S03'];

/** "Ik doe mee" ticked: the six giver-joins texts, the occasion's own first (they are all offered, chosen by the sender). */
export function joinAlternatives(occasionKey) {
  const own = (OCCASION_CARD_CANDIDATES[occasionKey] ?? []).filter((c) => c.group === 'giver_joins').map((c) => c.set);
  return [...new Set([...own, ...JOIN_SETS])].map((set) => ({ set, group: 'giver_joins', context: [], auto: true }));
}

export function resolveCardState(form, occasionRow, locale) {
  // 23 Nov 2026 purchase flow: Self Receive with a chosen Gift Reveal (guided / editor) is meant to be shown or shared, so it uses the
  // occasion texts like a gift (the three self texts stay available under "Andere tekst"). Only the older self route keeps S01 automatically.
  const selfReveal = form?.forWhom === 'myself' && (form?.flow === 'guided' || form?.flow === 'editor');
  const route = form?.forWhom === 'myself' && !selfReveal ? 'self' : 'gift';
  const occasionKey = route === 'self' ? null : occasionRow?.key ?? null;
  const joins = route === 'gift' && !!form?.giverJoins;
  const joinList = joins ? joinAlternatives(occasionKey) : [];
  const name = form?.cardName?.trim() || form?.recipientName?.trim() || null;
  const occFront = route === 'gift' ? frontFromOccasion(occasionRow, locale, name) : null;
  const occBack = route === 'gift' ? backFromOccasion(occasionRow, locale) : null;
  // V16 binding rules (17-18 Nov): a library set is suggested automatically where its occasion mapping allows it; otherwise (#24) the
  // occasion's own texts are the front, in the same four parts.
  const autoSet = route === 'self' ? 'LG-S01' : joins ? joinList[0].set : defaultSetFor(occasionKey, { route });
  // A remembered set must still fit the route: a giver-joins text only while "Ik doe mee" is ticked, a self text only on the self route
  // (or on a Self Receive Gift Reveal, where the buyer may pick one). OCCASION_SET = the buyer picked the occasion's own texts again.
  const remembered = form?.cardSetId ?? null;
  const pickedOccasion = remembered === OCCASION_SET && !!occFront;
  const fits = !remembered || remembered === OCCASION_SET || (route === 'self' ? SELF_SETS.includes(remembered) : (CARD_COPY_SETS[remembered]?.group !== 'giver_joins' || joins) && (!SELF_SETS.includes(remembered) || selfReveal));
  const setId = pickedOccasion ? null : (fits && remembered !== OCCASION_SET ? remembered : null) ?? autoSet;
  const baseFront = setId ? frontOf(setId, locale) : occFront;
  const front = form?.cardFront ?? baseFront;
  const suggestion = setId ? backOf(setId, locale, form?.backVariant ?? null) : occBack?.text || null;
  return {
    route,
    occasionKey,
    autoSet,
    setId,
    baseFront,
    front,
    suggestion,
    occasionFront: occFront,
    // the card label printed on the back when the buyer typed none: the occasion's own preview label for the occasion texts
    defaultLabel: setId ? null : occBack?.label || null,
    alternatives: route === 'self'
      ? SELF_SETS.map((set) => ({ set, group: 'self', context: [], auto: true }))
      : [
        ...(joins ? [...joinList, ...candidatesFor(occasionKey, { route })] : candidatesFor(occasionKey, { route })),
        ...(selfReveal ? SELF_SETS.map((set) => ({ set, group: 'self', context: [], auto: true })) : []),
      ],
    giverJoins: joins,
    backOptions: setId ? backOptionsOf(setId, locale) : occBack?.text ? [{ variant: null, text: occBack.text }] : [],
  };
}

/** The card snapshot sent with the checkout (and frozen on the Gift at issue). */
export function cardSnapshot(form, occasionRow, locale) {
  const st = resolveCardState(form, occasionRow, locale);
  // #24: the front is always frozen as the buyer saw it (title, main message, supporting text), also for the occasion's own texts.
  return {
    set_id: st.setId,
    locale: locale === 'en' ? 'en' : 'nl',
    front: !st.front ? null : { kicker: st.front.kicker ?? '', headline: [st.front.headline?.[0] ?? '', st.front.headline?.[1] ?? ''], accent: '', closing: supportingOf(st.front) },
    back_suggestion: st.suggestion,
    back_variant: form?.backVariant ?? null,
    card_label: form?.cardLabel?.trim() || st.defaultLabel || null,
    front_edited: !!form?.frontEdited,
    giver_joins: st.giverJoins,
  };
}
