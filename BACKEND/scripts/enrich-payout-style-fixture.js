import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';

const f = JSON.parse(process.argv[2]);
const RUN = f.runId;

await supabaseAdmin.from('partner_payout_details').insert({
  partner_id: f.partnerId, account_holder_name: '[SMOKE TEST] Owner', iban: 'NL91ABNA0417164300', bank_name: 'ABN AMRO',
  verification_status: 'verified', verified_at: new Date().toISOString(),
});

// Redeemed instance -> payable.
const idA = crypto.randomBytes(9).toString('base64url').slice(0, 12);
const { data: instA } = await supabaseAdmin.from('gift_instances').insert({
  gift_id_public: idA, secure_token: crypto.randomBytes(32).toString('hex'), gift_template_id: f.giftId, location_id: f.locationId,
  type: 'value', buyer_email: `delivered+style-a-${RUN}@resend.dev`, is_gift: false, value_cents: 2500, balance_cents: 2500,
  price_paid_cents: 2500, status: 'delivered', delivered_at: new Date().toISOString(),
}).select().single();
await redeemGiftInstance({ gift_id_public: idA, amount_cents: 2500, locationId: f.locationId, actor: { partnerId: null, actorId: null, actorType: 'business_owner' } });

// Unredeemed instance.
const idB = crypto.randomBytes(9).toString('base64url').slice(0, 12);
await supabaseAdmin.from('gift_instances').insert({
  gift_id_public: idB, secure_token: crypto.randomBytes(32).toString('hex'), gift_template_id: f.giftId, location_id: f.locationId,
  type: 'value', buyer_email: `delivered+style-b-${RUN}@resend.dev`, is_gift: false, value_cents: 2500, balance_cents: 2500,
  price_paid_cents: 2500, status: 'delivered', delivered_at: new Date().toISOString(),
});

// A past, paid batch.
const { data: batch } = await supabaseAdmin.from('lg_payout_batches').insert({
  partner_id: f.partnerId, status: 'paid', gross_cents: 5000, commission_cents: 0, payable_cents: 5000,
  period_from: new Date(Date.now() - 30 * 86400000).toISOString(), period_to: new Date(Date.now() - 20 * 86400000).toISOString(),
  reference: 'NL-REF-88213', paid_at: new Date(Date.now() - 18 * 86400000).toISOString(),
}).select().single();

console.log(JSON.stringify({ instA: instA.id, batchId: batch.id }));
