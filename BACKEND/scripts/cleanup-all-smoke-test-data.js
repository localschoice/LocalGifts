/**
 * scripts/cleanup-all-smoke-test-data.js
 *
 * Direct user request: "please delete all the SMOKE TEST location, gifts
 * and users" — a full sweep of every `[SMOKE TEST]`-tagged (case-
 * insensitive, so also matches the older unbracketed "... Smoke Test ..."
 * naming some earlier scripts used) location/gift/partner/profile
 * accumulated across this whole project's verification history, plus every
 * real row that hangs off them (gift_instances, payments, lg_payouts,
 * lg_checkout_intents, gift_review_requests, lg_notification_preferences).
 *
 * Deletion order respects this schema's real FK constraints (checked
 * directly against db/migrations, not assumed):
 *   1. lg_payouts               (gift_instance_id ON DELETE RESTRICT)
 *   2. gift_instances           (cascades gift_redemptions/gift_reviews/
 *                                 gift_delivery_attempts automatically;
 *                                 blocks on gift_template_id/location_id
 *                                 ON DELETE RESTRICT otherwise)
 *   3. payments                 (the ones the deleted gift_instances
 *                                 referenced — collected BEFORE step 2)
 *   4. lg_checkout_intents      (gift_template_id ON DELETE RESTRICT)
 *   5. gift_review_requests     (gift_id, no ON DELETE clause = blocks)
 *   6. partners.onboarding_gift_id nulled (no ON DELETE clause = blocks)
 *   7. gifts
 *   8. locations
 *   9. lg_notification_preferences (partner_id, no ON DELETE = blocks)
 *  10. partners — one at a time, not batched: `audit_events.partner_id`
 *      is ON DELETE CASCADE but audit_events itself has a DB trigger that
 *      rejects ANY delete unconditionally (122_audit_events.sql) — a
 *      partner that ever reached a real admin decision or wrote an audit
 *      row is PERMANENTLY undeletable by design. A batched DELETE would
 *      roll back the whole batch on the first such row; one-at-a-time
 *      isolates each failure so everything else still gets cleaned up
 *      (same accepted trade-off this project's own Point 5 cleanup
 *      disclosed: some partner rows remain, permanently, on purpose).
 *  11. auth users (+ their `profiles` row, which CASCADEs automatically
 *      from `profiles.id REFERENCES auth.users(id) ON DELETE CASCADE`) —
 *      safe to do regardless of whether step 10 succeeded, since
 *      `partners.profile_id` is ON DELETE SET NULL, never a blocker.
 *
 * Usage: node scripts/cleanup-all-smoke-test-data.js
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const TAG = '%SMOKE TEST%'; // ILIKE — case-insensitive, matches "[SMOKE TEST]" and bare "Smoke Test"

async function selectIds(table, column, pattern) {
  const { data, error } = await supabaseAdmin.from(table).select('id').ilike(column, pattern);
  if (error) throw error;
  return (data ?? []).map((r) => r.id);
}

async function deleteByIdIn(table, ids, label) {
  if (!ids.length) return 0;
  const CHUNK = 200;
  let deleted = 0;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const { error } = await supabaseAdmin.from(table).delete().in('id', chunk);
    if (error) throw new Error(`${table} delete failed: ${error.message}`);
    deleted += chunk.length;
  }
  console.log(`  ✅ ${label ?? table}: ${deleted} deleted`);
  return deleted;
}

async function main() {
  console.log('\n🧹 Cleaning up ALL [SMOKE TEST]-tagged data\n');

  // ── 1. Gather the target sets ──────────────────────────────────────────
  const locationIds = await selectIds('locations', 'name', TAG);
  const giftIdsByName = await selectIds('gifts', 'title_en', TAG);
  const giftIdsByNameNl = await selectIds('gifts', 'title_nl', TAG);
  const { data: giftsByLocation } = await supabaseAdmin.from('gifts').select('id').in('location_id', locationIds.length ? locationIds : ['00000000-0000-0000-0000-000000000000']);
  const giftIds = [...new Set([...giftIdsByName, ...giftIdsByNameNl, ...(giftsByLocation ?? []).map((g) => g.id)])];

  const partnerIdsByName = await selectIds('partners', 'name', TAG);
  const { data: partnersByLocation } = await supabaseAdmin.from('locations').select('partner_id').in('id', locationIds.length ? locationIds : ['00000000-0000-0000-0000-000000000000']).not('partner_id', 'is', null);
  const partnerIds = [...new Set([...partnerIdsByName, ...(partnersByLocation ?? []).map((p) => p.partner_id)])];

  const profileIdsByName = await selectIds('profiles', 'name', TAG);
  const { data: partnerProfiles } = await supabaseAdmin.from('partners').select('profile_id').in('id', partnerIds.length ? partnerIds : ['00000000-0000-0000-0000-000000000000']).not('profile_id', 'is', null);
  const profileIds = [...new Set([...profileIdsByName, ...(partnerProfiles ?? []).map((p) => p.profile_id)])];

  console.log(`Targets: ${locationIds.length} locations, ${giftIds.length} gifts, ${partnerIds.length} partners, ${profileIds.length} profiles/users\n`);

  // ── 2. gift_instances hanging off these locations/gifts ────────────────
  const { data: instances } = await supabaseAdmin
    .from('gift_instances')
    .select('id, payment_id')
    .or([
      giftIds.length ? `gift_template_id.in.(${giftIds.join(',')})` : null,
      locationIds.length ? `location_id.in.(${locationIds.join(',')})` : null,
    ].filter(Boolean).join(','));
  const instanceIds = (instances ?? []).map((i) => i.id);
  const paymentIds = [...new Set((instances ?? []).map((i) => i.payment_id).filter(Boolean))];

  console.log('── Dependent rows ──────────────────────────────────────');
  if (instanceIds.length) {
    const { error: payoutErr } = await supabaseAdmin.from('lg_payout_batch_gift_instances').delete().in('gift_instance_id', instanceIds);
    if (payoutErr) throw new Error(`lg_payout_batch_gift_instances delete failed: ${payoutErr.message}`);
    console.log(`  ✅ lg_payout_batch_gift_instances: cleared for ${instanceIds.length} instances`);
  }
  await deleteByIdIn('gift_instances', instanceIds);
  await deleteByIdIn('payments', paymentIds);

  if (giftIds.length) {
    const { error: ciErr } = await supabaseAdmin.from('lg_checkout_intents').delete().in('gift_template_id', giftIds);
    if (ciErr) throw new Error(`lg_checkout_intents delete failed: ${ciErr.message}`);
    console.log('  ✅ lg_checkout_intents: cleared for target gifts');

    const { error: rrErr } = await supabaseAdmin.from('gift_review_requests').delete().in('gift_id', giftIds);
    if (rrErr) throw new Error(`gift_review_requests delete failed: ${rrErr.message}`);
    console.log('  ✅ gift_review_requests: cleared for target gifts');

    const { error: nullErr } = await supabaseAdmin.from('partners').update({ onboarding_gift_id: null }).in('onboarding_gift_id', giftIds);
    if (nullErr) throw new Error(`partners.onboarding_gift_id clear failed: ${nullErr.message}`);
    console.log('  ✅ partners.onboarding_gift_id: cleared where it pointed at a target gift');
  }

  // ── 3. gifts, then locations ─────────────────────────────────────────
  console.log('\n── Gifts & Locations ───────────────────────────────────');
  await deleteByIdIn('gifts', giftIds);
  await deleteByIdIn('locations', locationIds);

  // ── 4. partners (one at a time — audit_events can permanently block some) ─
  console.log('\n── Partners ─────────────────────────────────────────────');
  let partnersDeleted = 0;
  const partnersBlocked = [];
  for (const partnerId of partnerIds) {
    await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partnerId);
    const { error } = await supabaseAdmin.from('partners').delete().eq('id', partnerId);
    if (error) {
      partnersBlocked.push({ id: partnerId, reason: error.message });
    } else {
      partnersDeleted++;
    }
  }
  console.log(`  ✅ partners deleted: ${partnersDeleted}`);
  if (partnersBlocked.length) {
    console.log(`  ⚠️  partners permanently blocked (real audit_events history, immutable by design): ${partnersBlocked.length}`);
    partnersBlocked.forEach((p) => console.log(`     - ${p.id}: ${p.reason}`));
  }

  // ── 5. auth users (+ their profiles row, cascades automatically) ───────
  console.log('\n── Profiles / auth users ────────────────────────────────');
  let usersDeleted = 0;
  const usersFailed = [];
  for (const profileId of profileIds) {
    const { error } = await supabaseAdmin.auth.admin.deleteUser(profileId);
    if (error) {
      usersFailed.push({ id: profileId, reason: error.message });
    } else {
      usersDeleted++;
    }
  }
  console.log(`  ✅ auth users (+ cascaded profiles) deleted: ${usersDeleted}`);
  if (usersFailed.length) {
    console.log(`  ⚠️  failed to delete: ${usersFailed.length}`);
    usersFailed.forEach((u) => console.log(`     - ${u.id}: ${u.reason}`));
  }

  console.log('\n══════════════════════════════════════');
  console.log('✅ Cleanup complete.');
  console.log(`   Locations: ${locationIds.length} deleted`);
  console.log(`   Gifts: ${giftIds.length} deleted`);
  console.log(`   Gift instances: ${instanceIds.length} deleted`);
  console.log(`   Partners: ${partnersDeleted} deleted, ${partnersBlocked.length} permanently blocked (real audit history)`);
  console.log(`   Users: ${usersDeleted} deleted, ${usersFailed.length} failed`);
  console.log('══════════════════════════════════════\n');
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
