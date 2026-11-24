/**
 * scripts/seed-pass.js
 *
 * Developer seed script — inserts a test passes row directly into Supabase.
 * Bypasses the payment flow entirely. For local development and testing only.
 *
 * Usage:
 *   node scripts/seed-pass.js <pass_type>
 *
 * Supported pass_type values: 3days | 3weeks | 3months
 *
 * Example:
 *   node scripts/seed-pass.js 3weeks
 */

import 'dotenv/config';
import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { nanoid } from 'nanoid';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';
import { addDays, addMonths, formatISO } from 'date-fns';

// ─── Constants ───────────────────────────────────────────────────────────────

const TIMEZONE = 'Europe/Amsterdam';
const VALID_PASS_TYPES = ['3days', '3weeks', '3months'];

// ─── CLI Argument Validation ─────────────────────────────────────────────────

const passType = process.argv[2];

if (!passType) {
  console.error('❌  Error: pass_type argument is required.');
  console.error('   Usage: node scripts/seed-pass.js <pass_type>');
  console.error(`   Supported values: ${VALID_PASS_TYPES.join(', ')}`);
  process.exit(1);
}

if (!VALID_PASS_TYPES.includes(passType)) {
  console.error(`❌  Error: Invalid pass_type "${passType}".`);
  console.error(`   Supported values: ${VALID_PASS_TYPES.join(', ')}`);
  process.exit(1);
}

// ─── Supabase Client (Service Role) ──────────────────────────────────────────

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    '❌  Error: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env'
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// ─── Date Helpers ─────────────────────────────────────────────────────────────

/**
 * Returns the current moment expressed in the Amsterdam timezone,
 * then converts it back to a UTC Date so arithmetic stays correct.
 */
function nowInAmsterdam() {
  const utcNow = new Date();
  // toZonedTime gives a Date whose local-time fields reflect Amsterdam time
  return toZonedTime(utcNow, TIMEZONE);
}

/**
 * Calculates the expiration date based on pass_type.
 * @param {Date} activationDate - Activation date in Amsterdam timezone
 * @param {string} type - One of '3days' | '3weeks' | '3months'
 * @returns {Date} Expiration date
 */
function calculateExpiration(activationDate, type) {
  switch (type) {
    case '3days':
      return addDays(activationDate, 3);
    case '3weeks':
      return addDays(activationDate, 21);
    case '3months':
      return addMonths(activationDate, 3);
  }
}

/**
 * Converts a zoned Date back to a UTC ISO string for storage as timestamptz.
 * @param {Date} zonedDate - Date returned by toZonedTime / date arithmetic
 * @returns {string} UTC ISO 8601 string
 */
function toUTCString(zonedDate) {
  // fromZonedTime interprets the date's local fields as Amsterdam time
  // and returns the equivalent UTC Date
  const utcDate = fromZonedTime(zonedDate, TIMEZONE);
  return formatISO(utcDate);
}

// ─── Seed Logic ───────────────────────────────────────────────────────────────

async function seedPass() {
  // 1. Generate identifiers
  const passId = nanoid(12);
  const secureToken = crypto.randomBytes(32).toString('hex');

  // 2. Calculate dates
  const activationZoned = nowInAmsterdam();
  const expirationZoned = calculateExpiration(activationZoned, passType);
  const termsAcceptedAt = new Date().toISOString();

  const activationISO = toUTCString(activationZoned);
  const expirationISO = toUTCString(expirationZoned);

  // 3. Generate referral link
  // Uses PUBLIC pass_id — safe to share. Pattern: APP_URL + '/ref/' + pass_id
  const appUrl = process.env.APP_URL || 'http://localhost:3001';
  const referralLink = `${appUrl}/ref/${passId}`;

  // 4. Build the row
  const row = {
    pass_id: passId,
    secure_token: secureToken,
    pass_type: passType,
    status: 'active',
    activation_date: activationISO,
    expiration_date: expirationISO,
    terms_accepted_at: termsAcceptedAt,
    referral_link: referralLink,
  };

  // 4. Insert into Supabase
  const { data, error } = await supabase
    .from('passes')
    .insert(row)
    .select()
    .single();

  if (error) {
    console.error('❌  Supabase insert failed:', error.message);
    process.exit(1);
  }

  // 5. Print developer summary
  const divider = '─'.repeat(50);

  console.log('');
  console.log('✅  Test pass created');
  console.log(divider);
  console.log(`pass_type:        ${passType}`);
  console.log(`pass_id:          ${passId}          ← use in: GET /api/validate/${passId}`);
  console.log(`secure_token:     ${secureToken}`);
  console.log(`                                     ← use in: GET /api/pass/${secureToken}`);
  console.log(`referral_link:    ${referralLink}`);
  console.log(`                                     ← share this to earn referral credit`);
  console.log(`activation:       ${activationISO}`);
  console.log(`expiry:           ${expirationISO}`);
  console.log(divider);
  console.log('');
  console.log('Supabase insert query (run this to re-create manually):');
  console.log('');
  console.log(
    `INSERT INTO passes (pass_id, secure_token, pass_type, status, activation_date, expiration_date, terms_accepted_at, referral_link)\n` +
    `VALUES ('${passId}', '${secureToken}', '${passType}', 'active', '${activationISO}', '${expirationISO}', '${termsAcceptedAt}', '${referralLink}');`
  );
  console.log('');
}

seedPass().catch((err) => {
  console.error('❌  Unexpected error:', err.message);
  process.exit(1);
});
