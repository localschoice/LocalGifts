/**
 * scripts/deactivate-test-admins.js
 *
 * Client request (Oct 2026): only legitimate admin accounts may stay usable in production. Admin accounts cannot be deleted (history and
 * financial tables reference admin_users(id), see migration 186), so every account that is NOT on the keep list is:
 *   - anonymised: email -> removed-admin-<id>@invalid (history views that show the actor's email now show that), password_hash -> a
 *     bcrypt hash of 32 random bytes nobody has (so no password can ever match),
 *   - disabled: disabled_at = now() (migration 186; requireAdmin then also rejects tokens the account already holds). If migration 186
 *     has not been applied yet the script still anonymises (login becomes impossible) and says so.
 * The audit tables, partners.reviewed_by, payout records etc. are NOT touched.
 *
 * Usage (from BACKEND/):
 *   node scripts/deactivate-test-admins.js --keep a@x.com,b@y.com,c@z.com                      # dry run: lists what would change
 *   node scripts/deactivate-test-admins.js --keep ... --apply --backup <path-to-json>           # does it; the backup (original email +
 *                                                                                                 password hash) is written BEFORE changing anything
 * Safe to re-run: accounts that are already removed-admin-* are skipped.
 */
import 'dotenv/config';
import crypto from 'crypto';
import { writeFileSync } from 'fs';
import bcrypt from 'bcrypt';
import supabaseAdmin from '../config/supabaseAdmin.js';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const KEEP = (opt('--keep') ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
const APPLY = flag('--apply');
const BACKUP = opt('--backup');
const MAX_TARGETS = 60; // sanity stop: far more than the ~40 expected means the keep list is wrong

if (!KEEP.length) { console.error('Refusing to run without --keep <comma separated emails of the admins that stay>.'); process.exit(1); }
if (APPLY && !BACKUP) { console.error('--apply needs --backup <path>: the original rows are saved there first.'); process.exit(1); }

const { data: admins, error } = await supabaseAdmin.from('admin_users').select('*').order('created_at');
if (error) throw error;

for (const k of KEEP) {
  if (!admins.some((a) => a.email.toLowerCase() === k)) { console.error(`Keep-list account not found: ${k}. Aborting, nothing changed.`); process.exit(1); }
}
const hasDisabledColumn = admins.length > 0 && Object.prototype.hasOwnProperty.call(admins[0], 'disabled_at');
const keep = admins.filter((a) => KEEP.includes(a.email.toLowerCase()));
const alreadyDone = admins.filter((a) => !KEEP.includes(a.email.toLowerCase()) && a.email.startsWith('removed-admin-') && (!hasDisabledColumn || a.disabled_at));
const targets = admins.filter((a) => !KEEP.includes(a.email.toLowerCase()) && !alreadyDone.includes(a));

console.log(`admin accounts: ${admins.length} | staying active: ${keep.length} | already removed: ${alreadyDone.length} | to deactivate now: ${targets.length}`);
console.log(`migration 186 (disabled_at) applied: ${hasDisabledColumn ? 'yes' : 'NO - accounts will be anonymised only; apply 186 and re-run to also set the flag'}`);
console.log('staying active:'); keep.forEach((a) => console.log('  +', a.email));
console.log('to deactivate:'); targets.forEach((a) => console.log('  -', a.email));
if (targets.length > MAX_TARGETS) { console.error(`More than ${MAX_TARGETS} targets - the keep list is probably wrong. Aborting.`); process.exit(1); }
if (!APPLY) { console.log('\nDry run only. Add --apply --backup <path> to execute.'); process.exit(0); }
if (!targets.length && (!hasDisabledColumn || !alreadyDone.length)) { console.log('Nothing to do.'); process.exit(0); }

// 1. backup first (original email + password hash + scope), so this can be reversed if it was the wrong list
writeFileSync(BACKUP, JSON.stringify({ takenAt: new Date().toISOString(), rows: targets }, null, 2));
console.log(`\nbackup of ${targets.length} rows written to ${BACKUP}`);

// 2. anonymise + disable
let done = 0;
for (const a of targets) {
  const unusable = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
  const patch = { email: `removed-admin-${a.id}@invalid`, password_hash: unusable };
  if (hasDisabledColumn) patch.disabled_at = new Date().toISOString();
  const { error: upErr } = await supabaseAdmin.from('admin_users').update(patch).eq('id', a.id);
  if (upErr) { console.error(`  FAILED ${a.email}: ${upErr.message}`); process.exitCode = 1; continue; }
  done++;
}
// accounts anonymised earlier but not yet flagged (migration 186 applied later)
if (hasDisabledColumn) {
  const stale = alreadyDone.filter((a) => !a.disabled_at);
  for (const a of stale) await supabaseAdmin.from('admin_users').update({ disabled_at: new Date().toISOString() }).eq('id', a.id);
}
console.log(`deactivated ${done} of ${targets.length}.`);
