/**
 * Real partial redemption of a throwaway Value gift -> the "You've used €20 of your Gift" email is sent.
 *   node scripts/verify-balance-email.mjs you@example.com [en|nl]
 * Also writes scripts/_email-balance.png (a render of the same email). Cleans up the throwaway gift.
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { redeemGiftInstance } from '../services/lg.scan.service.js';
import { buildBalanceUpdateHtml } from '../lib/email.balanceUpdate.js';

const to = process.argv[2];
const locale = process.argv[3] || 'en';
if (!to) { console.error('Pass a recipient address'); process.exit(1); }

const { data: gift } = await supabaseAdmin.from('gifts').select('id, location_id, locations!inner(active, partner_id, name, images, city:cities(name))').eq('status', 'published').eq('type', 'value').eq('availability_state', 'live').eq('locations.active', true).not('locations.images', 'is', null).limit(1).maybeSingle();
const publicId = crypto.randomBytes(9).toString('base64url').slice(0, 12);
const ins = await supabaseAdmin.from('gift_instances').insert({
  gift_id_public: publicId, secure_token: crypto.randomBytes(32).toString('hex'), gift_template_id: gift.id, location_id: gift.location_id,
  type: 'value', value_cents: 5000, balance_cents: 5000, price_paid_cents: 5000, buyer_email: 'delivered+bal-buyer@resend.dev', buyer_name: 'Alex',
  recipient_email: to, recipient_name: 'Talha', is_gift: true, status: 'delivered', delivery_mode: 'now', delivered_at: new Date().toISOString(),
}).select('id').single();
if (ins.error) throw ins.error;
try {
  const r = await redeemGiftInstance({ gift_id_public: publicId, amount_cents: 2000, locationId: gift.location_id, device: 'balance email test', actor: { partnerId: gift.locations.partner_id, actorId: null, actorType: 'system' } });
  console.log('redeem:', r.result, r.instance?.status, 'balance', r.instance?.balance_cents);
  await new Promise((res) => setTimeout(res, 6000)); // the email is sent in the background

  const html = buildBalanceUpdateHtml({
    locale, businessName: gift.locations.name, city: gift.locations.city?.name ?? null,
    thumbUrl: (gift.locations.images ?? []).find((u) => /^https?:/.test(u)) ?? null, usedCents: 2000, remainingCents: 3000,
    viewUrl: 'http://localhost:3000/my-gifts/x', helpUrl: 'http://localhost:3000/support',
  });
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 420, height: 900 }, deviceScaleFactor: 2 })).newPage();
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.screenshot({ path: new URL('./_email-balance.png', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), fullPage: true });
  await browser.close();
} finally {
  await supabaseAdmin.from('gift_redemptions').delete().eq('gift_instance_id', ins.data.id);
  await supabaseAdmin.from('gift_instances').delete().eq('id', ins.data.id);
}
process.exit(0);
