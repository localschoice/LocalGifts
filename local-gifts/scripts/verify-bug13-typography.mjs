// Review #13 - global typography. Scans real pages (customer, business, onboarding, public, admin) and checks:
//  * every visible text node renders in the native system stack (no web font)
//  * only weights 400 / 500 / 600 exist
//  * no web font was downloaded (no fonts.gstatic / fonts.googleapis request, no loaded FontFace)
//  * no horizontal overflow / clipped text on mobile (360) and desktop (1280), NL and EN
// Usage: node scripts/verify-bug13-typography.mjs   (local-gifts :3000, backend :3001, admin :3002 optional)
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/\r$/, ''); }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = 'http://localhost:3000', API = 'http://localhost:3001', ADMIN = 'http://localhost:3002';
let pass = 0, fail = 0;
const failures = [];
const check = (n, ok, x = '') => { if (ok) pass++; else { fail++; failures.push(n + (x ? ' - ' + x : '')); console.log(`  FAIL ${n}${x ? ' - ' + String(x).slice(0, 200) : ''}`); } };

const SCAN = () => {
  const out = { badFamily: new Map(), badWeight: new Map(), weights: {}, overflow: false, docW: 0, vw: innerWidth, clipped: [], webFonts: [] };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue;
    const el = n.parentElement; if (!el || seen.has(el)) continue; seen.add(el);
    if (el.closest('script, style, noscript')) continue;
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
    const w = cs.fontWeight; out.weights[w] = (out.weights[w] || 0) + 1;
    if (!['400', '500', '600'].includes(w)) out.badWeight.set(w, (out.badWeight.get(w) || 0) + 1);
    const fam = cs.fontFamily;
    const okFam = /-apple-system|BlinkMacSystemFont|Segoe UI|ui-monospace/.test(fam) && !/Jakarta|Geist|Playfair|Poppins|Inter/.test(fam);
    if (!okFam) out.badFamily.set(fam.slice(0, 60), (out.badFamily.get(fam.slice(0, 60)) || 0) + 1);
    if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && cs.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2 && el.children.length < 3) out.clipped.push(n.textContent.trim().slice(0, 30));
  }
  out.docW = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  out.overflow = out.docW > innerWidth + 1;
  if (out.overflow) out.offenders = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 8).map((e) => `${e.tagName}.${String(e.className).slice(0, 70)} r=${Math.round(e.getBoundingClientRect().right)}`);
  out.webFonts = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family).filter((f) => !/__nextjs/.test(f)); // Next's dev-overlay font is not the app's
  out.badFamily = [...out.badFamily.entries()]; out.badWeight = [...out.badWeight.entries()];
  return out;
};

const browser = await chromium.launch();
const fontRequests = [];
const stamp = Date.now();
const bizEmail = `smoke.bug13.${stamp}@example.com`, pw = 'Bug13Biz!234';
let partnerId, profileId, locationId, giftId;
const custEmail = `smoke.bug13c.${stamp}@example.com`; let custId;

async function scanPage(page, label, url, { wait = 3500, base = BASE } = {}) {
  if (process.env.SCAN_ONLY && !new RegExp(process.env.SCAN_ONLY).test(label)) return null;
  await page.goto(base + url, { waitUntil: 'load', timeout: 180000 }).catch(() => {});
  await page.waitForTimeout(wait);
  let r;
  for (let attempt = 0; attempt < 4; attempt++) {
    try { r = await page.evaluate(SCAN); break; } catch (e) { await page.waitForTimeout(3000); }
  }
  if (!r) { check(`${label}: page could be scanned`, false); return null; }
  const vp = `${page.viewportSize().width}px`;
  check(`[${vp}] ${label}: native system font everywhere`, r.badFamily.length === 0, r.badFamily.map(([f, n]) => `${f} x${n}`).join(' | '));
  check(`[${vp}] ${label}: weights only 400/500/600`, r.badWeight.length === 0, r.badWeight.map(([w, n]) => `${w} x${n}`).join(', '));
  check(`[${vp}] ${label}: no web font loaded`, r.webFonts.length === 0, r.webFonts.join(','));
  check(`[${vp}] ${label}: no horizontal overflow`, !r.overflow, `docW ${r.docW} vs ${r.vw} ${(r.offenders || []).join(' ; ')}`);
  check(`[${vp}] ${label}: no clipped text`, r.clipped.length === 0, r.clipped.slice(0, 4).join(' | '));
  return r;
}

try {
  // ---- fixtures: a customer, and a live business with a published gift
  const cats = await (await fetch(`${API}/api/categories`)).json();
  const reg = await (await fetch(`${API}/api/business/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ownerName: 'Owner', email: bizEmail, password: pw, businessName: `[SMOKE TEST] Bug13 ${stamp}`, category: cats.find((c) => c.is_active).name, address: 'Grote Markt 1, Haarlem', phone: '+31612345678', lat: 52.3811, lng: 4.6368, termsAccepted: true, locale: 'nl' }) })).json();
  ({ profileId, partnerId, locationId } = reg);
  await db.auth.admin.updateUserById(profileId, { email_confirm: true });
  await db.from('partners').update({ onboarding_status: 'live', onboarding_live_celebrated_at: new Date().toISOString() }).eq('id', partnerId);
  await db.from('locations').update({ active: true, description_nl: 'Een gezellige zaak.', description_en: 'A cosy business.' }).eq('id', locationId);
  await db.from('business_capabilities').insert({ partner_id: partnerId, capability: 'gifts', enabled: true });
  await db.from('lg_subscriptions').insert({ partner_id: partnerId, plan_type: 'day_one', status: 'active', price_cents: 9900, mollie_customer_id: 'cst_smoke13', billing_start_date: new Date().toISOString(), current_period_end: new Date(Date.now() + 365 * 86400000).toISOString() });
  giftId = (await db.from('gifts').insert({ location_id: locationId, status: 'published', type: 'offer', category: 'eat_drink', title_nl: 'Diner voor twee', title_en: 'Dinner for two', description_nl: 'Een heerlijk diner.', description_en: 'A lovely dinner.', price_cents: 5000, validity_days: 365, offer_conditions_nl: 'Niet geldig op feestdagen.', offer_conditions_en: 'Not valid on holidays.' }).select('id').single()).data.id;
  const cu = await db.auth.admin.createUser({ email: custEmail, password: pw, email_confirm: true }); custId = cu.data.user.id;
  await db.from('profiles').upsert({ id: custId, name: 'Bug13 Customer', email: custEmail, locale: 'en' });
  const anyGift = (await (await fetch(`${API}/api/lg/gifts?limit=1`)).json()).gifts[0].id;

  for (const vp of [{ width: 1280, height: 900 }, { width: 360, height: 800 }]) {
    for (const locale of ['nl', 'en']) {
      if (process.env.SCAN_QUICK && !((vp.width === 1280 && locale === 'en') || (vp.width === 360 && locale === 'nl'))) continue;
      console.log(`\n=== ${vp.width}px ${locale.toUpperCase()} ===`);
      // ---- guest / public
      const gctx = await browser.newContext({ viewport: vp });
      await gctx.addInitScript((l) => { try { localStorage.setItem('lg_locale', l); } catch {} }, locale);
      const g = await gctx.newPage();
      g.on('request', (r) => { if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) fontRequests.push(r.url()); });
      for (const [label, url] of [['Discover', '/discover'], ['Places', '/discover/places'], ['Gift detail', `/gift/${anyGift}`], ['Personalise checkout', `/checkout/${anyGift}/personalise/now`], ['Sign in', '/sign-in'], ['Forgot password', '/forgot-password'], ['Support', '/support']]) await scanPage(g, label, url);
      await gctx.close();

      // ---- signed-in customer
      const cctx = await browser.newContext({ viewport: vp });
      await cctx.addInitScript((l) => { try { localStorage.setItem('lg_locale', l); } catch {} }, locale);
      const c = await cctx.newPage();
      await c.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 180000 }); await c.waitForTimeout(2500);
      await c.locator('#email').fill(custEmail); await c.locator('#password').fill(pw);
      await c.getByRole('button', { name: /sign in|inloggen/i }).click();
      await c.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 120000 });
      for (const [label, url] of [['Profile', '/profile'], ['My Gifts', '/my-gifts'], ['Favorites', '/favorites']]) await scanPage(c, label, url);
      await cctx.close();

      // ---- business (live) in NL / EN
      await db.from('partners').update({ locale }).eq('id', partnerId);
      const bctx = await browser.newContext({ viewport: vp });
      const b = await bctx.newPage();
      await b.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 180000 }); await b.waitForTimeout(2500);
      await b.locator('#email').fill(bizEmail); await b.locator('#password').fill(pw);
      await b.getByRole('button', { name: /sign in|inloggen/i }).click();
      await b.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 120000 });
      for (const [label, url] of [['Business gifts', '/business/gifts'], ['Business gift detail', `/business/gifts/${giftId}`], ['Business sales', '/business/sales'], ['Business More', '/business/more'], ['Business profile', '/business/more/profile']]) await scanPage(b, label, url, { wait: 4500 });
      await bctx.close();
    }
  }
  check('No request to Google Fonts / gstatic at all', fontRequests.length === 0, fontRequests.slice(0, 2).join(' '));

  // ---- admin (optional: only if the admin dev server is up)
  const adminUp = await fetch(ADMIN, { signal: AbortSignal.timeout(4000) }).then(() => true).catch(() => false);
  if (adminUp) {
    const token = execFileSync('node', ['-e', `import('dotenv/config').then(async()=>{const jwt=(await import('jsonwebtoken')).default;const {default:s}=await import('./config/supabaseAdmin.js');const {data}=await s.from('admin_users').select('id,email').limit(1).single();console.log(jwt.sign({sub:data.id,email:data.email,role:'admin'},process.env.JWT_SECRET,{expiresIn:'1h'}));process.exit(0)})`], { cwd: path.resolve('../BACKEND') }).toString().trim().split('\n').pop();
    for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
      console.log(`\n=== ADMIN ${vp.width}px ===`);
      const actx = await browser.newContext({ viewport: vp });
      await actx.addInitScript((t) => localStorage.setItem('admin_token', t), token);
      const a = await actx.newPage();
      for (const [label, url] of [['LG admin dashboard', '/lg-admin'], ['LG admin Business reviews', '/lg-admin/onboarding'], ['LG admin Gifts', '/lg-admin/gifts'], ['LC admin dashboard', '/admin']]) await scanPage(a, label, url, { base: ADMIN, wait: 7000 });
      await actx.close();
    }
  } else console.log('\n(admin dev server on :3002 not running - admin scan skipped)');
} catch (e) { fail++; failures.push('ERROR ' + e.message); console.log('ERROR', e); }
finally {
  await browser.close();
  const steps = [
    () => db.from('partners').update({ onboarding_gift_id: null }).eq('id', partnerId), () => db.from('gifts').delete().eq('location_id', locationId),
    () => db.from('business_capabilities').delete().eq('partner_id', partnerId), () => db.from('lg_subscriptions').delete().eq('partner_id', partnerId),
    () => db.from('lg_notification_preferences').delete().eq('partner_id', partnerId), () => db.from('locations').delete().eq('partner_id', partnerId),
    () => db.from('partners').delete().eq('id', partnerId), () => db.from('profile_roles').delete().eq('profile_id', profileId),
    () => db.from('profiles').delete().in('id', [profileId, custId].filter(Boolean)), () => db.auth.admin.deleteUser(profileId), () => (custId ? db.auth.admin.deleteUser(custId) : null),
  ];
  for (const s of steps) { try { const x = await s(); if (x && x.error) console.log('cleanup warning:', x.error.message); } catch (e) { console.log('cleanup warning:', e.message); } }
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) { console.log('\nFAILURES:'); for (const f of [...new Set(failures)].slice(0, 40)) console.log(' - ' + f); }
}
