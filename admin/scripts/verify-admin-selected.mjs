// Selected · Haarlem 30 (Admin): /lg-admin/selected (30 businesses, create / replace / revoke link, preview, replies with status and
// note, delete test data, replies recorded by staff, deleting contact details (now and after 90 days), staff access per business, personal offer levels: record conversation, show / hide, interest reply), the Coming Soon business-button switch and contact details on /lg-admin/website-phase, and the ideas-page texts. Real browser against the admin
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
  [/^\/api\/admin\/selected\/([^/]+)\/contacts$/, (m) => `/admin/selected/${m[1]}/contacts`],
  [/^\/api\/admin\/selected\/([^/]+)\/erase-contacts$/, (m) => `/admin/selected/${m[1]}/erase-contacts`],
  [/^\/api\/admin\/selected-team$/, () => '/admin/team'],
  [/^\/api\/admin\/selected-team\/([^/]+)$/, (m) => `/admin/team/${m[1]}`],
  [/^\/api\/admin\/selected-mail\/([^/]+)$/, (m) => `/admin/mail/${m[1]}`],
  [/^\/api\/admin\/selected-mail\/([^/]+)\/(preview|page-preview|send|reconcile)$/, (m) => `/admin/mail/${m[1]}/${m[2]}`],
  [/^\/api\/admin\/selected-mail\/([^/]+)\/follow-up$/, (m) => `/admin/mail/${m[1]}/follow-up`],
  [/^\/api\/admin\/selected-mail\/([^/]+)\/follow-up\/(preview|send|reconcile)$/, (m) => `/admin/mail/${m[1]}/follow-up/${m[2]}`],
  [/^\/api\/admin\/selected-businesses$/, () => '/admin/businesses'],
  [/^\/api\/admin\/site-contact$/, () => '/admin/site-contact'],
  [/^\/api\/admin\/selected-page-texts$/, () => '/admin/page-texts'],
];

const browser = await chromium.launch();
const btn = { show: false, puts: [] };
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
// try: the init script also runs inside the sandboxed email preview frame, which has no storage.
await ctx.addInitScript(() => { try { localStorage.setItem('admin_token', 'stub'); } catch { /* sandboxed frame */ } });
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
  check('preview renders the invitation (page files load)', (await popup.locator('main').innerText()).includes('Bekijk de twee ideeën voor Olala'));
  await popup.screenshot({ path: `${SHOTS}/preview.png` });
  await popup.close();
  const st2 = await (await fetch(`${H}/admin/state`)).json();
  check('preview creates no link', !st2.inv.some((l) => l.slug === '09-olala-chocola'));

  // Replies recorded by staff (client 29 Dec 2026).
  const hofje = page.getByTestId('selected-row-02-hofje-zonder-zorgen');
  await hofje.getByTestId('selected-record').click();
  const cd = page.getByTestId('selected-contact-dialog');
  await cd.waitFor();
  await cd.getByTestId('selected-contact-channel-phone').click();
  await cd.getByTestId('selected-contact-outcome-callback').click();
  await cd.getByTestId('selected-contact-name').fill('Test Persoon');
  await cd.getByTestId('selected-contact-phone').fill('abc');
  await cd.getByTestId('selected-contact-save').click();
  check('bad phone refused in the form', /phone number|telefoonnummer/.test(await cd.getByRole('alert').textContent()));
  await cd.getByTestId('selected-contact-phone').fill('+31 6 0000 0000');
  await cd.getByTestId('selected-contact-note').fill('Belde, wil na de feestdagen terugbellen.');
  await cd.getByTestId('selected-contact-test').check();
  await page.screenshot({ path: `${SHOTS}/record-reply.png` });
  await cd.getByTestId('selected-contact-save').click();
  await cd.waitFor({ state: 'detached' });
  let st4 = await (await fetch(`${H}/admin/state`)).json();
  check('phone reply stored with staff name', st4.contacts.length === 1 && st4.contacts[0].channel === 'phone' && st4.contacts[0].outcome === 'callback' && st4.contacts[0].recorded_by === 'staff@example.com' && st4.contacts[0].is_test === true);
  await page.waitForTimeout(500);
  check('row shows recorded reply and keep-until date', /1/.test(await hofje.textContent()) && (await hofje.getByTestId('selected-erase-after').count()) === 1);
  await page.getByTestId('selected-tab-replies').click();
  const sc = page.getByTestId('selected-contact').first();
  await sc.waitFor();
  const sct = await sc.textContent();
  check('replies tab lists the phone reply', /Hofje/.test(sct) && /Test Persoon/.test(sct) && /0000 0000/.test(sct) && /(Call back later|Later terugbellen)/.test(sct));
  await page.screenshot({ path: `${SHOTS}/replies-recorded.png`, fullPage: true });
  await page.getByTestId('selected-tab-businesses').click();

  // 90 days: the daily run erases inactive businesses only.
  await fetch(`${H}/admin/age/02-hofje-zonder-zorgen/91`, { method: 'POST' });
  const ret = await (await fetch(`${H}/admin/retention`, { method: 'POST' })).json();
  st4 = await (await fetch(`${H}/admin/state`)).json();
  check('retention erases contact details after 90 days', ret.contacts === 1 && st4.contacts[0].contact_phone === null && st4.contacts[0].contact_name === null && st4.contacts[0].erased_at);
  // Erase now ("or sooner"), for a fresh reply on another business.
  await fetch(`${H}/admin/selected/03-jopenkerk/contacts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel: 'email', outcome: 'interested', contact_email: 'test@example.invalid', is_test: true }) });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('selected-row-03-jopenkerk').getByTestId('selected-record').click();
  await page.getByTestId('selected-erase-open').click();
  await page.getByTestId('selected-erase-confirm').click();
  await page.getByTestId('selected-erased').waitFor();
  st4 = await (await fetch(`${H}/admin/state`)).json();
  check('delete contact details now', st4.contacts.find((c) => c.slug === '03-jopenkerk')?.contact_email === null);
  await page.keyboard.press('Escape');

  // Staff access per business.
  await page.getByTestId('selected-team-open').click();
  const td = page.getByTestId('selected-team-dialog');
  const helper = td.getByTestId('selected-team-helper@example.com');
  await helper.waitFor();
  await helper.getByTestId('selected-team-assigned').click();
  await helper.getByTestId('selected-team-pick-09-olala-chocola').check();
  await helper.getByTestId('selected-team-pick-01-toujours').check();
  await page.screenshot({ path: `${SHOTS}/staff-access.png` });
  await helper.getByTestId('selected-team-save').click();
  await page.waitForTimeout(700);
  st4 = await (await fetch(`${H}/admin/state`)).json();
  check('assignments saved', st4.assign.filter((a) => a.admin_id === '00000000-0000-4000-8000-000000000002').map((a) => a.slug).sort().join() === '01-toujours,09-olala-chocola');
  const me = td.getByTestId('selected-team-staff@example.com');
  await me.getByTestId('selected-team-assigned').click();
  await me.getByTestId('selected-team-save').click();
  await me.getByRole('alert').waitFor();
  check('a manager cannot restrict their own account', /own account|eigen account/.test(await me.getByRole('alert').textContent()));
  await page.keyboard.press('Escape');
  // Signed in as the restricted staff member.
  await fetch(`${H}/admin/as/staff`, { method: 'POST' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('selected-table').waitFor();
  const visible = await page.locator('[data-testid^="selected-row-"]').evaluateAll((els) => els.map((e) => e.dataset.testid.replace('selected-row-', '')).sort());
  check('staff see only their assigned businesses', visible.join() === '01-toujours,09-olala-chocola', visible.join());
  check('staff get no team or test-data buttons', (await page.getByTestId('selected-team-open').count()) === 0 && (await page.getByTestId('selected-delete-test').count()) === 0 && (await page.getByTestId('selected-assigned-note').count()) === 1);
  await page.getByTestId('selected-tab-replies').click();
  await page.waitForTimeout(400);
  check('staff do not see replies of other businesses', (await page.getByTestId('selected-contact').count()) === 0);
  await page.screenshot({ path: `${SHOTS}/staff-view.png`, fullPage: true });
  await page.getByTestId('selected-tab-businesses').click();
  await fetch(`${H}/admin/as/manager`, { method: 'POST' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('selected-table').waitFor();

  // Revoke, then delete test data.
  await row.getByTestId('selected-revoke').click();
  await page.getByTestId('selected-revoke-confirm').click();
  await page.waitForTimeout(600);
  check('revoked: row back to No link', /No link|Geen link/.test(await row.getByTestId('selected-link-state').textContent()));
  await page.getByTestId('selected-delete-test').click();
  await page.getByTestId('selected-delete-confirm').click();
  await page.getByTestId('selected-deleted').waitFor();
  const st3 = await (await fetch(`${H}/admin/state`)).json();
  check('test data deleted (links, replies and recorded test replies)', st3.inv.length === 0 && st3.responses === 0 && st3.outbox === 0 && st3.contacts.length === 0, JSON.stringify(st3).slice(0, 200));
  // Mailbeheer (client package 30 Dec 2026): edit, preview, save, send, unclear answer + manager check.
  const OL = '09-olala-chocola';
  await page.keyboard.press('Escape');
  await page.getByTestId('selected-mail-open').click();
  await page.waitForURL(/\/lg-admin\/selected\/mail/);
  await page.getByTestId('mail-editor').waitFor({ timeout: 30000 });
  check('mail: all 30 businesses in the picker', (await page.locator('[data-testid^="mail-pick-"]').count()) === 30);
  await page.getByTestId(`mail-pick-${OL}`).click();
  await page.waitForURL(new RegExp(`zaak=${OL}`));
  await page.getByTestId('mail-business-name').filter({ hasText: 'Olala' }).waitFor();
  check('mail: Olala starts unsaved with the print proof switch', /Not saved yet|Nog niet opgeslagen/.test(await page.getByTestId('mail-status').textContent()) && (await page.getByTestId('mail-print-proof-yes').getAttribute('aria-pressed')) === 'true');
  await page.getByTestId('mail-preview-frame').waitFor();
  check('mail: email preview shows the subject', /liefdesboodschap/.test(await page.getByTestId('mail-preview-subject').textContent()));
  const giftField = page.getByTestId('mail-field-proposals.0.gift.name');
  await giftField.fill('Reep met jouw tekst');
  check('mail: unsaved changes block page preview and sending', (await page.getByTestId('mail-unsaved').count()) === 1 && await page.getByTestId('mail-page-ideas').isDisabled() && await page.getByTestId('mail-send-open').isDisabled());
  await page.getByTestId('mail-preview-refresh').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="mail-preview-frame"]')?.getAttribute('srcdoc')?.includes('Reep met jouw tekst'), null, { timeout: 10000 });
  check('mail: preview refreshes with unsaved texts', true);
  const srcdoc = await page.getByTestId('mail-preview-frame').getAttribute('srcdoc');
  check('mail: preview has inline images and no live links', /data:image\/(png|jpeg);base64/.test(srcdoc) && !/cid:|mailto:|tel:/.test(srcdoc));
  check('mail: preview frame runs no scripts', (await page.getByTestId('mail-preview-frame').getAttribute('sandbox')) === '');
  await page.getByTestId('mail-field-subject').fill('');
  await page.getByTestId('mail-save').click();
  await page.getByTestId('mail-save-error').waitFor();
  check('mail: empty subject is refused with the field name', /Onderwerp/.test(await page.getByTestId('mail-save-error').textContent()));
  await page.getByTestId('mail-field-subject').fill('Marleen, een reep met jouw woorden?');
  await page.getByTestId('mail-save').click();
  await page.getByTestId('mail-status').filter({ hasText: /Draft|Concept/ }).waitFor();
  check('mail: saved as draft version 1, send needs a recipient', await page.getByTestId('mail-send-open').isDisabled());
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.getByTestId('mail-page-ideas').click()]);
  await pop.waitForLoadState('domcontentloaded');
  await pop.waitForTimeout(800);
  check('mail: page preview shows the saved gift', (await pop.content()).includes('Reep met jouw tekst') && pop.url().includes('#ideeen'));
  await pop.close();
  await page.getByTestId('mail-field-to').fill('team@example.com');
  await page.getByTestId('mail-save').click();
  await page.getByTestId('mail-send-open').and(page.locator(':enabled')).waitFor();
  await page.getByTestId('mail-send-open').click();
  check('mail: send dialog shows the recipient', (await page.getByTestId('mail-send-to').textContent()) === 'team@example.com');
  await page.getByTestId('mail-send-test').click();
  if (await page.getByTestId('mail-send-replace').count()) await page.getByTestId('mail-send-replace').click();
  await page.screenshot({ path: `${SHOTS}/mail-send-dialog.png` });
  await page.getByTestId('mail-send-confirm').click();
  await page.getByTestId('mail-send-sent').waitFor();
  const invites = await (await fetch(`${H}/admin/invites`)).json();
  check('mail: one email with 5 inline images', invites.length === 1 && invites[0].to === 'team@example.com' && invites[0].attachments === 5 && invites[0].subject === 'Marleen, een reep met jouw woorden?', JSON.stringify(invites.map((i) => i.subject)));
  check('mail: Clement signs Olala', /Clement/.test(invites[0]?.fromName ?? ''));
  await page.keyboard.press('Escape');
  await page.getByTestId('mail-status').filter({ hasText: /^Sent$|^Verstuurd$/ }).waitFor();
  check('mail: history lists the send', /team@example\.com/.test(await page.getByTestId('mail-history').textContent()));
  const token = invites[0].html.match(/selected\/([A-Za-z0-9_-]{43})#ideeen/)?.[1];
  const owner = await ctx.newPage();
  await owner.goto(`http://localhost:3191/selected/${token}`, { waitUntil: 'domcontentloaded' });
  check('mail: the personal link opens the edited page', (await owner.content()).includes('Reep met jouw tekst'));
  await owner.waitForTimeout(600);
  await owner.close();
  // A second send without a clear answer, settled by the manager.
  await page.getByTestId('mail-field-invitation.intro').fill('Een korte nieuwe tekst.');
  await page.getByTestId('mail-save').click();
  await page.getByTestId('mail-status').filter({ hasText: /Draft|Concept/ }).waitFor();
  await fetch(`${H}/admin/invite-outcome/unknown`, { method: 'POST' });
  await page.getByTestId('mail-send-open').click();
  check('mail: replacing the active link must be confirmed', await page.getByTestId('mail-send-confirm').isDisabled());
  await page.getByTestId('mail-send-replace').click();
  await page.getByTestId('mail-send-confirm').click();
  await page.getByTestId('mail-send-unknown').waitFor();
  await page.keyboard.press('Escape');
  await page.getByTestId('mail-unknown').waitFor();
  check('mail: unclear answer locks editing and sending', await page.getByTestId('mail-save').isDisabled() && await giftField.isDisabled() && await page.getByTestId('mail-send-open').isDisabled());
  await page.screenshot({ path: `${SHOTS}/mail-unknown.png`, fullPage: true });
  await page.getByTestId('mail-reconcile-not-sent').click();
  await page.getByTestId('mail-status').filter({ hasText: /Not sent|Niet verstuurd/ }).waitFor();
  await fetch(`${H}/admin/invite-outcome/accepted`, { method: 'POST' });
  await page.getByTestId('mail-send-open').click();
  await page.getByTestId('mail-send-replace').click();
  await page.getByTestId('mail-send-confirm').click();
  await page.getByTestId('mail-send-sent').waitFor();
  check('mail: after "not sent" it can be sent again', (await (await fetch(`${H}/admin/invites`)).json()).length === 3);
  await page.keyboard.press('Escape');
  await page.screenshot({ path: `${SHOTS}/mail-editor.png`, fullPage: true });

  // Follow-up emails with the same personal link (client, 1 Jan 2027).
  const fu = page.getByTestId('followup-card');
  await fu.getByTestId('followup-subject').waitFor({ timeout: 15000 });
  check('visits: the follow-up card shows the current link is not opened yet', /Not opened yet|Nog niet geopend/.test(await page.getByTestId('followup-visits').textContent()));
  check('follow-up: defaults filled in (recipient, subject with the name)', (await page.getByTestId('followup-to').inputValue()) === 'team@example.com' && /Olala/.test(await page.getByTestId('followup-subject').inputValue()));
  await page.getByTestId('followup-body').fill('');
  await page.getByTestId('followup-send-open').click();
  check('follow-up: empty text refused before sending', /Fill in the text|Vul de tekst in/.test(await fu.textContent()) && (await page.getByTestId('followup-send-dialog').count()) === 0);
  await page.getByTestId('followup-body').fill('Hallo Marleen,\nNog even over onze uitnodiging.');
  await page.getByTestId('followup-preview').click();
  await page.getByTestId('followup-preview-frame').waitFor();
  const fuDoc = await page.getByTestId('followup-preview-frame').getAttribute('srcdoc');
  check('follow-up: preview shows the text with its line break', fuDoc.includes('Hallo Marleen,<br>Nog even over onze uitnodiging.'));
  await page.getByTestId('followup-send-open').click();
  check('follow-up: dialog shows the recipient', (await page.getByTestId('followup-send-to').textContent()) === 'team@example.com');
  await page.screenshot({ path: `${SHOTS}/followup-dialog.png` });
  await page.getByTestId('followup-send-confirm').click();
  await page.getByTestId('followup-send-sent').waitFor();
  const all = await (await fetch(`${H}/admin/invites`)).json();
  const sentFu = all.at(-1);
  const linkOf = (html) => html?.match(/selected\/([A-Za-z0-9_-]{43})#ideeen/)?.[1];
  check('follow-up: one email with the same personal link as the invitation', all.length === 4 && linkOf(sentFu.html) === linkOf(all[2].html) && /Olala/.test(sentFu.subject), `${all.length}`);
  await page.keyboard.press('Escape');
  check('follow-up: history lists it as sent', /Sent|Verstuurd/.test(await page.getByTestId('followup-history').textContent()));
  await fetch(`${H}/admin/invite-outcome/unknown`, { method: 'POST' });
  await page.getByTestId('followup-send-open').click();
  await page.getByTestId('followup-send-confirm').click();
  await page.getByTestId('followup-send-unknown').waitFor();
  await page.keyboard.press('Escape');
  await page.getByTestId('followup-reconcile-sent').waitFor();
  check('follow-up: unclear answer blocks another send', await page.getByTestId('followup-send-open').isDisabled());
  await page.screenshot({ path: `${SHOTS}/followup-unknown.png`, fullPage: true });
  await page.getByTestId('followup-reconcile-sent').click();
  await page.getByTestId('followup-send-open').and(page.locator(':enabled')).waitFor();
  check('follow-up: manager settles it, sending possible again', (await page.getByTestId('followup-reconcile-sent').count()) === 0);
  await fetch(`${H}/admin/invite-outcome/accepted`, { method: 'POST' });
  await page.goto(`${ADMIN}/lg-admin/selected`, { waitUntil: 'networkidle' });
  await page.getByTestId('selected-table').waitFor();
  check('mail: the Selected list shows the sent email', (await page.getByTestId(`selected-row-${OL}`).getByTestId('selected-mail-sent').count()) === 1);
  check('visits: the Selected list shows the test visit apart', /(Test visits|Testbezoeken): 1/.test(await page.getByTestId(`selected-row-${OL}`).getByTestId('selected-visits').textContent()));
  check('visits: businesses without visits say so', /Not visited yet|Nog niet bezocht/.test(await page.getByTestId('selected-row-03-jopenkerk').getByTestId('selected-visits').textContent()));
  check('follow-up: the Selected list shows 2 follow-ups', /2/.test(await page.getByTestId(`selected-row-${OL}`).getByTestId('selected-followups-sent').textContent()));

  // Contact details (client brief 31 Dec 2026) on the Website phase page.
  await page.goto(`${ADMIN}/lg-admin/website-phase`, { waitUntil: 'networkidle' });
  await page.getByTestId('site-contact-form').waitFor();
  check('contact: brief defaults shown', (await page.getByTestId('site-contact-phone').inputValue()) === '085 333 2115' && (await page.getByTestId('site-contact-address').inputValue()) === 'Herengracht 449a, 1017 BR Amsterdam');
  await page.getByTestId('site-contact-email').fill('geen-email');
  await page.getByTestId('site-contact-save').click();
  check('contact: invalid email refused before saving', (await page.getByTestId('site-contact-form').textContent()).match(/Not a valid email address|Geen geldig e-mailadres/) && (await (await fetch(`${H}/admin/site-contact`)).json()).saved === false);
  await page.getByTestId('site-contact-email').fill('info@localgifts.nl');
  await page.getByTestId('site-contact-address').fill('Herengracht 449A, 1017 BS Amsterdam');
  await page.getByTestId('site-contact-save').click();
  await page.getByTestId('site-contact-saved').waitFor();
  const contact = await (await fetch(`${H}/admin/site-contact`)).json();
  check('contact: saved', contact.saved === true && contact.value.address === 'Herengracht 449A, 1017 BS Amsterdam');
  check('contact: public website settings carry it', (await (await fetch(`${H}/api/lg/website-phase`)).json()).contact.address === 'Herengracht 449A, 1017 BS Amsterdam');
  await page.screenshot({ path: `${SHOTS}/site-contact.png`, fullPage: true });

  // Haarlem 30 page texts (client, 31 Dec 2026).
  await page.goto(`${ADMIN}/lg-admin/selected`, { waitUntil: 'networkidle' });
  await page.getByTestId('selected-page-texts-open').click();
  await page.getByTestId('page-texts-form').waitFor();
  check('page texts: client wording shown', (await page.getByTestId('page-text-faq1_title').inputValue()) === 'Wat vragen we van jullie?' && (await page.getByTestId('page-text-btn_both').inputValue()) === 'Beide ideeën bespreken');
  await page.getByTestId('page-texts-tab-single').click();
  check('page texts: jij form', (await page.getByTestId('page-text-faq1_title').inputValue()) === 'Wat vragen we van jou?');
  await page.getByTestId('page-text-btn_call').fill('');
  await page.getByTestId('page-texts-save').click();
  check('page texts: empty text refused', /cannot be empty|mag niet leeg/.test(await page.getByTestId('page-texts-form').textContent()));
  await page.getByTestId('page-text-btn_call').fill('Bel ons eerst');
  await page.getByTestId('page-texts-tab-plural').click();
  await page.getByTestId('page-text-faq2_title').fill('Waarom kiezen voor LocalGifts?');
  await page.getByTestId('page-text-btn_both').fill('Allebei bespreken');
  await page.getByTestId('page-texts-save').click();
  await page.getByTestId('page-texts-saved').waitFor();
  const texts = (await (await fetch(`${H}/admin/page-texts`)).json()).value;
  check('page texts: both forms saved', texts.plural.btn_both === 'Allebei bespreken' && texts.plural.faq2_title === 'Waarom kiezen voor LocalGifts?' && texts.single.btn_call === 'Bel ons eerst');
  await page.screenshot({ path: `${SHOTS}/page-texts.png`, fullPage: true });
  // Staff (assigned access) can read but not change them.
  await fetch(`${H}/admin/as/staff`, { method: 'POST' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('page-texts-form').waitFor();
  check('page texts: staff sees them read-only', (await page.getByTestId('page-texts-save').count()) === 0 && (await page.getByTestId('page-text-btn_both').isDisabled()));
  const refused = await fetch(`${H}/admin/page-texts`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: texts }) });
  check('page texts: staff save refused by the server', refused.status === 403);
  await fetch(`${H}/admin/as/manager`, { method: 'POST' });

  // Businesses: add, edit, replace, remove, restore (client, 1 Jan 2027).
  await page.goto(`${ADMIN}/lg-admin/selected`, { waitUntil: 'networkidle' });
  await page.getByTestId('selected-businesses-open').click();
  await page.getByTestId('businesses-table').waitFor();
  check('businesses: the 30 listed', (await page.locator('[data-testid^="business-row-"]').count()) === 30);
  await page.getByTestId('business-add').click();
  await page.getByTestId('business-save').click();
  check('businesses: empty name and missing offer level refused in the form', /Fill in the name|Vul de naam in/.test(await page.getByTestId('business-dialog').textContent()) && /Choose an offer level|Kies een aanbodniveau/.test(await page.getByTestId('business-dialog').textContent()));
  await page.getByTestId('business-name').fill('Sushi 日本');
  await page.getByTestId('business-area').fill('Centrum');
  await page.getByTestId('business-based-on').selectOption('09-olala-chocola');
  await page.getByTestId('business-months').selectOption('9');
  await page.getByTestId('business-save').click();
  await page.getByText(/Deze tekens kunnen niet op de envelop/).waitFor();
  check('businesses: letters the envelope cannot draw refused by the server', true);
  await page.getByTestId('business-name').fill('Café Brinkmann');
  await page.screenshot({ path: `${SHOTS}/business-add.png` });
  await page.getByTestId('business-save').click();
  await page.getByTestId('business-row-31-cafe-brinkmann').waitFor();
  check('businesses: added as number 31 with the Added mark', /Café Brinkmann/.test(await page.getByTestId('business-row-31-cafe-brinkmann').textContent()) && /Added|Toegevoegd/.test(await page.getByTestId('business-row-31-cafe-brinkmann').textContent()));
  await page.getByTestId('business-row-31-cafe-brinkmann').getByTestId('business-edit').click();
  await page.getByTestId('business-name').fill('Café Brinkmann Haarlem');
  check('businesses: renaming warns about links already sent', (await page.getByTestId('business-rename-warning').count()) === 1);
  await page.getByTestId('business-name').fill('Café Brinkmann');
  await page.getByTestId('business-area').fill('Noord');
  await page.getByTestId('business-save').click();
  await page.getByTestId('business-row-31-cafe-brinkmann').filter({ hasText: 'Noord' }).waitFor();
  check('businesses: edit saved', true);
  // Replace 30 with a new business: it takes number 30, the old one moves to Removed.
  await page.getByTestId('business-row-30-dc-wash').getByTestId('business-replace').click();
  check('businesses: replace keeps the number', (await page.getByTestId('business-number').inputValue()) === '30' && await page.getByTestId('business-number').isDisabled());
  await page.getByTestId('business-name').fill('Wasserette Noord');
  await page.getByTestId('business-months').selectOption('6');
  await page.getByTestId('business-save').click();
  await page.getByTestId('business-removed-30-dc-wash').waitFor();
  check('businesses: replaced business listed as removed, replaced by the new one', /Wasserette Noord/.test(await page.getByTestId('business-removed-30-dc-wash').textContent()) && (await page.getByTestId('business-row-30-wasserette-noord').count()) === 1);
  await page.getByTestId('business-removed-30-dc-wash').getByTestId('business-restore').click();
  await page.getByTestId('businesses-error').waitFor();
  check('businesses: restore refused while its number is taken', /Nummer 30/.test(await page.getByTestId('businesses-error').textContent()));
  await page.getByTestId('business-row-05-sukiya').getByTestId('business-remove').click();
  await page.getByTestId('business-remove-confirm').click();
  await page.getByTestId('business-removed-05-sukiya').waitFor();
  check('businesses: removed', (await page.getByTestId('business-row-05-sukiya').count()) === 0);
  await page.getByTestId('business-removed-05-sukiya').getByTestId('business-restore').click();
  await page.getByTestId('business-row-05-sukiya').waitFor();
  check('businesses: restored', (await page.getByTestId('business-removed-05-sukiya').count()) === 0);
  await page.screenshot({ path: `${SHOTS}/businesses.png`, fullPage: true });
  // The new business everywhere: the Selected list and Mailbeheer, with a generated envelope in the email preview.
  await page.goto(`${ADMIN}/lg-admin/selected`, { waitUntil: 'networkidle' });
  await page.getByTestId('selected-table').waitFor();
  check('businesses: the Selected list shows the new business, not the replaced one', (await page.getByTestId('selected-row-31-cafe-brinkmann').count()) === 1 && (await page.getByTestId('selected-row-30-dc-wash').count()) === 0);
  await page.goto(`${ADMIN}/lg-admin/selected/mail?zaak=31-cafe-brinkmann`, { waitUntil: 'networkidle' });
  await page.getByTestId('mail-business-name').filter({ hasText: 'Café Brinkmann' }).waitFor();
  await page.getByTestId('mail-preview-frame').waitFor();
  const newDoc = await page.getByTestId('mail-preview-frame').getAttribute('srcdoc');
  check('businesses: Mailbeheer email for the new business, with its generated envelope', /Café Brinkmann/.test(newDoc) && /data:image\/jpeg;base64/.test(newDoc));
  check('businesses: Mailbeheer asks to check the copied texts, greeting reset', /Olala Chocola/.test(await page.getByTestId('mail-copied-from').textContent()) && (await page.getByTestId('mail-field-invitation.greeting').inputValue()) === 'Team Café Brinkmann');
  await page.screenshot({ path: `${SHOTS}/business-mail.png`, fullPage: true });
  // Staff cannot open the businesses page.
  await fetch(`${H}/admin/as/staff`, { method: 'POST' });
  check('businesses: staff refused by the server', (await fetch(`${H}/admin/businesses`)).status === 403);
  await fetch(`${H}/admin/as/manager`, { method: 'POST' });

  check('no script errors', errs.length === 0, errs.join(' | '));
} catch (e) {
  fail += 1; console.log('FAIL unexpected error:', e.message);
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed. Screenshots: ${SHOTS}`);
process.exit(fail ? 1 : 0);
