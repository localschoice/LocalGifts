/**
 * Fixtures for local-gifts/scripts/verify-w02-w03.mjs: drives the real services against the in-memory Voucher harness (no database, Mollie and email
 * mocked, SUPABASE_URL on a closed port) and writes the real response of each state to JSON, so the browser test renders what the API really returns.
 * Run: node --experimental-test-module-mocks scripts/w02-w03-fixtures.mjs <out.json>
 */
import fs from 'node:fs';
import { db, IDS, mollie, seedBusiness, seedInstance } from '../__tests__/helpers/voucherHarness.js';

const { getSaleDetailForLocation } = await import('../services/business.lg.sales.service.js');
const { getMyGiftDetail } = await import('../controllers/lg.customer.controller.js');
const { redeemGiftInstance } = await import('../services/lg.scan.service.js');
const { executeRefund } = await import('../services/lg.refund.service.js');

const OWNER = { role: 'owner', refundPermission: true };
const CUSTOMER = 'customer-1';
const BUYER = 'lisa.van.der.berg-de-groot@een-heel-lang-domein-voorbeeld.invalid';

seedBusiness();
db.rows('gifts').find((g) => g.id === IDS.gift).image_url = 'https://img.test/value.jpg';
db.rows('gifts').find((g) => g.id === IDS.offer).image_url = 'https://img.test/offer.png';
db.rows('gifts').find((g) => g.id === IDS.offer).title_nl = 'Driegangendiner voor twee personen aan zee';

const value = (cents, over = {}) => seedInstance({
  is_gift: true, recipient_profile_id: CUSTOMER, created_at: '2026-11-02T15:22:00Z', delivered_at: '2026-11-02T15:22:02Z', expires_at: '2028-11-03T22:59:59Z', delivery_mode: 'now',
  recipient_name: 'Ty', recipient_email: 'ty@stub.invalid', personal_message: 'PRIVATE-MESSAGE-FIXTURE', recipient_phone: '+31699999999', buyer_name: 'Liza', buyer_email: 'liza@stub.invalid',
  value_cents: cents, balance_cents: cents, price_paid_cents: cents, voucher_theme: cents >= 9500 ? 'ivory' : 'blue', ...over,
});
const redeem = (g, amount_cents) => redeemGiftInstance({ gift_id_public: g.gift_code, amount_cents, locationId: IDS.location, device: 'fixture' });
const refundActor = { actorId: 'owner-1', actorType: 'business_owner', reason: 'Op verzoek van koper' };
const dated = (id, column, at) => { for (const r of db.rows(id)) if (r[column]) r[column] = at; };

const gifts = {};

gifts.unused = value(10000);

gifts.partial = value(10000, { recipient_email_message_id: 'msg-1', revealed_at: '2026-11-02T16:01:00Z' });
db.seed('gift_delivery_attempts', [{ id: 'd1', gift_instance_id: gifts.partial.id, status: 'sent', created_at: '2026-11-02T15:22:03Z' }]);
await redeem(gifts.partial, 5000);
await redeem(gifts.partial, 4300);
db.rows('gift_redemptions').filter((r) => r.gift_instance_id === gifts.partial.id).forEach((r, i) => { r.redeemed_at = `2026-11-0${4 + i}T18:3${i}:00Z`; });

gifts.redeemed = value(10000, { revealed_at: '2026-11-02T16:01:00Z' });
await redeem(gifts.redeemed, 10000);
db.rows('gift_redemptions').find((r) => r.gift_instance_id === gifts.redeemed.id).redeemed_at = '2026-11-05T19:42:00Z';

gifts.refunded = value(2500, { delivered_at: '2026-11-02T15:22:02Z', recipient_email_message_id: 'msg-2' });
db.seed('gift_delivery_attempts', [{ id: 'd2', gift_instance_id: gifts.refunded.id, status: 'sent', created_at: '2026-11-02T15:22:03Z' }]);
await executeRefund(gifts.refunded.id, refundActor);
dated('gift_refund_attempts', 'resolved_at', '2026-11-02T16:03:00Z');
dated('gift_refund_attempts', 'created_at', '2026-11-02T16:02:00Z');
db.rows('gift_instances').find((r) => r.id === gifts.refunded.id).refunded_at = '2026-11-02T16:03:00Z';

gifts.refund_pending = value(5000);
mollie.createImpl = async (args) => ({ id: 're_p', status: 'pending', metadata: args.metadata });
await executeRefund(gifts.refund_pending.id, refundActor);

gifts.refund_failed = value(5000);
// a confirmed Mollie rejection (4xx): only that fails the refund; an unclear answer stays pending until reconciled (27 Nov rules)
mollie.createImpl = async () => { throw Object.assign(new Error('RAW-PROVIDER-ERROR-FIXTURE'), { statusCode: 422 }); };
await executeRefund(gifts.refund_failed.id, { ...refundActor, reason: null }).catch(() => {});

// Purchase on record, nothing else: no provider id, no attempt, no opening.
gifts.no_history = value(5000, { buyer_name: null, buyer_email: BUYER });

gifts.legacy_refunded = value(10000, {
  gift_code: null, redemption_token: null, voucher_theme: null, status: 'refunded', balance_cents: 0, refunded_amount_cents: 10000, refunded_at: '2026-11-03T09:00:00Z',
});

gifts.delivery_failed = value(5000, { status: 'delivery_failed', delivered_at: null });
db.seed('gift_delivery_attempts', [{ id: 'd3', gift_instance_id: gifts.delivery_failed.id, status: 'failed', created_at: '2026-11-02T15:23:00Z' }]);

gifts.offer = seedInstance({
  type: 'offer', is_gift: true, recipient_profile_id: CUSTOMER, created_at: '2026-11-02T15:22:00Z', delivered_at: '2026-11-02T15:22:02Z', expires_at: '2028-11-03T22:59:59Z',
  reference_value_cents: 7900, voucher_theme: 'burgundy', price_paid_cents: 5900, recipient_name: 'Ty', recipient_email: 'ty@stub.invalid', buyer_name: 'Liza', buyer_email: 'liza@stub.invalid', personal_message: 'PRIVATE-MESSAGE-FIXTURE',
});

gifts.one_year = value(10000, { expires_at: '2027-11-02T22:59:59Z' });

async function customerDetail(g) {
  let body;
  const res = { status() { return this; }, json(b) { body = b; return this; } };
  await getMyGiftDetail({ params: { instanceId: g.id }, customer: { customerId: CUSTOMER } }, res);
  return body;
}

const out = { sales: {}, myGifts: {}, secrets: {} };
for (const [name, g] of Object.entries(gifts)) {
  out.sales[name] = await getSaleDetailForLocation(g.id, IDS.location, OWNER);
  out.myGifts[name] = await customerDetail(g);
  out.secrets[name] = { gift_code: g.gift_code, redemption_token: g.redemption_token, legacy_id: g.gift_code ? null : g.gift_id_public };
}
out.salesStaff = { partial: await getSaleDetailForLocation(gifts.partial.id, IDS.location, { role: 'staff' }) };
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
console.log(`wrote ${Object.keys(gifts).length} states to ${process.argv[2]}`);
