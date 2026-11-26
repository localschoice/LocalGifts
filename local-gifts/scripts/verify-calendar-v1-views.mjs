// Gift Calendar v1 views (client brief 26 Nov 2026, pages 1-3 + 8-9), real browser, every API call mocked with the REAL response shape of
// GET /api/lg/calendar (scripts/lib/calendarV1Fixtures.mjs); nothing leaves localhost and nothing is written anywhere. "Today" = 1 Dec 2026.
// Checks, NL + EN at 320 / 390 / 1280 px: indicator order / colours / counts (plain, 2-9, 9+), mixed standalone half blue half green,
// multi-day occurrence on every day, accessible exact counts, dots at 320 px, legend; date details heading, counts and groups, every Gift
// openable, Find a Gift / Continue / Gift arranged targets; list groups, compact rows (heights vs the old 64 / 76 px), relative dates, a multi-day
// occurrence listed once, delete, the fixed add button clear of the last card; no horizontal scroll, no page errors.
//   APP=http://localhost:3200 node scripts/verify-calendar-v1-views.mjs     (WIDTHS=320,390,1280 LOCALES=nl,en)
import { mkdirSync } from 'node:fs';
import { launch, openCalendar } from './lib/calendarV1Browser.mjs';

const APP = process.env.APP || 'http://localhost:3200';
const SHOTS = process.env.SHOTS || '/tmp/calendar-v1-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const T = {
  nl: { legend: ['Persoonlijk', 'Jaarlijks', 'Gift'], heading5: 'Zaterdag 5 december 2026', summary5: '4 gelegenheden · 4 Gifts geregeld', summary12: '1 gelegenheid · 2 Gifts geregeld',
    personal: 'Persoonlijke gelegenheden', opened: '1 Gift · Geopend', scheduled: '1 Gift · Ingepland', toArrange: 'Nog te regelen', find: 'Vind een Gift', cont: 'Doorgaan',
    arranged: 'Gift geregeld', add: 'Gelegenheid toevoegen', aria17: '10 persoonlijk', in4: 'Over 4 dagen', until: 't/m 12 december', nextMonth: /volgende maand/i },
  en: { legend: ['Personal', 'Annual', 'Gift'], heading5: 'Saturday 5 December 2026', summary5: '4 occasions · 4 Gifts arranged', summary12: '1 occasion · 2 Gifts arranged',
    personal: 'Personal occasions', opened: '1 Gift · Opened', scheduled: '1 Gift · Scheduled', toArrange: 'To arrange', find: 'Find a Gift', cont: 'Continue',
    arranged: 'Gift arranged', add: 'Add occasion', aria17: '10 personal', in4: 'In 4 days', until: 'until 12 December', nextMonth: /next month/i },
};
const RGB = { personal: 'rgb(197, 34, 34)', annual: 'rgb(214, 155, 50)', unopened: 'rgb(57, 133, 198)', opened: 'rgb(56, 150, 108)' };

/** The indicators under one date: [{ kind, count, text, textVisible, bg, box }] in DOM order. */
const indicators = (page, date) => page.evaluate((d) => {
  const btn = document.querySelector(`button[data-date="${d}"]`);
  if (!btn) return null;
  return [...btn.querySelectorAll('[data-testid^="cal-ind-"]')].map((el) => {
    const cs = getComputedStyle(el); const inner = el.querySelector('span'); const r = el.getBoundingClientRect();
    return { kind: el.dataset.testid.replace('cal-ind-', ''), count: Number(el.dataset.count), text: inner?.textContent ?? '', textVisible: !!inner && getComputedStyle(inner).display !== 'none' && r.width >= 12,
      bg: cs.backgroundImage !== 'none' ? cs.backgroundImage : cs.backgroundColor, box: { x: r.x, w: r.width, h: r.height } };
  });
}, date);

// Tap a date, then close the grid's own "create" popover (it closes on a press outside the grid) so it never covers another date.
async function selectDate(page, date) {
  await page.locator(`button[data-date="${date}"]`).click();
  await page.evaluate(() => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
}

const browser = await launch();
for (const width of (process.env.WIDTHS || '320,390,1280').split(',').map(Number)) {
  for (const locale of (process.env.LOCALES || 'nl,en').split(',')) {
    const tag = `${width}px ${locale}`; const c = T[locale];
    const { ctx, page, st, errs } = await openCalendar(browser, { app: APP, width, locale });
    page.setDefaultTimeout(30000);
    try {
      await page.locator('button[data-date="2026-12-05"] [data-testid="cal-ind-personal"]').waitFor();

      // ── Month view: order, colours, counts ──
      const d5 = await indicators(page, '2026-12-05');
      ok(d5.map((i) => i.kind).join() === 'personal,annual', `${tag} 5 Dec: red then gold (${d5.map((i) => i.kind)})`);
      ok(d5[0].count === 2 && d5[1].count === 2, `${tag} 5 Dec: red 2 (Jaap + parents), gold 2 (Sinterklaas + Hanukkah)`);
      ok(d5[0].bg === RGB.personal && d5[1].bg === RGB.annual, `${tag} 5 Dec colours ${d5.map((i) => i.bg)}`);
      const d17 = await indicators(page, '2026-12-17');
      ok(d17.map((i) => i.kind).join() === 'personal,annual,gift-unopened', `${tag} 17 Dec: three indicators in order (${d17.map((i) => i.kind)})`);
      ok(d17[0].text === '9+' && d17[1].text === '' && d17[2].text === '', `${tag} 17 Dec: 9+, plain, plain (${d17.map((i) => i.text)})`);
      ok(d17[2].bg === RGB.unopened, `${tag} 17 Dec standalone blue`);
      const d12 = await indicators(page, '2026-12-12');
      const mixed = d12.find((i) => i.kind === 'gift-mixed');
      ok(!!mixed && mixed.count === 2 && mixed.text === '2', `${tag} 12 Dec: one mixed standalone core with total 2`);
      ok(!!mixed && /linear-gradient/.test(mixed.bg) && mixed.bg.includes(RGB.unopened) && mixed.bg.includes(RGB.opened) && /50%/.test(mixed.bg), `${tag} 12 Dec mixed = half blue / half green (${mixed?.bg})`);
      const d14 = await indicators(page, '2026-12-14');
      ok(d14.length === 1 && d14[0].kind === 'gift-unopened' && d14[0].text === '3', `${tag} 14 Dec: blue 3 (unopened + sent)`);
      const d15 = await indicators(page, '2026-12-15');
      ok(d15.length === 1 && d15[0].kind === 'gift-opened' && d15[0].bg === RGB.opened && d15[0].text === '', `${tag} 15 Dec: all opened = plain green`);
      const d20 = await indicators(page, '2026-12-20');
      ok(d20.length === 1 && d20[0].kind === 'annual', `${tag} 20 Dec: own annual occasion is gold`);
      // multi-day: Hanukkah 4-12 Dec on every day, not on the 13th; Christmas on 25 and 26
      let spans = true;
      for (let d = 4; d <= 12; d += 1) spans = spans && !!(await indicators(page, `2026-12-${String(d).padStart(2, '0')}`))?.some((i) => i.kind === 'annual');
      ok(spans, `${tag} Hanukkah gold on every day 4-12 Dec`);
      ok(!(await indicators(page, '2026-12-13')).length, `${tag} nothing on 13 Dec`);
      ok((await indicators(page, '2026-12-25'))[0]?.kind === 'annual' && (await indicators(page, '2026-12-26'))[0]?.kind === 'annual', `${tag} Christmas on 25 and 26 Dec`);
      // numbers or dots, always three legible cores inside the day
      if (width < 360) {
        ok(d17.every((i) => !i.textVisible && i.box.w >= 5), `${tag} 320 px: dots without numbers`);
      } else {
        ok(d17[0].textVisible && d5[0].textVisible, `${tag} numbers visible`);
      }
      const cell = await page.locator('button[data-date="2026-12-17"]').boundingBox();
      ok(d17.every((i) => i.box.x >= cell.x - 0.5 && i.box.x + i.box.w <= cell.x + cell.width + 0.5), `${tag} 17 Dec indicators fit inside the day`);
      const aria = await page.locator('button[data-date="2026-12-17"]').getAttribute('aria-label');
      ok(aria.includes(c.aria17) && aria.includes('1'), `${tag} accessible exact counts: ${aria}`);
      const legend = await page.getByTestId('calendar-legend').innerText();
      ok(c.legend.every((w) => legend.includes(w)), `${tag} legend ${legend}`);
      ok((await page.getByRole('button', { name: c.add }).count()) >= 1, `${tag} add button "${c.add}"`);
      await page.waitForTimeout(1500); // the shell's logo intro fades out first
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-month.png` });

      // ── Date details ──
      await selectDate(page, '2026-12-05');
      const details = page.getByTestId('calendar-date-details');
      await details.getByTestId('cal-group-personal').waitFor();
      ok((await page.getByTestId('calendar-date-heading').innerText()).trim() === c.heading5, `${tag} heading "${await page.getByTestId('calendar-date-heading').innerText()}"`);
      ok((await page.getByTestId('calendar-date-summary').innerText()).trim() === c.summary5, `${tag} summary "${await page.getByTestId('calendar-date-summary').innerText()}"`);
      const order = await details.locator('[data-testid="cal-group-personal"], [data-testid="cal-group-annual"], [data-testid="cal-group-standalone"]').evaluateAll((els) => els.map((e) => e.dataset.testid));
      ok(order[0] === 'cal-group-personal' && order.slice(1).every((x) => x === 'cal-group-annual') && order.length === 3, `${tag} groups: personal first, then each annual (${order})`);
      const pText = await details.getByTestId('cal-group-personal').innerText();
      ok(pText.includes(c.personal) && pText.includes(c.opened) && pText.includes(c.scheduled), `${tag} personal rows with Gift status`);
      const sint = details.getByTestId('cal-group-annual').filter({ hasText: 'Sinterklaas' });
      const sintText = await sint.innerText();
      ok(/Partner/.test(sintText) && /Moeder/.test(sintText) && sintText.includes(c.opened) && sintText.includes(c.scheduled), `${tag} Sinterklaas Gifts nested per recipient`);
      const hanukkah = details.getByTestId('cal-group-annual').filter({ hasText: locale === 'nl' ? 'Chanoeka' : 'Hanukkah' });
      ok((await hanukkah.innerText()).includes(c.toArrange) && (await hanukkah.innerText()).includes(c.until), `${tag} Hanukkah: to arrange + until 12 Dec`);
      const findHref = await hanukkah.getByTestId('cal-find-gift').getAttribute('href');
      ok(findHref.startsWith('/give/wish?') && /occasion=hanukkah/.test(findHref) && /cal_type=holiday/.test(findHref) && /cal_id=hanukkah/.test(findHref), `${tag} Find a Gift opens Give with the occasion: ${findHref}`);
      const giftHrefs = await details.getByTestId('cal-gift-link').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
      ok(['/given/g-jaap', '/given/g-ouders', '/given/g-partner', '/given/g-moeder'].every((h) => giftHrefs.includes(h)), `${tag} every Gift opens on its own (${giftHrefs})`);
      await page.getByTestId('calendar-date-heading').evaluate((e) => e.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-details-5dec.png` });

      await selectDate(page, '2026-12-12');
      await details.getByTestId('cal-group-standalone').waitFor();
      ok((await page.getByTestId('calendar-date-summary').innerText()).trim() === c.summary12, `${tag} 12 Dec summary`);
      const sa = await details.getByTestId('cal-standalone').allInnerTexts();
      ok(sa.length === 2 && sa.some((x) => /Sam/.test(x) && x.includes(c.opened)) && sa.some((x) => /Eva/.test(x) && x.includes(c.scheduled)), `${tag} standalone Gifts each with own status (${sa})`);

      await selectDate(page, '2026-12-31');
      const cont = details.getByTestId('cal-continue');
      await cont.waitFor();
      ok((await cont.innerText()).includes(c.cont) && (await cont.getAttribute('href')) === '/checkout/gift-tpl-1/personalise/now', `${tag} Continue resumes the linked checkout`);

      // Upcoming cards: compact, Gift arranged opens the Gift
      const card = page.getByTestId('moment-card').first();
      const cardH = (await card.boundingBox()).height;
      ok(cardH <= 76 * 0.82, `${tag} upcoming card ${cardH}px (was 76)`);
      const arranged = page.getByTestId('moment-gift-arranged').first();
      ok((await arranged.innerText()).includes(c.arranged) && (await arranged.getAttribute('href')).startsWith('/given/g-'), `${tag} Gift arranged opens the linked Gift`);
      await card.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-upcoming.png` });

      // ── List view ──
      await page.getByTestId('calendar-view-list').click();
      await page.getByTestId('calendar-list-day').first().waitFor();
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-list-top.png` });
      const days = await page.getByTestId('calendar-list-day').evaluateAll((els) => els.map((e) => e.dataset.date));
      ok(days.join() === [...days].sort().join(), `${tag} days in date order`);
      ok(days.includes('2026-12-04') && !days.includes('2026-12-06') && days.filter((d) => d === '2026-12-25').length === 1 && !days.includes('2026-12-26'), `${tag} a multi-day occurrence is listed once (${days})`);
      const day5 = page.locator('[data-testid="calendar-list-day"][data-date="2026-12-05"]');
      ok((await day5.getByTestId('calendar-list-relative').innerText()) === c.in4, `${tag} relative date`);
      ok((await day5.getByTestId('cal-nested-gift').count()) === 2, `${tag} list nests the linked Gifts under Sinterklaas`);
      const rowH = await day5.getByTestId('cal-group-personal').locator('[data-testid="cal-occasion"] > div').first().evaluate((e) => e.getBoundingClientRect().height);
      // old row: 75 px at 320 (title wrapped), 64 px wider. At 320 the status now wraps under the title, so a smaller cut there.
      const oldRow = width < 360 ? 75 : 64;
      ok(rowH <= oldRow * (width < 360 ? 0.85 : 0.8) && rowH >= 44, `${tag} list row ${rowH}px (was ${oldRow}; ≥44 touch)`);
      const icons = await day5.locator('[data-testid="cal-occasion"] span[aria-hidden="true"].rounded-full').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
      ok(icons.includes(RGB.personal) && icons.includes(RGB.annual), `${tag} list icons red + gold (${icons})`);
      const sa14 = await page.locator('[data-testid="calendar-list-day"][data-date="2026-12-14"] [data-testid="cal-standalone"] span[aria-hidden="true"]').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
      ok(sa14.length === 3 && sa14.every((x) => x === RGB.unopened), `${tag} list standalone icons blue`);
      ok(await page.locator('[data-testid="calendar-list-day"][data-date="2026-12-15"] [data-testid="cal-standalone"] span[aria-hidden="true"]').evaluate((e) => getComputedStyle(e).backgroundColor) === RGB.opened, `${tag} list opened standalone green`);
      ok(await page.getByTestId('calendar-list-search-toggle').isVisible() && (await page.locator('select').count()) === 0, `${tag} no filters added (search kept)`);
      // the fixed add button never covers the last card
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        for (const el of document.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight;
      });
      await page.waitForTimeout(300);
      const lastBottom = await page.getByTestId('calendar-list-day').last().evaluate((e) => e.getBoundingClientRect().bottom);
      const addTop = await page.getByRole('button', { name: c.add }).last().evaluate((e) => e.getBoundingClientRect().top);
      ok(lastBottom <= addTop, `${tag} last card ends (${Math.round(lastBottom)}) above the add button (${Math.round(addTop)})`);
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-list-end.png` });
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag} no horizontal scroll`);

      // delete keeps working (the existing action, personal dates only)
      await day5.getByTestId('cal-delete').first().click();
      await page.waitForTimeout(400);
      ok(st.writes.some((w) => w.m === 'DELETE' && w.p === '/api/lg/me/calendar/dates/jaap'), `${tag} delete calls the existing endpoint`);

      // Add occasion opens the existing add flow
      await page.getByRole('button', { name: c.add }).last().click();
      await page.getByRole('dialog').first().waitFor({ timeout: 15000 }).then(() => ok(true, ''), () => ok(false, `${tag} add flow did not open`));
      await page.keyboard.press('Escape');

      // Continue really resumes: stores the intent for the checkout and opens it (once is enough)
      if (width === 390 && locale === 'nl') {
        await page.getByTestId('calendar-view-calendar').click();
        await selectDate(page, '2026-12-31');
        const before = errs.length;
        await page.getByTestId('cal-continue').click();
        await page.waitForURL(/\/checkout\/gift-tpl-1\/personalise\/now/, { timeout: 60000 });
        ok(await page.evaluate(() => sessionStorage.getItem('lg-checkout-intent-gift-tpl-1')) === 'intent-lisa', `${tag} Continue stored the linked checkout to resume`);
        errs.length = before; // the checkout page itself runs on mocks without a gift; its errors are not the calendar's
      }
      ok(errs.length === 0, `${tag} page errors: ${errs.join(' | ')}`);
    } catch (e) {
      ok(false, `${tag} crashed: ${e.message.split('\n')[0]}`);
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-crash.png` }).catch(() => {});
    }
    await ctx.close();
  }
}
await browser.close();
console.log(`calendar v1 views: ${pass} passed, ${fail} failed`);
for (const f of fails) console.log('  FAIL', f);
process.exit(fail ? 1 : 0);
