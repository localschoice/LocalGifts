/**
 * Gift Flow V4.4 + V16 copy library (migration 228): the personal-card choices made in checkout — card on/off, the resolved front/back
 * texts, the emoji and the name on the card — validated here, saved on the intent, copied to the issued Gift and handed to the Reveal.
 *
 * Writes go in their own UPDATE and reads in their own SELECT, so an unapplied migration 228 never breaks a checkout or a Reveal (the
 * card simply behaves as before: on, existing occasion copy, default heart, recipient name).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';

// Gift Flow V4.4 p.2: the ten approved emoji (exact Unicode), with the five skin tones for the fist bump and folded hands.
const SKIN_TONES = ['\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'];
export const CARD_EMOJI = Object.freeze([
  '♡', // outlined heart (default)
  '❤️‍\u{1FA79}', // mending heart
  ...SKIN_TONES.map((s) => `\u{1F44A}${s}`), // fist bump
  '\u{1F4AF}', // hundred
  '\u{1F601}', // grinning face
  '☺️', // smiling face
  ...SKIN_TONES.map((s) => `\u{1F64F}${s}`), // folded hands
  '\u{1F917}', // hugging face
  '\u{1F384}', // Christmas tree
  '❄️', // snowflake
]);

const LIMITS = { kicker: 40, line: 60, accent: 50, closing: 140, back: 500, label: 40, name: 40 }; // #24: closing = the front's supporting text
const SET_ID = /^LG-[FJS]\d{2}$/;
const clean = (v, max) => {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  return s ? s.slice(0, max) : null;
};
const missingColumn = (error) => !!error && (error.code === '42703' || error.code === 'PGRST204' || /card_enabled|card_copy|card_emoji|card_display_name/.test(error.message ?? ''));

/**
 * Cleans the card part of a checkout body. Only keys present in the body are returned (omitted = keep what is saved).
 * @returns {{ fields?: object, error?: string }}
 */
export function sanitizeCardBody(body) {
  const fields = {};
  if (body.card_enabled !== undefined) {
    if (typeof body.card_enabled !== 'boolean') return { error: 'card_enabled must be true or false' };
    fields.card_enabled = body.card_enabled;
  }
  if (body.card_emoji !== undefined) {
    if (body.card_emoji !== null && !CARD_EMOJI.includes(body.card_emoji)) return { error: 'card_emoji is not one of the approved emoji' };
    fields.card_emoji = body.card_emoji === '♡' ? null : body.card_emoji; // the default heart is stored as "no choice"
  }
  if (body.card_display_name !== undefined) {
    if (body.card_display_name !== null && typeof body.card_display_name !== 'string') return { error: 'card_display_name must be text' };
    fields.card_display_name = clean(body.card_display_name, LIMITS.name);
  }
  if (body.card_copy !== undefined) {
    const c = body.card_copy;
    if (c === null) fields.card_copy = null;
    else if (typeof c !== 'object' || Array.isArray(c)) return { error: 'card_copy must be an object' };
    else {
      if (c.set_id != null && !SET_ID.test(String(c.set_id))) return { error: 'card_copy.set_id is not a copy-library id' };
      let front = null;
      if (c.front != null) {
        const f = c.front;
        if (typeof f !== 'object' || !Array.isArray(f.headline) || f.headline.length !== 2) return { error: 'card_copy.front needs two headline lines' };
        front = {
          kicker: clean(f.kicker, LIMITS.kicker),
          headline: [clean(f.headline[0], LIMITS.line) ?? '', clean(f.headline[1], LIMITS.line) ?? ''],
          accent: clean(f.accent, LIMITS.accent),
          closing: clean(f.closing, LIMITS.closing),
        };
        // a two-line headline is never joined with a slash (V16 rule), so a stray separator is dropped rather than shown
        front.headline = front.headline.map((l) => l.replace(/^\s*\/\s*|\s*\/\s*$/g, ''));
      }
      fields.card_copy = {
        set_id: c.set_id ?? null,
        locale: c.locale === 'en' ? 'en' : 'nl',
        front,
        back_suggestion: clean(c.back_suggestion, LIMITS.back),
        back_variant: typeof c.back_variant === 'string' && /^[a-zA-Z]{1,40}$/.test(c.back_variant) ? c.back_variant : null,
        card_label: clean(c.card_label, LIMITS.label),
        front_edited: c.front_edited === true,
        // Answer 6 (19 Nov 2026): the sender explicitly chose "Ik doe mee"; the giver-joins texts (J01-J06) are only offered then.
        giver_joins: c.giver_joins === true,
      };
    }
  }
  return { fields };
}

/** Saves the cleaned card fields on an intent (own UPDATE; tolerates migration 228 not being applied). */
export async function saveIntentCard(intentId, fields) {
  if (!fields || !Object.keys(fields).length) return;
  const { error } = await supabaseAdmin.from('lg_checkout_intents').update(fields).eq('id', intentId);
  if (error && !missingColumn(error)) throw error;
}

export async function getIntentCard(intentId) {
  const { data, error } = await supabaseAdmin
    .from('lg_checkout_intents')
    .select('card_enabled, card_copy, card_emoji, card_display_name')
    .eq('id', intentId)
    .maybeSingle();
  if (missingColumn(error)) return null;
  if (error) throw error;
  if (!data) return null;
  return { card_enabled: data.card_enabled !== false, card_copy: data.card_copy ?? null, card_emoji: data.card_emoji ?? null, card_display_name: data.card_display_name ?? null };
}

/** At issue: the intent's card choices are copied onto the Gift once (idempotent; never fatal for the purchase). */
export async function copyCardToInstance(instanceId, intentId) {
  const card = await getIntentCard(intentId);
  if (!card) return null;
  const { error } = await supabaseAdmin.from('gift_instances').update(card).eq('id', instanceId);
  if (error && !missingColumn(error)) throw error;
  return card;
}

/** For the Reveal (teaser + full): the frozen card choices, or the defaults (card on, nothing chosen) for an older Gift. */
export async function cardForInstance(instanceId) {
  const fallback = { card_enabled: true, card_copy: null, card_emoji: null, card_display_name: null };
  if (!instanceId) return fallback;
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select('card_enabled, card_copy, card_emoji, card_display_name')
    .eq('id', instanceId)
    .maybeSingle();
  if (missingColumn(error) || !data) return fallback;
  if (error) throw error;
  return { card_enabled: data.card_enabled !== false, card_copy: data.card_copy ?? null, card_emoji: data.card_emoji ?? null, card_display_name: data.card_display_name ?? null };
}
