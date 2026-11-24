/**
 * scripts/verify-business-verify-routing.mjs
 * A business account that confirms its email must land in the BUSINESS app (its own onboarding), not the customer
 * onboarding. Registers a real business, builds its real verification link, opens it in a browser, and removes the data.
 */
import 'dotenv/config';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';
const API = 'http://localhost:3001', APP = 'http://localhost:3000', RUN = Date.now();
const email = `bv-verify-${RUN}@example.com`, password = 'TestPass123!';
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const reg = await (await fetch(`${API}/api/business/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ownerName: '[SMOKE TEST] BV', email, password, businessName: `[SMOKE TEST] BV Biz ${RUN}`, category: 'Eat & Drink', address: '1 St, Haarlem', phone: '+31201234567', lat: 52.38, lng: 4.63, locale: 'nl', termsAccepted: true }) })).json();
check('business registers', !!reg.partnerId, JSON.stringify(reg));
const link = await supabaseAdmin.auth.admin.generateLink({ type: 'signup', email, password });
const hash = link.data?.properties?.hashed_token;
check('verification token built', !!hash, JSON.stringify(link.error));
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
try {
  await p.goto(`${APP}/auth/verified?token_hash=${hash}&type=signup`, { waitUntil: 'domcontentloaded' });
  await p.waitForURL(/\/business|\/onboarding/, { timeout: 60000 });
  await p.waitForTimeout(2500);
  check('lands in the business app (not the customer onboarding)', /\/business/.test(p.url()) && !/^http:\/\/localhost:3000\/onboarding/.test(p.url()), p.url());
} catch (e) { check('verification redirect', false, e.message.split('\n')[0] + ' ' + p.url()); }
await b.close();
await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', reg.partnerId);
await supabaseAdmin.from('business_capabilities').delete().eq('partner_id', reg.partnerId);
const { data: l } = await supabaseAdmin.from('locations').select('id').eq('partner_id', reg.partnerId); for (const x of l ?? []) await supabaseAdmin.from('locations').delete().eq('id', x.id);
await supabaseAdmin.from('partners').delete().eq('id', reg.partnerId); await supabaseAdmin.auth.admin.deleteUser(reg.profileId);
console.log(`\n${pass} passed, ${fail} failed`);
