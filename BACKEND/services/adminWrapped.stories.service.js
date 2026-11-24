/**
 * services/adminWrapped.stories.service.js
 *
 * Story Admin (#52 Master V2 section 6, client answers 19 Oct 2026): create, edit, bulk-import, map, approve, activate/deactivate and
 * version the Wrapped stories WITHOUT developer changes.
 *
 *  - One story = one permanent story number (never renumbered, shown as #002) + a vibe + one or more Wishes. Each language (NL / EN) has its
 *    OWN content, status (draft -> approved -> active), version and history. No automatic language fallback anywhere.
 *  - Editing the text of an approved/active language moves it back to DRAFT (it must be approved again, so English copy is always reviewed
 *    before it goes live) and bumps its version. A story that is no longer active is never served; Gifts already bought keep the exact text
 *    they were sold with (the paid snapshot is a frozen copy).
 *  - Every change is written to the insert-only version history and to the platform audit table (give_admin_audit_events).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import {
  STORY_TEXT_FIELDS, STORY_REQUIRED_FIELDS, STORY_TEXT_MAX, STORY_STATUS, STORY_LOCALES, TEST_STORY_NUMBER_START,
} from '../constants/wrapped.js';
import { PLATFORM_AUDIT_ACTION, PLATFORM_ENTITY_TYPE } from '../constants/platformAuditEvents.js';
import { logGiveAdminAuditEvent } from './adminGive.audit.service.js';

const fail = (code, message, status = 400) => ({ error: { code, message, status } });
const clean = (v) => (typeof v === 'string' ? v.trim() : '');
const isComplete = (c) => STORY_REQUIRED_FIELDS.every((f) => clean(c?.[f]));
export const formatStoryNumber = (n) => `#${String(n).padStart(3, '0')}`;

const CONTENT_COLUMNS = 'id, story_id, locale, hook, story, twist, reveal_lead, together_text, status, content_version, approved_by, approved_at, activated_at, updated_by, created_at, updated_at';

async function loadVibes() {
  const { data, error } = await supabaseAdmin.from('wrapped_vibes').select('key, label_nl, label_en, is_public, sort_order').order('sort_order');
  if (error) throw error;
  return data ?? [];
}

async function loadWishes() {
  const { data, error } = await supabaseAdmin.from('give_taxonomy_items').select('id, system_key, label_nl, label_en, goal_id, active').eq('group', 'goal_wish');
  if (error) throw error;
  return data ?? [];
}

export async function listVibes() {
  return loadVibes();
}

function summarise(template, contents, wishesById, vibesByKey) {
  const byLocale = Object.fromEntries(STORY_LOCALES.map((l) => [l, null]));
  for (const c of contents ?? []) {
    byLocale[c.locale] = { status: c.status, content_version: c.content_version, complete: isComplete(c), updated_at: c.updated_at, has_together_text: !!clean(c.together_text) };
  }
  return {
    id: template.id,
    story_number: template.story_number,
    story_label: formatStoryNumber(template.story_number),
    internal_title: template.internal_title,
    vibe_key: template.vibe_key,
    vibe: vibesByKey.get(template.vibe_key) ?? null,
    is_test: template.is_test,
    wishes: (template.wishes ?? []).map((w) => wishesById.get(w.wish_id)).filter(Boolean).map((w) => ({ id: w.id, system_key: w.system_key, label_nl: w.label_nl, label_en: w.label_en })),
    locales: byLocale,
    created_at: template.created_at,
    updated_at: template.updated_at,
  };
}

/** All stories with their per-language status. Filters: wish (system key), vibe (key), status (any language), locale, test (true/false). */
export async function listStories({ wish, vibe, status, locale, test, q } = {}) {
  const [{ data: templates, error }, { data: contents, error: cErr }, wishes, vibes] = await Promise.all([
    supabaseAdmin.from('wrapped_story_templates').select('id, story_number, internal_title, vibe_key, is_test, created_at, updated_at, wishes:wrapped_story_wishes(wish_id)').order('story_number'),
    supabaseAdmin.from('wrapped_story_contents').select(CONTENT_COLUMNS),
    loadWishes(),
    loadVibes(),
  ]);
  if (error) throw error;
  if (cErr) throw cErr;
  const wishesById = new Map(wishes.map((w) => [w.id, w]));
  const vibesByKey = new Map(vibes.map((v) => [v.key, v]));
  const contentsByStory = new Map();
  for (const c of contents ?? []) (contentsByStory.get(c.story_id) ?? contentsByStory.set(c.story_id, []).get(c.story_id)).push(c);
  let rows = (templates ?? []).map((t) => summarise(t, contentsByStory.get(t.id), wishesById, vibesByKey));
  if (wish) rows = rows.filter((r) => r.wishes.some((w) => w.system_key === wish));
  if (vibe) rows = rows.filter((r) => r.vibe_key === vibe);
  if (test === 'true' || test === true) rows = rows.filter((r) => r.is_test);
  if (test === 'false' || test === false) rows = rows.filter((r) => !r.is_test);
  if (status) rows = rows.filter((r) => (locale ? [r.locales[locale]] : Object.values(r.locales)).some((l) => l?.status === status));
  if (q) { const n = q.toLowerCase(); rows = rows.filter((r) => r.internal_title.toLowerCase().includes(n) || r.story_label.includes(n) || String(r.story_number) === n.replace('#', '').replace(/^0+/, '')); }
  return rows;
}

export async function getStory(id) {
  const [{ data: template, error }, { data: contents, error: cErr }, { data: versions, error: vErr }, wishes, vibes] = await Promise.all([
    supabaseAdmin.from('wrapped_story_templates').select('id, story_number, internal_title, vibe_key, is_test, created_at, updated_at, wishes:wrapped_story_wishes(wish_id)').eq('id', id).maybeSingle(),
    supabaseAdmin.from('wrapped_story_contents').select(CONTENT_COLUMNS).eq('story_id', id),
    supabaseAdmin.from('wrapped_story_content_versions').select('id, locale, content_version, hook, story, twist, reveal_lead, together_text, status, event, changed_by, note, created_at').eq('story_id', id).order('created_at', { ascending: false }).limit(100),
    loadWishes(),
    loadVibes(),
  ]);
  if (error) throw error;
  if (cErr) throw cErr;
  if (vErr) throw vErr;
  if (!template) return null;
  const wishesById = new Map(wishes.map((w) => [w.id, w]));
  const vibesByKey = new Map(vibes.map((v) => [v.key, v]));
  const summary = summarise(template, contents, wishesById, vibesByKey);
  return {
    ...summary,
    contents: Object.fromEntries(STORY_LOCALES.map((l) => [l, (contents ?? []).find((c) => c.locale === l) ?? null])),
    versions: versions ?? [],
  };
}

async function writeVersion(story_id, content, event, changedBy, note) {
  const { error } = await supabaseAdmin.from('wrapped_story_content_versions').insert({
    story_id, locale: content.locale, content_version: content.content_version, hook: content.hook, story: content.story, twist: content.twist,
    reveal_lead: content.reveal_lead, together_text: content.together_text, status: content.status, event, changed_by: changedBy ?? null, note: note ?? null,
  });
  if (error) throw error;
}

async function nextStoryNumber(isTest) {
  const query = supabaseAdmin.from('wrapped_story_templates').select('story_number').eq('is_test', !!isTest);
  const { data, error } = await (isTest ? query.gte('story_number', TEST_STORY_NUMBER_START) : query.lt('story_number', TEST_STORY_NUMBER_START)).order('story_number', { ascending: false }).limit(1);
  if (error) throw error;
  const max = data?.[0]?.story_number;
  return isTest ? (max ?? TEST_STORY_NUMBER_START - 1) + 1 : (max ?? 0) + 1;
}

async function validateMapping({ vibeKey, wishIds }) {
  const [vibes, wishes] = await Promise.all([loadVibes(), loadWishes()]);
  const vibe = vibes.find((v) => v.key === vibeKey && v.is_public);
  if (!vibe) return fail('unknown_vibe', 'Choose one of the nine public vibes.');
  if (!Array.isArray(wishIds) || !wishIds.length) return fail('wish_required', 'Map the story to at least one Wish.');
  const valid = new Set(wishes.map((w) => w.id));
  if (wishIds.some((id) => !valid.has(id))) return fail('unknown_wish', 'One of the Wishes does not exist.');
  return { vibe, wishes };
}

async function setWishes(storyId, wishIds) {
  const { data: current, error } = await supabaseAdmin.from('wrapped_story_wishes').select('wish_id').eq('story_id', storyId);
  if (error) throw error;
  const have = new Set((current ?? []).map((r) => r.wish_id));
  const want = new Set(wishIds);
  const toAdd = [...want].filter((id) => !have.has(id));
  const toRemove = [...have].filter((id) => !want.has(id));
  if (toAdd.length) { const { error: e } = await supabaseAdmin.from('wrapped_story_wishes').insert(toAdd.map((wish_id) => ({ story_id: storyId, wish_id }))); if (e) throw e; }
  if (toRemove.length) { const { error: e } = await supabaseAdmin.from('wrapped_story_wishes').delete().eq('story_id', storyId).in('wish_id', toRemove); if (e) throw e; }
  return { added: toAdd.length, removed: toRemove.length };
}

/** Creates a story (e.g. another variant for the same Wish + vibe): permanent number, empty NL + EN drafts. */
export async function createStory({ storyNumber, internalTitle, vibeKey, wishIds, isTest = false }, adminId) {
  const mapped = await validateMapping({ vibeKey, wishIds });
  if (mapped.error) return mapped;
  let number = storyNumber != null ? Number(storyNumber) : await nextStoryNumber(isTest);
  if (!Number.isInteger(number) || number < 1) return fail('bad_story_number', 'The story number must be a positive whole number.');
  if (isTest !== (number >= TEST_STORY_NUMBER_START)) return fail('bad_story_number', `Test stories use numbers from ${TEST_STORY_NUMBER_START}; official stories use lower numbers.`);
  const { data: existing } = await supabaseAdmin.from('wrapped_story_templates').select('id').eq('story_number', number).maybeSingle();
  if (existing) return fail('story_number_taken', `Story ${formatStoryNumber(number)} already exists. Story numbers are permanent and never reused.`, 409);

  const wishLabel = mapped.wishes.find((w) => w.id === wishIds[0])?.label_nl ?? 'Story';
  const title = clean(internalTitle) || `${wishLabel} – ${mapped.vibe.label_nl} – ${formatStoryNumber(number)}`;
  const { data: template, error } = await supabaseAdmin.from('wrapped_story_templates')
    .insert({ story_number: number, internal_title: title, vibe_key: vibeKey, is_test: !!isTest, created_by: adminId ?? null }).select('id').single();
  if (error) throw error;
  await setWishes(template.id, wishIds);
  const { data: rows, error: cErr } = await supabaseAdmin.from('wrapped_story_contents')
    .insert(STORY_LOCALES.map((locale) => ({ story_id: template.id, locale, status: STORY_STATUS.DRAFT, updated_by: adminId ?? null }))).select(CONTENT_COLUMNS);
  if (cErr) throw cErr;
  for (const c of rows) await writeVersion(template.id, c, 'created', adminId);
  await logGiveAdminAuditEvent({ entityType: PLATFORM_ENTITY_TYPE.WRAPPED_STORY, entityId: template.id, action: PLATFORM_AUDIT_ACTION.WRAPPED_STORY_CREATED, actorId: adminId, metadata: { story_number: number, vibe_key: vibeKey, wish_ids: wishIds, is_test: !!isTest } });
  return { story: await getStory(template.id) };
}

/** Title, vibe and Wish mapping (never the permanent number). */
export async function updateStory(id, { internalTitle, vibeKey, wishIds }, adminId) {
  const current = await getStory(id);
  if (!current) return fail('not_found', 'Story not found.', 404);
  const nextVibe = vibeKey ?? current.vibe_key;
  const nextWishes = wishIds ?? current.wishes.map((w) => w.id);
  const mapped = await validateMapping({ vibeKey: nextVibe, wishIds: nextWishes });
  if (mapped.error) return mapped;
  const patch = { updated_at: new Date().toISOString() };
  if (internalTitle !== undefined) { if (!clean(internalTitle)) return fail('title_required', 'The admin title cannot be empty.'); patch.internal_title = clean(internalTitle); }
  if (vibeKey !== undefined) patch.vibe_key = vibeKey;
  const { error } = await supabaseAdmin.from('wrapped_story_templates').update(patch).eq('id', id);
  if (error) throw error;
  const wishDiff = wishIds !== undefined ? await setWishes(id, nextWishes) : null;
  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.WRAPPED_STORY, entityId: id, action: PLATFORM_AUDIT_ACTION.WRAPPED_STORY_UPDATED, actorId: adminId,
    metadata: { before: { internal_title: current.internal_title, vibe_key: current.vibe_key, wish_ids: current.wishes.map((w) => w.id) }, after: { internal_title: patch.internal_title ?? current.internal_title, vibe_key: nextVibe, wish_ids: nextWishes }, wish_diff: wishDiff },
  });
  return { story: await getStory(id) };
}

function validateTexts(input) {
  const out = {};
  for (const f of STORY_TEXT_FIELDS) {
    if (input[f] === undefined) continue;
    const v = typeof input[f] === 'string' ? input[f].replace(/\r\n/g, '\n').trim() : '';
    if (v.length > STORY_TEXT_MAX[f]) return fail('text_too_long', `${f} can be at most ${STORY_TEXT_MAX[f]} characters.`);
    out[f] = v || null;
  }
  return { fields: out };
}

/** Saves the text of ONE language. Approved/active text that changes goes back to draft with a new version (re-approval needed). */
export async function saveContent(storyId, locale, input, adminId, { event = 'edited', note } = {}) {
  if (!STORY_LOCALES.includes(locale)) return fail('bad_locale', 'Language must be nl or en.');
  const { data: current, error } = await supabaseAdmin.from('wrapped_story_contents').select(CONTENT_COLUMNS).eq('story_id', storyId).eq('locale', locale).maybeSingle();
  if (error) throw error;
  if (!current) return fail('not_found', 'Story not found.', 404);
  const checked = validateTexts(input ?? {});
  if (checked.error) return checked;
  const changed = Object.entries(checked.fields).filter(([k, v]) => (current[k] ?? null) !== v);
  if (!changed.length) return { content: current, changed: false };
  const wasLive = current.status !== STORY_STATUS.DRAFT;
  const next = {
    ...checked.fields,
    status: STORY_STATUS.DRAFT,
    approved_by: null, approved_at: null, activated_at: null, updated_by: adminId ?? null, updated_at: new Date().toISOString(),
  };
  // a first fill of an empty draft keeps version 1; any later edit is a new version
  const isFirstFill = !STORY_TEXT_FIELDS.some((f) => clean(current[f]));
  next.content_version = isFirstFill ? current.content_version : current.content_version + 1;
  const { data: saved, error: uErr } = await supabaseAdmin.from('wrapped_story_contents').update(next).eq('id', current.id).select(CONTENT_COLUMNS).single();
  if (uErr) throw uErr;
  await writeVersion(storyId, saved, event, adminId, note ?? (wasLive ? 'Edited: back to draft, needs approval again' : null));
  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.WRAPPED_STORY, entityId: storyId, action: event === 'imported' ? PLATFORM_AUDIT_ACTION.WRAPPED_STORY_IMPORTED : PLATFORM_AUDIT_ACTION.WRAPPED_STORY_CONTENT_EDITED,
    actorId: adminId, metadata: { locale, fields: changed.map(([k]) => k), version: saved.content_version, was_status: current.status },
  });
  return { content: saved, changed: true };
}

const TRANSITIONS = {
  approve:    { from: [STORY_STATUS.DRAFT],      to: STORY_STATUS.APPROVED, event: 'approved',    action: PLATFORM_AUDIT_ACTION.WRAPPED_STORY_APPROVED },
  activate:   { from: [STORY_STATUS.APPROVED],   to: STORY_STATUS.ACTIVE,   event: 'activated',   action: PLATFORM_AUDIT_ACTION.WRAPPED_STORY_ACTIVATED },
  deactivate: { from: [STORY_STATUS.ACTIVE],     to: STORY_STATUS.APPROVED, event: 'deactivated', action: PLATFORM_AUDIT_ACTION.WRAPPED_STORY_DEACTIVATED },
  revert:     { from: [STORY_STATUS.APPROVED],   to: STORY_STATUS.DRAFT,    event: 'edited',      action: PLATFORM_AUDIT_ACTION.WRAPPED_STORY_REVERTED },
};

/** approve (draft -> approved), activate (approved -> active), deactivate (active -> approved), revert (approved -> draft). One language at a time. */
export async function transitionContent(storyId, locale, action, adminId) {
  const t = TRANSITIONS[action];
  if (!t) return fail('bad_action', 'Unknown action.');
  const { data: current, error } = await supabaseAdmin.from('wrapped_story_contents').select(CONTENT_COLUMNS).eq('story_id', storyId).eq('locale', locale).maybeSingle();
  if (error) throw error;
  if (!current) return fail('not_found', 'Story not found.', 404);
  if (!t.from.includes(current.status)) return fail('bad_transition', `A ${current.status} story cannot be ${action}d. It must be ${t.from.join(' or ')}.`, 409);
  if (t.to !== STORY_STATUS.DRAFT && !isComplete(current)) return fail('incomplete', 'Hook, story, twist and reveal lead are all required before a story can be approved or activated.');
  const now = new Date().toISOString();
  const patch = { status: t.to, updated_by: adminId ?? null, updated_at: now };
  if (action === 'approve') { patch.approved_by = adminId ?? null; patch.approved_at = now; }
  if (action === 'activate') patch.activated_at = now;
  if (action === 'deactivate') patch.activated_at = null;
  if (action === 'revert') { patch.approved_by = null; patch.approved_at = null; }
  const { data: saved, error: uErr } = await supabaseAdmin.from('wrapped_story_contents').update(patch).eq('id', current.id).select(CONTENT_COLUMNS).single();
  if (uErr) throw uErr;
  await writeVersion(storyId, saved, t.event, adminId);
  await logGiveAdminAuditEvent({ entityType: PLATFORM_ENTITY_TYPE.WRAPPED_STORY, entityId: storyId, action: t.action, actorId: adminId, metadata: { locale, version: saved.content_version, from: current.status, to: saved.status } });
  return { content: saved };
}

/**
 * Bulk import. Rows: { story_number, locale, hook, story, twist, reveal_lead, together_text } update existing stories (the text lands as DRAFT);
 * a row for a NEW story_number must also carry `vibe` (key or Dutch label), `wishes` (system keys or Dutch labels, ';'-separated) and may carry
 * `internal_title` / `is_test`. `apply: false` only validates. Returns one result per row; nothing is ever approved or activated by an import.
 */
export async function importRows(rows, { apply = false } = {}, adminId) {
  if (!Array.isArray(rows) || !rows.length) return fail('no_rows', 'No rows to import.');
  if (rows.length > 500) return fail('too_many_rows', 'Import at most 500 rows at a time.');
  const [vibes, wishes] = await Promise.all([loadVibes(), loadWishes()]);
  const vibeBy = (v) => vibes.find((x) => x.is_public && (x.key === clean(v).toLowerCase() || x.label_nl.toLowerCase() === clean(v).toLowerCase() || x.label_en.toLowerCase() === clean(v).toLowerCase()));
  const wishBy = (w) => wishes.find((x) => x.system_key === clean(w) || x.label_nl.toLowerCase() === clean(w).toLowerCase() || x.label_en.toLowerCase() === clean(w).toLowerCase());
  const { data: existing, error } = await supabaseAdmin.from('wrapped_story_templates').select('id, story_number');
  if (error) throw error;
  const idByNumber = new Map((existing ?? []).map((t) => [t.story_number, t.id]));

  const results = [];
  for (const [i, row] of rows.entries()) {
    const label = `row ${i + 1}`;
    const number = Number(String(row.story_number ?? '').replace('#', ''));
    const locale = clean(row.locale).toLowerCase();
    if (!Number.isInteger(number) || number < 1) { results.push({ row: i + 1, ok: false, error: 'story_number must be a positive whole number' }); continue; }
    if (!STORY_LOCALES.includes(locale)) { results.push({ row: i + 1, story_number: number, ok: false, error: 'locale must be nl or en' }); continue; }
    const texts = validateTexts(row);
    if (texts.error) { results.push({ row: i + 1, story_number: number, ok: false, error: texts.error.message }); continue; }
    let storyId = idByNumber.get(number);
    let created = false;
    if (!storyId) {
      const vibe = vibeBy(row.vibe);
      const wishIds = String(row.wishes ?? '').split(';').map((x) => x.trim()).filter(Boolean).map((w) => wishBy(w)?.id);
      if (!vibe) { results.push({ row: i + 1, story_number: number, ok: false, error: `${label}: a new story needs a valid vibe` }); continue; }
      if (!wishIds.length || wishIds.some((x) => !x)) { results.push({ row: i + 1, story_number: number, ok: false, error: `${label}: a new story needs valid wishes (system keys or Dutch labels, separated by ;)` }); continue; }
      if (!apply) { results.push({ row: i + 1, story_number: number, ok: true, action: 'create' }); idByNumber.set(number, `pending-${number}`); continue; }
      const made = await createStory({ storyNumber: number, internalTitle: row.internal_title, vibeKey: vibe.key, wishIds, isTest: String(row.is_test).toLowerCase() === 'true' }, adminId);
      if (made.error) { results.push({ row: i + 1, story_number: number, ok: false, error: made.error.message }); continue; }
      storyId = made.story.id; idByNumber.set(number, storyId); created = true;
    }
    if (!apply || String(storyId).startsWith('pending-')) { if (!created) results.push({ row: i + 1, story_number: number, ok: true, action: 'update' }); continue; }
    const saved = await saveContent(storyId, locale, texts.fields, adminId, { event: 'imported', note: 'Bulk import' });
    results.push(saved.error ? { row: i + 1, story_number: number, ok: false, error: saved.error.message } : { row: i + 1, story_number: number, ok: true, action: created ? 'created' : saved.changed ? 'updated' : 'unchanged' });
  }
  return { applied: apply, ok_count: results.filter((r) => r.ok).length, error_count: results.filter((r) => !r.ok).length, results };
}

// ---- Together review ----------------------------------------------------------------------------------------------------------------
const TOGETHER_COLUMNS = 'id, title_nl, title_en, type, status, together_eligible, together_terms_nl, together_terms_en, together_verified_at, together_verified_by, updated_at, location:locations(id, name, city:cities(name))';

/**
 * Gifts for the Admin Together review. `filter`: 'not_sure' (business answered "not sure" / never answered), 'pending' (business said yes,
 * waiting for verification), 'verified', 'all'. Only published and draft Gifts of real businesses; archived ones are not interesting.
 */
export async function listTogetherReview({ filter = 'not_sure' } = {}) {
  let query = supabaseAdmin.from('gifts').select(TOGETHER_COLUMNS).in('status', ['published', 'paused', 'draft']).order('updated_at', { ascending: false });
  if (filter === 'not_sure') query = query.eq('together_eligible', 'unknown');
  else if (filter === 'pending') query = query.eq('together_eligible', 'yes').is('together_verified_at', null);
  else if (filter === 'verified') query = query.eq('together_eligible', 'yes').not('together_verified_at', 'is', null);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((g) => ({
    id: g.id, title_nl: g.title_nl, title_en: g.title_en, type: g.type, status: g.status,
    business: g.location?.name ?? null, city: g.location?.city?.name ?? null,
    together_eligible: g.together_eligible, together_terms_nl: g.together_terms_nl, together_terms_en: g.together_terms_en,
    verified: !!g.together_verified_at, verified_at: g.together_verified_at, verified_by: g.together_verified_by, updated_at: g.updated_at,
  }));
}

/** Only a LocalGifts Admin verifies. Verifying needs the business's "yes"; "no" and "not sure" can never be verified. */
export async function setTogetherVerified(giftId, verified, adminId) {
  const { data: gift, error } = await supabaseAdmin.from('gifts').select('id, together_eligible, together_verified_at').eq('id', giftId).maybeSingle();
  if (error) throw error;
  if (!gift) return fail('not_found', 'Gift not found.', 404);
  if (verified && gift.together_eligible !== 'yes') return fail('not_eligible', 'Only a Gift marked "yes" can be verified for Together. "No" and "Not sure" stay unavailable.', 409);
  const patch = verified ? { together_verified_at: new Date().toISOString(), together_verified_by: adminId ?? null } : { together_verified_at: null, together_verified_by: null };
  const { error: uErr } = await supabaseAdmin.from('gifts').update(patch).eq('id', giftId);
  if (uErr) throw uErr;
  await logGiveAdminAuditEvent({
    entityType: PLATFORM_ENTITY_TYPE.GIFT, entityId: giftId, action: verified ? PLATFORM_AUDIT_ACTION.TOGETHER_VERIFIED : PLATFORM_AUDIT_ACTION.TOGETHER_UNVERIFIED,
    actorId: adminId, metadata: { together_eligible: gift.together_eligible, was_verified: !!gift.together_verified_at },
  });
  return { verified: !!verified };
}
