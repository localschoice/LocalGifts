import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../.env') });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

/**
 * Full seed for `lg_cms_content` — TASK 32R follow-up (2026-09-06), at
 * direct user request: the CMS is meant to be a REAL, complete source the
 * app reads from live, not a ~11-key sample covering a fraction of the
 * app's real copy (the previous version of this script) — that gap was
 * exactly the original TASK 33 problem this project already diagnosed
 * (Dutch coverage depending on someone manually populating CMS rows key by
 * key, silently falling back to English wherever a row was missing).
 *
 * Source of truth: `local-gifts/src/lib/i18n/{en,nl}.js` — the SAME 201
 * keys, both locales, imported directly (not retyped by hand) so this seed
 * can never drift from what the static dictionary already has. Run this
 * again any time those files change to keep the CMS in sync.
 *
 * `content_type` is 'text' for everything here — none of these are
 * richtext/url/email values (real distinct content_types this table's own
 * schema already supports, just not needed by any of these 201 keys).
 */
import en from '../../local-gifts/src/lib/i18n/en.js';
import nl from '../../local-gifts/src/lib/i18n/nl.js';

function buildRows() {
  const rows = [];
  for (const [key, value] of Object.entries(en)) {
    rows.push({ key, locale: 'en', value, content_type: 'text' });
  }
  for (const [key, value] of Object.entries(nl)) {
    rows.push({ key, locale: 'nl', value, content_type: 'text' });
  }
  return rows;
}

async function seedLgCms() {
  const rows = buildRows();
  console.log(`Seeding ${rows.length} LG CMS rows (${Object.keys(en).length} keys x 2 locales)...`);

  // Batch upserts — one row per (key, locale) via the table's own UNIQUE
  // constraint, so re-running this script is a safe, idempotent full
  // resync, not an ever-growing table.
  const BATCH_SIZE = 200;
  let failed = 0;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);
    const { error } = await supabase
      .from('lg_cms_content')
      .upsert(batch, { onConflict: 'key,locale' });

    if (error) {
      console.error(`Batch ${i / BATCH_SIZE + 1} failed:`, error.message);
      failed += batch.length;
    } else {
      console.log(`  batch ${i / BATCH_SIZE + 1}: ${batch.length} rows upserted`);
    }
  }

  if (failed > 0) {
    console.error(`${failed} rows failed to seed.`);
    process.exit(1);
  }
  console.log(`LG CMS content seeded successfully — ${rows.length} rows.`);
}

seedLgCms().catch((err) => {
  console.error(err);
  process.exit(1);
});
