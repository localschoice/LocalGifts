// Helper for local-gifts/scripts/verify-bug21-reveal-browser.mjs (seed / cleanup throwaway data).
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
const [cmd, arg] = process.argv.slice(2);
const PW = 'Verify21!Pass123';
if (cmd === 'create') {
  const stamp = Date.now();
  const mk = async (label) => {
    const email = `smoke.bug21b.${label}.${stamp}@example.com`;
    const { data, error } = await supabaseAdmin.auth.admin.createUser({ email, password: PW, email_confirm: true });
    if (error) throw error;
    await supabaseAdmin.from('profiles').upsert({ id: data.user.id, name: `Bug21b ${label}`, email, locale: 'en' });
    return { id: data.user.id, email };
  };
  const sender = await mk('sender'); const recipient = await mk('recipient');
  const { data: gift } = await supabaseAdmin.from('gifts').select('id, location_id').eq('status', 'published').limit(1).single();
  const code = 'v21b' + crypto.randomBytes(4).toString('hex'); const token = crypto.randomBytes(32).toString('hex');
  const { data: inst, error } = await supabaseAdmin.from('gift_instances').insert({
    gift_id_public: code, secure_token: token, gift_template_id: gift.id, location_id: gift.location_id, type: 'value',
    value_cents: 5000, balance_cents: 5000, price_paid_cents: 5000, buyer_email: sender.email, buyer_name: 'Bug21b sender',
    buyer_profile_id: sender.id, is_gift: true, recipient_name: 'Bug21b recipient', recipient_email: recipient.email,
    recipient_profile_id: recipient.id, delivery_mode: 'now', status: 'delivered', delivered_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 86400_000 * 60).toISOString(),
  }).select('id').single();
  if (error) throw error;
  console.log(JSON.stringify({ sender: sender.email, recipient: recipient.email, password: PW, token, code, ids: [inst.id, sender.id, recipient.id] }));
} else if (cmd === 'cleanup') {
  const [inst, ...users] = arg.split(',');
  await supabaseAdmin.from('gift_instances').delete().eq('id', inst);
  for (const id of users) { await supabaseAdmin.from('profiles').delete().eq('id', id); await supabaseAdmin.auth.admin.deleteUser(id); }
  console.log('cleaned');
}
process.exit(0);
