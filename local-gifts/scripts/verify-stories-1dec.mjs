// Ontdek story circles & viewer (client brief 1 Dec 2026 #6, video slides #9, collection links #10). Real browser, API mocked
// (scripts/lib/storiesMock.mjs), nothing is written anywhere. NL + EN, 320 / 390 / 1280 px, light + dark:
//   row: 4.5 circles on a phone, fixed diameter / spacing, one-line centred labels, glossy one-colour rings per category + purple mixed,
//        photo opens the story, title links to the collection; no "Thema/Theme" label;
//   viewer: logo (or initials) + business name, the story title linking to the collection, "Bekijk cadeau" / "View gift" + "Bekijk alle
//        cadeaus" / "View all gifts", text bottom left (above the button) / top right (below the controls), 6 s per photo with the
//        progress segment, tap left / right, hold = pause and release = resume without navigating, no Pause / Play button (client 25 Dec),
//        controls never navigate, video slide muted with a Sound toggle, plays on into the next story circle after the last slide and
//        back into the previous one from the first slide (Instagram-style), closes after the last story, always reopens on the first slide;
//   viewing status: fully viewed = grey ring and sorted last (after the viewer closes), skipped slides do not count, partial stays
//        coloured, reset 36 h after completion (client decision 10 Dec; full 18 / 24 / 36 h steps in verify-stories-timing.mjs) and on a new view_version.
// Time is driven with Playwright's clock (pauseAt + runFor), so the 6-second rule is checked exactly.
//   APP=http://localhost:3100 node scripts/verify-stories-1dec.mjs     (WIDTHS=320,390,1280 LOCALES=nl,en THEMES=light,dark)
import { mkdirSync } from 'node:fs';
import { G, HEX, STORIES, launch, makeTestVideo, noHScroll, openApp, toRgb } from './lib/storiesMock.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/stories-1dec-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };
const T = {
  nl: { cta: 'Bekijk cadeau', all: 'Bekijk alle cadeaus', pause: 'Pauzeren', play: 'Afspelen', soundOn: 'Geluid aan', first: 'Ontbijt op bed' },
  en: { cta: 'View gift', all: 'View all gifts', pause: 'Pause', play: 'Play', soundOn: 'Sound on', first: 'Breakfast in bed' },
};

const state = (page) => page.evaluate(() => {
  const v = document.querySelector('[data-testid="theme-viewer"]');
  if (!v) return null;
  const r = (sel) => v.querySelector(sel)?.getBoundingClientRect() ?? null;
  const txt = (sel) => v.querySelector(sel)?.innerText?.trim() ?? null;
  const fill = v.querySelector('[data-done="active"]');
  const m = /scaleX\(([\d.]+)\)/.exec(fill?.style.transform ?? '');
  return {
    id: v.dataset.postId, theme: v.dataset.themeId, index: Number(v.dataset.index), paused: v.dataset.paused === '1', label: v.getAttribute('aria-label'),
    done: [...v.querySelectorAll('[data-testid="theme-progress"] [data-done]')].map((s) => s.dataset.done).join(','),
    fill: m ? Number(m[1]) : 0,
    business: txt('[data-testid="theme-post-business"]'), title: txt('[data-testid="theme-viewer-name"]'),
    titleHref: v.querySelector('[data-testid="theme-viewer-name"]')?.getAttribute('href'),
    logoImg: !!v.querySelector('[data-testid="theme-post-logo"] img'), initials: txt('[data-testid="theme-post-initials"]'),
    headline: txt('[data-testid="theme-post-headline"]'), description: txt('[data-testid="theme-post-description"]'),
    position: v.querySelector('[data-testid="theme-post-text"]')?.dataset.position,
    cta: txt('[data-testid="theme-post-cta"]'), href: v.querySelector('[data-testid="theme-post-cta"]')?.getAttribute('href'),
    all: txt('[data-testid="theme-post-all"]'), allHref: v.querySelector('[data-testid="theme-post-all"]')?.getAttribute('href'),
    video: (() => { const el = v.querySelector('[data-testid="theme-post-video"]'); return el ? { muted: el.muted } : null; })(),
    text: r('[data-testid="theme-post-text"]'), ctaBox: r('[data-testid="theme-post-cta"]'), close: r('[data-testid="theme-viewer-close"]'),
    box: v.getBoundingClientRect(),
  };
});
const rowOrder = (page) => page.getByTestId('discover-theme-item').evaluateAll((els) => els.map((e) => `${e.dataset.storyId}:${e.dataset.status}`));

async function openStory(page, i = 0) {
  await page.getByTestId('discover-theme-circle').nth(i).click();
  await page.getByTestId('theme-viewer').waitFor();
  await page.waitForFunction(() => { const el = document.querySelector('[data-testid="theme-post-photo"]'); return el && el.complete; });
  // freeze time: from here on only runFor moves the story clock
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 20);
  await page.clock.runFor(16);
}

const browser = await launch();
await makeTestVideo(browser);
for (const locale of (process.env.LOCALES || 'nl,en').split(',')) {
  for (const width of (process.env.WIDTHS || '320,390,1280').split(',').map(Number)) {
    for (const theme of (process.env.THEMES || 'light,dark').split(',')) {
      const tag = `${locale} ${width}px ${theme}`; const L = T[locale];
      const { ctx, page, errs } = await openApp(browser, { width, locale, theme });
      await page.clock.install();
      try {
        await page.goto(`${APP}/discover`, { waitUntil: 'domcontentloaded', timeout: 180000 });
        await page.getByTestId('discover-themes-row').waitFor({ timeout: 120000 });
        if (theme === 'dark') ok(await page.evaluate(() => document.documentElement.classList.contains('dark')), `${tag}: dark mode on`);

        // ── Row ──
        const rings = await page.getByTestId('discover-theme-ring').evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return { w: b.width, h: b.height, x: b.x, color: e.dataset.color, bg: getComputedStyle(e).backgroundImage }; }));
        ok(rings.length === 6 && rings.every((r) => Math.abs(r.w - 70) < 1 && Math.abs(r.h - 70) < 1), `${tag}: six circles, fixed 70 px (${rings.map((r) => r.w)})`);
        const gaps = rings.slice(1).map((r, i) => Math.round(r.x - rings[i].x));
        ok(new Set(gaps).size === 1, `${tag}: fixed spacing (${gaps})`);
        if (width <= 430) {
          const vis = rings.filter((r) => r.x >= 0 && r.x + r.w <= width).length;
          const partial = rings.find((r) => r.x < width && r.x + r.w > width);
          const shown = partial ? (width - partial.x) / partial.w : 0;
          // 4.5 circles from 360 px; on a 320 px phone the fixed 70 px diameter + spacing leaves room for 3 full circles + a partial one
          ok((width < 360 ? vis === 3 : vis === 4) && partial && shown > 0.25 && shown < 0.85, `${tag}: ${width < 360 ? 3 : 4} full circles + part of the next (${vis}, ${shown.toFixed(2)})`);
        }
        const expectColors = ['eat_drink', 'experiences', 'services_care', 'shops', 'mixed', 'eat_drink'].map((c) => HEX[c]);
        ok(JSON.stringify(rings.map((r) => r.color)) === JSON.stringify(expectColors), `${tag}: ring colours ${rings.map((r) => r.color)}`);
        ok(rings.every((r) => /linear-gradient/.test(r.bg)), `${tag}: glossy one-colour ring (gradient of tones)`);
        const mixBg = rings[4].bg;
        ok(/168, 85, 247/.test(mixBg) && !/87, 206, 0/.test(mixBg), `${tag}: mixed story purple only`);
        const labels = await page.getByTestId('discover-theme-title').evaluateAll((els) => els.map((e) => { const s = getComputedStyle(e); return { t: e.innerText.trim(), href: e.getAttribute('href'), h: e.getBoundingClientRect().height, align: s.textAlign, ws: s.whiteSpace, lh: parseFloat(s.lineHeight) || 14 }; }));
        ok(labels[0].t === L.first && labels[0].href === '/collections/ontbijt-op-bed', `${tag}: title "${labels[0].t}" links to the collection (${labels[0].href})`);
        ok(labels.every((l) => l.align === 'center' && l.ws !== 'nowrap' && l.h >= l.lh * 1.9 && l.h <= l.lh * 2.6), `${tag}: labels centred, full title on up to two lines (4 Dec readability brief)`);
        ok(!/thema|theme/i.test(await page.getByTestId('discover-themes').innerText()), `${tag}: no "Thema/Theme" label`);
        ok(await page.getByTestId('discover-theme-shine').count() >= 1, `${tag}: one-time shine on first load`);
        ok(await noHScroll(page), `${tag}: no horizontal page scroll`);
        if (width === 390) await page.screenshot({ path: `${SHOTS}/row-${locale}-${theme}.png`, clip: { x: 0, y: 0, width, height: 360 } });

        // ── Viewer, slide 1 ──
        await openStory(page, 0);
        let s = await state(page);
        ok(s.id === 'p1' && s.index === 0 && s.done === 'active,0,0', `${tag}: opens on slide 1 (${s.id} ${s.done})`);
        ok(s.label === L.first, `${tag}: dialog label is the story title`);
        ok(s.logoImg && s.business === 'Café De Test', `${tag}: business logo + name top left`);
        ok(s.title === L.first && s.titleHref === '/collections/ontbijt-op-bed', `${tag}: story title links to the collection`);
        ok(s.cta === L.cta && s.href === `/gift/${G(1)}`, `${tag}: "${s.cta}" -> ${s.href}`);
        ok(s.all === L.all && s.allHref === '/collections/ontbijt-op-bed', `${tag}: secondary "${s.all}" -> collection`);
        ok(s.position === 'bottom_left' && s.text.bottom <= s.ctaBox.top && s.text.left < s.box.left + 40, `${tag}: bottom left text above the Gift button`);
        if (width >= 1280) ok(s.box.width <= 431, `${tag}: desktop viewer phone-sized`);
        if (width === 390) await page.screenshot({ path: `${SHOTS}/viewer-${locale}-${theme}-1.png` });

        // 6 s per photo
        await page.clock.runFor(3000);
        s = await state(page);
        ok(s.index === 0 && s.fill > 0.4 && s.fill < 0.6, `${tag}: half way after 3 s (${s.fill.toFixed(2)})`);
        await page.clock.runFor(2800);
        ok((await state(page)).index === 0, `${tag}: still slide 1 at 5.8 s`);
        await page.clock.runFor(400);
        s = await state(page);
        ok(s.index === 1 && s.done === '1,active,0', `${tag}: slide 2 after 6 s (${s.index} ${s.done})`);
        ok(s.position === 'top_right' && s.text.right > s.box.right - 40 && s.text.top >= s.close.bottom && s.description === null, `${tag}: top right below the controls, empty text collapsed`);
        ok(!s.logoImg && s.initials === 'BZ' && s.business === 'Bakkerij Zand' && s.href === `/gift/${G(2)}`, `${tag}: initials when no logo; business + Gift follow the slide`);
        if (width === 390) await page.screenshot({ path: `${SHOTS}/viewer-${locale}-${theme}-2.png` });

        // no Pause / Play button (client 25 Dec): pausing is press-and-hold only
        ok(await page.getByTestId('theme-viewer-pause').count() === 0, `${tag}: no Pause / Play button`);

        // tap left / right
        const b = s.box;
        await page.mouse.click(b.left + b.width * 0.12, b.top + b.height * 0.5);
        ok((await state(page)).index === 0, `${tag}: tap left -> slide 1`);
        await page.mouse.click(b.left + b.width * 0.8, b.top + b.height * 0.5);
        ok((await state(page)).index === 1, `${tag}: tap right -> slide 2`);

        // hold to pause, release resumes without navigating
        await page.clock.runFor(1000);
        const before = (await state(page)).fill;
        await page.mouse.move(b.left + b.width * 0.75, b.top + b.height * 0.55);
        await page.mouse.down();
        await page.clock.runFor(400);
        ok((await state(page)).paused, `${tag}: holding pauses`);
        await page.clock.runFor(8000);
        s = await state(page);
        ok(s.index === 1 && Math.abs(s.fill - before) < 0.1, `${tag}: no progress while held (${before.toFixed(2)} -> ${s.fill.toFixed(2)})`);
        await page.mouse.up();
        s = await state(page);
        ok(s.index === 1 && !s.paused, `${tag}: release resumes on the same slide`);
        // watch slide 2 past half its time (it is ~1.4 s in after the hold), so story 1 ends fully viewed below
        await page.clock.runFor(2000);
        ok((await state(page)).index === 1, `${tag}: still slide 2 after resuming`);

        // video slide (muted, Sound toggle)
        await page.keyboard.press('ArrowRight');
        s = await state(page);
        ok(s.index === 2 && s.video && s.video.muted, `${tag}: video slide starts muted`);
        ok((await page.getByTestId('theme-viewer-sound').getAttribute('aria-label')) === L.soundOn, `${tag}: Sound toggle (${L.soundOn})`);
        await page.getByTestId('theme-viewer-sound').click();
        ok((await state(page)).video.muted === false, `${tag}: sound on`);
        await page.getByTestId('theme-viewer-sound').click();

        // last slide: the 2 s video plays to its end, then the next story circle plays on (Instagram-style)
        await page.waitForFunction(() => document.querySelector('[data-testid="theme-post-video"]')?.ended === true, null, { timeout: 15000 }).catch(() => {});
        await page.clock.runFor(200);
        await page.waitForFunction(() => document.querySelector('[data-testid="theme-viewer"]')?.dataset.themeId === 's-workshops', null, { timeout: 10000 }).catch(() => {});
        s = await state(page);
        ok(s?.theme === 's-workshops' && s.index === 0 && s.id === 'p4', `${tag}: plays on into the next story circle (${s?.theme} ${s?.id})`);
        // back from the first slide of a story = the previous story, from its first slide
        await page.mouse.click(b.left + b.width * 0.12, b.top + b.height * 0.5);
        await page.waitForFunction(() => document.querySelector('[data-testid="theme-viewer"]')?.dataset.themeId === 's-ontbijt', null, { timeout: 10000 }).catch(() => {});
        s = await state(page);
        ok(s?.theme === 's-ontbijt' && s.index === 0, `${tag}: tap left on a first slide -> previous story (${s?.theme} ${s?.index})`);
        await page.getByTestId('theme-viewer-close').click();
        ok(await page.getByTestId('theme-viewer').count() === 0, `${tag}: closes with ×`);
        ok(await page.evaluate(() => document.activeElement?.dataset?.testid) === 'discover-theme-circle', `${tag}: focus back on the circle`);
        // story 1 was seen for >= half of every slide -> grey, sorted last
        let order = await rowOrder(page);
        ok(order.at(-1) === 's-ontbijt:viewed', `${tag}: fully viewed story is last (${order.join(' ')})`);
        const greyBg = await page.locator('[data-story-id="s-ontbijt"] [data-testid="discover-theme-ring"]').evaluate((e) => getComputedStyle(e).backgroundColor);
        ok(await toRgb(page, greyBg) === 'rgb(212, 212, 216)', `${tag}: viewed ring plain light grey (${greyBg})`);
        await page.locator('[data-story-id="s-ontbijt"] [data-testid="discover-theme-circle"]').click();
        await page.getByTestId('theme-viewer').waitFor();
        ok((await state(page)).index === 0, `${tag}: reopens on the first slide`);
        await page.getByTestId('theme-viewer-close').click();

        // skipped slides do not count; partial stays coloured and first
        await page.locator('[data-story-id="s-wellness"] [data-testid="discover-theme-circle"]').click();
        await page.getByTestId('theme-viewer').waitFor();
        await page.clock.runFor(500);
        await page.keyboard.press('ArrowRight'); // skipped after 0.5 s
        // the story clock only runs once the photo is visible: wait for slide 2's photo (real-time load) before moving the paused clock
        await page.waitForFunction(() => { const v = document.querySelector('[data-testid="theme-viewer"]'); const el = v?.querySelector('[data-testid="theme-post-photo"]'); return v?.dataset.postId === 'p6' && el?.complete && el.naturalWidth > 0; }, null, { timeout: 10000 }).catch(() => {});
        await page.clock.runFor(50);
        await page.clock.runFor(3500); // slide 2 watched past half
        await page.getByTestId('theme-viewer-close').click();
        order = await rowOrder(page);
        ok(order.includes('s-wellness:partial') && order.indexOf('s-wellness:partial') < order.indexOf('s-ontbijt:viewed'), `${tag}: skipped slide not counted, partial stays in front (${order.join(' ')})`);
        ok(await page.locator('[data-story-id="s-wellness"] [data-testid="discover-theme-ring"]').getAttribute('data-color') === HEX.services_care, `${tag}: partial keeps its colour`);
        ok(!errs.length, `${tag}: no page errors (${errs.join(' | ')})`);
      } catch (e) {
        ok(false, `${tag}: ${e.message.split('\n')[0]}`);
        await page.screenshot({ path: `${SHOTS}/error-${locale}-${width}-${theme}.png` }).catch(() => {});
      }
      await ctx.close();
    }
  }
}

// 36-hour reset and content version, from saved device state.
{
  const ids = STORIES.themes[1].posts.map((p) => p.id);
  const old = JSON.stringify({ 's-workshops': { v: 1, seen: ids, done: Date.now() - 37 * 3600 * 1000 }, 's-winkels': { v: 1, seen: ['p7'], done: Date.now() - 2 * 3600 * 1000 }, 's-lunch': { v: 0, seen: ['p10'], done: Date.now() - 3600 * 1000 } });
  const { ctx, page, errs } = await openApp(browser, { width: 390, locale: 'nl', views: old });
  await page.goto(`${APP}/discover`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('discover-themes-row').waitFor({ timeout: 120000 });
  const order = await rowOrder(page);
  ok(order.includes('s-workshops:unviewed'), `36 h after completion the story is new again (${order.join(' ')})`);
  ok(order.at(-1) === 's-winkels:viewed', 'completed 2 h ago: still viewed, last');
  ok(order.includes('s-lunch:unviewed'), 'older view_version: status dropped');
  ok(!errs.length, `reset: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}
// After the last slide of the last story the viewer closes by itself.
{
  const { ctx, page, errs } = await openApp(browser, { width: 390, locale: 'nl', stories: { ...STORIES, themes: [STORIES.themes[3]] } });
  await page.clock.install();
  await page.goto(`${APP}/discover`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('discover-themes-row').waitFor({ timeout: 120000 });
  await openStory(page, 0);
  await page.clock.runFor(6300);
  await page.getByTestId('theme-viewer').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
  ok(await page.getByTestId('theme-viewer').count() === 0, 'closes after the last slide of the last story');
  ok(!errs.length, `last story: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}
// Title tap opens the collection page; circle photo still opens the story (acceptance #10).
{
  const { ctx, page } = await openApp(browser, { width: 390, locale: 'nl', collection: () => ({ body: { collection: { slug: 'ontbijt-op-bed', name: { nl: 'Ontbijt op bed', en: 'Breakfast in bed' }, description: { nl: 'x', en: 'x' }, cover_url: null }, gifts: [], total: 0, page: 1, limit: 100 } }) });
  await page.goto(`${APP}/discover`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('discover-theme-title').first().click();
  await page.waitForURL('**/collections/ontbijt-op-bed', { timeout: 60000 }).catch(() => {});
  ok(page.url().endsWith('/collections/ontbijt-op-bed'), `Ontdek title opens the collection (${page.url()})`);
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
for (const f of fails) console.log('FAIL', f);
process.exit(fail ? 1 : 0);
