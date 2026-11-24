/**
 * scripts/seed-test-data.js
 *
 * Seeds a complete, realistic test dataset for manual Postman testing.
 *
 * What it creates:
 *   1. Admin user          (talha@localstest.com / Test1234!)
 *   2. Two customers       (alice — the referrer, bob — the buyer)
 *   3. Alice's pass        (3weeks, active — alice will share her referral link)
 *   4. A partner           (Café De Hoek)
 *   5. A location          (Café De Hoek with full fields)
 *   6. Three deals         (one per deal slot on that location)
 *   7. Bob's pass          (3days, referred by alice — tests the referral chain)
 *      ↳ referral row      (250 credit_cents on alice's pass)
 *
 * At the end it prints a full Postman cheat-sheet: every value you need
 * to copy-paste into requests.
 *
 * Usage:
 *   node scripts/seed-test-data.js
 *
 * Safe to re-run — uses upsert / ON CONFLICT where possible.
 * To start fresh: truncate the tables in Supabase and re-run.
 */

import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { nanoid } from 'nanoid';
import { createClient } from '@supabase/supabase-js';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';
import { addDays, addMonths } from 'date-fns';

// ─── Config ───────────────────────────────────────────────────────────────────

const TIMEZONE   = 'Europe/Amsterdam';
const APP_URL    = process.env.APP_URL || 'http://localhost:3001';
const SALT_ROUNDS = 10;

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌  SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
  process.exit(1);
}

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildPassDates(pass_type) {
  const nowUtc       = new Date();
  const nowAmsterdam = toZonedTime(nowUtc, TIMEZONE);

  let expiryAmsterdam;
  switch (pass_type) {
    case '3days':   expiryAmsterdam = addDays(nowAmsterdam, 3);   break;
    case '3weeks':  expiryAmsterdam = addDays(nowAmsterdam, 21);  break;
    case '3months': expiryAmsterdam = addMonths(nowAmsterdam, 3); break;
  }

  return {
    activation_date: fromZonedTime(nowAmsterdam, TIMEZONE).toISOString(),
    expiration_date: fromZonedTime(expiryAmsterdam, TIMEZONE).toISOString(),
  };
}

function divider(label) {
  const line = '─'.repeat(56);
  console.log('');
  if (label) console.log(`  ${label}`);
  console.log(line);
}

async function insert(table, row, conflictCol) {
  const q = db.from(table);
  const op = conflictCol
    ? q.upsert(row, { onConflict: conflictCol, ignoreDuplicates: false })
    : q.insert(row);

  const { data, error } = await op.select().single();
  if (error) {
    console.error(`❌  Insert into "${table}" failed:`, error.message);
    process.exit(1);
  }
  return data;
}

// ─── Seed ─────────────────────────────────────────────────────────────────────

async function seed() {
  console.log('');
  console.log('🌱  Seeding test data for Locals Choice...');

  // ── 1. Admin user ──────────────────────────────────────────────────────────
  const adminEmail    = 'talha@localstest.com';
  const adminPassword = 'Test1234!';
  const adminHash     = await bcrypt.hash(adminPassword, SALT_ROUNDS);

  const admin = await insert('admin_users',
    { email: adminEmail, password_hash: adminHash },
    'email'
  );

  // ── 2. Alice — the referrer customer ──────────────────────────────────────
  const aliceEmail    = 'alice@localstest.com';
  const alicePassword = 'Alice1234!';
  const aliceHash     = await bcrypt.hash(alicePassword, SALT_ROUNDS);
  const aliceRefCode  = nanoid(8);

  const alice = await insert('customers',
    {
      email:              aliceEmail,
      password_hash:      aliceHash,
      name:               'Alice Tester',
      locale:             'en',
      referral_code:      aliceRefCode,
      total_referrals:    0,
      total_credit_earned: 0,
    },
    'email'
  );

  // ── 3. Bob — the buyer (will be referred by alice) ────────────────────────
  const bobEmail    = 'bob@localstest.com';
  const bobPassword = 'Bob12345!';
  const bobHash     = await bcrypt.hash(bobPassword, SALT_ROUNDS);
  const bobRefCode  = nanoid(8);

  const bob = await insert('customers',
    {
      email:              bobEmail,
      password_hash:      bobHash,
      name:               'Bob Buyer',
      locale:             'nl',
      referral_code:      bobRefCode,
      total_referrals:    0,
      total_credit_earned: 0,
    },
    'email'
  );

  // ── 4. Alice's pass (3 weeks, linked to her customer account) ─────────────
  const alicePassId     = nanoid(12);
  const aliceToken      = crypto.randomBytes(32).toString('hex');
  const alicePassDates  = buildPassDates('3weeks');
  const alicePassName   = '3 Weeks Pass';
  const alicePassDesc   = 'Valid for 3 weeks at all participating businesses.';

  const alicePass = await insert('passes', {
    pass_id:           alicePassId,
    secure_token:      aliceToken,
    customer_id:       alice.id,
    pass_type:         '3weeks',
    name:              alicePassName,
    description:       alicePassDesc,
    price_cents:       1999,
    status:            'active',
    activation_date:   alicePassDates.activation_date,
    expiration_date:   alicePassDates.expiration_date,
    terms_accepted_at: new Date().toISOString(),
    referral_link:     `${APP_URL}/ref/${alicePassId}`,
  });

  // ── 5. Partner — Café De Hoek ─────────────────────────────────────────────
  const partnerRefCode = nanoid(10);

  const partner = await insert('partners', {
    name:           'Café De Hoek',
    email:          'owner@cafedehoek.nl',
    referral_code:  partnerRefCode,
    total_referrals: 0,
    active:         true,
  });

  // ── 6. Location — Café De Hoek ────────────────────────────────────────────
  const location = await insert('locations', {
    slug:           'cafe-de-hoek',
    name:           'Café De Hoek',
    category:       'Bar & Café',
    description_nl: 'Een gezellig café in het hart van de stad met dagelijkse specials.',
    description_en: 'A cosy café in the heart of the city with daily specials.',
    address:        'Hoekstraat 12',
    city:           'Amsterdam',
    coordinates:    { lat: 52.3676, lng: 4.9041 },
    opening_hours:  {
      monday:    '08:00–22:00',
      tuesday:   '08:00–22:00',
      wednesday: '08:00–22:00',
      thursday:  '08:00–23:00',
      friday:    '08:00–00:00',
      saturday:  '09:00–00:00',
      sunday:    '10:00–20:00',
    },
    contact: {
      phone: '+31 20 123 4567',
      email: 'hello@cafedehoek.nl',
    },
    website: 'https://cafedehoek.nl',
    images:  [],
    active:  true,
  });

  // ── 7. Three deals on that location ───────────────────────────────────────
  // We insert individually — position UNIQUE constraint means we can't bulk insert.

  const deal1 = await insert('deals', {
    location_id:     location.id,
    position:        1,
    title:           '€10 off when you spend €25',
    description:     'Receive €10 discount after spending €25 or more.',
    spend_threshold: 25.00,
    trigger_moment:  'after payment',
    benefit:         '€10 discount',
    active:          true,
  });

  const deal2 = await insert('deals', {
    location_id:     location.id,
    position:        2,
    title:           'Free dessert when you spend €40',
    description:     'Get one free dessert of your choice after spending €40.',
    spend_threshold: 40.00,
    trigger_moment:  'after payment',
    benefit:         'one free dessert',
    active:          true,
  });

  const deal3 = await insert('deals', {
    location_id:     location.id,
    position:        3,
    title:           'Early bird: €10 off with €25 spend',
    description:     'Spend €25 between 08:00–10:00 and get €10 off.',
    spend_threshold: 25.00,
    trigger_moment:  'early birds 08:00–10:00',
    benefit:         '€10 discount',
    active:          true,
  });

  // ── 8. Bob's pass — referred by alice ─────────────────────────────────────
  const bobPassId    = nanoid(12);
  const bobToken     = crypto.randomBytes(32).toString('hex');
  const bobPassDates = buildPassDates('3days');

  const bobPass = await insert('passes', {
    pass_id:              bobPassId,
    secure_token:         bobToken,
    customer_id:          bob.id,
    pass_type:            '3days',
    name:                 '3 Days Pass',
    description:          'Valid for 3 days at all participating businesses.',
    price_cents:          999,
    status:               'active',
    activation_date:      bobPassDates.activation_date,
    expiration_date:      bobPassDates.expiration_date,
    terms_accepted_at:    new Date().toISOString(),
    referral_link:        `${APP_URL}/ref/${bobPassId}`,
    referred_by_pass_id:  alicePass.id,   // ← alice referred bob
  });

  // ── 9. Referral row — alice earns €2.50 for bob's purchase ────────────────
  const referral = await insert('referrals', {
    referrer_pass_id: alicePass.id,
    referred_pass_id: bobPass.id,
    credit_cents:     250,
  });

  // ─── Print cheat-sheet ────────────────────────────────────────────────────

  divider('LOCALS CHOICE — TEST DATA CHEAT SHEET');

  console.log('');
  console.log('  BASE URL: http://localhost:3001');
  console.log('');

  divider('1. ADMIN');
  console.log(`  email:     ${adminEmail}`);
  console.log(`  password:  ${adminPassword}`);
  console.log('');
  console.log('  POST /api/admin/login');
  console.log('  Body: { "email": "talha@localstest.com", "password": "Test1234!" }');
  console.log('  → Copy the token from the response cookie or body for admin requests.');

  divider('2. CUSTOMER — ALICE (the referrer)');
  console.log(`  id:                    ${alice.id}`);
  console.log(`  email:                 ${aliceEmail}`);
  console.log(`  password:              ${alicePassword}`);
  console.log(`  customer.referral_code ${aliceRefCode}  ← NOT used for pass referrals`);
  console.log('');
  console.log('  POST /api/auth/login');
  console.log(`  Body: { "email": "${aliceEmail}", "password": "${alicePassword}" }`);

  divider('3. ALICE\'S PASS (3 Weeks — Active)');
  console.log(`  pass_id:       ${alicePassId}  ← USE THIS as referral_code in checkout`);
  console.log(`  secure_token:  ${aliceToken}`);
  console.log(`  referral_link: ${APP_URL}/ref/${alicePassId}`);
  console.log('');
  console.log('  GET /api/pass/' + aliceToken);
  console.log('  → Returns: pass details, QR code (base64), referral_link,');
  console.log('             total_referrals: 1, total_credit_cents: 250');
  console.log('');
  console.log('  GET /api/validate/' + alicePassId);
  console.log('  → Returns: { valid: true, status: "Active" }');

  divider('4. CUSTOMER — BOB (the buyer, referred by alice)');
  console.log(`  id:            ${bob.id}`);
  console.log(`  email:         ${bobEmail}`);
  console.log(`  password:      ${bobPassword}`);
  console.log(`  referral_code: ${bobRefCode}`);

  divider('5. BOB\'S PASS (3 Days — referred by Alice)');
  console.log(`  pass_id:       ${bobPassId}`);
  console.log(`  secure_token:  ${bobToken}`);
  console.log(`  referral_link: ${APP_URL}/ref/${bobPassId}`);
  console.log('');
  console.log('  GET /api/pass/' + bobToken);
  console.log('  → Returns: pass details, total_referrals: 0, total_credit_cents: 0');
  console.log('             (bob has not referred anyone yet)');
  console.log('');
  console.log('  GET /api/validate/' + bobPassId);
  console.log('  → Returns: { valid: true, status: "Active" }');

  divider('6. REFERRAL — WHERE CREDIT IS STORED');
  console.log(`  referral row id:   ${referral.id}`);
  console.log(`  referrer_pass_id:  ${alicePass.id}   (alice\'s internal UUID)`);
  console.log(`  referred_pass_id:  ${bobPass.id}   (bob\'s internal UUID)`);
  console.log(`  credit_cents:      250   (= €2.50)`);
  console.log('');
  console.log('  ✅  To verify in Supabase:');
  console.log('      Table: referrals');
  console.log('      Filter: referrer_pass_id = ' + alicePass.id);
  console.log('');
  console.log('  ✅  To verify via API:');
  console.log('      GET /api/pass/' + aliceToken);
  console.log('      Look for: total_referrals: 1, total_credit_cents: 250');
  console.log('');
  console.log('  ✅  To verify via admin:');
  console.log('      GET /api/admin/customers/' + alice.id);
  console.log('      Look for: referral_history array with one entry, credit_cents: 250');

  divider('7. PARTNER — CAFÉ DE HOEK');
  console.log(`  id:             ${partner.id}`);
  console.log(`  name:           Café De Hoek`);
  console.log(`  referral_code:  ${partnerRefCode}`);
  console.log(`  referral_link:  ${APP_URL}/ref/partner/${partnerRefCode}`);
  console.log('');
  console.log('  GET /api/partner/' + partnerRefCode);
  console.log('  → Public endpoint, no auth. Returns partner name + referral_link.');

  divider('8. LOCATION — CAFÉ DE HOEK');
  console.log(`  id:    ${location.id}`);
  console.log(`  slug:  cafe-de-hoek`);
  console.log('');
  console.log('  Deals:');
  console.log(`    [1] ${deal1.id}  — "${deal1.title}"`);
  console.log(`    [2] ${deal2.id}  — "${deal2.title}"`);
  console.log(`    [3] ${deal3.id}  — "${deal3.title}"`);

  divider('POSTMAN QUICK REFERENCE');
  console.log('');
  console.log('  All admin routes need: Authorization: Bearer <admin_token>');
  console.log('  Customer routes need:  Authorization: Bearer <customer_token>');
  console.log('  Public routes:         no auth header needed');
  console.log('');
  console.log('  ── Membership flow ────────────────────────────────────────');
  console.log('  POST /api/auth/register          body: name,email,password');
  console.log('  POST /api/auth/login             body: email,password');
  console.log('  GET  /api/customer/me            (requires customer token)');
  console.log('  POST /api/auth/logout            (requires customer token)');
  console.log('');
  console.log('  ── Pass flow ───────────────────────────────────────────────');
  console.log('  POST /api/checkout               body: name,email,pass_type,terms_accepted_at,locale');
  console.log('  GET  /api/pass/:secure_token     public, no auth');
  console.log('  GET  /api/validate/:pass_id      public, no auth (QR scan)');
  console.log('');
  console.log('  ── Referral flow ───────────────────────────────────────────');
  console.log('  GET  /api/pass/' + aliceToken + '   → see alice\'s credit');
  console.log('  POST /api/checkout  body: { ...fields, referral_code: "' + alicePassId + '" }');
  console.log('                      → triggers referral attribution via webhook');
  console.log('');
  console.log('  ── Admin routes ────────────────────────────────────────────');
  console.log('  POST   /api/admin/login');
  console.log('  GET    /api/admin/passes');
  console.log('  GET    /api/admin/passes/:id');
  console.log('  POST   /api/admin/passes/:id/resend-email');
  console.log('  GET    /api/admin/customers');
  console.log('  GET    /api/admin/customers/:id      ← referral_history here');
  console.log('  POST   /api/admin/partners           body: { name, email }');
  console.log('  GET    /api/admin/partners');
  console.log('  GET    /api/admin/partners/:id       ← partner referral_history here');
  console.log('  PATCH  /api/admin/partners/:id/toggle');
  console.log('');
  console.log('  ── Locations & deals ───────────────────────────────────────');
  console.log('  GET    /api/admin/locations');
  console.log('  POST   /api/admin/locations          body: see location fields');
  console.log('  PUT    /api/admin/locations/:id');
  console.log('  PATCH  /api/admin/locations/:id/toggle');
  console.log('  POST   /api/admin/locations/:id/images     (multipart/form-data, field: image)');
  console.log('  DELETE /api/admin/locations/:id/images     body: { url }');
  console.log('  GET    /api/admin/locations/:locationId/deals');
  console.log('  POST   /api/admin/locations/:locationId/deals');
  console.log('  PUT    /api/admin/locations/:locationId/deals/:dealId');
  console.log('  PATCH  /api/admin/locations/:locationId/deals/:dealId/toggle');
  console.log('');
  console.log('  ── Inquiry & contact ───────────────────────────────────────');
  console.log('  POST /api/inquiry    body: { business_name,contact_name,email,message,source }');
  console.log('                       source: "partner" | "general"');
  console.log('  POST /api/contact    body: { name,email,message }');
  console.log('  GET  /api/admin/inquiries?source=partner&read=false   (admin)');
  console.log('  GET  /api/admin/contact                               (admin)');

  divider('SEED COMPLETE');
  console.log('');
}

seed().catch((err) => {
  console.error('❌  Unexpected error:', err.message);
  process.exit(1);
});
