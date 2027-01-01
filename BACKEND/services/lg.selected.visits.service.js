/**
 * services/lg.selected.visits.service.js
 *
 * Selected · Haarlem 30 · visits to the personal page (client, 1 Jan 2027, migration 282): first visit, last visit and total visits
 * per business. The page itself sends the signal once it is on screen (public/selected/static/direct.js), so automatic link checks
 * by mail scanners and the Admin's previews are not counted; reloads in the same tab within 30 minutes stay one visit. No IP address
 * or device details are stored. Before 282 is applied, recording quietly does nothing and the Admin shows no visits.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { fetchAllRows } from '../lib/supabasePaging.js';

const VISIT_KEY_RE = /^[a-zA-Z0-9_-]{16,100}$/;

/** Records one visit for the link. Returns 'counted' | 'seen' | 'limited' | 'inactive' | 'unavailable' (database not ready). */
export async function noteVisit(tokenHash, visitKey) {
  if (!VISIT_KEY_RE.test(String(visitKey || ''))) return 'inactive';
  const { data, error } = await supabaseAdmin.rpc('lg_selected_note_visit', { p_token_hash: tokenHash, p_visit_key: visitKey });
  if (error) { console.error('[selected] visit not recorded:', error.message); return 'unavailable'; }
  return data;
}

const blank = () => ({ count: 0, first_at: null, last_at: null });
const add = (sum, v) => {
  sum.count += 1;
  if (!sum.first_at || v.first_at < sum.first_at) sum.first_at = v.first_at;
  if (!sum.last_at || v.last_at > sum.last_at) sum.last_at = v.last_at;
};

async function visitRows(filter) {
  try {
    return await fetchAllRows(() => filter(supabaseAdmin.from('lg_selected_visits')
      .select('id, invitation_id, first_at, last_at, invitation:lg_selected_invitations!inner(slug, is_test)')));
  } catch (err) {
    console.error('[selected] visits not loaded:', err.message); // 282 not applied yet
    return null;
  }
}

/** Visits per business for the Selected list: { [slug]: { real: {count, first_at, last_at}, test: {...} } }, over all its links. */
export async function visitOverview({ canSee = () => true } = {}) {
  const rows = await visitRows((q) => q);
  if (!rows) return {};
  const out = {};
  for (const v of rows) {
    const slug = v.invitation?.slug;
    if (!slug || !canSee(slug)) continue;
    const o = out[slug] || (out[slug] = { real: blank(), test: blank() });
    add(v.invitation.is_test ? o.test : o.real, v);
  }
  return out;
}

/** Visits to one link (the follow-up card shows whether the current link was opened). null before 282. */
export async function visitsForLink(invitationId) {
  const rows = await visitRows((q) => q.eq('invitation_id', invitationId));
  if (!rows) return null;
  const sum = blank();
  rows.forEach((v) => add(sum, v));
  return sum;
}
