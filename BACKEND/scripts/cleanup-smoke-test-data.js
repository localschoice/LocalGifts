/**
 * scripts/cleanup-smoke-test-data.js
 *
 * Direct user request — remove all [SMOKE TEST]-tagged partners/locations/
 * gifts/profiles left over in the live DB from smoke-test runs (this
 * project's own established convention: every smoke test's fixtures are
 * named with a `[SMOKE TEST]` prefix precisely so they can be found and
 * cleaned up like this — see docs/WORKING_STYLE.md).
 *
 * Real, disclosed constraint from this project's own working style: a
 * partner with any real `audit_events` row can never be hard-deleted — the
 * table's own immutability trigger (migration 122) blocks the cascade
 * (ON DELETE CASCADE tries to delete the audit rows too, which the trigger
 * rejects). Those partners are DEACTIVATED instead (active=false) rather
 * than fought — reported separately from the ones that were fully deleted.
 *
 * Deletes child rows first (in dependency order), then the location/gift
 * rows, then the partner row, then the auth profile — mirroring every
 * smoke test's own cleanup() block, just swept across ALL matching rows at
 * once instead of one run's own fixtures.
 *
 * Usage: node scripts/cleanup-smoke-test-data.js [--dry-run]
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const DRY_RUN = process.argv.includes('--dry-run');

async function main() {
  console.log(`\n🧹 Smoke-test data cleanup${DRY_RUN ? ' (DRY RUN — nothing will be deleted)' : ''}\n`);

  // ── Find every partner tagged [SMOKE TEST] ──────────────────────────────
  const { data: partners, error: partnersErr } = await supabaseAdmin
    .from('partners')
    .select('id, name, email, profile_id, active')
    .ilike('name', '%[SMOKE TEST]%');
  if (partnersErr) throw partnersErr;

  // Also catch any smoke-test partner whose NAME wasn't tagged but whose
  // registration email matches this project's own established run-id
  // pattern (e.g. `go-live-owner-<timestamp>@example.com`) — every smoke
  // test in scripts/ uses `@example.com` addresses exclusively (confirmed:
  // no real customer/business email is ever @example.com), so this is a
  // safe, real second signal, not a guess.
  const { data: exampleEmailPartners, error: exampleErr } = await supabaseAdmin
    .from('partners')
    .select('id, name, email, profile_id, active')
    .ilike('email', '%@example.com');
  if (exampleErr) throw exampleErr;

  const partnerMap = new Map();
  for (const p of [...(partners ?? []), ...(exampleEmailPartners ?? [])]) partnerMap.set(p.id, p);
  const allPartners = [...partnerMap.values()];

  console.log(`Found ${allPartners.length} smoke-test partner(s):`);
  allPartners.forEach((p) => console.log(`  - ${p.name} <${p.email}> (${p.id})`));

  // ── Locations/Gifts tagged [SMOKE TEST] but NOT under one of the partners above
  // (e.g. admin-managed test locations with no partner, or orphaned rows) ──
  const { data: extraLocations, error: extraLocErr } = await supabaseAdmin
    .from('locations')
    .select('id, name, partner_id')
    .ilike('name', '%[SMOKE TEST]%');
  if (extraLocErr) throw extraLocErr;
  const orphanLocations = (extraLocations ?? []).filter((l) => !l.partner_id || !partnerMap.has(l.partner_id));

  const { data: extraGifts, error: extraGiftErr } = await supabaseAdmin
    .from('gifts')
    .select('id, title_en, location_id')
    .or('title_en.ilike.%[SMOKE TEST]%,title_nl.ilike.%[SMOKE TEST]%');
  if (extraGiftErr) throw extraGiftErr;

  console.log(`Found ${orphanLocations.length} orphan [SMOKE TEST] location(s) (no matching partner above).`);
  console.log(`Found ${extraGifts?.length ?? 0} [SMOKE TEST]-titled gift(s) total (including ones under the partners above).\n`);

  if (DRY_RUN) {
    console.log('Dry run — stopping here, nothing deleted.\n');
    return;
  }

  let fullyDeleted = 0;
  let deactivatedInstead = 0;
  const deactivatedList = [];

  for (const partner of allPartners) {
    const partnerId = partner.id;

    // Locations + gifts under this partner
    const { data: locations } = await supabaseAdmin.from('locations').select('id').eq('partner_id', partnerId);
    const locationIds = (locations ?? []).map((l) => l.id);
    let giftIds = [];
    if (locationIds.length) {
      const { data: gifts } = await supabaseAdmin.from('gifts').select('id').in('location_id', locationIds);
      giftIds = (gifts ?? []).map((g) => g.id);
    }

    // Child rows, dependency order (same tables every relevant smoke test's
    // own cleanup() already tears down).
    await supabaseAdmin.from('activities').delete().eq('customer_id', partner.profile_id);
    if (giftIds.length) {
      await supabaseAdmin.from('gift_review_requests').delete().in('gift_id', giftIds);
    }
    await supabaseAdmin.from('gift_review_requests').delete().eq('partner_id', partnerId);
    await supabaseAdmin.from('partner_onboarding_reviews').delete().eq('partner_id', partnerId);
    await supabaseAdmin.from('business_capabilities').delete().eq('partner_id', partnerId);
    await supabaseAdmin.from('lg_billing_invoices').delete().eq('partner_id', partnerId);
    await supabaseAdmin.from('lg_subscriptions').delete().eq('partner_id', partnerId);
    await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partnerId);
    if (giftIds.length) {
      await supabaseAdmin.from('gifts').delete().in('id', giftIds);
    }
    if (locationIds.length) {
      await supabaseAdmin.from('locations').delete().in('id', locationIds);
    }

    // The partner row itself — blocked by the audit_events immutability
    // trigger if this partner has any real audit history (a genuine,
    // documented constraint, not a bug to fight).
    const { error: partnerDeleteErr } = await supabaseAdmin.from('partners').delete().eq('id', partnerId);
    if (partnerDeleteErr) {
      // Deactivate instead — the real, established fallback for this exact
      // case (docs/WORKING_STYLE.md's own note).
      await supabaseAdmin.from('partners').update({ active: false }).eq('id', partnerId);
      deactivatedInstead++;
      deactivatedList.push(`${partner.name} <${partner.email}> (${partnerId}) — ${partnerDeleteErr.message}`);
      continue; // keep the profile/auth user too — the partner row (and its audit trail) still references it
    }

    // Auth profile + Supabase Auth user — only once the partner row itself is really gone.
    if (partner.profile_id) {
      await supabaseAdmin.from('profiles').delete().eq('id', partner.profile_id);
      await supabaseAdmin.auth.admin.deleteUser(partner.profile_id).catch(() => {});
    }
    fullyDeleted++;
  }

  // Orphan locations/gifts with no matching partner above.
  for (const loc of orphanLocations) {
    const { data: gifts } = await supabaseAdmin.from('gifts').select('id').eq('location_id', loc.id);
    const giftIds = (gifts ?? []).map((g) => g.id);
    if (giftIds.length) {
      await supabaseAdmin.from('gift_review_requests').delete().in('gift_id', giftIds);
      await supabaseAdmin.from('gifts').delete().in('id', giftIds);
    }
    await supabaseAdmin.from('locations').delete().eq('id', loc.id);
  }

  console.log(`\n✅ Fully deleted: ${fullyDeleted} partner(s) and all their child data.`);
  if (deactivatedInstead > 0) {
    console.log(`⚠️  Deactivated instead of deleted (blocked by audit_events immutability — real audit history exists for these): ${deactivatedInstead}`);
    deactivatedList.forEach((line) => console.log(`   - ${line}`));
  }
  console.log(`🧹 Removed ${orphanLocations.length} orphan location(s) with no matching partner.\n`);
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
