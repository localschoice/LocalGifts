/**
 * scripts/report-video-storage.js
 *
 * #52 client answer 10: videos are kept long term (never deleted automatically) and "storage and operating costs must be monitored".
 * Prints how many validated videos exist, their total size, the growth per month and a rough monthly storage cost, so the policy can be
 * discussed with the client if it ever becomes a significant financial, technical or legal issue.
 * The price per GB is an ASSUMPTION (Supabase Pro list price, USD 0.021 per GB per month, overage beyond the plan quota); change PRICE_PER_GB.
 *
 * Usage (from BACKEND/): node scripts/report-video-storage.js
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const PRICE_PER_GB = 0.021;
const rows = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await supabaseAdmin.from('gift_video_assets').select('size_bytes, duration_seconds, created_at').range(from, from + 999);
  if (error) throw error;
  rows.push(...data);
  if (data.length < 1000) break;
}
const gb = (b) => b / 1024 / 1024 / 1024;
const total = rows.reduce((a, r) => a + Number(r.size_bytes), 0);
const byMonth = {};
for (const r of rows) { const m = r.created_at.slice(0, 7); byMonth[m] ??= { n: 0, bytes: 0 }; byMonth[m].n++; byMonth[m].bytes += Number(r.size_bytes); }
console.log(`videos: ${rows.length}, total ${gb(total).toFixed(3)} GB, average ${(rows.length ? total / rows.length / 1024 / 1024 : 0).toFixed(1)} MB each`);
console.log(`rough storage cost: USD ${(gb(total) * PRICE_PER_GB).toFixed(2)} per month at USD ${PRICE_PER_GB}/GB (assumption)`);
console.log('per month:'); for (const [m, v] of Object.entries(byMonth).sort()) console.log(`  ${m}: ${v.n} videos, ${gb(v.bytes).toFixed(3)} GB`);
console.log('Worst case per video: 100 MB. 1,000 videos at the limit = 100 GB = about USD 2.10 per month.');
process.exit(0);
