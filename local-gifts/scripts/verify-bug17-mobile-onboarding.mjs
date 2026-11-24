// Review #17 - mobile onboarding viewport + CTA. Real business account, real UI, every onboarding screen
// (Business -> First Gift x3 -> Review states -> Payout -> Activate/Plan -> Live), at several phone sizes, NL + EN.
//
// Per screen it measures: horizontal overflow / elements wider than the viewport, layout viewport honoured (no
// oversized/scaled page), input font-size >= 16px (iOS Safari auto-zoom), clipped text, and the primary CTA at
// the END of the page: fully inside the viewport (above browser chrome / home-indicator safe area), not covered
// by anything, and not overlapping any input or error message.
//
// Usage: node scripts/verify-bug17-mobile-onboarding.mjs [--quick]   (needs local-gifts on :3000 + backend on :3001)
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2].replace(/\r$/, '');
}
const BASE = 'http://localhost:3000';
const API = 'http://localhost:3001';
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const QUICK = process.argv.includes('--quick');

const VIEWPORTS = QUICK
  ? [{ name: 'iPhone SE 375x667', width: 375, height: 667, ios: true }]
  : [
      { name: 'Small 320x568', width: 320, height: 568, ios: true },
      { name: 'iPhone SE 375x667', width: 375, height: 667, ios: true },
      { name: 'iPhone 14 390x844', width: 390, height: 844, ios: true },
      { name: 'Android 360x800', width: 360, height: 800, ios: false },
    ];
const LOCALES = process.env.ONLY_LOCALE ? [process.env.ONLY_LOCALE] : QUICK ? ['nl'] : ['nl', 'en'];
if (process.env.ONLY_VP) { const keep = VIEWPORTS.filter((v) => v.name.includes(process.env.ONLY_VP)); VIEWPORTS.length = 0; VIEWPORTS.push(...keep); }

let pass = 0, fail = 0;
const failures = [];
function check(label, ok, detail = '') {
  if (ok) pass++; else { fail++; failures.push(`${label}${detail ? ' - ' + detail : ''}`); console.log(`  FAIL ${label}${detail ? ' - ' + detail : ''}`); }
}

// ---------------------------------------------------------------- fixture
const stamp = Date.now();
const email = `smoke.bug17.${stamp}@example.com`;
const password = 'Bug17Mobile!234';
let partnerId, profileId, locationId, giftId;

async function createBusiness() {
  const cats = await (await fetch(`${API}/api/categories`)).json();
  const category = (Array.isArray(cats) ? cats : cats.data ?? cats.categories ?? []).find((c) => c.is_active)?.name ?? 'Eat & Drink';
  const res = await fetch(`${API}/api/business/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ownerName: 'Mobile Owner', email, password, businessName: `[SMOKE TEST] Bug17 ${stamp}`, category, address: 'Grote Markt 1, Haarlem', phone: '+31612345678', lat: 52.3811, lng: 4.6368, termsAccepted: true, locale: 'nl' }),
  });
  const j = await res.json();
  if (res.status !== 201) throw new Error('register failed ' + JSON.stringify(j));
  ({ profileId, partnerId, locationId } = j);
  await db.auth.admin.updateUserById(profileId, { email_confirm: true });
}
const setPartner = (patch) => db.from('partners').update(patch).eq('id', partnerId);
const setLocation = (patch) => db.from('locations').update(patch).eq('id', locationId);

async function cleanup() {
  const steps = [
    () => db.from('partners').update({ onboarding_gift_id: null }).eq('id', partnerId),
    () => db.from('gifts').delete().eq('location_id', locationId),
    () => db.from('partner_payout_details').delete().eq('partner_id', partnerId),
    () => db.from('partner_onboarding_reviews').delete().eq('partner_id', partnerId),
    () => db.from('lg_notification_preferences').delete().eq('partner_id', partnerId),
    () => db.from('partner_invites').delete().eq('partner_id', partnerId),
    () => db.from('locations').delete().eq('partner_id', partnerId),
    () => db.from('partners').delete().eq('id', partnerId),
    () => db.from('profile_roles').delete().eq('profile_id', profileId),
    () => db.from('profiles').delete().eq('id', profileId),
    () => db.auth.admin.deleteUser(profileId),
  ];
  for (const s of steps) { try { const r = await s(); if (r?.error) console.log('cleanup warning:', r.error.message); } catch (e) { console.log('cleanup warning:', e.message); } }
}

// ---------------------------------------------------------------- in-page measurement
const MEASURE = () => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const out = { vw, vh };
  const visible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0'; };
  // A. horizontal overflow
  out.docScrollW = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  out.overflowX = out.docScrollW > vw + 1;
  out.visualScale = window.visualViewport ? window.visualViewport.scale : 1;
  // elements poking out of the viewport horizontally (ignore ones inside an overflow-hidden/clip ancestor that contains them)
  const wide = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) {
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox === 'hidden' || ox === 'clip' || ox === 'auto' || ox === 'scroll') { const pr = p.getBoundingClientRect(); if (pr.right <= vw + 1 && pr.left >= -1) { clipped = true; break; } }
      }
      if (!clipped) wide.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/).slice(0, 2).join('.') : ''}(${Math.round(r.left)}..${Math.round(r.right)})`);
    }
  }
  out.wide = wide.slice(0, 5);
  // B. input font size
  out.smallInputs = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea')]
    .filter(visible).map((e) => ({ id: e.id || e.name || e.type, fs: parseFloat(getComputedStyle(e).fontSize) })).filter((x) => x.fs < 16).map((x) => `${x.id}:${x.fs}px`);
  // C. clipped text (an element that hides its own overflowing text without an ellipsis)
  const clippedText = [];
  for (const el of document.querySelectorAll('button, a, label, h1, h2, h3, p, span, li')) {
    if (!visible(el) || el.children.length > 3) continue;
    const cs = getComputedStyle(el);
    if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && cs.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2 && (el.textContent || '').trim()) clippedText.push((el.textContent || '').trim().slice(0, 30));
  }
  out.clippedText = clippedText.slice(0, 5);
  return out;
};

// scroll every scrollable region (window + inner containers) to the very end
const SCROLL_END = () => {
  window.scrollTo(0, document.documentElement.scrollHeight);
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 2) el.scrollTop = el.scrollHeight;
  }
};

// primary CTA = the widest, bottom-most visible action button (prefer one in a fixed/sticky bar)
const CTA = (safeBottom) => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const cands = [...document.querySelectorAll('button, a[href], [role=button]')].filter((el) => {
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    if (!(r.width > 0 && r.height > 0) || cs.visibility === 'hidden' || el.disabled) return false;
    if (el.closest('nav, [role=tablist], header')) return false;
    return r.width >= vw * 0.5 && r.height >= 36;
  });
  if (!cands.length) return { found: false };
  const isBar = (el) => { for (let p = el; p && p !== document.body; p = p.parentElement) { const pos = getComputedStyle(p).position; if (pos === 'fixed' || pos === 'sticky') return true; } return false; };
  const cta = cands.sort((a, b) => (isBar(b) - isBar(a)) || (b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom))[0];
  const r = cta.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const top = document.elementFromPoint(cx, cy);
  const covered = !(top === cta || cta.contains(top));
  // overlap with inputs / error messages / alerts
  const hit = [];
  for (const el of document.querySelectorAll('input:not([type=hidden]), select, textarea, [role=alert], [role=combobox], label')) {
    const er = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    if (!(er.width > 0 && er.height > 0) || cs.visibility === 'hidden' || cta.contains(el) || el.contains(cta)) continue;
    const ix = Math.min(r.right, er.right) - Math.max(r.left, er.left); const iy = Math.min(r.bottom, er.bottom) - Math.max(r.top, er.top);
    if (ix > 2 && iy > 2) hit.push(`${el.tagName.toLowerCase()}#${el.id || el.getAttribute('name') || ''}`);
  }
  return {
    found: true, text: (cta.textContent || '').trim().slice(0, 28), bar: isBar(cta),
    top: Math.round(r.top), bottom: Math.round(r.bottom), vh, covered, overlaps: hit.slice(0, 4),
    inView: r.top >= 0 && r.bottom <= vh - 4, aboveSafe: r.bottom <= vh - safeBottom + 1,
  };
};

// ---------------------------------------------------------------- run
const browser = await chromium.launch();
try {
  await createBusiness();
  console.log(`Fixture business ${partnerId} (${email})`);

  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height }, isMobile: true, hasTouch: true, deviceScaleFactor: 3,
      userAgent: vp.ios
        ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
        : 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36',
    });
    const page = await ctx.newPage();
    // iPhone home-indicator safe area (best effort - Chromium experimental CDP call)
    let safeBottom = 0;
    if (vp.ios) {
      try { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34, left: 0, right: 0 } }); safeBottom = 34; } catch { /* not supported */ }
    }

    // sign in through the real form
    await page.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForTimeout(2500);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.getByRole('button', { name: /sign in|inloggen/i }).click();
    await page.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 120000 });

    for (const locale of LOCALES) {
      const tag = `${vp.name} ${locale.toUpperCase()}`;
      console.log(`\n=== ${tag}${safeBottom ? ' (safe-area bottom 34)' : ''} ===`);
      await setPartner({ locale });

      async function inspect(name, url, { waitFor, afterLoad } = {}) {
        await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
        if (waitFor) await page.waitForSelector(waitFor, { timeout: 60000 }).catch(() => {});
        await page.waitForSelector('button, a[href]', { timeout: 90000 }).catch(() => {});
        await page.waitForTimeout(3500);
        if (afterLoad) await afterLoad();
        const landed = new URL(page.url()).pathname;
        const m = await page.evaluate(MEASURE);
        const label = `[${tag}] ${name}`;
        check(`${label}: layout viewport honoured (no oversized/scaled page)`, m.vw === vp.width && Math.abs(m.visualScale - 1) < 0.01, `innerWidth ${m.vw}, scale ${m.visualScale}`);
        check(`${label}: no horizontal overflow`, !m.overflowX && m.wide.length === 0, `docW ${m.docScrollW} vs ${m.vw}; ${m.wide.join(' ')}`);
        check(`${label}: inputs >= 16px (no iOS zoom)`, m.smallInputs.length === 0, m.smallInputs.join(', '));
        check(`${label}: no clipped text`, m.clippedText.length === 0, m.clippedText.join(' | '));
        // CTA at the end of the page
        await page.evaluate(SCROLL_END);
        await page.waitForTimeout(400);
        const c = await page.evaluate(CTA, safeBottom);
        if (!c.found) {
          const btns = await page.evaluate(() => [...document.querySelectorAll('button, a[href], [role=button]')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => `${(e.textContent || '').trim().slice(0, 24)}|${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`).slice(0, 8));
          console.log(`  info ${label}: no primary CTA found (${landed}); visible actions: ${btns.join(' ; ')}`);
          return { landed, c };
        }
        check(`${label}: CTA "${c.text}" fully inside the viewport`, c.inView, `top ${c.top} bottom ${c.bottom} of ${c.vh}`);
        if (safeBottom) check(`${label}: CTA above the home-indicator safe area`, c.aboveSafe, `bottom ${c.bottom} of ${c.vh}`);
        check(`${label}: CTA not covered by another element`, !c.covered);
        check(`${label}: CTA does not cover inputs/errors`, c.overlaps.length === 0, c.overlaps.join(', '));
        return { landed, c };
      }

      // 1. Business details (draft, incomplete)
      await setPartner({ onboarding_status: 'draft', onboarding_gift_id: null, changes_requested_note: null });
      await setLocation({ description_nl: '', description_en: '' });
      await db.from('gifts').delete().eq('location_id', locationId);
      await inspect('1 Business details', '/business/more/profile', { waitFor: 'form, input' });

      // 2. complete the business; First Gift step starts blank
      await setLocation({ description_nl: 'Een gezellige zaak voor het testen.', description_en: 'A cosy business used for testing.' });
      await inspect('2 First Gift (new)', '/business/gifts/create/details', { waitFor: 'input' });

      // 3. real Gift -> walk the 3 wizard screens through the real "edit" flow
      const { data: g } = await db.from('gifts').insert({
        location_id: locationId, status: 'draft', type: 'offer', category: 'eat_drink', title_nl: 'Diner voor twee', title_en: 'Dinner for two',
        description_nl: 'Een heerlijk diner.', description_en: 'A lovely dinner.', price_cents: 5000, value_cents: null, validity_days: 365,
        offer_conditions_nl: 'Niet geldig op feestdagen.', offer_conditions_en: 'Not valid on holidays.',
      }).select('id').single();
      giftId = g.id;
      await page.goto(`${BASE}/business/gifts/${giftId}?edit=1`, { waitUntil: 'domcontentloaded', timeout: 180000 });
      await page.waitForURL(/gifts\/create\/details/, { timeout: 120000 }).catch(() => {});
      await page.waitForTimeout(2500);
      const d = await inspect('3a Gift details', new URL(page.url()).pathname.startsWith('/business/gifts/create') ? new URL(page.url()).pathname : '/business/gifts/create/details', { waitFor: 'input' });
      // advance through the wizard with the real CTA
      for (const [stepName, next] of [['3b Gift rules', /rules/], ['3c Gift preview', /preview/]]) {
        const incl = page.locator('[name=whatIsIncluded]');
        if (await incl.count() && !(await incl.inputValue())) await incl.fill('Voorgerecht, hoofdgerecht en toetje');
        const btn = page.locator('button[type=submit], button:has-text("Continue"), button:has-text("Verder"), button:has-text("Doorgaan")').last();
        await btn.click({ timeout: 15000 }).catch(() => {});
        await page.waitForURL(next, { timeout: 30000 }).catch(() => {});
        await page.waitForTimeout(2000);
        const m = await page.evaluate(MEASURE);
        const label = `[${tag}] ${stepName}`;
        const reached = next.test(page.url());
        check(`${label}: reached (${new URL(page.url()).pathname})`, reached);
        if (!reached) {
          console.log('  debug alerts/errors:', await page.evaluate(() => [...document.querySelectorAll('[role=alert], .text-destructive')].map((e) => e.textContent.trim()).filter(Boolean).slice(0, 6)));
          await page.screenshot({ path: `${process.env.TEMP}/bug17_${stepName.replace(/\W+/g, '_')}.png`, fullPage: true });
        }
        check(`${label}: layout viewport honoured`, m.vw === vp.width && Math.abs(m.visualScale - 1) < 0.01);
        check(`${label}: no horizontal overflow`, !m.overflowX && m.wide.length === 0, `docW ${m.docScrollW} vs ${m.vw}; ${m.wide.join(' ')}`);
        check(`${label}: inputs >= 16px`, m.smallInputs.length === 0, m.smallInputs.join(', '));
        check(`${label}: no clipped text`, m.clippedText.length === 0, m.clippedText.join(' | '));
        await page.evaluate(SCROLL_END); await page.waitForTimeout(400);
        const c = await page.evaluate(CTA, safeBottom);
        if (c.found) {
          check(`${label}: CTA "${c.text}" fully inside the viewport`, c.inView, `top ${c.top} bottom ${c.bottom} of ${c.vh}`);
          if (safeBottom) check(`${label}: CTA above safe area`, c.aboveSafe, `bottom ${c.bottom} of ${c.vh}`);
          check(`${label}: CTA not covered`, !c.covered);
          check(`${label}: CTA does not cover inputs/errors`, c.overlaps.length === 0, c.overlaps.join(', '));
        }
      }

      // 4. Review screen in each status
      await inspect('4a Review: ready to submit', '/business/onboarding/review');
      await setPartner({ onboarding_status: 'in_review', onboarding_gift_id: giftId, submitted_at: new Date().toISOString() });
      await inspect('4b Review: in review', '/business/onboarding/review');
      await setPartner({ onboarding_status: 'changes_required', changes_requested_note: 'Please remove the full stop from the Gift title.\nAdd the real opening hours to the description.\nThe address pin looks a few streets off - move it onto the entrance of the shop.' });
      await inspect('4c Review: changes required', '/business/onboarding/review');
      await setPartner({ onboarding_status: 'rejected', changes_requested_note: null });
      await inspect('4d Review: rejected', '/business/onboarding/review');

      // 5. approved: payout details, then activate / plan
      await db.from('partner_payout_details').delete().eq('partner_id', partnerId);
      await setPartner({ onboarding_status: 'approved_awaiting_payment' });
      await inspect('5a Payout details', '/business/activation/payout-details', { waitFor: 'input' });
      await db.from('partner_payout_details').upsert({ partner_id: partnerId, account_holder_name: 'Mobile Owner', iban: 'NL91ABNA0417164300', bank_name: 'ABN AMRO', verification_status: 'verified' }, { onConflict: 'partner_id' });
      await inspect('5b Approved / activate', '/business/onboarding/activate');
      await inspect('5c Choose a plan', '/business/activation/plan');

      // 6. paid, then live
      await setPartner({ onboarding_status: 'paid_awaiting_activation' });
      await inspect('6a Paid, awaiting activation', '/business/onboarding/activate');
      // the one-time "you're live" celebration needs a real approved revision + an un-celebrated flag
      await db.from('partner_onboarding_reviews').delete().eq('partner_id', partnerId);
      const { error: revErr } = await db.from('partner_onboarding_reviews').insert({ partner_id: partnerId, revision: 1, review_target: 'business_and_first_gift', snapshot: {}, status: 'approved' });
      if (revErr) console.log('  (review row insert failed:', revErr.message + ')');
      await setPartner({ onboarding_status: 'live', onboarding_live_celebrated_at: null });
      await inspect('6b Live celebration', '/business');
    }
    await ctx.close();
  }
} catch (e) {
  fail++; failures.push('ERROR ' + e.message); console.log('ERROR', e);
} finally {
  await browser.close();
  await cleanup();
  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) { console.log('\nFAILURES:'); for (const f of failures) console.log(' - ' + f); }
}
