// Selected · Haarlem 30 (client package, 28 Dec 2026): browser check of the personal invitation link, served through this app
// (/selected/{token} rewrite + /selected/static files) by the real backend routes on the local test server
// BACKEND/scripts/selected-e2e-harness.test.mjs (in-memory database, no mail). Covers the client's local-demo journey and the
// connected checks of tests/STAGING.md that a browser can prove, plus the personal offer (client update 28 Dec 2026).
// Usage: build with NEXT_PUBLIC_API_URL=http://127.0.0.1:3998, start on APP, start the harness, then
//   APP=http://localhost:3191 HARNESS=http://127.0.0.1:3998 [SHOTS=/tmp/selected-shots] node scripts/verify-selected-haarlem.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const APP = process.env.APP || 'http://localhost:3191';
const H = process.env.HARNESS || 'http://127.0.0.1:3998';
const SHOTS = process.env.SHOTS || '/tmp/selected-shots';
mkdirSync(SHOTS, { recursive: true });

let pass = 0; let fail = 0;
const ok = (cond, name) => { if (cond) { pass += 1; console.log(`  ok  ${name}`); } else { fail += 1; console.log(`FAIL  ${name}`); } };
const post = (path, body) => fetch(`${H}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }).then((r) => r.json());
const get = (path) => fetch(`${H}${path}`).then((r) => r.json());
const issue = async (slug) => (await post(`/admin/selected/${slug}/link`, { is_test: true, replace: true })).url.replace(/^https?:\/\/[^/]+/, APP);
const text = async (p) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
// Raw text (ignores CSS upper-casing such as the "Persoonlijk aanbod" kicker).
const raw = async (p) => (await p.locator('main').textContent()).replace(/\s+/g, ' ');

const browser = await chromium.launch();
const open = async (url, width = 390, height = 844) => {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: 'networkidle' });
  return { ctx, page, errors };
};

try {
  const before = await get('/admin/state');
  const tj = await issue('01-toujours');
  const ol = await issue('09-olala-chocola');

  // Layout at the client's widths and desktop.
  for (const [w, h] of [[320, 640], [360, 780], [390, 844], [430, 932], [1280, 900]]) {
    const { ctx, page, errors } = await open(tj, w, h);
    ok((await page.title()).includes('Toujours'), `${w}px: Toujours invitation opens without an account`);
    const cta = await page.getByText('Ontdek ons idee voor Toujours').boundingBox();
    ok(cta && cta.x >= 0 && cta.x + cta.width <= w + 1, `${w}px: main action fits the screen`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${w}px: no sideways scrolling`);
    ok(errors.length === 0, `${w}px: no script errors`);
    await page.screenshot({ path: `${SHOTS}/toujours-${w}.png` });
    await ctx.close();
  }

  // Toujours: edit a gift (price 12,50, Tuesday 12-14 and Wednesday 16-18 in separate rows), discuss both ideas, reply by email.
  {
    const { ctx, page, errors } = await open(tj);
    await page.getByText('Ontdek ons idee voor Toujours').click();
    await page.locator('main button[data-do="edit"]').first().click();
    const d = page.locator('dialog[open]');
    await d.getByPlaceholder('In overleg').fill('12,50');
    await d.getByText('Wanneer zijn gasten welkom?').click();
    await d.locator('.slot').nth(0).locator('.chips label').nth(1).click({ force: true });
    await d.locator('.slot').nth(0).getByRole('button', { name: '12.00–14.00' }).click({ force: true });
    await d.getByRole('button', { name: '+ Tijdvak toevoegen' }).click({ force: true });
    await d.locator('.slot').nth(1).locator('.chips label').nth(2).click({ force: true });
    await d.locator('.slot').nth(1).getByRole('button', { name: '16.00–18.00' }).click({ force: true });
    await page.screenshot({ path: `${SHOTS}/toujours-gift-editor.png` });
    await d.getByRole('button', { name: 'Bewaar cadeau' }).click();
    await page.getByText('Beide ideeën bespreken').click();
    await page.getByPlaceholder('naam@voorbeeld.nl').waitFor();
    const summary = (await page.locator('main button[data-do="edit"]').first().innerText()).replace(/\s+/g, ' ');
    ok(summary.includes('€ 12,50') && summary.includes('Dinsdag · 12.00–14.00') && summary.includes('Woensdag · 16.00–18.00'), 'summary keeps each day with its own times');
    await page.getByPlaceholder('naam@voorbeeld.nl').fill('qa@example.com');
    await page.screenshot({ path: `${SHOTS}/toujours-reply.png` });
    const send = page.getByRole('button', { name: 'Verstuur reactie' });
    await Promise.all([send.click({ force: true }), send.click({ force: true }).catch(() => {})]); // double tap
    await page.getByText('Je reactie is ontvangen').waitFor();
    ok((await text(page)).includes('Er is nog niets gepubliceerd'), 'success shown after the save');
    await page.screenshot({ path: `${SHOTS}/toujours-sent.png` });
    ok(errors.length === 0, 'Toujours journey: no script errors');
    await ctx.close();
  }
  let state = await get('/admin/state');
  ok(state.responses === before.responses + 1 && state.outbox === before.outbox + 1, 'double tap: exactly one reply and one queued notice');
  const saved = state.payloads.at(-1);
  const gift = saved.ideas.find((i) => i.key === 'year-round')?.gift;
  ok(saved.kind === 'response' && saved.email === 'qa@example.com' && saved.ideas.length === 2, 'reply carries the email and both ideas');
  ok(gift?.priceCents === 1250, 'price saved in cents (12,50 -> 1250)');
  ok(JSON.stringify(gift?.slots) === JSON.stringify([{ days: ['Di'], from: '12:00', to: '14:00' }, { days: ['Wo'], from: '16:00', to: '18:00' }]), 'slots saved per day, never merged');

  // Olala Chocola: own proposal, none of the Toujours edits, callback with only a phone number.
  {
    const { ctx, page, errors } = await open(ol);
    ok((await page.title()).includes('Olala Chocola'), 'Olala Chocola invitation opens');
    await page.getByText('Bekijk de twee ideeën voor Olala').click();
    const ideas = await text(page);
    ok(!ideas.includes('Sushi') && !ideas.includes('12,50'), 'no Toujours proposal or edits on Olala Chocola');
    ok((await page.content()).includes('"printProof":{"limit":20'), 'client 30 Dec: Olala page carries the print proof (try a text on the bar, max 20)');
    await page.screenshot({ path: `${SHOTS}/olala-ideas.png` });
    await page.goto(ol, { waitUntil: 'networkidle' });
    await page.getByText('Laat je terugbellen').click();
    await page.getByRole('button', { name: 'Verstuur terugbelverzoek' }).click({ force: true });
    ok((await text(page)).includes('Vul een geldig telefoonnummer in'), 'callback without a phone number is refused');
    // Storage down: the typed number stays and a retry saves it.
    await fetch(`${H}/admin/fail/1`, { method: 'POST' });
    await page.getByPlaceholder('Bijv. 06 1234 5678').fill('06 1234 5678');
    await page.getByRole('button', { name: 'Verstuur terugbelverzoek' }).click({ force: true });
    await page.getByText('Nog geen bevestiging').waitFor();
    ok((await page.getByPlaceholder('Bijv. 06 1234 5678').inputValue()) === '06 1234 5678', 'failed save keeps the typed details');
    await fetch(`${H}/admin/fail/0`, { method: 'POST' });
    await page.getByRole('button', { name: 'Opnieuw versturen' }).click({ force: true });
    await page.getByText('Je reactie is ontvangen').waitFor();
    ok(true, 'retry after a failure saves the callback');
    ok(errors.length === 0, 'Olala journey: no script errors');
    await ctx.close();
  }
  state = await get('/admin/state');
  const cb = state.payloads.at(-1);
  ok(cb.kind === 'callback' && cb.ideas.length === 0 && cb.email === '' && cb.later === false && cb.phone === '06 1234 5678', 'callback stores only the phone request (no gifts, email or listing interest)');

  // No promise of free placement anywhere in the invitation (client update, 28 Dec 2026).
  const appJs = await (await fetch(`${APP}/selected/static/app.js`)).text();
  ok(!/kosteloos|gratis/i.test(appJs) && appJs.includes('Probeer een tekst op de reep'), 'invitation promises no free placement; client 30 Dec page script (print proof) served');

  // Personal offer: hidden until the conversation is recorded AND the offer is shown, then the landing page of the same link.
  const offerOf = async (slug) => (await get('/admin/selected')).invitations.find((r) => r.slug === slug).offer;
  const staff = async (op, months) => post('/admin/selected/01-toujours/offer', { op, version: (await offerOf('01-toujours')).version, ...(months ? { months } : {}) });
  {
    const o = await offerOf('01-toujours');
    ok(o.months === 9 && o.level === 'Premium Selected' && o.first_year_cents === 2475 && !o.visible, 'Toujours starts hidden at Premium Selected · 9 months (€24.75)');
    const { ctx, page, errors } = await open(tj);
    ok(!(await raw(page)).includes('Persoonlijk aanbod') && (await raw(page)).includes('Ontdek ons idee voor Toujours'), 'hidden offer: the invitation shows as before');
    ok((await staff('publish')).error === 'conversation_required', 'showing before the conversation is refused');
    ok((await staff('talk')).ok === true, 'conversation recorded');
    await page.reload({ waitUntil: 'networkidle' });
    ok(!(await raw(page)).includes('Persoonlijk aanbod'), 'a recorded conversation alone keeps the offer hidden');
    ok((await staff('publish')).offer.visible === true, 'offer shown');
    await page.reload({ waitUntil: 'networkidle' });
    ok(!(await raw(page)).includes('Persoonlijk aanbod') && (await raw(page)).includes('Ontdek ons idee voor Toujours'), 'client 30 Dec: the plain link still opens the invitation');
    await page.goto('about:blank');
    await page.goto(`${tj}#aanbod`, { waitUntil: 'networkidle' });
    const t = await raw(page);
    ok(t.includes('Persoonlijk aanbod') && t.includes('Voor Toujours') && t.includes('9 maanden') && t.includes('24,75') && t.includes('99 per jaar') && /Excl\. btw/i.test(t) && /Geen automatische verlenging/i.test(t), 'the same link with #aanbod opens the personal offer: 9 months, €24.75 first year, €99 on renewal, excl. VAT');
    ok(!/Premium|Founding|Plus Selected/.test(await page.content()), 'no internal level names on the owner page');
    await page.screenshot({ path: `${SHOTS}/toujours-offer-390.png` });
    // Double tap on "Ik heb interesse": one reply with the shown price, one notice.
    const beforeInterest = await get('/admin/state');
    const btn = page.getByRole('button', { name: 'Ik heb interesse' });
    await Promise.all([btn.click({ force: true }), btn.click({ force: true }).catch(() => {})]);
    await page.getByText('Interesse ontvangen').waitFor();
    ok((await raw(page)).includes('Er is geen abonnement gestart'), 'interest confirmed after the save, no subscription started');
    await page.screenshot({ path: `${SHOTS}/toujours-interest.png` });
    const afterInterest = await get('/admin/state');
    const ip = afterInterest.payloads.at(-1);
    ok(afterInterest.responses === beforeInterest.responses + 1 && afterInterest.outbox === beforeInterest.outbox + 1, 'interest: exactly one reply and one queued notice');
    ok(ip.kind === 'interest' && ip.offer.months === 9 && ip.offer.firstYearCents === 2475 && ip.offer.annualCents === 9900 && !ip.email && !ip.phone, 'interest stores the shown price, no contact details');
    await page.reload({ waitUntil: 'networkidle' });
    ok((await raw(page)).includes('Interesse ontvangen'), 'reopened link remembers the interest');
    await page.getByText('Bekijk de uitnodiging').click();
    await page.getByText('Ontdek ons idee voor Toujours').waitFor();
    ok(true, 'the ordinary invitation stays reachable from the offer');
    ok(errors.length === 0, 'offer journey: no script errors');
    await ctx.close();
  }
  for (const w of [320, 1280]) {
    const { ctx, page } = await open(`${tj}#aanbod`, w, w === 320 ? 640 : 900);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${w}px: offer page has no sideways scrolling`);
    await page.screenshot({ path: `${SHOTS}/toujours-offer-${w}.png`, fullPage: true });
    await ctx.close();
  }
  {
    // Staff change the level while the owner has the offer open: it hides, and the old price can no longer be sent.
    ok((await staff('edit', 12)).ok === true, 'level changed to Founding Partner (hides the offer)');
    let r = await open(`${tj}#aanbod`);
    ok(!(await raw(r.page)).includes('Persoonlijk aanbod'), 'after a change the offer is hidden until shown again');
    await r.ctx.close();
    await staff('publish');
    r = await open(`${tj}#aanbod`);
    ok((await raw(r.page)).includes('12 maanden') && (await raw(r.page)).includes('€ 0'), 'shown again with the new level (12 months, €0)');
    await staff('edit', 6);
    await r.page.getByRole('button', { name: 'Ik heb interesse' }).click({ force: true });
    await r.page.getByText('Dit aanbod is niet meer actueel').waitFor();
    ok(true, 'stale offer: interest refused with "niet meer actueel"');
    const st = await get('/admin/state');
    ok(st.payloads.filter((x) => x.kind === 'interest').length === 1, 'stale attempt stored nothing');
    await r.ctx.close();
  }
  {
    const { ctx, page } = await open(ol);
    ok(!(await raw(page)).includes('Persoonlijk aanbod'), 'Olala Chocola still has no visible offer');
    await ctx.close();
  }
  {
    // Staff preview of the offer: saved level, button off, photos load from the static folder.
    const { url } = await get('/admin/selected/01-toujours/preview?offer=1');
    const { ctx, page, errors } = await open(url);
    const t = await raw(page);
    ok(t.includes('6 maanden') && t.includes('Voorbeeld voor het Partnerteam'), 'staff offer preview shows the saved level');
    ok(await page.getByRole('button', { name: 'Ik heb interesse' }).isDisabled(), 'preview: interest button disabled');
    const bg = await page.locator('.termsHero .shot').evaluate((el) => el.style.backgroundImage);
    ok(bg.includes('/selected/static/assets/'), 'preview: photos load from the static folder');
    ok(errors.length === 0, 'offer preview: no script errors');
    await page.screenshot({ path: `${SHOTS}/toujours-offer-preview.png` });
    await ctx.close();
  }
  {
    const { url } = await get('/admin/selected/09-olala-chocola/preview');
    const { ctx, page } = await open(url);
    await page.getByText('Bekijk de twee ideeën voor Olala').click();
    const bg = await page.locator('main .shot').first().evaluate((el) => el.style.backgroundImage);
    ok(bg.includes('/selected/static/assets/'), 'invitation preview: photos load from the static folder');
    await ctx.close();
  }
  // Replacing the link hides the offer again.
  await staff('publish');
  ok((await offerOf('01-toujours')).visible === true, 'offer visible before the link is replaced');

  // Visits (client, 1 Jan 2027, migration 282): one per tab, reloads in the same tab stay one visit, the owner page is unchanged.
  {
    const sk = await issue('05-sukiya');
    const count = async () => (await get('/admin/state')).visits.filter((v) => v.slug === '05-sukiya').length;
    ok((await count()) === 0, 'visits: a new link has no visits');
    const a = await open(sk);
    await a.page.waitForTimeout(500);
    ok((await count()) === 1, 'visits: opening the page counts one visit');
    await a.page.reload({ waitUntil: 'networkidle' });
    await a.page.waitForTimeout(500);
    ok((await count()) === 1, 'visits: a reload in the same tab stays one visit');
    const b = await open(sk);
    await b.page.waitForTimeout(500);
    ok((await count()) === 2, 'visits: another browser counts a new visit');
    ok(a.errors.length === 0 && b.errors.length === 0, 'visits: no script errors');
    await a.ctx.close(); await b.ctx.close();
  }

  // Unavailable links: replaced, expired, unknown -> neutral page without business details.
  const replaced = tj;
  await issue('01-toujours');
  for (const [name, url] of [['replaced', replaced], ['unknown', `${APP}/selected/${'Z'.repeat(43)}`]]) {
    const res = await fetch(url);
    const body = await res.text();
    ok(res.status === 410 && body.includes('niet meer beschikbaar') && !body.includes('Toujours'), `${name} link: neutral unavailable page (410)`);
  }
  await post('/admin/expire/09-olala-chocola');
  const exp = await fetch(ol);
  ok(exp.status === 410, 'expired link: unavailable (410)');
  ok((await offerOf('01-toujours')).visible === false, 'replacing the link hid the offer');
  const head = await fetch(await issue('01-toujours'));
  ok(head.headers.get('x-robots-tag')?.includes('noindex') && head.headers.get('cache-control')?.includes('no-store'), 'personal page is noindex and never cached');

  // Partnerteam notices: one per reply, to info@, without contact details.
  const delivered = await post('/admin/deliver');
  const mails = await get('/admin/mails');
  ok(delivered.failed === 0 && mails.length >= 3 && mails.every((m) => m.to === 'delivered@resend.dev' && m.isTest), 'test-link notices go to the test mailbox (never info@), marked as test');
  ok(mails.some((m) => m.kind === 'interest' && m.offerMonths === 9), 'interest notice names the offer');
  ok(!JSON.stringify(mails).includes('qa@example.com') && !JSON.stringify(mails).includes('1234 5678'), 'notices carry no contact details');

  // Ideas-page texts from Admin (client, 31 Dec 2026): default wording first, then edited texts on links already sent, jij and jullie.
  {
    const link = await issue('01-toujours');
    let { ctx, page, errors } = await open(link + '#ideeen');
    let body = await text(page);
    ok(body.includes('Wat vragen we van jullie?') && body.includes('Waarom LocalGifts?') && body.includes('Beide ideeën bespreken'), 'texts: client wording by default');
    await page.locator('details.faq').first().locator('summary').click();
    ok((await page.locator('details.faq').first().innerText()).includes('Op welk moment kunnen jullie twee plekken aan de bar vrijhouden?'), 'texts: {vraag} shows the business question');
    ok((await page.locator('details.faq').first().locator('p').count()) === 2, 'texts: answer keeps its two paragraphs');
    await ctx.close();

    const current = (await get('/admin/page-texts')).value;
    const edited = structuredClone(current);
    Object.assign(edited.plural, { ribbon: '**Wij betalen alles**, jullie kiezen.', faq1_title: 'Wat vragen we van jullie team?', faq1_body: 'Eén ding: {vraag}\n\nVerder niets.', btn_both: 'Allebei bespreken', btn_one: 'Dit ene idee bespreken', btn_call: 'Liever eerst bellen', pick: 'Neem dit idee mee' });
    edited.single.faq1_title = 'Wat vragen we van jou, Irene?';
    const put = await fetch(`${H}/admin/page-texts`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: edited }) });
    ok(put.status === 200, 'texts: manager saves new texts');

    ({ ctx, page, errors } = await open(link + '#ideeen'));
    body = await text(page);
    ok(body.includes('Wat vragen we van jullie team?') && body.includes('Allebei bespreken') && !body.includes('Beide ideeën bespreken'), 'texts: link already sent shows the new question and button');
    ok((await page.locator('.ribbon strong').innerText()) === 'Wij betalen alles', 'texts: **bold** in the ribbon');
    await page.locator('details.faq').first().locator('summary').click();
    ok((await page.locator('details.faq').first().innerText()).includes('Eén ding: Op welk moment kunnen jullie twee plekken aan de bar vrijhouden?'), 'texts: {vraag} inside the edited answer');
    ok((await page.locator('label.choose span').first().innerText()) === 'Neem dit idee mee', 'texts: checkbox label');
    await page.locator('input.pick').nth(1).uncheck({ force: true });
    ok((await page.locator('#ideaDock').innerText()).includes('Dit ene idee bespreken'), 'texts: one-idea button');
    await page.locator('input.pick').nth(0).uncheck({ force: true });
    ok((await page.locator('#ideaDock').innerText()).includes('Liever eerst bellen'), 'texts: no-idea button');
    ok(errors.length === 0, 'texts: no script errors');
    await page.screenshot({ path: `${SHOTS}/page-texts-edited.png`, fullPage: true });
    await ctx.close();

    ({ ctx, page, errors } = await open((await issue('20-skinproof-by-irene')) + '#ideeen'));
    body = await text(page);
    ok(body.includes('Wat vragen we van jou, Irene?') && !body.includes('jullie team'), 'texts: jij form for the one-person invitation');
    await ctx.close();
    await fetch(`${H}/admin/page-texts`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: current }) });
  }
} catch (e) {
  fail += 1;
  console.log('FAIL  unexpected error:', e.message);
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed. Screenshots: ${SHOTS}`);
process.exit(fail ? 1 : 0);
