// Invite V2 FINAL (client package 1 Dec 2026): V1 page-5 acceptance + the V2 amendments (LG backgrounds "Binnenkort", RSVP, Wishlist).
// Real browser; every API call is answered inside the browser by a small stateful mock of the backend rules (BACKEND lg.invites.service).
// The format library is imported from BACKEND/constants/inviteFormats.js (the seed source of migration 264).
//   Maker:  entries (3 Dec 2026: Profile row + Give home card); sign-in gate; moment selection loads the right format (nine in order + search); LG backgrounds visible, dimmed,
//           not selectable; custom colour default; own photo upload (and a failed upload); six-line limit, add / remove / reorder, font /
//           size / colour; tap card to edit; text kept when switching background; 2/2 card shows only filled fields; message / date /
//           time / location (Maps search) / emoji; video "Binnenkort"; RSVP + Wishlist off by default; Wishlist needs consent; preview =
//           full guest experience and back to both sides; share (WhatsApp + copy, one link); manage: totals, correct, delete, edit via the
//           same link, cancel.
//   Guest:  no account; envelope shows the title (not a recipient); card animation, both sides again; only activated options; calendar
//           (.ics + Google) and route; RSVP name required, no email, edit via the personal link without a duplicate, extra guests only when
//           allowed; closed after deadline / cancellation; Wishlist link to the shared page; not found; noindex; link preview image.
//   Matrix: NL / EN, 320 / 390 / 1280, light / dark, no horizontal scroll, designed card colours kept in dark mode.
//   APP=http://localhost:3100 node scripts/verify-invite-1dec.mjs
import { mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { chromium } from 'playwright';
import { INVITE_FORMATS } from '../../BACKEND/constants/inviteFormats.js';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/invite-1dec-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const L = {
  nl: {
    mine: 'Mijn uitnodigingen', create: 'Uitnodiging maken', moment: 'Voor welk moment?', next: 'Volgende', lg: 'LG-achtergronden', soon: 'Binnenkort',
    photo: 'Eigen foto', color: 'Eigen achtergrondkleur', lines: 'Tekstregels (max. 6)', addLine: 'Regel toevoegen', front: '1/2 Voorkant', invite: '2/2 Uitnodiging',
    request: 'Vraag om een reactie', requestText: 'Laat gasten doorgeven of ze erbij zijn.', allowGuests: 'Extra gasten toestaan', respondBy: 'Reageren vóór',
    wlAdd: 'Mijn Wishlist toevoegen', wlText: 'Laat gasten ontdekken waar jij blij van wordt.', consent: 'Iedereen met de link kan je Wishlist bekijken',
    preview: 'Voorbeeld bekijken', share: 'Uitnodiging delen', whatsapp: 'Delen via WhatsApp', copy: 'Link kopiëren', ready: 'Je uitnodiging is klaar!',
    question: 'Ben je erbij?', yes: 'Ik ben erbij!', maybe: 'Misschien', no: 'Ik kan helaas niet', name: 'Jouw naam', guests: 'Aantal personen',
    send: 'Reactie versturen', edit: 'Reactie wijzigen', sent: 'Je reactie is doorgegeven.', responses: 'Reacties', confirmed: 'Bevestigde personen',
    closed: 'Reageren is niet meer mogelijk.', discover: 'Ontdek wat Bas leuk vindt', calendar: 'Toevoegen aan agenda', route: 'Route bekijken',
    cancelledTitle: 'Deze uitnodiging is geannuleerd', notFound: 'Deze uitnodiging is niet gevonden.', from: 'Van Bas', video: 'Video toevoegen',
    signIn: 'Log in om een uitnodiging te maken', firstLine: 'JE BENT UITGENODIGD', search: 'Meer momenten zoeken',
    moments: ['Verjaardag', 'Samen tafelen', 'Samen eropuit', 'Feest & borrel', 'Jubileum', 'Liefde', 'Mijlpaal', 'Feestdagen', 'Zomaar samen'],
  },
  en: {
    mine: 'My invitations', create: 'Create an invitation', moment: 'Which moment?', next: 'Next', lg: 'LG backgrounds', soon: 'Coming soon',
    photo: 'Your photo', color: 'Custom background colour', lines: 'Text lines (max. 6)', addLine: 'Add line', front: '1/2 Front', invite: '2/2 Invitation',
    request: 'Request a response', requestText: 'Let guests confirm whether they can attend.', allowGuests: 'Allow additional guests', respondBy: 'Respond by',
    wlAdd: 'Add my Wishlist', wlText: 'Let guests discover what you would love to receive.', consent: 'Anyone with the link can view your Wishlist',
    preview: 'Preview invitation', share: 'Share invitation', whatsapp: 'Share via WhatsApp', copy: 'Copy link', ready: 'Your invitation is ready!',
    question: 'Will you be joining us?', yes: 'I’ll be there!', maybe: 'Maybe', no: 'I can’t make it', name: 'Your name', guests: 'Number of guests',
    send: 'Send response', edit: 'Edit response', sent: 'Your response has been sent.', responses: 'Responses', confirmed: 'Confirmed guests',
    closed: 'Responses are now closed.', discover: 'Discover what Bas likes', calendar: 'Add to calendar', route: 'View route',
    cancelledTitle: 'This invitation has been cancelled', notFound: 'This invitation could not be found.', from: 'From Bas', video: 'Add video',
    signIn: 'Sign in to create an invitation', firstLine: "YOU'RE INVITED", search: 'Search more moments',
    moments: ['Birthday', 'Dinner together', 'Day out together', 'Party & drinks', 'Anniversary', 'Love', 'Milestone', 'Holidays', 'Just because'],
  },
};

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'bas@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { name: 'Bas Jansen' } };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';

// A real 240 x 240 PNG (solid colour) for the photo upload.
function png(w = 240, h = 240) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 60; raw[o + 1] = 110 + (y % 80); raw[o + 2] = 160; }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PNG = png();

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date());
const plusDays = (n) => { const d = new Date(`${today()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// ── Stateful mock of the invite backend ──────────────────────────────────────────────────────────────────────────────────────────
function newState() { return { invites: new Map(), responses: [], links: [], seq: 0, calls: [], failNext: {} }; }
const tok = (c, n) => `${c}${'x'.repeat(42)}${n}`.slice(0, 44);
function lifecycle(inv) { return inv.status === 'cancelled' ? 'cancelled' : inv.event_date && inv.event_date < today() ? 'past' : 'active'; }
function win(inv) {
  if (!inv.rsvp_enabled) return { new: false, edit: false, reason: 'disabled' };
  if (inv.status === 'cancelled') return { new: false, edit: false, reason: 'cancelled' };
  if (inv.event_date && inv.event_date < today()) return { new: false, edit: false, reason: 'past' };
  if (inv.rsvp_deadline && inv.rsvp_deadline < today()) return { new: false, edit: true, reason: 'deadline' };
  return { new: true, edit: true, reason: null };
}
function totals(inv) {
  const t = { yes: 0, maybe: 0, no: 0, total: 0, confirmed_guests: 0 };
  for (const r of inv.__responses()) { t[r.status] += 1; t.total += 1; if (r.status === 'yes') t.confirmed_guests += inv.rsvp_allow_guests ? r.guests : 1; }
  return t;
}
function activeLink(state, inv) { return state.links.find((l) => l.invitation_id === inv.id && !l.revoked) ?? null; }
function owner(state, inv) {
  const link = activeLink(state, inv);
  const { __responses, ...rest } = inv;
  return { ...rest, lifecycle: lifecycle(inv), rsvp_window: win(inv), totals: totals(inv), responses: inv.__responses(), wishlist: link ? { enabled: true, active: true, token: link.token } : { enabled: false, active: false, token: null } };
}
function publicOf(state, inv) {
  const w = win(inv); const link = activeLink(state, inv);
  return {
    title: inv.title, locale: inv.locale, front: inv.front, message: inv.message, sender_name: inv.sender_name, event_date: inv.event_date, start_time: inv.start_time,
    end_time: inv.end_time, address: inv.address, lat: inv.lat, lng: inv.lng, place_name: inv.place_name, location_note: inv.location_note, emoji: inv.emoji,
    lifecycle: lifecycle(inv), rsvp: inv.rsvp_enabled ? { enabled: true, deadline: inv.rsvp_deadline, allow_guests: inv.rsvp_allow_guests, open_new: w.new, open_edit: w.edit, closed_reason: w.reason } : { enabled: false },
    wishlist: link && inv.status !== 'cancelled' ? { token: link.token } : null,
  };
}
function addInvite(state, body, extra = {}) {
  state.seq += 1;
  const id = `inv-${state.seq}`;
  const inv = { ...body, id, token: tok('T', state.seq), status: 'active', created_at: new Date(Date.now() + state.seq).toISOString(), ...extra };
  inv.__responses = () => state.responses.filter((r) => r.invitation_id === id).map(({ edit_token, invitation_id, ...r }) => r);
  state.invites.set(id, inv);
  return inv;
}
const SAMPLE = (extra = {}) => ({
  format_key: 'verjaardag', locale: 'nl', title: 'Verjaardag Bas', front: { mode: 'color', bg_color: '#F9E1DC', photo_url: null, lines: [{ text: 'Samen mijn', font: 'italic', size: 38, color: '#3A1F1D' }, { text: 'verjaardag vieren!', font: 'italic', size: 38, color: '#3A1F1D' }] },
  message: 'Kom je ook?', sender_name: 'Bas', event_date: plusDays(14), start_time: '19:00', end_time: null, address: 'Grote Markt 2, 2011 RD Haarlem', lat: 52.3812, lng: 4.6365,
  place_name: 'Lunchplek', location_note: 'Achterzaal', emoji: '🎉', rsvp_enabled: true, rsvp_deadline: plusDays(10), rsvp_allow_guests: true, ...extra,
});

async function mockApi(ctx, state, { signedIn }) {
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    const m = req.method(); const p = url.pathname;
    if (m === 'OPTIONS') return json({});
    if (m !== 'GET') state.calls.push({ m, p, body: req.postData(), headers: req.headers() });
    if (state.failNext[`${m} ${p}`]) { delete state.failNext[`${m} ${p}`]; return json({ error: 'boom' }, 500); }
    if (p === '/photo.png') return route.fulfill({ status: 200, contentType: 'image/png', headers: cors, body: PNG });
    if (p === '/api/business/me') return json({ error: 'not_a_business' }, signedIn ? 403 : 401);
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return signedIn ? json({ id: USER.id, email: USER.email, first_name: 'Bas', onboarding_completed_at: '2026-01-01T00:00:00Z' }) : json({ error: 'x' }, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    if (p === '/api/geocode/search') return json((url.searchParams.get('q') ?? '').length >= 3 ? [{ label: 'Grote Markt 2, 2011 RD Haarlem', lat: 52.3812, lng: 4.6365 }] : []);
    if (p === '/api/geocode/reverse') return json({ label: 'Grote Markt 2, 2011 RD Haarlem' });
    if (p === '/api/geocode/nearest-city') return json({ id: 'c1', name: 'Haarlem' });
    if (p === '/api/lg/invite-formats') return json({ formats: INVITE_FORMATS });
    if (p === '/api/lg/me/invites/photo' && m === 'POST') return json({ url: 'http://localhost:3001/photo.png' }, 201);
    let mm;
    const mine = (id) => { const inv = state.invites.get(id); return inv && inv.customer_id === USER.id ? inv : null; };
    if (p.startsWith('/api/lg/me/') && !signedIn) return json({ error: 'unauthorized' }, 401);
    if (p === '/api/lg/me/invites' && m === 'GET') return json({ available: true, invites: [...state.invites.values()].filter((i) => i.customer_id === USER.id).reverse().map((i) => owner(state, i)) });
    if (p === '/api/lg/me/invites' && m === 'POST') { const inv = addInvite(state, JSON.parse(req.postData()), { customer_id: USER.id }); return json(owner(state, inv), 201); }
    if ((mm = p.match(/^\/api\/lg\/me\/invites\/([^/]+)$/))) {
      const inv = mine(mm[1]); if (!inv) return json({ error: 'not_found' }, 404);
      if (m === 'GET') return json(owner(state, inv));
      if (m === 'PATCH') { Object.assign(inv, JSON.parse(req.postData())); return json(owner(state, inv)); }
    }
    if ((mm = p.match(/^\/api\/lg\/me\/invites\/([^/]+)\/cancel$/)) && m === 'POST') {
      const inv = mine(mm[1]); if (!inv) return json({ error: 'not_found' }, 404);
      inv.status = 'cancelled'; state.links.filter((l) => l.invitation_id === inv.id).forEach((l) => { l.revoked = true; });
      return json(owner(state, inv));
    }
    if ((mm = p.match(/^\/api\/lg\/me\/invites\/([^/]+)\/wishlist$/))) {
      const inv = mine(mm[1]); if (!inv) return json({ error: 'not_found' }, 404);
      if (m === 'POST') {
        if (JSON.parse(req.postData() || '{}').consent !== true) return json({ error: 'consent_required' }, 400);
        if (!activeLink(state, inv)) state.links.push({ invitation_id: inv.id, token: tok('W', state.links.length + 1), revoked: false });
      } else state.links.filter((l) => l.invitation_id === inv.id).forEach((l) => { l.revoked = true; });
      return json(owner(state, inv));
    }
    if ((mm = p.match(/^\/api\/lg\/me\/invites\/([^/]+)\/responses\/([^/]+)$/))) {
      const inv = mine(mm[1]); const r = state.responses.find((x) => x.id === mm[2] && x.invitation_id === mm[1]);
      if (!inv || !r) return json({ error: 'not_found' }, 404);
      if (m === 'PATCH') { const b = JSON.parse(req.postData()); Object.assign(r, { name: b.name, status: b.status, guests: inv.rsvp_allow_guests && b.status === 'yes' ? b.guests : 1, note: b.note }); }
      if (m === 'DELETE') state.responses = state.responses.filter((x) => x !== r);
      return json(owner(state, inv));
    }
    // guest
    const byToken = (t) => [...state.invites.values()].find((i) => i.token === t) ?? null;
    if ((mm = p.match(/^\/api\/lg\/invite\/([^/]+)$/)) && m === 'GET') { const inv = byToken(mm[1]); return inv ? json(publicOf(state, inv)) : json({ error: 'invite_not_found' }, 404); }
    if ((mm = p.match(/^\/api\/lg\/invite\/([^/]+)\/responses$/)) && m === 'POST') {
      const inv = byToken(mm[1]); if (!inv) return json({ error: 'invite_not_found' }, 404);
      if (!win(inv).new) return json({ error: 'responses_closed' }, 409);
      const b = JSON.parse(req.postData());
      if (!b.name?.trim()) return json({ error: 'name_required' }, 400);
      const r = { id: `r${state.responses.length + 1}-${Date.now()}`, invitation_id: inv.id, edit_token: tok('E', state.responses.length + 1), name: b.name.trim(), status: b.status, guests: inv.rsvp_allow_guests && b.status === 'yes' ? b.guests : 1, note: b.note ?? null };
      state.responses.push(r);
      return json({ response: { name: r.name, status: r.status, guests: r.guests, note: r.note }, edit_token: r.edit_token }, 201);
    }
    if ((mm = p.match(/^\/api\/lg\/invite\/([^/]+)\/response$/))) {
      const inv = byToken(mm[1]); const et = req.headers()['x-invite-response-token'];
      const r = inv && state.responses.find((x) => x.invitation_id === inv.id && x.edit_token === et);
      if (!r) return json({ error: 'response_not_found' }, 404);
      if (m === 'PUT') { if (!win(inv).edit) return json({ error: 'responses_closed' }, 409); const b = JSON.parse(req.postData()); Object.assign(r, { name: b.name, status: b.status, guests: inv.rsvp_allow_guests && b.status === 'yes' ? b.guests : 1, note: b.note }); }
      return json({ response: { name: r.name, status: r.status, guests: r.guests, note: r.note } });
    }
    if ((mm = p.match(/^\/api\/lg\/wishlist-share\/([^/]+)$/))) {
      const link = state.links.find((l) => l.token === mm[1] && !l.revoked);
      return link ? json({ first_name: 'Bas', items: [] }) : json({ error: 'wishlist_unavailable' }, 404);
    }
    return json([]);
  });
}

const browser = await chromium.launch();
async function open({ width = 390, locale = 'nl', theme = 'light', signedIn = true, state, reducedMotion = 'reduce' }) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 900 ? 900 : 844 }, reducedMotion, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  await ctx.addInitScript(({ l, th, s, key }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', th);
    if (s) localStorage.setItem(key, JSON.stringify(s)); else localStorage.removeItem(key);
  }, { l: locale, th: theme, s: signedIn ? SESSION : null, key: AUTH_KEY });
  await mockApi(ctx, state, { signedIn });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  return { ctx, page, errs };
}
const go = async (page, path, testId) => {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  if (testId) await page.getByTestId(testId).first().waitFor({ timeout: 120000 });
  await page.waitForTimeout(300);
};
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const text = (page, id) => page.getByTestId(id).first().innerText();
const waitRevealed = async (page) => { await page.locator('[data-testid=invite-reveal][data-phase=card]').first().waitFor({ timeout: 20000 }); await page.waitForTimeout(2600); };

// ── 1. Maker journey (NL, 390, light) ─────────────────────────────────────────────────────────────────────────────────────────────
{
  const T = L.nl; const state = newState();
  // signed out: create needs an account
  {
    const { ctx, page } = await open({ signedIn: false, state });
    await go(page, '/invites/new', 'invite-sign-in');
    ok((await text(page, 'invite-sign-in')).includes(T.signIn), 'signed-out create shows the NL sign-in gate');
    await ctx.close();
  }
  const { ctx, page, errs } = await open({ state });
  // 3 Dec 2026 (brief "Navigation & profile"): "Mijn uitnodigingen" is a Profile row, "Uitnodiging maken" a card on the Give home
  await go(page, '/profile', 'profile-row-invites');
  ok((await text(page, 'profile-row-invites')).includes(T.mine) && await page.getByTestId('profile-row-invites').getAttribute('href') === '/invites', 'profile shows Mijn uitnodigingen -> /invites');
  await go(page, '/give', 'give-invite-widget');
  ok((await text(page, 'give-invite-widget')).includes(T.create), 'Give home shows Uitnodiging maken');
  await page.getByTestId('give-invite-widget').click();
  await page.getByTestId('invite-moment').waitFor({ timeout: 60000 });
  await page.waitForURL(/\/invites\/new/);
  const tiles = await page.locator('[data-testid=invite-moment-grid] > button').allInnerTexts();
  // each tile shows its emoji above the label: compare the label line
  ok(JSON.stringify(tiles.map((s) => s.trim().split('\n').at(-1).trim())) === JSON.stringify(T.moments), `nine moments in the brief order (${tiles.join(' | ')})`);
  ok(await page.getByTestId('invite-moment-next').isDisabled(), 'Volgende disabled until a moment is chosen');
  await page.getByTestId('invite-moment-search-open').click();
  await page.getByTestId('invite-moment-search-input').fill('trouw');
  ok(await page.getByTestId('invite-moment-result-bruiloft').isVisible(), 'search finds Bruiloft by its tag');
  await page.getByTestId('invite-moment-search-input').fill('zzzq');
  ok(await page.getByTestId('invite-moment-none').isVisible(), 'search without result says so');
  await page.getByTestId('invite-moment-verjaardag').click();
  await page.getByTestId('invite-moment-next').click();
  await page.getByTestId('invite-editor').waitFor();

  // 1/2 Voorkant
  const fmt = INVITE_FORMATS.find((f) => f.key === 'verjaardag');
  const cardLines = await page.locator('[data-testid=invite-editor-front] [data-testid=invite-front-line]').allInnerTexts();
  ok(JSON.stringify(cardLines) === JSON.stringify(fmt.lines_nl.map((l) => l.text)), `moment preloads its approved text (${cardLines.join(' / ')})`);
  ok(await page.getByTestId('invite-editor-front').getAttribute('data-mode') === 'color', 'custom background colour is the default');
  ok(await page.getByTestId('invite-design-color').getAttribute('aria-pressed') === 'true', 'Eigen achtergrondkleur selected');
  const lg = page.getByTestId('invite-design-lg');
  ok(await lg.isDisabled() && (await lg.innerText()).includes(T.lg) && (await text(page, 'invite-design-lg-badge')) === T.soon, 'LG-achtergronden visible, disabled, "Binnenkort"');
  ok(Number(await lg.evaluate((el) => getComputedStyle(el).opacity)) < 0.8, 'LG-achtergronden dimmed');
  ok((await text(page, 'invite-design-photo')).includes(T.photo) && (await text(page, 'invite-design-color')).includes(T.color), 'design option labels NL');
  const bg0 = await page.getByTestId('invite-editor-front').evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.locator('[data-testid=invite-bg-colors] [role=radio]').nth(6).click();
  ok(bg0 !== await page.getByTestId('invite-editor-front').evaluate((el) => getComputedStyle(el).backgroundColor), 'background colour changes the card');
  // tap card line -> edits that line
  await page.locator('[data-testid=invite-editor-front] [data-testid=invite-front-line]').nth(1).click();
  ok(await page.locator('[data-testid=invite-line-text]').nth(1).evaluate((el) => el === document.activeElement), 'tapping a line on the card focuses its text field');
  await page.locator('[data-testid=invite-line-text]').nth(1).fill('Samen mijn 40e');
  ok((await page.locator('[data-testid=invite-editor-front] [data-testid=invite-front-line]').nth(1).innerText()) === 'Samen mijn 40e', 'typed text shows on the card');
  // font / size / colour per line
  await page.locator('[data-testid=invite-line-font]').nth(1).selectOption('serif');
  await page.locator('[data-testid=invite-line-size]').nth(1).selectOption('52');
  await page.locator('[data-testid=invite-line-color]').nth(1).evaluate((el) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '#1f2b4d'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  const st = await page.locator('[data-testid=invite-editor-front] [data-testid=invite-front-line]').nth(1).evaluate((el) => ({ f: getComputedStyle(el).fontFamily, c: getComputedStyle(el).color, s: parseFloat(getComputedStyle(el).fontSize), w: el.closest('[data-testid=invite-editor-front]').clientWidth }));
  ok(st.f.includes('LG Invite Serif'), `font applied (${st.f})`);
  ok(Math.abs(st.s - (52 / 320) * st.w) < 1.5, `size scales with the card (${st.s}px at ${st.w}px)`);
  ok(st.c === 'rgb(31, 43, 77)', `colour applied (${st.c})`);
  // add up to six, then the limit
  for (let i = 0; i < 3; i += 1) await page.getByTestId('invite-line-add').click();
  ok(await page.getByTestId('invite-line-row').count() === 6 && await page.getByTestId('invite-line-add').isDisabled(), 'six lines max, add disabled');
  ok(await page.getByTestId('invite-lines-max').isVisible(), 'six-line limit explained');
  for (let i = 0; i < 2; i += 1) await page.getByTestId('invite-line-remove').last().click();
  await page.locator('[data-testid=invite-line-text]').nth(3).fill('Laatste regel');
  await page.locator('[data-testid=invite-line-up]').nth(3).click();
  const order = await page.locator('[data-testid=invite-editor-front] [data-testid=invite-front-line]').allInnerTexts();
  ok(order[2] === 'Laatste regel', `reorder moves the line on the card (${order.join(' / ')})`);
  await page.locator('[data-testid=invite-line-down]').nth(2).click();
  // photo: a failed upload keeps everything, then a real upload
  state.failNext['POST /api/lg/me/invites/photo'] = true;
  await page.getByTestId('invite-photo-input').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await page.getByTestId('invite-photo-error').waitFor({ timeout: 15000 });
  ok(await page.getByTestId('invite-editor-front').getAttribute('data-mode') === 'color', 'failed upload: error shown, colour design kept');
  const linesBefore = await page.locator('[data-testid=invite-editor-front] [data-testid=invite-front-line]').allInnerTexts();
  await page.getByTestId('invite-photo-input').setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: PNG });
  await page.locator('[data-testid=invite-editor-front][data-mode=photo]').waitFor({ timeout: 15000 });
  const up = state.calls.filter((c) => c.p === '/api/lg/me/invites/photo').pop();
  ok(up && /multipart\/form-data/.test(up.headers['content-type'] ?? ''), 'photo sent as an upload');
  ok(JSON.stringify(await page.locator('[data-testid=invite-editor-front] [data-testid=invite-front-line]').allInnerTexts()) === JSON.stringify(linesBefore), 'text kept when switching to a photo');
  await page.getByTestId('invite-design-color').click();
  ok(await page.getByTestId('invite-editor-front').getAttribute('data-mode') === 'color' && JSON.stringify(await page.locator('[data-testid=invite-editor-front] [data-testid=invite-front-line]').allInnerTexts()) === JSON.stringify(linesBefore), 'back to colour: text kept');
  await page.getByTestId('invite-design-photo').click();
  ok(await page.getByTestId('invite-editor-front').getAttribute('data-mode') === 'photo', 'uploaded photo reselectable');
  ok(await page.getByTestId('invite-tab-front').innerText() === T.front, 'tab 1/2 Voorkant');
  await page.screenshot({ path: `${SHOTS}/maker-front.png`, fullPage: false });
  await page.getByTestId('invite-front-next').click();

  // 2/2 Uitnodiging
  ok(await page.getByTestId('invite-tab-details').getAttribute('aria-selected') === 'true', '2/2 Uitnodiging opens');
  ok(await page.getByTestId('invite-rsvp-toggle-switch').getAttribute('aria-checked') === 'false' && await page.getByTestId('invite-wishlist-toggle-switch').getAttribute('aria-checked') === 'false', 'RSVP and Wishlist off by default');
  ok((await text(page, 'invite-rsvp-toggle')).includes(T.request) && (await text(page, 'invite-rsvp-toggle')).includes(T.requestText), 'RSVP copy exact');
  ok((await text(page, 'invite-wishlist-toggle')).includes(T.wlAdd) && (await text(page, 'invite-wishlist-toggle')).includes(T.wlText), 'Wishlist copy exact');
  ok(await page.getByTestId('invite-video-switch').isDisabled() && (await text(page, 'invite-video')).includes(T.soon), 'video visible but "Binnenkort"');
  await page.getByTestId('invite-title').fill('Verjaardag Bas');
  await page.getByTestId('invite-back-message-edit').click();
  await page.getByTestId('invite-message-input').fill('Ik word 40 en vier het graag met jou!');
  await page.getByTestId('invite-sender-input').fill('Bas');
  await page.getByTestId('invite-sheet-message-save').click();
  ok((await text(page, 'invite-back-message')).includes('Ik word 40'), 'message on the ivory card');
  await page.getByTestId('invite-row-date').click();
  await page.getByTestId('invite-date-input').fill(plusDays(14));
  await page.getByTestId('invite-sheet-date-save').click();
  await page.getByTestId('invite-row-time').click();
  await page.getByTestId('invite-start-input').fill('14:00');
  await page.getByTestId('invite-end-input').fill('17:00');
  await page.getByTestId('invite-sheet-time-save').click();
  ok((await text(page, 'invite-row-time')).includes('14.00 uur – 17.00 uur'), 'time range NL');
  await page.getByTestId('invite-row-location').click();
  await page.getByTestId('invite-loc-name').fill('Van der Valk Hotel Haarlem');
  await page.getByTestId('address-search').fill('Grote Markt');
  await page.getByText('Grote Markt 2, 2011 RD Haarlem').first().click();
  await page.getByTestId('invite-loc-note').fill('Zaal: De IJsseltoren');
  ok((await text(page, 'invite-loc-display')).includes('Van der Valk Hotel Haarlem'), 'location display preview');
  await page.getByTestId('invite-loc-save').click();
  ok((await text(page, 'invite-row-location')).includes('Grote Markt 2'), 'Maps address on the card');
  await page.getByTestId('invite-emoji').nth(2).click();
  ok(await page.getByTestId('invite-back-emoji').innerText() === '🎂', 'one emoji on the back');
  await page.getByTestId('invite-rsvp-toggle-switch').click();
  await page.getByTestId('invite-rsvp-deadline-input').fill(plusDays(10));
  await page.getByTestId('invite-rsvp-guests-toggle').click();
  await page.getByTestId('invite-wishlist-toggle-switch').click();
  ok((await text(page, 'invite-wishlist-consent')).includes(T.consent), 'Wishlist consent explains the link');
  await page.getByTestId('invite-preview-open').click();
  ok(await page.getByTestId('invite-editor-error').isVisible() && await page.getByTestId('invite-preview').count() === 0, 'no preview without Wishlist consent');
  await page.getByTestId('invite-wishlist-consent-box').click();
  await page.screenshot({ path: `${SHOTS}/maker-details.png`, fullPage: false });
  await page.getByTestId('invite-preview-open').click();

  // preview = guest experience
  await page.getByTestId('invite-preview').waitFor();
  ok((await text(page, 'invite-envelope-title')) === 'Je bent uitgenodigd' && (await text(page, 'invite-envelope-from')) === T.from, 'preview envelope: "Je bent uitgenodigd" + organiser (V9)');
  await waitRevealed(page);
  ok(await page.locator('[data-testid=invite-preview] [data-testid=invite-reveal]').getAttribute('data-side') === 'back', 'preview card turns to the invitation');
  ok(await page.locator('[data-testid=invite-preview] [data-testid=invite-rsvp]').isVisible() && await page.locator('[data-testid=invite-preview] [data-testid=invite-wishlist-link]').isVisible(), 'preview shows RSVP and Wishlist');
  await page.getByTestId('invite-preview-edit-front').click();
  ok(await page.getByTestId('invite-preview').count() === 0 && await page.getByTestId('invite-tab-front').getAttribute('aria-selected') === 'true', 'preview -> back to the front');
  await page.getByTestId('invite-tab-details').click();
  await page.getByTestId('invite-preview-open').click();
  await page.getByTestId('invite-preview-edit-back').click();
  ok(await page.getByTestId('invite-tab-details').getAttribute('aria-selected') === 'true', 'preview -> back to the invitation side');
  ok((await text(page, 'invite-back-message')).includes('Ik word 40'), 'content kept after preview');
  await page.getByTestId('invite-preview-open').click();
  state.failNext['POST /api/lg/me/invites'] = true;
  await page.getByTestId('invite-preview-confirm').click();
  await page.getByTestId('invite-save-error').waitFor();
  ok(true, 'save failure shown, preview stays');
  await page.getByTestId('invite-preview-confirm').click();
  await page.getByTestId('invite-shared').waitFor();
  const created = [...state.invites.values()][0];
  const createCall = state.calls.find((c) => c.m === 'POST' && c.p === '/api/lg/me/invites' && c.body);
  const body = JSON.parse(createCall.body);
  ok(body.rsvp_enabled === true && body.rsvp_allow_guests === true && body.rsvp_deadline === plusDays(10) && body.front.lines.length === 4 && body.front.mode === 'photo', 'saved invitation carries the editor state');
  ok(!('email' in body) && !('customer_id' in body), 'no account data in the body');
  ok(state.calls.some((c) => c.p === `/api/lg/me/invites/${created.id}/wishlist` && JSON.parse(c.body).consent === true), 'Wishlist enabled with consent after saving');
  ok((await text(page, 'invite-shared')).includes(T.ready), 'share screen');
  const wa = await page.getByTestId('invite-share-whatsapp').getAttribute('href');
  ok(wa.startsWith('https://wa.me/?text=') && decodeURIComponent(wa).includes(`/invite/${created.token}`), 'WhatsApp shares the one link');
  await page.getByTestId('invite-share-copy').click();
  ok((await page.evaluate(() => navigator.clipboard.readText())).endsWith(`/invite/${created.token}`), 'copy link');
  ok(errs.length === 0, `maker: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── 2. Guest (no account, NL, 390) ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const T = L.nl; const state = newState();
  const inv = addInvite(state, SAMPLE(), { customer_id: USER.id });
  state.links.push({ invitation_id: inv.id, token: tok('W', 1), revoked: false });
  const { ctx, page, errs } = await open({ signedIn: false, state, reducedMotion: 'no-preference' });
  await go(page, `/invite/${inv.token}`, 'invite-envelope');
  ok((await text(page, 'invite-envelope-title')) === 'Je bent uitgenodigd' && await page.getByTestId('invite-envelope-wax-seal').count() === 1 && await page.getByTestId('invite-envelope-bow').count() === 0, 'envelope: "Je bent uitgenodigd", red wax seal, no bow (V9)');
  const robots = await page.locator('meta[name=robots]').getAttribute('content');
  ok(/noindex/.test(robots ?? ''), `noindex meta (${robots})`);
  ok(await page.locator('meta[property="og:image"]').count() > 0, 'link preview image declared');
  const phases = new Set();
  for (let i = 0; i < 40; i += 1) { phases.add(await page.getByTestId('invite-reveal').getAttribute('data-phase')); if (phases.has('card')) break; await page.waitForTimeout(150); }
  ok(['closed', 'flap', 'rising', 'card'].every((p) => phases.has(p)), `envelope -> card animation (${[...phases].join(',')})`);
  ok(await page.getByTestId('invite-reveal').getAttribute('data-side') === 'front', 'front first');
  await page.waitForTimeout(2600);
  ok(await page.getByTestId('invite-reveal').getAttribute('data-side') === 'back', 'then turns to the invitation');
  ok(await page.locator('[data-testid=gift-box], [class*=lgr-box]').count() === 0, 'no Gift box');
  await page.getByTestId('invite-turn').click();
  ok(await page.getByTestId('invite-reveal').getAttribute('data-side') === 'front', 'view the front again');
  await page.getByTestId('invite-turn').click();
  ok((await text(page, 'invite-reveal-back')).includes('Lunchplek') && (await text(page, 'invite-reveal-back')).includes('Achterzaal'), 'location name + note on the card');
  const route = await page.getByTestId('invite-route-button').getAttribute('href');
  ok(route === 'https://www.google.com/maps/dir/?api=1&destination=52.3812,4.6365', `route in Google Maps (${route})`);
  await page.getByTestId('invite-calendar').locator('summary').click();
  const gcal = new URL(await page.getByTestId('invite-calendar-google').getAttribute('href'));
  ok(gcal.hostname === 'calendar.google.com' && gcal.searchParams.get('dates') === `${plusDays(14).replaceAll('-', '')}T190000/${plusDays(14).replaceAll('-', '')}T210000` && gcal.searchParams.get('ctz') === 'Europe/Amsterdam', `Google Calendar link (${gcal.searchParams.get('dates')})`);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('invite-calendar-ics').click()]);
  const ics = await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8');
  ok(ics.includes('SUMMARY:Verjaardag Bas') && ics.includes(`DTSTART;TZID=Europe/Amsterdam:${plusDays(14).replaceAll('-', '')}T190000`) && ics.includes('LOCATION:Lunchplek\\, Grote Markt 2'), '.ics file');
  ok(dl.suggestedFilename().endsWith('.ics'), '.ics download');
  // RSVP
  ok((await text(page, 'invite-rsvp')).includes(T.question) && (await text(page, 'invite-rsvp-yes')).includes(T.yes) && (await text(page, 'invite-rsvp-maybe')).includes(T.maybe) && (await text(page, 'invite-rsvp-no')).includes(T.no), 'RSVP copy exact');
  ok(await page.locator('[data-testid=invite-rsvp] input[type=email]').count() === 0, 'no email field');
  await page.getByTestId('invite-rsvp-yes').click();
  await page.getByTestId('invite-rsvp-send').click();
  ok(await page.getByTestId('invite-rsvp-error').isVisible() && !state.calls.some((c) => c.p.endsWith('/responses')), 'name required before sending');
  await page.getByTestId('invite-rsvp-name').fill('Sophie Jansen');
  ok(await page.getByTestId('invite-rsvp-guests').isVisible(), 'number of people asked when guests are allowed');
  await page.getByTestId('invite-rsvp-guests').selectOption('3');
  await page.getByTestId('invite-rsvp-maybe').click();
  ok(await page.getByTestId('invite-rsvp-guests').count() === 0, 'number of people only for Yes');
  await page.getByTestId('invite-rsvp-yes').click();
  await page.getByTestId('invite-rsvp-guests').selectOption('3');
  await page.getByTestId('invite-rsvp-send').click();
  await page.getByTestId('invite-rsvp-sent').waitFor();
  ok((await text(page, 'invite-rsvp-sent')) === T.sent, 'response sent copy');
  const editUrl = await text(page, 'invite-rsvp-edit-url');
  ok(editUrl.includes(`/invite/${inv.token}?r=`), 'personal edit link shown');
  ok(state.responses.length === 1 && state.responses[0].guests === 3, 'one response with 3 people');
  // reload: own response restored from this device, edit -> PUT, never a second POST
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('invite-rsvp-done').waitFor({ timeout: 30000 });
  await page.getByTestId('invite-rsvp-edit').click();
  ok(await page.getByTestId('invite-rsvp-name').inputValue() === 'Sophie Jansen', 'edit form prefilled');
  await page.getByTestId('invite-rsvp-maybe').click();
  await page.getByTestId('invite-rsvp-send').click();
  await page.getByTestId('invite-rsvp-done').waitFor();
  ok(state.responses.length === 1 && state.responses[0].status === 'maybe' && state.responses[0].guests === 1, 'edit updates, no duplicate');
  ok(state.calls.filter((c) => c.m === 'POST' && c.p.endsWith('/responses')).length === 1 && state.calls.some((c) => c.m === 'PUT'), 'one POST, then PUT');
  // the edit link on another device
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await ctx2.addInitScript(() => { localStorage.setItem('lg_locale', 'nl'); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); });
  await mockApi(ctx2, state, { signedIn: false });
  const p2 = await ctx2.newPage();
  await p2.goto(editUrl.replace(/^https?:\/\/[^/]+/, APP), { waitUntil: 'domcontentloaded' });
  await p2.getByTestId('invite-rsvp-done').waitFor({ timeout: 60000 });
  ok((await p2.getByTestId('invite-rsvp-own-status').innerText()).includes('Sophie Jansen'), 'edit link opens the own response on another device');
  ok(!p2.url().includes('?r='), 'edit token removed from the address bar');
  await ctx2.close();
  // Wishlist link
  const wl = page.getByTestId('invite-wishlist-link');
  ok((await wl.innerText()).includes(T.discover) && (await wl.getAttribute('href')) === `/wishlist/${tok('W', 1)}`, 'Wishlist link to the shared page');
  await wl.click();
  await page.waitForURL(/\/wishlist\//);
  ok(true, 'Wishlist page opens');
  await page.screenshot({ path: `${SHOTS}/guest-wishlist.png` });
  ok(errs.length === 0, `guest: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── 3. Only activated options; closing; cancelled; not found; organiser management ─────────────────────────────────────────────
{
  const T = L.nl; const state = newState();
  const plain = addInvite(state, SAMPLE({ rsvp_enabled: false, rsvp_deadline: null, address: null, lat: null, lng: null, place_name: null, location_note: null, event_date: null, start_time: null }), { customer_id: USER.id });
  const late = addInvite(state, SAMPLE({ rsvp_deadline: plusDays(-1), rsvp_allow_guests: false }), { customer_id: USER.id });
  const { ctx, page } = await open({ signedIn: false, state });
  await go(page, `/invite/${plain.token}`, 'invite-envelope');
  await waitRevealed(page);
  ok(await page.getByTestId('invite-rsvp').count() === 0 && await page.getByTestId('invite-wishlist-link').count() === 0 && await page.getByTestId('invite-actions').count() === 0, 'optional features hidden when not activated');
  ok(await page.locator('[data-testid=invite-reveal-back] [data-testid=invite-row-date], [data-testid=invite-reveal-back] [data-testid=invite-row-location]').count() === 0, 'only filled fields on the card');
  await go(page, `/invite/${late.token}`, 'invite-envelope');
  await waitRevealed(page);
  ok((await text(page, 'invite-rsvp-closed')) === T.closed, 'new responses closed after the deadline');
  await go(page, `/invite/${'Z'.repeat(43)}`, 'invite-guest-not-found');
  ok((await text(page, 'invite-guest-not-found')).includes(T.notFound), 'unknown link: not found');
  await ctx.close();

  // organiser: totals, correct, delete, edit (same link), cancel
  const inv = addInvite(state, SAMPLE(), { customer_id: USER.id });
  state.responses.push(
    { id: 'ra', invitation_id: inv.id, edit_token: 'ea', name: 'Sophie', status: 'yes', guests: 2, note: 'Gezellig!' },
    { id: 'rb', invitation_id: inv.id, edit_token: 'eb', name: 'Thomas', status: 'yes', guests: 1, note: null },
    { id: 'rc', invitation_id: inv.id, edit_token: 'ec', name: 'Lisa', status: 'maybe', guests: 1, note: null },
    { id: 'rd', invitation_id: inv.id, edit_token: 'ed', name: 'Mark', status: 'no', guests: 1, note: null },
  );
  const o = await open({ state });
  await go(o.page, `/invites/${inv.id}`, 'invite-manage');
  const tot = async () => ({ yes: (await text(o.page, 'invite-total-yes')).split('\n')[0], maybe: (await text(o.page, 'invite-total-maybe')).split('\n')[0], no: (await text(o.page, 'invite-total-no')).split('\n')[0], all: await text(o.page, 'invite-total-responses'), conf: await text(o.page, 'invite-total-confirmed') });
  let t0 = await tot();
  ok(t0.yes === '2' && t0.maybe === '1' && t0.no === '1' && t0.all === '4' && t0.conf === '3', `totals per status + confirmed people (${JSON.stringify(t0)})`);
  ok((await text(o.page, 'invite-manage-responses')).includes(T.responses) && (await text(o.page, 'invite-manage-responses')).includes(T.confirmed), 'Reacties / Bevestigde personen labels');
  await o.page.getByTestId('invite-response-correct').nth(2).click();
  await o.page.getByTestId('invite-correct-yes').click();
  await o.page.getByTestId('invite-correct-save').click();
  await o.page.waitForTimeout(600);
  t0 = await tot();
  ok(t0.yes === '3' && t0.conf === '4', `organiser corrects a response (${JSON.stringify(t0)})`);
  await o.page.getByTestId('invite-response-delete').nth(3).click();
  await o.page.getByTestId('invite-delete-confirm-yes').click();
  await o.page.waitForTimeout(600);
  ok(await o.page.getByTestId('invite-response').count() === 3 && state.responses.length === 3, 'organiser deletes a response');
  await o.page.getByTestId('invite-manage-share').click();
  ok(decodeURIComponent(await o.page.getByTestId('invite-share-whatsapp').getAttribute('href')).includes(`/invite/${inv.token}`), 're-share via the same link');
  await o.page.keyboard.press('Escape');
  await o.page.getByTestId('invite-manage-edit').click();
  await o.page.getByTestId('invite-editor').waitFor();
  await o.page.getByTestId('invite-front-next').click();
  await o.page.getByTestId('invite-title').fill('Verjaardag Bas (nieuw)');
  await o.page.getByTestId('invite-preview-open').click();
  await o.page.getByTestId('invite-preview-confirm').click();
  await o.page.getByTestId('invite-manage').waitFor();
  ok(state.calls.some((c) => c.m === 'PATCH' && c.p === `/api/lg/me/invites/${inv.id}`) && state.invites.get(inv.id).token === inv.token, 'edit saves via PATCH, same link');
  ok((await text(o.page, 'invite-manage-title')) === 'Verjaardag Bas (nieuw)', 'edited title shown');
  await o.page.getByTestId('invite-manage-cancel').click();
  await o.page.getByTestId('invite-cancel-confirm-yes').click();
  await o.page.getByTestId('invite-manage-cancelled').waitFor();
  ok(true, 'cancel confirmed');
  // another account's invitation = not found
  const foreign = addInvite(state, SAMPLE(), { customer_id: 'someone-else' });
  await go(o.page, `/invites/${foreign.id}`, 'invite-manage-not-found');
  ok(true, 'no access to another organiser\'s invitation');
  await o.ctx.close();
  // the guest sees the cancellation through the same link
  const g = await open({ signedIn: false, state });
  await go(g.page, `/invite/${inv.token}`, 'invite-guest-cancelled');
  ok((await text(g.page, 'invite-guest-cancelled')).includes(T.cancelledTitle), 'cancellation visible to guests');
  ok(await g.page.getByTestId('invite-rsvp').count() === 0, 'no responses after cancellation');
  await g.ctx.close();
  // My invitations: active / past / cancelled
  addInvite(state, SAMPLE({ title: 'Vorig jaar', event_date: plusDays(-30) }), { customer_id: USER.id });
  const m = await open({ state });
  await go(m.page, '/invites', 'my-invites');
  const count = async () => m.page.getByTestId('my-invites-item').count();
  const a = await count();
  await m.page.getByTestId('my-invites-tab-past').click(); const pst = await count();
  await m.page.getByTestId('my-invites-tab-cancelled').click(); const c = await count();
  ok(a === 2 && pst === 1 && c === 1, `Mijn uitnodigingen tabs active ${a} / past ${pst} / cancelled ${c}`);
  await m.ctx.close();
}

// ── 4. Link preview image ─────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  // the image URL carries a build hash (Next 16: /opengraph-image-<hash>), so take it from the page's og:image tag
  const html = await (await fetch(`${APP}/invite/${'A'.repeat(43)}`)).text();
  const og = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1]?.replace(/&amp;/g, '&');
  const res = await fetch(og ? new URL(og, APP).toString().replace(/^https?:\/\/[^/]+/, APP) : `${APP}/invite/${'A'.repeat(43)}/opengraph-image`);
  const buf = Buffer.from(await res.arrayBuffer());
  ok(res.status === 200 && /image\/png/.test(res.headers.get('content-type') ?? ''), `OG image served (${res.status})`);
  ok(buf.readUInt32BE(16) === 1200 && buf.readUInt32BE(20) === 630, 'OG image 1200 x 630');
  const page = await fetch(`${APP}/invite/${'A'.repeat(43)}`);
  ok(/noindex/.test(page.headers.get('x-robots-tag') ?? ''), 'X-Robots-Tag noindex on the invitation page');
  const robots = await (await fetch(`${APP}/robots.txt`)).text();
  ok(!/Disallow: \/invite\//.test(robots) && /Disallow: \/invites/.test(robots), 'robots.txt: invitations stay previewable, the organiser area is private');
}

// ── 5. NL / EN x 320 / 390 / 1280 x light / dark ─────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  for (const width of [320, 390, 1280]) {
    for (const theme of ['light', 'dark']) {
      const T = L[locale]; const tag = `${locale} ${width} ${theme}`;
      const state = newState();
      const inv = addInvite(state, SAMPLE(), { customer_id: USER.id });
      state.links.push({ invitation_id: inv.id, token: tok('W', 1), revoked: false });
      const { ctx, page, errs } = await open({ width, locale, theme, state });
      await go(page, '/invites/new', 'invite-moment');
      ok((await text(page, 'invite-moment')).includes(T.moment), `${tag} moment title`);
      ok(JSON.stringify((await page.locator('[data-testid=invite-moment-grid] > button').allInnerTexts()).map((s) => s.trim().split('\n').at(-1).trim())) === JSON.stringify(T.moments), `${tag} moment labels`);
      await page.getByTestId('invite-moment-verjaardag').click();
      await page.getByTestId('invite-moment-next').click();
      await page.getByTestId('invite-editor').waitFor();
      const first = await page.locator('[data-testid=invite-editor-front] [data-testid=invite-front-line]').first().innerText();
      ok(first === T.firstLine, `${tag} format text in the UI language (${first})`);
      ok((await text(page, 'invite-design-lg')).includes(T.soon), `${tag} LG backgrounds coming soon`);
      ok(await noHScroll(page), `${tag} editor: no horizontal scroll`);
      if (theme === 'dark') {
        const html = await page.evaluate(() => document.documentElement.classList.contains('dark'));
        const cardBg = await page.getByTestId('invite-editor-front').evaluate((el) => getComputedStyle(el).backgroundColor);
        ok(html && cardBg === 'rgb(249, 225, 220)', `${tag} dark page, card keeps its designed colour (${cardBg})`);
      }
      await page.getByTestId('invite-front-next').click();
      ok((await text(page, 'invite-rsvp-toggle')).includes(T.request) && (await text(page, 'invite-wishlist-toggle')).includes(T.wlAdd) && (await text(page, 'invite-video')).includes(T.video), `${tag} 2/2 labels`);
      ok(await noHScroll(page), `${tag} details: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/editor-${locale}-${width}-${theme}.png` });
      // guest page
      await page.evaluate((key) => localStorage.removeItem(key), AUTH_KEY);
      await go(page, `/invite/${inv.token}`, 'invite-envelope');
      await waitRevealed(page);
      ok((await text(page, 'invite-rsvp')).includes(T.question) && (await text(page, 'invite-rsvp-send')).includes(T.send) && (await text(page, 'invite-actions')).includes(T.calendar), `${tag} guest labels`);
      ok((await text(page, 'invite-wishlist-link')).includes(T.discover), `${tag} Wishlist link label`);
      ok(await noHScroll(page), `${tag} guest: no horizontal scroll`);
      const back = await page.getByTestId('invite-reveal-back').evaluate((el) => getComputedStyle(el).backgroundColor);
      ok(back === 'rgb(251, 246, 236)', `${tag} ivory card kept (${back})`);
      const r = await page.getByTestId('invite-reveal').boundingBox();
      ok(r && r.x >= 0 && r.x + r.width <= width + 0.5, `${tag} card inside the viewport`);
      await page.screenshot({ path: `${SHOTS}/guest-${locale}-${width}-${theme}.png`, fullPage: true });
      ok(errs.length === 0, `${tag} no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
  }
}

await browser.close();
console.log(`\nInvite 1 Dec: ${pass} passed, ${fail} failed`);
if (fails.length) console.log(fails.map((f) => `  - ${f}`).join('\n'));
console.log(`Screenshots: ${SHOTS}`);
process.exit(fail ? 1 : 0);
