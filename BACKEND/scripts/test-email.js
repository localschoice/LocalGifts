/**
 * scripts/test-email.js
 *
 * Developer test script — sends a real pass confirmation email using the
 * most recently created pass row from Supabase (your seeded test data).
 *
 * Usage:
 *   node scripts/test-email.js <recipient-email> [locale]
 *
 * Examples:
 *   node scripts/test-email.js you@example.com nl
 *   node scripts/test-email.js you@example.com en
 *   node scripts/test-email.js you@example.com       ← defaults to 'nl'
 *
 * What it does:
 *   1. Reads the most recently created pass from the passes table
 *   2. Calls sendPassConfirmationEmail with real values from that row
 *   3. Logs the result (messageId + Ethereal preview URL if applicable)
 */

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { sendPassConfirmationEmail } from '../lib/email.js';

// ─── CLI arguments ────────────────────────────────────────────────────────────

const to     = process.argv[2];
const locale = process.argv[3] || 'nl';

if (!to || !to.includes('@')) {
  console.error('❌  Error: a valid recipient email address is required.');
  console.error('   Usage: node scripts/test-email.js you@example.com [nl|en]');
  process.exit(1);
}

if (!['nl', 'en'].includes(locale)) {
  console.error(`❌  Error: locale must be 'nl' or 'en', got '${locale}'.`);
  console.error('   Usage: node scripts/test-email.js you@example.com [nl|en]');
  process.exit(1);
}

// ─── Supabase client (service role) ──────────────────────────────────────────

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌  Error: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// ─── Test ─────────────────────────────────────────────────────────────────────

async function testEmail() {
  const { data: pass, error } = await supabase
    .from('passes')
    .select('pass_id, secure_token, pass_type, expiration_date')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('❌  Supabase fetch error:', error.message);
    process.exit(1);
  }

  if (!pass) {
    console.error('❌  No passes found in the database. Run: node scripts/seed-pass.js 3weeks');
    process.exit(1);
  }

  const divider = '─'.repeat(50);
  console.log('');
  console.log('📧  Sending test email...');
  console.log(divider);
  console.log(`to:              ${to}`);
  console.log(`locale:          ${locale}`);
  console.log(`pass_id:         ${pass.pass_id}`);
  console.log(`pass_type:       ${pass.pass_type}`);
  console.log(`expiration_date: ${pass.expiration_date}`);
  console.log(divider);

  const result = await sendPassConfirmationEmail({
    to,
    name:            'Test User',
    pass_id:         pass.pass_id,
    secure_token:    pass.secure_token,
    pass_type:       pass.pass_type,
    expiration_date: pass.expiration_date,
    locale,
  });

  console.log('');
  console.log('✅  Email sent');
  console.log(divider);
  console.log(`messageId:   ${result.messageId}`);
  if (result.previewUrl) {
    console.log(`preview URL: ${result.previewUrl}`);
    console.log('             ↑ Open this in your browser to preview the email');
  }
  console.log(divider);
  console.log('');
}

testEmail().catch((err) => {
  console.error('❌  Unexpected error:', err.message);
  process.exit(1);
});
