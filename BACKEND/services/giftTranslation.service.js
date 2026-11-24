/**
 * A5 — Gift translations during Admin review (18 Nov 2026, migration 232). One check used by every approval that can make Gift text
 * public: the combined business + first Gift review, the per-Gift review and an approved Gift change.
 *   - the Gift text must exist in BOTH languages (title; description, conditions when one language has them);
 *   - Admin confirms it (`translations_confirmed: true` with the approval), which stamps translation_checked_at / _by.
 * Businesses never see or fill a translation field. Tolerates migration 232 not being applied (then only completeness is checked).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';

export const TEXT_PAIRS = [['title_nl', 'title_en'], ['description_nl', 'description_en'], ['offer_conditions_nl', 'offer_conditions_en']];
export const TEXT_FIELDS = TEXT_PAIRS.flat();

const filled = (v) => typeof v === 'string' && v.trim().length > 0;

/** Pure: which language fields are missing (title always required; other pairs only when one side is filled). */
export function missingTranslations(gift) {
  const missing = [];
  for (const [nl, en] of TEXT_PAIRS) {
    const required = nl === 'title_nl' || filled(gift?.[nl]) || filled(gift?.[en]);
    if (!required) continue;
    if (!filled(gift?.[nl])) missing.push(nl);
    if (!filled(gift?.[en])) missing.push(en);
  }
  return missing;
}

/** Pure: does this change touch Gift text? */
export const touchesText = (fields) => TEXT_FIELDS.some((f) => f in (fields ?? {}));

/**
 * Checks the Gift (optionally with proposed changes applied) and, when Admin confirmed, stamps the confirmation.
 * @returns {Promise<{ ok: true } | { ok: false, error: 'translations_incomplete'|'translations_not_confirmed', missing?: string[] }>}
 */
export async function confirmGiftTranslations(giftId, { confirmed, adminId, proposed = null } = {}) {
  if (!giftId) return { ok: true };
  let { data: gift, error } = await supabaseAdmin.from('gifts').select(`id, ${TEXT_FIELDS.join(', ')}, translation_checked_at`).eq('id', giftId).maybeSingle();
  let columnMissing = false;
  if (error && /translation_checked_at/.test(error.message ?? '')) {
    columnMissing = true;
    ({ data: gift, error } = await supabaseAdmin.from('gifts').select(`id, ${TEXT_FIELDS.join(', ')}`).eq('id', giftId).maybeSingle());
  }
  if (error) throw error;
  if (!gift) return { ok: true };
  const merged = { ...gift, ...(proposed ?? {}) };
  const missing = missingTranslations(merged);
  if (missing.length) return { ok: false, error: 'translations_incomplete', missing };
  if (columnMissing) return { ok: true };
  const needsConfirm = proposed ? touchesText(proposed) : !gift.translation_checked_at;
  if (needsConfirm && confirmed !== true) return { ok: false, error: 'translations_not_confirmed' };
  if (confirmed === true) {
    const { error: upErr } = await supabaseAdmin.from('gifts').update({ translation_checked_at: new Date().toISOString(), translation_checked_by: adminId ?? null }).eq('id', giftId);
    if (upErr) throw upErr;
  }
  return { ok: true };
}

export const TRANSLATION_MESSAGES = {
  translations_incomplete: 'Add the missing Dutch / English Gift text before approving.',
  translations_not_confirmed: 'Check the Dutch and English Gift text and confirm the translations before approving.',
};
