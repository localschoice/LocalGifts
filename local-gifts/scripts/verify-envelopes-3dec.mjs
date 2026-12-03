// Gift Reveal & Invite Integration FINAL V9 (client package 3 Dec 2026), the shared visual parts:
//   section 13  the two cream envelopes (components/reveal/envelope/RevealEnvelope.jsx): Gift / Personal card / neutral Reveal = satin bow +
//               round LG seal, "Een cadeau voor jou" / "A gift for you"; Invitation = red LG wax seal, no bow, "Je bent uitgenodigd" /
//               "You’re invited"; sender "Van [naam]" / "From [name]" with the real name; title / sender / icon are UI text, once each;
//               the existing opening (flap -> card -> envelope away) completes on 390 and 1280, also with reduced motion; dark mode keeps the
//               designed colours.
//   section 11  invitation card emoji: no default heart; only the chosen emoji; none chosen / removed = no icon, in editor, preview and
//               the guest Reveal.
// Every API call is answered inside the browser; nothing leaves localhost. Closed-envelope screenshots (390 + 1280) go to SHOTS.
//   APP=http://localhost:3100 node scripts/verify-envelopes-3dec.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { INVITE_FORMATS } from '../../BACKEND/constants/inviteFormats.js';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/envelopes-3dec-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

// ── fixtures ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const OCC = { key: 'occasion.verjaardag', content_version: 1, name: { nl: 'Verjaardag', en: 'Birthday' }, icon_asset: '13_verjaardag.svg', icon_background: '#FFF3F2',
  copy: { nl: { overline: 'JOUW DAG', headline_black: 'Vandaag draait', headline_accent: 'alles om jou', preview_label: 'HIEP HIEP HOERA', preview_text: 'Kaarsjes uit.', icon_alt: 'icoon' },
    en: { overline: 'YOUR DAY', headline_black: 'Today is', headline_accent: 'all about you', preview_label: 'HAPPY BIRTHDAY', preview_text: 'Candles out.', icon_alt: 'icon' } } };
const FULL = { type: 'value', value_cents: 2500, balance_cents: 2500, status: 'delivered', expires_at: '2028-11-11T22:59:59Z', location: { name: 'Bistro Noor', city: { name: 'Haarlem' } }, gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit' },
  voucher: { type: 'value', theme: 'blue', status: 'ACTIVE', business_name: 'Bistro Noor', city: 'Haarlem', original_cents: 2500, remaining_cents: 2500, expires_at: '2028-11-11T22:59:59Z', gift_id: 'LG-TEST', gift_code: 'ABCD-EFGH' } };
const base = { status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Tim', card: null, recipient_name: 'Mark', personal_message: 'Gefeliciteerd!', video_message_url: null, occasion: 'Birthday', occasion_reveal: OCC, opened: false, locale: 'nl' };
const GIFTS = {
  giftnl: { ...base },
  giften: { ...base, locale: 'en', sender_name: 'Anna' },
  nocard: { ...base, card_enabled: false, personal_message: null }, // skipped personalisation: neutral Reveal, still the Gift envelope
};

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date());
const plusDays = (n) => { const d = new Date(`${today()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const tok = (c, n) => `${c}${'x'.repeat(42)}${n}`.slice(0, 44);
const INVITE = (id, n, extra = {}) => ({
  id, token: tok('T', n), customer_id: 'user-a', status: 'active', created_at: new Date().toISOString(), format_key: 'verjaardag', locale: 'nl', title: 'Verjaardag Bas',
  front: { mode: 'color', bg_color: '#F9E1DC', photo_url: null, lines: [{ text: 'Samen mijn', font: 'italic', size: 38, color: '#3A1F1D' }, { text: 'verjaardag vieren!', font: 'italic', size: 38, color: '#3A1F1D' }] },
  message: 'Kom je ook?', sender_name: 'Bas', event_date: plusDays(14), start_time: '19:00', end_time: null, address: null, lat: null, lng: null, place_name: null, location_note: null,
  emoji: null, rsvp_enabled: false, rsvp_deadline: null, rsvp_allow_guests: false, ...extra,
});
const INVITES = {
  'inv-1': INVITE('inv-1', 1, { emoji: '🎂' }),
  'inv-2': INVITE('inv-2', 2, { emoji: null }),
  'inv-3': INVITE('inv-3', 3, { emoji: null, locale: 'en', title: 'Birthday Bas' }),
};

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'bas@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { name: 'Bas Jansen' } };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';

const owner = (inv) => ({ ...inv, lifecycle: 'active', rsvp_window: { new: false, edit: false, reason: 'disabled' }, totals: { yes: 0, maybe: 0, no: 0, total: 0, confirmed_guests: 0 }, responses: [], wishlist: { enabled: false, active: false, token: null } });
const publicOf = (inv) => {
  const { id, token, customer_id, status, created_at, format_key, rsvp_enabled, rsvp_deadline, rsvp_allow_guests, ...rest } = inv;
  return { ...rest, lifecycle: 'active', rsvp: { enabled: false }, wishlist: null };
};

async function mockApi(ctx, { signedIn }) {
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    const m = req.method(); const p = url.pathname;
    if (m === 'OPTIONS') return json({});
    let mm;
    if ((mm = p.match(/^\/api\/lg\/reveal\/([a-z]+)\/teaser$/))) return GIFTS[mm[1]] ? json(GIFTS[mm[1]]) : json({ error: 'x' }, 404);
    if ((mm = p.match(/^\/api\/lg\/reveal\/([a-z]+)$/))) return GIFTS[mm[1]] ? json({ ...GIFTS[mm[1]], ...FULL, gift_id_public: 'LG-TEST', gift_code: 'ABCD-EFGH', qr_code_base64: null, sender_view: false }) : json({ error: 'x' }, 404);
    if (p === '/api/business/me') return json({ error: 'not_a_business' }, signedIn ? 403 : 401);
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return signedIn ? json({ id: USER.id, email: USER.email, first_name: 'Bas', onboarding_completed_at: '2026-01-01T00:00:00Z' }) : json({ error: 'x' }, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    if (p === '/api/lg/invite-formats') return json({ formats: INVITE_FORMATS });
    if (p.startsWith('/api/lg/me/') && !signedIn) return json({ error: 'unauthorized' }, 401);
    if (p === '/api/lg/me/invites' && m === 'GET') return json({ available: true, invites: Object.values(INVITES).map(owner) });
    if (p === '/api/lg/me/invites' && m === 'POST') return json(owner({ ...INVITE('inv-new', 9), ...JSON.parse(req.postData()) }), 201);
    if ((mm = p.match(/^\/api\/lg\/me\/invites\/([^/]+)$/))) {
      const inv = INVITES[mm[1]]; if (!inv) return json({ error: 'not_found' }, 404);
      if (m === 'PATCH') Object.assign(inv, JSON.parse(req.postData()));
      return json(owner(inv));
    }
    if ((mm = p.match(/^\/api\/lg\/invite\/([^/]+)$/))) { const inv = Object.values(INVITES).find((i) => i.token === mm[1]); return inv ? json(publicOf(inv)) : json({ error: 'invite_not_found' }, 404); }
    return json([]);
  });
}

const browser = await chromium.launch();
async function open({ width = 390, height, locale = 'nl', theme = 'light', signedIn = false, reducedMotion = 'no-preference' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: height ?? (width > 900 ? 900 : 844) }, reducedMotion });
  await ctx.addInitScript(({ l, th, s, key }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', th);
    if (s) localStorage.setItem(key, JSON.stringify(s)); else localStorage.removeItem(key);
  }, { l: locale, th: theme, s: signedIn ? SESSION : null, key: AUTH_KEY });
  await mockApi(ctx, { signedIn });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  return { ctx, page, errs };
}
const go = async (page, path, testId) => {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  if (testId) await page.getByTestId(testId).first().waitFor({ timeout: 120000 });
};
const text = (page, id) => page.getByTestId(id).first().innerText().then((s) => s.trim(), () => null);
const count = (page, sel) => page.locator(sel).count();
const waitAttr = (page, sel, a, v, timeout = 20000) => page.waitForFunction(([s, aa, vv]) => document.querySelector(s)?.getAttribute(aa) === vv, [sel, a, v], { timeout }).then(() => true, () => false);
const occurrences = (page, needle) => page.evaluate((n) => document.body.innerText.split(n).length - 1, needle);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/** Envelope checks shared by both formats. */
async function checkEnvelope(page, tag, { id, variant, title, from }) {
  const env = `[data-testid="${id}"]`;
  ok(await page.locator(env).getAttribute('data-variant') === variant, `${tag} ${variant} envelope`);
  ok(await text(page, `${id}-title`) === title, `${tag} title "${title}" (${await text(page, `${id}-title`)})`);
  ok(from === null ? await count(page, `[data-testid="${id}-from"]`) === 0 : await text(page, `${id}-from`) === from, `${tag} sender "${from}"`);
  ok(await occurrences(page, title) === 1, `${tag} title shown once (no duplicate text)`);
  if (from) ok(await page.locator(env).evaluate((el, n) => el.innerText.split(n).length - 1, from) === 1, `${tag} sender line shown once on the envelope`);
  ok(await count(page, `[data-testid="${id}-icon"]`) === 1 && await count(page, `${env} .lucide-heart`) === 0, `${tag} one icon, no heart`);
  ok(await count(page, `[data-testid="${id}-bow"]`) === (variant === 'gift' ? 1 : 0), `${tag} bow ${variant === 'gift' ? 'present' : 'absent'}`);
  ok(await count(page, `[data-testid="${id}-wax-seal"]`) === (variant === 'invitation' ? 1 : 0), `${tag} wax seal ${variant === 'invitation' ? 'present' : 'absent'}`);
  ok((await page.locator(env).getAttribute('aria-label'))?.startsWith(title), `${tag} accessible name starts with the title`);
  const box = await page.locator(env).boundingBox();
  const vw = page.viewportSize().width;
  ok(box && box.x >= -1 && box.x + box.width <= vw + 1 && box.height > 80, `${tag} envelope fits the screen (${box && Math.round(box.width)}x${box && Math.round(box.height)})`);
  // the designed colours stay in dark mode: the title keeps its dark ink on cream
  ok(await page.locator(`[data-testid="${id}-title"]`).evaluate((el) => getComputedStyle(el).color) === 'rgb(43, 28, 20)', `${tag} title ink colour kept`);
  ok(await noHScroll(page), `${tag} no horizontal scroll`);
}

// ── 1. Gift Reveal: Gift envelope NL / EN, 390 + 1280, light + dark; neutral Reveal (Gift-linked invitations: the flow suite) ─────────────────────────
for (const width of [390, 1280]) {
  for (const theme of ['light', 'dark']) {
    for (const [token, exp] of [['giftnl', { variant: 'gift', title: 'Een cadeau voor jou', from: 'Van Tim' }], ['giften', { variant: 'gift', title: 'A gift for you', from: 'From Anna' }]]) {
      if (theme === 'dark' && token === 'giften') continue;
      const tag = `gift-reveal ${token} ${width} ${theme}`;
      const { ctx, page, errs } = await open({ width, theme });
      await go(page, `/gifts/reveal/${token}`, 'reveal-envelope');
      ok(await page.getAttribute('[data-testid="reveal-card-scene"]', 'data-phase') === 'closed', `${tag} starts closed`);
      await checkEnvelope(page, tag, { id: 'reveal-envelope', ...exp });
      if (theme === 'light') await page.locator('[data-testid="reveal-envelope"]').screenshot({ path: `${SHOTS}/closed-gift-${token}-${width}.png` });
      if (theme === 'dark') {
        // the Gift Reveal is a light-only route (lib/theme.js LIGHT_ONLY_PREFIXES): a dark-mode visitor still gets the designed light page
        ok(!(await page.evaluate(() => document.documentElement.classList.contains('dark'))), `${tag} Gift Reveal stays light (light-only route)`);
        await page.screenshot({ path: `${SHOTS}/closed-gift-${width}-dark.png` });
      }
      // the existing opening: flap -> card rises -> envelope away -> the card stands (slide 2), no tap needed
      ok(await waitAttr(page, '[data-testid="reveal-card-scene"]', 'data-phase', 'flap', 4000), `${tag} flap opens`);
      ok(await page.locator('[data-testid="reveal-envelope"]').evaluate((el) => el.classList.contains('lge--open')), `${tag} envelope in its open state`);
      ok(await waitAttr(page, '[data-testid="gift-reveal-v10"]', 'data-stage', '2', 9000), `${tag} opening completes: card stands`);
      ok(await count(page, '[data-testid="reveal-envelope"]') === 0, `${tag} envelope gone once the card stands`);
      ok(errs.length === 0, `${tag} no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
  }
}
// skipped personalisation: the neutral Send-as-a-Gift Reveal uses the Gift envelope; it opens and stays open, no card
{
  const tag = 'gift-reveal neutral 390';
  const { ctx, page, errs } = await open({});
  await go(page, '/gifts/reveal/nocard', 'reveal-envelope');
  await checkEnvelope(page, tag, { id: 'reveal-envelope', variant: 'gift', title: 'Een cadeau voor jou', from: 'Van Tim' });
  ok(await waitAttr(page, '[data-testid="reveal-card-scene"]', 'data-phase', 'flap', 4000), `${tag} envelope opens`);
  ok(await count(page, '[data-testid="reveal-card"]') === 0 && await page.getByTestId('reveal-unwrap').isVisible(), `${tag} no card, the CTA opens the Gift`);
  ok(errs.length === 0, `${tag} no page errors`);
  await ctx.close();
}
// reduced motion: no transitions on the envelope, the card still arrives
{
  const tag = 'gift-reveal reduced motion';
  const { ctx, page, errs } = await open({ reducedMotion: 'reduce' });
  await go(page, '/gifts/reveal/giftnl', 'reveal-envelope');
  ok(await page.locator('[data-testid="reveal-envelope"] .lge-flap').evaluate((el) => getComputedStyle(el).transitionDuration.split(',').every((d) => parseFloat(d) === 0)), `${tag} flap has no transition`);
  ok(await waitAttr(page, '[data-testid="gift-reveal-v10"]', 'data-stage', '2', 5000), `${tag} card arrives`);
  ok(errs.length === 0, `${tag} no page errors`);
  await ctx.close();
}
// a tap on the closed envelope still skips ahead
{
  const tag = 'gift-reveal tap';
  const { ctx, page } = await open({});
  await go(page, '/gifts/reveal/giftnl', 'reveal-envelope');
  await page.getByTestId('reveal-envelope').click();
  ok(await waitAttr(page, '[data-testid="gift-reveal-v10"]', 'data-stage', '2', 2000), `${tag} tap opens at once`);
  await ctx.close();
}

// ── 2. Standalone invitation (guest): Invitation envelope NL / EN, 390 + 1280, light + dark, opening, emoji / no emoji ───────────────
for (const width of [390, 1280]) {
  for (const theme of ['light', 'dark']) {
    for (const [id, exp] of [['inv-1', { title: 'Je bent uitgenodigd', from: 'Van Bas', loc: 'nl' }], ['inv-3', { title: 'You’re invited', from: 'From Bas', loc: 'en' }]]) {
      if (theme === 'dark' && id === 'inv-3') continue;
      const tag = `invite ${id} ${width} ${theme}`;
      const { ctx, page, errs } = await open({ width, theme, locale: exp.loc });
      await go(page, `/invite/${INVITES[id].token}`, 'invite-envelope');
      await checkEnvelope(page, tag, { id: 'invite-envelope', variant: 'invitation', title: exp.title, from: exp.from });
      ok(await occurrences(page, INVITES[id].title) <= 1, `${tag} the invitation title is not repeated on the envelope`);
      if (theme === 'light' && id === 'inv-1') await page.locator('[data-testid="invite-envelope"]').screenshot({ path: `${SHOTS}/closed-invitation-standalone-${width}.png` });
      ok(await waitAttr(page, '[data-testid="invite-reveal"]', 'data-phase', 'card', 9000), `${tag} opening completes: card stands`);
      ok(await waitAttr(page, '[data-testid="invite-reveal"]', 'data-side', 'back', 5000), `${tag} card turns to the invitation`);
      const back = page.locator('[data-testid="invite-reveal-back"]');
      if (id === 'inv-1') ok(await back.locator('[data-testid="invite-back-emoji"]').innerText() === '🎂', `${tag} Reveal: the chosen emoji`);
      else ok(await back.locator('[data-testid="invite-back-emoji"]').count() === 0, `${tag} Reveal: no emoji chosen, no emoji`);
      ok(!(await back.innerText()).includes('♡') && await back.locator('.lucide-heart').count() === 0, `${tag} Reveal: no default heart`);
      ok(errs.length === 0, `${tag} no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
  }
}
{
  const tag = 'invite reduced motion';
  const { ctx, page } = await open({ reducedMotion: 'reduce' });
  await go(page, `/invite/${INVITES['inv-2'].token}`, 'invite-envelope');
  ok(await waitAttr(page, '[data-testid="invite-reveal"]', 'data-phase', 'card', 5000), `${tag} card arrives`);
  await ctx.close();
}

// ── 3. Emoji in the editor and the preview: selected, none, removed (signed in) ──────────────────────────────────────────────────────
{
  const tag = 'editor';
  const { ctx, page, errs } = await open({ signedIn: true, reducedMotion: 'reduce' });
  // a new invitation starts without an emoji (no preset heart / party popper)
  await go(page, '/invites/new', 'invite-moment-liefde');
  await page.getByTestId('invite-moment-liefde').click();
  await page.getByTestId('invite-moment-next').click();
  await page.getByTestId('invite-editor').waitFor();
  await page.getByTestId('invite-front-next').click();
  const eb = page.locator('[data-testid="invite-editor-back"]');
  ok(await eb.locator('[data-testid="invite-back-emoji"]').count() === 0 && !(await eb.innerText()).includes('♡'), `${tag} new "Liefde" invitation: no default heart`);
  ok(await page.getByTestId('invite-emoji-none').getAttribute('aria-checked') === 'true', `${tag} "Geen emoji" selected by default`);
  // select
  await page.getByTestId('invite-emoji').nth(2).click();
  ok(await eb.locator('[data-testid="invite-back-emoji"]').innerText() === '🎂', `${tag} selected emoji on the card`);
  ok(await eb.locator('.lgi-divider span').count() === 1, `${tag} only that emoji, nothing else`);
  // remove by tapping it again
  await page.getByTestId('invite-emoji').nth(2).click();
  ok(await eb.locator('[data-testid="invite-back-emoji"]').count() === 0 && !(await eb.innerText()).includes('♡'), `${tag} removed (tap again): no icon, no fallback`);
  // select another, remove via "Geen emoji"
  await page.getByTestId('invite-emoji').nth(4).click();
  ok(await eb.locator('[data-testid="invite-back-emoji"]').innerText() === '🥂', `${tag} another emoji`);
  await page.getByTestId('invite-emoji-none').click();
  ok(await eb.locator('[data-testid="invite-back-emoji"]').count() === 0, `${tag} removed via "Geen emoji"`);
  ok(await page.getByTestId('invite-emoji-none').innerText() === 'Geen emoji', `${tag} NL "Geen emoji"`);
  await page.screenshot({ path: `${SHOTS}/editor-no-emoji.png` });
  ok(errs.length === 0, `${tag} no page errors`);
  await ctx.close();
}
for (const [id, emoji] of [['inv-1', '🎂'], ['inv-2', null]]) {
  const tag = `preview ${id}`;
  const { ctx, page } = await open({ signedIn: true, reducedMotion: 'reduce' });
  await go(page, `/invites/${id}/edit`, 'invite-editor');
  await page.getByTestId('invite-front-next').click();
  const eb = page.locator('[data-testid="invite-editor-back"]');
  ok(emoji ? await eb.locator('[data-testid="invite-back-emoji"]').innerText() === emoji : await eb.locator('[data-testid="invite-back-emoji"]').count() === 0, `${tag} editor shows ${emoji ?? 'no emoji'}`);
  if (emoji) { // remove it, then the preview must not show it either
    await page.getByTestId('invite-emoji-none').click();
  }
  await page.getByTestId('invite-preview-open').click();
  await page.getByTestId('invite-preview').waitFor();
  ok(await text(page, 'invite-envelope-title') === 'Je bent uitgenodigd', `${tag} preview: the Invitation envelope`);
  await page.locator('[data-testid=invite-preview] [data-testid=invite-reveal][data-phase=card]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(2600);
  const back = page.locator('[data-testid=invite-preview] [data-testid=invite-reveal-back]');
  ok(await back.locator('[data-testid="invite-back-emoji"]').count() === 0 && !(await back.innerText()).includes('♡'), `${tag} preview: ${emoji ? 'removed emoji' : 'no emoji'}, no fallback heart`);
  await ctx.close();
}

await browser.close();
console.log(`verify-envelopes-3dec: ${pass} passed, ${fail} failed`);
if (fail) { for (const f of fails) console.log(`  FAIL ${f}`); process.exit(1); }
console.log(`screenshots: ${SHOTS}`);
