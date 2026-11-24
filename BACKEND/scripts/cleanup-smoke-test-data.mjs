/**
 * scripts/cleanup-smoke-test-data.mjs
 *
 * One-off cleanup, run at the user's explicit request (2026-09-09):
 * removes every [SMOKE TEST]-tagged partner/location/gift accumulated by
 * this session's verification scripts, plus leftover fixture admin_users
 * rows (unbracketed but same origin — `*-smoketest-admin-*@example.com`,
 * `giftreview-admin-*@example.com`).
 *
 * Order matters: gifts -> locations -> partners -> admin_users, so FK
 * children are gone before their parents are attempted. Real, established
 * finding from TASK 2 (kept true here): a partner with ANY `audit_events`
 * row can never be hard-deleted (the immutability trigger rejects the
 * cascade) -- those get deactivated instead, not silently skipped.
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { readFileSync } from 'fs';

const giftIds = JSON.parse(readFileSync('/tmp/test_gift_ids_full.json', 'utf8'));
const locationIds = JSON.parse(readFileSync('/tmp/test_location_ids_full.json', 'utf8'));
const partnerIds = JSON.parse(readFileSync('/tmp/test_partner_ids.json', 'utf8'));

function chunks(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function main() {
  console.log(`\n=== Smoke-test data cleanup ===`);
  console.log(`Gifts: ${giftIds.length} | Locations: ${locationIds.length} | Partners: ${partnerIds.length}\n`);

  // ── Gifts ──────────────────────────────────────────────────────────────
  let giftsDeleted = 0, giftsFailed = [];
  for (const chunk of chunks(giftIds, 50)) {
    const { error, count } = await supabaseAdmin.from('gifts').delete({ count: 'exact' }).in('id', chunk);
    if (error) { giftsFailed.push(...chunk); console.log(`  gifts chunk FAILED: ${error.message}`); }
    else giftsDeleted += count ?? chunk.length;
  }
  console.log(`Gifts deleted: ${giftsDeleted}/${giftIds.length}${giftsFailed.length ? `, failed: ${giftsFailed.length}` : ''}`);

  // ── Locations ──────────────────────────────────────────────────────────
  let locationsDeleted = 0, locationsFailed = [];
  for (const id of locationIds) {
    const { error } = await supabaseAdmin.from('locations').delete().eq('id', id);
    if (error) locationsFailed.push({ id, reason: error.message });
    else locationsDeleted++;
  }
  console.log(`Locations deleted: ${locationsDeleted}/${locationIds.length}${locationsFailed.length ? `, failed: ${locationsFailed.length}` : ''}`);
  if (locationsFailed.length) {
    console.log('  Deactivating locations that could not be hard-deleted...');
    for (const { id } of locationsFailed) {
      await supabaseAdmin.from('locations').update({ active: false }).eq('id', id);
    }
  }

  // ── Partners ───────────────────────────────────────────────────────────
  let partnersDeleted = 0, partnersDeactivated = [];
  for (const id of partnerIds) {
    const { error } = await supabaseAdmin.from('partners').delete().eq('id', id);
    if (error) {
      partnersDeactivated.push(id);
    } else {
      partnersDeleted++;
    }
  }
  if (partnersDeactivated.length) {
    for (const chunk of chunks(partnersDeactivated, 100)) {
      await supabaseAdmin.from('partners').update({ active: false }).in('id', chunk);
    }
  }
  console.log(`Partners hard-deleted: ${partnersDeleted}/${partnerIds.length}, deactivated (blocked by audit_events immutability): ${partnersDeactivated.length}`);

  // ── Leftover fixture admin_users ─────────────────────────────────────
  const { data: fixtureAdmins } = await supabaseAdmin
    .from('admin_users')
    .select('id,email')
    .or('email.ilike.%smoketest-admin-%,email.ilike.%giftreview-admin-%');
  const adminIds = (fixtureAdmins ?? []).map((a) => a.id);
  let adminsDeleted = 0;
  for (const id of adminIds) {
    const { error } = await supabaseAdmin.from('admin_users').delete().eq('id', id);
    if (!error) adminsDeleted++;
  }
  console.log(`Fixture admin_users deleted: ${adminsDeleted}/${adminIds.length}`);

  console.log(`\n=== Done ===\n`);
}

main().catch((err) => { console.error(err); process.exit(1); });
