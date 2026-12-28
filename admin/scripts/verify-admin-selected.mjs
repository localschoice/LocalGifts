// Selected · Haarlem 30 (Admin): /lg-admin/selected (30 businesses, create / replace / revoke link, preview, replies with status and
// note, delete test data, personal offer levels: record conversation, show / hide, interest reply) and the Coming Soon business-button switch on /lg-admin/website-phase. Real browser against the admin
// `next start` build; /api/admin/selected* is forwarded to the local test server BACKEND/scripts/selected-e2e-harness.test.mjs
// (real controllers, in-memory database). Run (playwright lives in local-gifts: copy this file there to run):
//   A_ADMIN=http://localhost:3472 HARNESS=http://127.0.0.1:3998 node scripts/verify-admin-selected.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const H = process.env.HARNESS ?? 'http://127.0.0.1:3998';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-selected-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${!c && d ? ` (${d})` : ''}`); };

const FORWARD = [
  [/^\/api\/admin\/selected$/, () => '/admin/selected'],
  [/^\/api\/admin\/selected\/([^/]+)\/link$/, (m) => `/admin/selected/${m[1]}/link`],
  [/^\/api\/admin\/selected\/([^/]+)\/preview$/, (m) => `/admin/selected/${m[1]}/preview`],
  [/^\/api\/admin\/selected\/([^/]+)\/offer$/, (m) => `/admin/selected/${m[1]}/offer`],
  [/^\/api\/admin\/selected\/([^/]+)\/offer-history$/, (m) => `/admin/selected/${m[1]}/offer-history`],
  [/^\/api\/admin\/selected\/links\/([^/]+)\/revoke$/, (m) => `/admin/selected/links/${m[1]}/revoke`],
  [/^\/api\/admin\/selected-replies$/, () => '/admin/replies'],
  [/^\/api\/admin\/selected-replies\/([^/]+)$/, (m) => `/admin/replies/${m[1]}`],
  [/^\/api\/admin\/selected-test-data$/, () => '/admin/test-data'],
];

const browser = await chromium.launch();
const btn = { show: false, puts: [] };
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addInitScript(() => { localStorage.setItem('admin_token', 'stub'); });
await ctx.route('**/*', async (route) => {
  const req = route.request(); const url = new URL(req.url());
  const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
  if (url.origin === ADMIN || url.port === '3191') return route.continue();
  if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort();
  if (req.method() === 'OPTIONS') return json({});
  const p = url.pathname;
  if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
  if (p === '/api/admin/website-phase') return json({ phase: 'PRE_LAUNCH', updated_at: null, updated_by: null });
  if (p === '/api/admin/coming-soon-business-button') {
    if (req.method() === 'PUT') { const b = req.postDataJSON(); btn.puts.push(b); btn.show = b.show; }
    return json({ show: btn.show, updated_at: btn.puts.length ? new Date().toISOString() : null, updated_by: btn.puts.length ? 'a@test.invalid' : null });
  }
  for (const [re, to] of FORWARD) {
    const m = p.match(re);
    if (m) {
      const r = await fetch(`${H}${to(m)}${url.search}`, { method: req.method(), headers: { 'content-type': 'application/json' }, body: ['GET', 'DELETE'].includes(req.method()) ? undefined : req.postData() || '{}' });
      return route.fulfill({ status: r.status, contentType: 'application/json', headers, body: await r.text() });
    }
  }
  return json({});
});
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));

try {
  // Coming Soon switch
  await page.goto(`${ADMIN}/lg-admin/website-phase`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.getByTestId('cs-business-button-switch').waitFor({ timeout: 30000 });
  check('switch starts off (hidden)', (await page.getByTestId('cs-business-button-switch').getAttribute('aria-checked')) === 'false' && /Hidden|Verborgen/.test(await page.getByTestId('cs-business-button-state').textContent()));
  await page.getByTestId('cs-business-button-switch').click();
  await page.getByTestId('cs-business-button-saved').waitFor();
  check('switch on saves show:true', btn.puts.at(-1)?.show === true && (await page.getByTestId('cs-business-button-switch').getAttribute('aria-checked')) === 'true');
  await page.screenshot({ path: `${SHOTS}/website-phase.png`, fullPage: true });
  await page.getByTestId('cs-business-button-switch').click();
  await page.waitForTimeout(500);
  check('switch off again saves show:false', btn.puts.at(-1)?.show === false);

  // Haarlem 30
  await page.goto(`${ADMIN}/lg-admin/selected`, { waitUntil: 'networkidle' });
  await page.getByTestId('selected-table').waitFor({ timeout: 30000 });
  check('all 30 businesses listed', (await page.locator('[data-testid^="selected-row-"]').count()) === 30);
  const row = page.getByTestId('selected-row-01-toujours');
  await row.getByTestId('selected-issue').click();
  await page.getByTestId('selected-test').click();
  await page.getByTestId('selected-issue-confirm').click();
  const url = await page.getByTestId('selected-issued-url').inputValue();
  check('link shown once with the business address', /\/selected\/[A-Za-z0-9_-]{43}$/.test(url), url);
  await page.getByTestId('selected-copy').click();
  check('copy puts the link on the clipboard', (await page.evaluate(() => navigator.clipboard.readText())) === url);
  await page.screenshot({ path: `${SHOTS}/issued.png` });
  await page.getByTestId('selected-done').click();
  await page.waitForTimeout(400);
  check('row shows Active (test)', /Active|Actief/.test(await row.getByTestId('selected-link-state').textContent()) && /Test/.test(await row.textContent()));
  // Replace asks first and retires the old link.
  await row.getByTestId('selected-issue').click();
  check('replace asks for confirmation', /replace|vervang/i.test(await page.getByTestId('selected-issue-dialog').textContent()));
  await page.getByTestId('selected-issue-confirm').click();
  const url2 = await page.getByTestId('selected-issued-url').inputValue();
  check('replacement is a new link', url2 !== url);
  await page.getByTestId('selected-done').click();
  const oldToken = url.split('/selected/')[1]; const newToken = url2.split('/selected/')[1];
  const st = await (await fetch(`${H}/admin/state`)).json();
  check('only one usable link for Toujours', st.inv.filter((l) => l.slug === '01-toujours' && !l.revoked).length === 1);

  // A reply arrives through the real route.
  const reply = await fetch(`${H}/selected/${newToken}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:3191', 'idempotency-key': 'admin-check-0000000001' }, body: JSON.stringify({ kind: 'callback', name: 'Sanne', email: '', phone: '0612345678', callback: true, time: 'dinsdag 14.00', comment: '', later: false, ideas: [] }) });
  check('reply through the personal route saved (201)', reply.status === 201);
  const oldReply = await fetch(`${H}/selected/${oldToken}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:3191', 'idempotency-key': 'admin-check-0000000002' }, body: '{}' });
  check('old link refuses replies (410)', oldReply.status === 410);

  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('selected-tab-replies').click();
  await page.getByTestId('selected-reply').first().waitFor();
  const card = page.getByTestId('selected-reply').first();
  const t = await card.textContent();
  if (!(t.includes('Toujours') && t.includes('0612345678'))) console.log('CARD', t.slice(0, 300));
  check('reply shows business, test tag, phone and call moment', t.includes('Toujours') && t.includes('Test') && t.includes('0612345678') && t.includes('dinsdag 14.00'));
  await card.getByTestId('selected-reply-note').fill('Gebeld, terugbellen in januari');
  await card.getByTestId('selected-reply-set-contacted').click();
  await page.waitForTimeout(600);
  const replies = await (await fetch(`${H}/admin/replies`)).json();
  check('status + note saved', replies.replies[0].status === 'contacted' && replies.replies[0].staff_note === 'Gebeld, terugbellen in januari' && replies.replies[0].updated_by === 'staff@example.com');
  await page.screenshot({ path: `${SHOTS}/replies.png`, fullPage: true });

  // Personal offer: level, conversation, show, interest, hide.
  const offerNow = async () => (await (await fetch(`${H}/admin/selected`)).json()).invitations.find((r) => r.slug === '01-toujours').offer;
  await page.getByTestId('selected-tab-businesses').click();
  check('row shows the hidden offer with its level', /Offer hidden|Aanbod verborgen/.test(await row.getByTestId('selected-offer-state').textContent()) && /Premium Selected · 9/.test(await row.textContent()));
  await row.getByTestId('selected-offer').click();
  const dlg = page.getByTestId('selected-offer-dialog');
  await dlg.waitFor();
  check('show offer is disabled before the conversation', await dlg.getByTestId('selected-offer-publish').isDisabled());
  await dlg.getByTestId('selected-offer-level-12').click();
  check('picking a level updates the total (12 months = €0)', /€\s?0,00/.test(await dlg.getByTestId('selected-offer-total').textContent()));
  await dlg.getByTestId('selected-offer-save').click();
  await page.waitForTimeout(600);
  check('level saved (12 months)', (await offerNow()).months === 12);
  await dlg.getByTestId('selected-offer-level-9').click();
  check('9 months = €24,75', /24,75/.test(await dlg.getByTestId('selected-offer-total').textContent()));
  await dlg.getByTestId('selected-offer-save').click();
  await page.waitForTimeout(600);
  check('back to 9 months', (await offerNow()).months === 9);
  await dlg.getByTestId('selected-offer-talk').click();
  await dlg.getByTestId('selected-offer-talk-confirm').click();
  await dlg.getByTestId('selected-offer-talked').waitFor();
  check('conversation recorded with the staff member', /staff@example\.com/.test(await dlg.getByTestId('selected-offer-talked').textContent()) && !!(await offerNow()).talked_at);
  check('still hidden after the conversation', (await offerNow()).visible === false);
  await page.screenshot({ path: `${SHOTS}/offer-hidden.png` });
  await dlg.getByTestId('selected-offer-publish').click();
  await dlg.getByTestId('selected-offer-hide').waitFor();
  check('offer shown', (await offerNow()).visible === true && /Offer visible|Aanbod zichtbaar/.test(await dlg.getByTestId('selected-offer-status').textContent()));
  await page.screenshot({ path: `${SHOTS}/offer-visible.png` });
  // Owner sends interest through the real route.
  const interest = await fetch(`${H}/selected/${newToken}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:3191', 'idempotency-key': 'admin-check-0000000003' }, body: JSON.stringify({ kind: 'interest', version: (await offerNow()).version }) });
  check('owner interest saved (201)', interest.status === 201);
  await page.waitForTimeout(300);
  await dlg.getByTestId('selected-offer-close').click();
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('selected-table').waitFor();
  check('row shows Interest received', /Interest received|Interesse ontvangen/.test(await row.getByTestId('selected-offer-state').textContent()));
  // Staff preview of the offer.
  await row.getByTestId('selected-offer').click();
  await dlg.waitFor();
  const [offerPop] = await Promise.all([page.waitForEvent('popup'), dlg.getByTestId('selected-offer-view').click()]);
  await offerPop.waitForURL(/\/selected\/preview\//); await offerPop.waitForLoadState('networkidle');
  check('View offer opens the owner offer page (preview)', (await offerPop.locator('main').innerText()).includes('9 maanden'));
  await offerPop.close();
  // Stale: a colleague changes the level while the dialog is open.
  await fetch(`${H}/admin/selected/01-toujours/offer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'hide', version: (await offerNow()).version }) });
  await dlg.getByTestId('selected-offer-level-6').click();
  await dlg.getByTestId('selected-offer-save').click();
  await dlg.getByTestId('selected-offer-error').waitFor();
  check('stale save refused with a clear message', /changed this offer|gewijzigd/.test(await dlg.getByTestId('selected-offer-error').textContent()) && (await offerNow()).months === 9);
  await page.waitForTimeout(600);
  check('dialog refreshes to the stored (hidden) state', /Offer hidden|Conversation recorded|Aanbod verborgen|Gesprek vastgelegd/.test(await dlg.getByTestId('selected-offer-status').textContent()));
  await dlg.locator('summary').click();
  check('history lists the steps', (await dlg.getByTestId('selected-offer-history').locator('li').count()) >= 5);
  await page.screenshot({ path: `${SHOTS}/offer-history.png` });
  await dlg.getByTestId('selected-offer-close').click();
  // Interest reply card keeps the price the owner saw.
  await page.getByTestId('selected-tab-replies').click();
  const icard = page.getByTestId('selected-reply-offer').first();
  await icard.waitFor();
  const it = await icard.textContent();
  check('interest reply shows the offer shown (Premium Selected, €24,75)', /Premium Selected/.test(it) && /24,75/.test(it) && /99,00/.test(it));
  await page.screenshot({ path: `${SHOTS}/replies-interest.png`, fullPage: true });

  // Preview opens a new tab with the invitation, sending switched off.
  await page.getByTestId('selected-tab-businesses').click();
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByTestId('selected-row-09-olala-chocola').getByTestId('selected-preview').click()]);
  await popup.waitForURL(/\/selected\/preview\//); await popup.waitForLoadState('networkidle');
  const html = await popup.content();
  check('preview opens on the app address with a signed link', /^http:\/\/localhost:3191\/selected\/preview\//.test(popup.url()), popup.url());
  check('preview shows Olala Chocola without the submit script', html.includes('Olala Chocola') && !html.includes('direct.js'));
  check('preview renders the invitation (page files load)', (await popup.locator('main').innerText()).includes('Ontdek ons idee voor Olala Chocola'));
  await popup.screenshot({ path: `${SHOTS}/preview.png` });
  await popup.close();
  const st2 = await (await fetch(`${H}/admin/state`)).json();
  check('preview creates no link', !st2.inv.some((l) => l.slug === '09-olala-chocola'));

  // Revoke, then delete test data.
  await row.getByTestId('selected-revoke').click();
  await page.getByTestId('selected-revoke-confirm').click();
  await page.waitForTimeout(600);
  check('revoked: row back to No link', /No link|Geen link/.test(await row.getByTestId('selected-link-state').textContent()));
  await page.getByTestId('selected-delete-test').click();
  await page.getByTestId('selected-delete-confirm').click();
  await page.getByTestId('selected-deleted').waitFor();
  const st3 = await (await fetch(`${H}/admin/state`)).json();
  check('test data deleted (links and replies)', st3.inv.length === 0 && st3.responses === 0 && st3.outbox === 0, JSON.stringify(st3).slice(0, 200));
  check('no script errors', errs.length === 0, errs.join(' | '));
} catch (e) {
  fail += 1; console.log('FAIL unexpected error:', e.message);
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed. Screenshots: ${SHOTS}`);
process.exit(fail ? 1 : 0);
