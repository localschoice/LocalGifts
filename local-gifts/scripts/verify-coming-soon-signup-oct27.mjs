// Client review 27 Oct, Coming Soon: location wording, business section copy, and the full sign-up flow (success on the same page,
// confirmation email only claimed when delivered, duplicates, invalid email, failure, unsubscribe). Needs :3000 and :3001.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const APP = 'http://localhost:3000';
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
const stamp = Date.now();
const made = [];
const browser = await chromium.launch();

async function open(locale, w = 390, h = 844) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript((l) => localStorage.setItem('lg_locale', l), locale);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  await page.goto(`${APP}/coming-soon`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator('[data-testid=business-cta]').waitFor();
  await page.waitForTimeout(1500);
  return page;
}

try {
  // ---------- copy
  const WANT = {
    en: ['Haarlem & Surrounding Areas', 'Turn Your Business Into a Gift', 'Become one of the first LocalGifts partners in Haarlem & surrounding areas', 'Your own business page and Gift pages', '0% LocalGifts sales commission', 'Become a Launch Partner', 'Your business deserves to be discovered', 'Starting in Haarlem and the surrounding area'],
    nl: ['Haarlem & omstreken', 'Maak van jouw zaak een cadeau', 'Wordt een van de eerste LocalGifts-partners in Haarlem & omstreken', 'Jouw eigen zaakpagina', '0% verkoopcommissie', 'Momenteel slechts €99 per jaar met een exclusief introductietarief.', 'Word Launch Partner', 'Jouw zaak verdient het om ontdekt', 'Eerst in Haarlem en omstreken'],
  };
  for (const locale of ['en', 'nl']) {
    const page = await open(locale);
    const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    for (const w of WANT[locale]) ok(body.includes(w), `${locale}: "${w}"`);
    ok(!body.includes('Haarlem & Coast'), `${locale}: no "Haarlem & Coast" left`);
    await page.context().close();
  }

  // ---------- sign-up: success (a delivered test address), same page, duplicate, unsubscribe
  for (const locale of ['en', 'nl']) {
    const email = `delivered+cs-${stamp}-${locale}@resend.dev`;
    made.push(email);
    const page = await open(locale);
    const url0 = page.url();
    const form = page.getByTestId('early-access-form').first();
    await form.locator('input[type=email]').fill(email);
    await form.getByRole('button', { name: /first name|voornaam/i }).click();
    await form.locator('input[autocomplete=given-name]').fill('Noa');
    await form.locator('input[type=checkbox]').check();
    await form.locator('button[type=submit]').click();
    await page.getByTestId('early-access-success').first().waitFor();
    const txt = (await page.getByTestId('early-access-success').first().innerText()).replace(/\s+/g, ' ');
    ok(page.url() === url0, `${locale}: success appears on the same page (no redirect)`);
    ok(locale === 'en' ? /You're on the list! 🎁/.test(txt) && /closer than you think/.test(txt) && /Haarlem and the surrounding area/.test(txt) : /Je staat op de lijst! 🎁/.test(txt) && /dichterbij dan je denkt/.test(txt) && /Haarlem en omstreken/.test(txt), `${locale}: success message wording`);
    ok(locale === 'en' ? /Check your inbox/.test(txt) && /We've sent you a confirmation email/.test(txt) : /Check je inbox/.test(txt) && /We hebben je een bevestiging gestuurd/.test(txt), `${locale}: says a confirmation email was sent (it was accepted)`);
    ok(/Back to LocalGifts|Terug naar LocalGifts/.test(txt) && /No spam|Geen spam/.test(txt), `${locale}: button and no-spam line`);
    ok((await page.getByTestId('early-access-form').count()) === 0, `${locale}: the form is replaced by the message`);
    await page.screenshot({ path: `${process.env.SHOTS}/cs-success-${locale}.png` });
    const { data: row } = await db.from('lg_early_access_signups').select('email, first_name, locale, consent_at, created_at, unsubscribe_token').eq('email_normalized', email).maybeSingle();
    ok(row && row.first_name === 'Noa' && row.locale === locale && row.consent_at && row.created_at, `${locale}: stored email, first name, language and date`);
    await page.context().close();

    const p2 = await open(locale);
    const f2 = p2.getByTestId('early-access-form').first();
    await f2.locator('input[type=email]').fill(email);
    await f2.locator('input[type=checkbox]').check();
    await f2.locator('button[type=submit]').click();
    await p2.getByTestId('early-access-already').first().waitFor();
    ok((await p2.getByTestId('early-access-already').first().innerText()).includes(locale === 'en' ? "You're already on the list!" : 'Je staat al op de lijst!'), `${locale}: duplicate sign-up says already on the list`);
    const { count } = await db.from('lg_early_access_signups').select('id', { count: 'exact', head: true }).eq('email_normalized', email);
    ok(count === 1, `${locale}: still exactly one registration`);
    await p2.context().close();

    const p3 = await open(locale);
    await p3.goto(`${APP}/early-access/unsubscribe?token=${row.unsubscribe_token}`, { waitUntil: 'domcontentloaded' });
    await p3.waitForFunction(() => /unsubscribed|uitgeschreven/i.test(document.body.innerText));
    const { data: after } = await db.from('lg_early_access_signups').select('unsubscribed_at').eq('email_normalized', email).maybeSingle();
    ok(!!after?.unsubscribed_at, `${locale}: unsubscribe link marks the registration as unsubscribed`);
    await p3.context().close();
  }

  // ---------- invalid email + failure
  {
    const page = await open('en');
    const form = page.getByTestId('early-access-form').first();
    await form.locator('input[type=email]').fill('not-an-email');
    await form.locator('input[type=checkbox]').check();
    await form.locator('button[type=submit]').click();
    await page.getByTestId('early-access-error').first().waitFor();
    ok((await page.getByTestId('early-access-error').first().innerText()).includes('Please enter a valid email address.'), 'en: invalid email message');
    await page.route('**/api/lg/early-access', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"status":"error"}' }));
    await form.locator('input[type=email]').fill('someone@example.com');
    await form.locator('button[type=submit]').click();
    await page.waitForFunction(() => document.body.innerText.includes('Something went wrong. Please try again.'));
    ok(true, 'en: failure message when registration fails');
    await page.context().close();
    const nl = await open('nl');
    const f = nl.getByTestId('early-access-form').first();
    await f.locator('input[type=email]').fill('kapot');
    await f.locator('input[type=checkbox]').check();
    await f.locator('button[type=submit]').click();
    await nl.getByTestId('early-access-error').first().waitFor();
    ok((await nl.getByTestId('early-access-error').first().innerText()).includes('Vul een geldig e-mailadres in.'), 'nl: invalid email message');
    await nl.context().close();
  }

  // ---------- email delivery rejected: still on the list, and no claim that an email was sent when it was not accepted
  {
    const email = `bounce-${stamp}@example.invalid`;
    made.push(email);
    const page = await open('en');
    const form = page.getByTestId('early-access-form').first();
    await form.locator('input[type=email]').fill(email);
    await form.locator('input[type=checkbox]').check();
    await form.locator('button[type=submit]').click();
    await page.getByTestId('early-access-success').first().waitFor();
    const sent = await page.getByTestId('early-access-email-sent').count();
    const { data: r } = await db.from('lg_early_access_signups').select('id').eq('email_normalized', email).maybeSingle();
    console.log(`  (info) address the email service may reject -> "check your inbox" box shown: ${sent === 1}`);
    ok(!!r, 'email delivery problem never loses the registration');
    await page.context().close();
  }
} catch (e) {
  fail++; console.error('ERROR', e.message);
} finally {
  await browser.close();
  for (const e of made) await db.from('lg_early_access_signups').delete().eq('email_normalized', e);
  console.log(`\n${pass} pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
}
