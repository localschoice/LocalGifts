/**
 * One-off: creates a confirmed customer for a live Playwright check of the
 * Home screen's "Upcoming moments" row (personal-date-vs-holiday card
 * styling). Not cleaned up (established convention, [SMOKE TEST] labeling).
 *
 * Usage: node scripts/setup-home-upcoming-fixture.js
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

async function main() {
  const email = `delivered+lg-home-upcoming-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { name: '[SMOKE TEST] Home Upcoming' },
  });
  if (authErr) throw new Error(`createUser: ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: '[SMOKE TEST] Home Upcoming', email, locale: 'en' });

  // A personal date a few days from today (month/day only matters — it
  // recurs yearly), so it shows up in Home's "Upcoming moments" alongside
  // whatever default holiday is already due soon.
  const soon = new Date();
  soon.setDate(soon.getDate() + 4);
  const occasionDate = soon.toISOString().slice(0, 10);

  const { error: dateErr } = await supabaseAdmin.from('customer_personal_dates').insert({
    customer_id: authUser.user.id,
    name: '[SMOKE TEST] Mom',
    occasion_date: occasionDate,
    relationship: 'Mother',
    occasion_label: 'Birthday',
  });
  if (dateErr) throw new Error(`insert personal date: ${dateErr.message}`);

  console.log(JSON.stringify({ email, password: PASSWORD, occasionDate }));
}

main().catch((err) => {
  console.error('Script error:', err);
  process.exit(1);
});
