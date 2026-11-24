/**
 * Is this signed-in profile a business account (owner or active team member)? Same rule requirePartnerAuth applies: the 'partner'
 * role plus either an owned partner or an active partner_members row.
 *
 * #70 (19 Nov 2026): a business account must never save a recipient's Gift to itself. Staff opening a Gift link at the counter used
 * to trigger the recipient's automatic "save to my account" step, and got "This Gift is linked to another account".
 */
import supabaseAdmin from '../config/supabaseAdmin.js';

export async function isBusinessAccount(profileId) {
  if (!profileId) return false;
  const [{ data: roleRow, error: roleErr }, { data: partner, error: partnerErr }, { data: member, error: memberErr }] = await Promise.all([
    supabaseAdmin.from('profile_roles').select('role').eq('profile_id', profileId).eq('role', 'partner').maybeSingle(),
    supabaseAdmin.from('partners').select('id').eq('profile_id', profileId).maybeSingle(),
    supabaseAdmin.from('partner_members').select('id').eq('profile_id', profileId).eq('status', 'active').maybeSingle(),
  ]);
  if (roleErr || partnerErr || memberErr) throw roleErr ?? partnerErr ?? memberErr;
  return !!roleRow && (!!partner || !!member);
}
