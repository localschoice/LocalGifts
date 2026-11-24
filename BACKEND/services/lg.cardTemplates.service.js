/**
 * services/lg.cardTemplates.service.js
 *
 * LocalGifts 1.0, section 6 + A1: the Gift Card templates (migrations 193, 207, 208). The templates, their NL/EN titles / subtitles / suggested
 * messages, the Moment -> template and occasion -> template associations are all Admin-managed data; nothing here hard-codes card copy.
 *
 * What a purchase stores is a FROZEN copy (template id, final title, subtitle, content version; the message is already stored on the
 * order), so editing a template later never changes a card that was already bought. Theme and art are read from that content version's
 * snapshot, never from the live template: see getFrozenCardLook.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { logGiveAdminAuditEvent } from './adminGive.audit.service.js';
import { PLATFORM_AUDIT_ACTION, PLATFORM_ENTITY_TYPE } from '../constants/platformAuditEvents.js';

export const CARD_TITLE_MAX = 60;
export const CARD_SUBTITLE_MAX = 60;
export const CARD_SENDER_MAX = 50;
/** The message page's capacity, counted as cardMessageLines does. Keep in step with local-gifts lib/giftCards.js. */
export const CARD_MESSAGE_MAX_LINES = 16;
export const cardMessageLines = (message) => String(message ?? '').split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 40)), 0);
/** The template suggested for a direct purchase with no Moment / occasion. */
export const DEFAULT_CARD_CODE = 'CARD09';

const must = (res, what) => { if (res.error) throw new Error(`${what}: ${res.error.message}`); return res.data ?? []; };
const byOrder = (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0) || String(a.code).localeCompare(String(b.code));

/**
 * Buyer text as stored: CRLF to LF, control characters out, at most one empty line in a row, trimmed. A single-line field also loses its line
 * breaks. Characters like < stay as typed: every screen renders this as text, so it is escaped on output, and the recipient sees what was written.
 */
export function normalizeCardText(value, { multiline = false } = {}) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '');
  return (multiline ? text.replace(/\n{3,}/g, '\n\n') : text.replace(/\n+/g, ' ')).trim();
}

const toPublic = (t, momentKeys, occasions) => ({
  id: t.id, code: t.code, theme: t.theme, content_version: t.content_version, active: t.active,
  art_version: t.art_version ?? null, subtitle_allowed: t.subtitle_allowed !== false,
  label_nl: t.label_nl, label_en: t.label_en,
  title_nl: t.title_nl, title_en: t.title_en,
  subtitle_nl: t.subtitle_nl ?? null, subtitle_en: t.subtitle_en ?? null,
  message_nl: t.message_nl, message_en: t.message_en,
  moment_keys: momentKeys,
  occasions: occasions.map((o) => ({
    occasion_key: o.occasion_key,
    title_nl: o.title_nl ?? null, title_en: o.title_en ?? null,
    subtitle_nl: o.subtitle_nl ?? null, subtitle_en: o.subtitle_en ?? null,
    message_nl: o.message_nl ?? null, message_en: o.message_en ?? null,
  })),
});

/** The templates a buyer can choose from (active only), each with the Moments and occasions that suggest it. */
export async function listCardTemplates({ includeInactive = false } = {}) {
  const [templates, moments, links, occasions] = await Promise.all([
    supabaseAdmin.from('gift_card_templates').select('*'),
    supabaseAdmin.from('give3_moments').select('id, key'),
    supabaseAdmin.from('gift_card_template_moments').select('moment_id, template_id'),
    supabaseAdmin.from('gift_card_template_occasions').select('*').order('occasion_key'),
  ]);
  const momentKeyById = new Map(must(moments, 'give3_moments').map((m) => [m.id, m.key]));
  const momentLinks = must(links, 'gift_card_template_moments');
  const occasionRows = must(occasions, 'gift_card_template_occasions');
  return must(templates, 'gift_card_templates')
    .filter((t) => includeInactive || t.active)
    .sort(byOrder)
    .map((t) => toPublic(
      t,
      momentLinks.filter((l) => l.template_id === t.id).map((l) => momentKeyById.get(l.moment_id)).filter(Boolean),
      occasionRows.filter((o) => o.template_id === t.id),
    ));
}

/**
 * The nine greeting-card moments with their ordered top three (card codes). Only active moments and active cards; the buyer can always pick
 * any of the other cards too. Empty until migration 207 is applied.
 */
export async function listCardMoments({ includeInactive = false } = {}) {
  const [moments, ranks, templates] = await Promise.all([
    supabaseAdmin.from('gift_card_moments').select('id, key, label_nl, label_en, display_order, active').order('display_order'),
    supabaseAdmin.from('gift_card_moment_cards').select('moment_id, rank, template_id').order('rank'),
    supabaseAdmin.from('gift_card_templates').select('id, code, active'),
  ]);
  if (/does not exist|schema cache/i.test(moments.error?.message ?? '')) return [];
  const codeById = new Map(must(templates, 'gift_card_templates').filter((t) => includeInactive || t.active).map((t) => [t.id, t.code]));
  const rankRows = must(ranks, 'gift_card_moment_cards');
  return must(moments, 'gift_card_moments')
    .filter((m) => includeInactive || m.active)
    .map((m) => ({
      id: m.id, key: m.key, label_nl: m.label_nl, label_en: m.label_en, active: m.active,
      card_codes: rankRows.filter((r) => r.moment_id === m.id).map((r) => codeById.get(r.template_id)).filter(Boolean),
    }));
}

/**
 * The look of a card as it was bought: theme + art from the snapshot of the Gift's own content version. Reading the live template here would
 * show a sold CARD01 "Birthday" as the new Noir card. A missing snapshot gives no art (the neutral drawn card) rather than a card never bought.
 */
export async function getFrozenCardLook({ templateId, contentVersion }) {
  const { data, error } = await supabaseAdmin
    .from('gift_card_template_versions').select('snapshot')
    .eq('template_id', templateId).eq('content_version', contentVersion ?? 1).maybeSingle();
  if (error) throw new Error(`gift_card_template_versions: ${error.message}`);
  return { theme: data?.snapshot?.theme ?? 'neutral', art_version: data?.snapshot?.art_version ?? null };
}

/**
 * Validates the buyer's card choice and returns the content to FREEZE on the order: { card_template_id, card_title, card_subtitle,
 * card_content_version }. `title` is the buyer's (possibly edited) front-cover title; empty falls back to the template's own title in the
 * order's language. `subtitle`: a string is the buyer's own (empty = no subtitle), undefined = the template's; a card that does not allow a
 * subtitle never gets one. Returns null when the template does not exist or is inactive.
 */
export async function resolveCardSnapshot({ templateId, title, subtitle, locale = 'nl' }) {
  const { data: t, error } = await supabaseAdmin.from('gift_card_templates').select('*').eq('id', templateId).maybeSingle();
  if (error) throw new Error(`gift_card_templates: ${error.message}`);
  if (!t || !t.active) return null;
  const l = locale === 'en' ? 'en' : 'nl';
  const cleanTitle = normalizeCardText(title).slice(0, CARD_TITLE_MAX);
  const cleanSubtitle = typeof subtitle === 'string' ? normalizeCardText(subtitle).slice(0, CARD_SUBTITLE_MAX) || null : t[`subtitle_${l}`] ?? null;
  return {
    card_template_id: t.id,
    card_title: cleanTitle || t[`title_${l}`],
    card_subtitle: t.subtitle_allowed === false ? null : cleanSubtitle,
    card_content_version: t.content_version,
  };
}

// ─── Admin (LG Admin > Gift Cards) ──────────────────────────────────────────

/** The visual themes the app can draw (frontend components/giftcard/giftCardThemes.js). */
export const CARD_THEMES = ['birthday', 'holidays', 'celebrate', 'love', 'thank_you', 'support', 'new_beginning', 'graphite', 'ivory_gold', 'festive', 'playful', 'just_because', 'neutral',
  'a1_noir', 'a1_ivory_bloom', 'a1_confetti', 'a1_surprise', 'a1_blush', 'a1_golden_hour', 'a1_lucky', 'a1_afterglow', 'a1_botanic', 'a1_emerald', 'a1_art_deco', 'a1_moonlight', 'a1_momentum', 'a1_midnight_bloom', 'a1_blue_spark'];
export const CARD_MESSAGE_MAX_ADMIN = 500;
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const VERSION_HISTORY_LIMIT = 20;

/** Everything the admin screen needs: all templates (active or not) with their Moments, occasions and content history, plus the pickers. */
export async function adminListCardTemplates() {
  const templates = await listCardTemplates({ includeInactive: true });
  const [versions, moments, occasionItems, cardMoments] = await Promise.all([
    supabaseAdmin.from('gift_card_template_versions').select('template_id, content_version, snapshot, created_at, created_by').order('content_version', { ascending: false }),
    supabaseAdmin.from('give3_moments').select('key, code, label_en, label_nl, display_order').eq('active', true).order('display_order'),
    supabaseAdmin.from('give_taxonomy_items').select('label_en').eq('group', 'occasion').eq('active', true),
    listCardMoments({ includeInactive: true }),
  ]);
  const versionRows = must(versions, 'gift_card_template_versions');
  const give3Occasions = must(await supabaseAdmin.from('give3_options').select('key').eq('kind', 'occasion').eq('active', true), 'give3_options');
  return {
    templates: templates.map((t) => ({
      ...t,
      versions: versionRows.filter((v) => v.template_id === t.id).slice(0, VERSION_HISTORY_LIMIT).map((v) => ({ content_version: v.content_version, created_at: v.created_at, snapshot: v.snapshot })),
    })),
    moments: must(moments, 'give3_moments'),
    card_moments: cardMoments,
    occasion_keys: [...new Set([...must(occasionItems, 'give_taxonomy_items').map((o) => o.label_en), ...give3Occasions.map((o) => o.key)])].sort(),
    themes: CARD_THEMES,
  };
}

async function loadRaw(id) {
  const { data, error } = await supabaseAdmin.from('gift_card_templates').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw fail(404, 'not_found', 'Card template not found');
  return data;
}

const TEXT_LIMITS = { label_nl: 60, label_en: 60, title_nl: CARD_TITLE_MAX, title_en: CARD_TITLE_MAX, subtitle_nl: CARD_SUBTITLE_MAX, subtitle_en: CARD_SUBTITLE_MAX, message_nl: CARD_MESSAGE_MAX_ADMIN, message_en: CARD_MESSAGE_MAX_ADMIN };
const REQUIRED = ['label_nl', 'label_en', 'title_nl', 'title_en', 'message_nl', 'message_en'];

function cleanText(body, { requireAll = false } = {}) {
  const out = {};
  for (const [field, max] of Object.entries(TEXT_LIMITS)) {
    if (body[field] === undefined) continue;
    const v = body[field] === null ? '' : String(body[field]).trim();
    if (v.length > max) throw fail(400, 'too_long', `${field} can be at most ${max} characters`);
    if (REQUIRED.includes(field) && !v) throw fail(400, 'required', `${field} is required`);
    out[field] = v || null;
  }
  if (requireAll) for (const f of REQUIRED) if (!out[f]) throw fail(400, 'required', `${f} is required`);
  return out;
}

/** Edits a template's content / theme / order / active flag. Content changes are versioned by the database trigger (content_version + history). */
export async function adminUpdateCardTemplate(id, body, adminId) {
  const before = await loadRaw(id);
  const patch = cleanText(body);
  if (body.theme !== undefined) {
    if (!CARD_THEMES.includes(body.theme)) throw fail(400, 'invalid_theme', `theme must be one of: ${CARD_THEMES.join(', ')}`);
    patch.theme = body.theme;
  }
  if (body.display_order !== undefined) {
    if (!Number.isInteger(body.display_order)) throw fail(400, 'invalid_order', 'display_order must be a whole number');
    patch.display_order = body.display_order;
  }
  if (body.subtitle_allowed !== undefined) {
    if (typeof body.subtitle_allowed !== 'boolean') throw fail(400, 'invalid_subtitle_allowed', 'subtitle_allowed must be true or false');
    patch.subtitle_allowed = body.subtitle_allowed;
  }
  if (body.active !== undefined) {
    if (typeof body.active !== 'boolean') throw fail(400, 'invalid_active', 'active must be true or false');
    if (body.active === false && before.code === DEFAULT_CARD_CODE) throw fail(400, 'default_required', `${DEFAULT_CARD_CODE} is the default card for a direct purchase and cannot be deactivated`);
    patch.active = body.active;
  }
  if (!Object.keys(patch).length) return { template: (await listCardTemplates({ includeInactive: true })).find((t) => t.id === id) };
  const { data, error } = await supabaseAdmin.from('gift_card_templates').update({ ...patch, updated_by: adminId }).eq('id', id).select('*').single();
  if (error) throw new Error(error.message);
  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.CARD_TEMPLATE, entityId: id, action: PLATFORM_AUDIT_ACTION.CARD_TEMPLATE_UPDATED, actorId: adminId,
    metadata: { code: before.code, before: Object.fromEntries(Object.keys(patch).map((k) => [k, before[k]])), after: patch, content_version: data.content_version },
  });
  return { template: (await listCardTemplates({ includeInactive: true })).find((t) => t.id === id), content_version: data.content_version };
}

/** Sets which Give Moments suggest this template (a Moment suggests exactly one template, so a Moment listed here moves over from another). */
export async function adminSetTemplateMoments(id, momentKeys, adminId) {
  const tpl = await loadRaw(id);
  if (!Array.isArray(momentKeys)) throw fail(400, 'invalid_moments', 'moment_keys must be a list');
  const keys = [...new Set(momentKeys.map(String))];
  const moments = must(await supabaseAdmin.from('give3_moments').select('id, key'), 'give3_moments');
  const unknown = keys.find((k) => !moments.some((m) => m.key === k));
  if (unknown) throw fail(400, 'unknown_moment', `Moment "${unknown}" does not exist`);
  const ids = keys.map((k) => moments.find((m) => m.key === k).id);
  const { error: delErr } = await supabaseAdmin.from('gift_card_template_moments').delete().eq('template_id', id);
  if (delErr) throw new Error(delErr.message);
  if (ids.length) {
    const { error } = await supabaseAdmin.from('gift_card_template_moments').upsert(ids.map((moment_id) => ({ moment_id, template_id: id, created_by: adminId })), { onConflict: 'moment_id' });
    if (error) throw new Error(error.message);
  }
  await logGiveAdminAuditEvent({ entityType: PLATFORM_ENTITY_TYPE.CARD_TEMPLATE, entityId: id, action: PLATFORM_AUDIT_ACTION.CARD_TEMPLATE_MOMENTS_UPDATED, actorId: adminId, metadata: { code: tpl.code, moment_keys: keys } });
  return { template: (await listCardTemplates({ includeInactive: true })).find((t) => t.id === id) };
}

/** Replaces a greeting-card moment's ordered top three (exactly three different cards). Every other card stays available to the buyer. */
export async function adminSetCardMomentTop3(momentId, cardCodes, adminId) {
  if (!Array.isArray(cardCodes) || cardCodes.length !== 3 || new Set(cardCodes).size !== 3) throw fail(400, 'invalid_top3', 'card_codes must be three different cards, in order');
  const moment = must(await supabaseAdmin.from('gift_card_moments').select('id, key').eq('id', momentId), 'gift_card_moments')[0];
  if (!moment) throw fail(404, 'not_found', 'Moment not found');
  const templates = must(await supabaseAdmin.from('gift_card_templates').select('id, code, active').in('code', cardCodes), 'gift_card_templates');
  const ids = cardCodes.map((code) => templates.find((t) => t.code === code && t.active)?.id);
  if (ids.some((id) => !id)) throw fail(400, 'unknown_card', 'Every card in the top three must exist and be active');
  const { error: delErr } = await supabaseAdmin.from('gift_card_moment_cards').delete().eq('moment_id', momentId);
  if (delErr) throw new Error(delErr.message);
  const { error } = await supabaseAdmin.from('gift_card_moment_cards').insert(ids.map((template_id, i) => ({ moment_id: momentId, rank: i + 1, template_id })));
  if (error) throw new Error(error.message);
  await logGiveAdminAuditEvent({ entityType: PLATFORM_ENTITY_TYPE.CARD_TEMPLATE, entityId: momentId, action: PLATFORM_AUDIT_ACTION.CARD_MOMENT_TOP3_UPDATED, actorId: adminId, metadata: { moment_key: moment.key, card_codes: cardCodes } });
  return { card_moments: await listCardMoments({ includeInactive: true }) };
}

/** Links an occasion to this template (an occasion belongs to one template), with an optional own title / subtitle / message. */
export async function adminUpsertTemplateOccasion(id, body, adminId) {
  const tpl = await loadRaw(id);
  const occasionKey = typeof body.occasion_key === 'string' ? body.occasion_key.trim() : '';
  if (!occasionKey || occasionKey.length > 80) throw fail(400, 'invalid_occasion', 'occasion_key is required (max 80 characters)');
  const text = {};
  for (const f of ['title_nl', 'title_en', 'subtitle_nl', 'subtitle_en', 'message_nl', 'message_en']) {
    const max = TEXT_LIMITS[f];
    const v = body[f] === undefined || body[f] === null ? '' : String(body[f]).trim();
    if (v.length > max) throw fail(400, 'too_long', `${f} can be at most ${max} characters`);
    text[f] = v || null; // empty = inherit the template's own wording
  }
  const { error } = await supabaseAdmin.from('gift_card_template_occasions').upsert({ template_id: id, occasion_key: occasionKey, ...text, updated_by: adminId, created_by: adminId }, { onConflict: 'occasion_key' });
  if (error) throw new Error(error.message);
  await logGiveAdminAuditEvent({ entityType: PLATFORM_ENTITY_TYPE.CARD_TEMPLATE, entityId: id, action: PLATFORM_AUDIT_ACTION.CARD_TEMPLATE_OCCASION_UPDATED, actorId: adminId, metadata: { code: tpl.code, occasion_key: occasionKey, ...text } });
  return { template: (await listCardTemplates({ includeInactive: true })).find((t) => t.id === id) };
}

export async function adminRemoveTemplateOccasion(id, occasionKey, adminId) {
  const tpl = await loadRaw(id);
  const { error } = await supabaseAdmin.from('gift_card_template_occasions').delete().eq('template_id', id).eq('occasion_key', occasionKey);
  if (error) throw new Error(error.message);
  await logGiveAdminAuditEvent({ entityType: PLATFORM_ENTITY_TYPE.CARD_TEMPLATE, entityId: id, action: PLATFORM_AUDIT_ACTION.CARD_TEMPLATE_OCCASION_REMOVED, actorId: adminId, metadata: { code: tpl.code, occasion_key: occasionKey } });
  return { template: (await listCardTemplates({ includeInactive: true })).find((t) => t.id === id) };
}
