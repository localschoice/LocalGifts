/**
 * Gift Reveal V10 (client pack 10 Nov 2026):
 *   - stage 3 motion contract: exactly 21 turns (7,560°), monotonically accelerating, ends face-on (local-gifts/src/lib/reveal/spinMotion.js)
 *   - page 1 occasion resolution (services/lg.revealOccasion.service.js): frozen snapshot first, then the V10 key, the saved label,
 *     legacy aliases, universal fallback; never null, and tolerant of migration 219 not being applied
 *   - migration 219 seeds 61 occasions, each with NL/EN copy and an icon that exists in local-gifts/public/reveal/occasions
 */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '../../local-gifts');

// ─── fake supabase: per-table results; every builder method chains, awaiting resolves the table's result ───
const tables = {};
let updates = [];
function builder(table) {
  const b = {
    _update: null,
    select() { return b; }, eq() { return b; }, in() { return b; }, is() { return b; }, order() { return b; },
    update(row) { b._update = row; updates.push({ table, row }); return b; },
    maybeSingle() { return Promise.resolve(tables[table]?.single ?? { data: null, error: null }); },
    then(res, rej) { return Promise.resolve(b._update ? { error: null } : (tables[table] ?? { data: [], error: null })).then(res, rej); },
  };
  return b;
}
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { from: (t) => builder(t) } });

const svc = await import('../services/lg.revealOccasion.service.js');
const motion = await import(path.join(appRoot, 'src/lib/reveal/spinMotion.js'));

const copy = (tag) => ({ nl: { overline: `NL ${tag}`, headline_black: 'a', headline_accent: 'b', preview_label: 'c', preview_text: 'd' }, en: { overline: `EN ${tag}`, headline_black: 'a', headline_accent: 'b', preview_label: 'c', preview_text: 'd' } });
function seed() {
  tables.give_occasion_reveal = { data: [
    { item_id: 'g', reveal_key: 'occasion.general', category_key: 'occasion_category.general', icon_asset: '00_general.svg', copy: copy('general'), content_version: 1 },
    { item_id: 'b', reveal_key: 'occasion.verjaardag', category_key: 'occasion_category.birthdays', icon_asset: '13_verjaardag.svg', copy: copy('bday'), content_version: 3, shortcut_rank: 1 },
    { item_id: 'r', reveal_key: 'occasion.relatiejubileum', category_key: 'occasion_category.birthdays', icon_asset: '17_relatiejubileum.svg', copy: copy('anniv'), content_version: 1 },
    { item_id: 'k', reveal_key: 'occasion.kerstmis', category_key: 'occasion_category.holidays', icon_asset: '01_kerstmis.svg', copy: copy('xmas'), content_version: 1, shortcut_rank: 2 },
  ], error: null };
  tables.give_occasion_categories = { data: [
    { key: 'occasion_category.general', label_nl: 'Algemeen', label_en: 'General', display_order: 0, active: true },
    { key: 'occasion_category.birthdays', label_nl: 'Verjaardag & jubileum', label_en: 'Birthdays & anniversaries', display_order: 2, active: true },
    { key: 'occasion_category.holidays', label_nl: 'Feestdagen', label_en: 'Holidays', display_order: 1, active: true },
  ], error: null };
  tables.give_taxonomy_items = { data: [
    { id: 'g', system_key: 'other_occasion', label_nl: 'Universeel', label_en: 'Any occasion', display_order: 0, active: true },
    { id: 'b', system_key: 'birthday', label_nl: 'Verjaardag', label_en: 'Birthday', display_order: 13, active: true },
    { id: 'r', system_key: 'occasion.relatiejubileum', label_nl: 'Relatiejubileum', label_en: 'Relationship Anniversary', display_order: 17, active: true },
    { id: 'k', system_key: 'occasion.kerstmis', label_nl: 'Kerstmis', label_en: 'Christmas', display_order: 1, active: true },
  ], error: null };
}

test('stage 3: exactly 21 full turns, 7,560 degrees, ending face-on', () => {
  assert.equal(motion.SPIN_TURNS, 21);
  assert.equal(motion.SPIN_TOTAL_DEG, 7560);
  assert.equal(motion.spinAngle(1), 7560);
  assert.equal(motion.spinAngle(0), 0);
  assert.equal(motion.completedTurns(motion.spinAngle(1)), 21);
  assert.equal(motion.spinAngle(1) % 360, 0, 'ends face-on');
  assert.equal(motion.spinAngle(2), 7560, 'clamped');
});

test('stage 3: angle rises monotonically and the speed keeps increasing', () => {
  let prevAngle = -1;
  let prevSpeed = -1;
  for (let i = 1; i <= 200; i += 1) {
    const p = i / 200;
    const a = motion.spinAngle(p);
    const v = motion.spinSpeedDegPerSec(p);
    assert.ok(a > prevAngle, `angle increases at p=${p}`);
    assert.ok(v > prevSpeed, `speed increases at p=${p}`);
    prevAngle = a; prevSpeed = v;
  }
  // every one of the 21 turns completes (no turn skipped in the counting)
  const turnsSeen = new Set();
  for (let i = 0; i <= 5000; i += 1) turnsSeen.add(motion.completedTurns(motion.spinAngle(i / 5000)));
  assert.deepEqual([...turnsSeen].sort((x, y) => x - y), Array.from({ length: 22 }, (_, i) => i));
});

test('stage 3: ribbon releases near the end; whole stage stays short', () => {
  assert.ok(motion.TIMING.ribbonReleaseAt >= 0.8 && motion.TIMING.ribbonReleaseAt < 1);
  assert.ok(motion.TIMING.exitMs >= 200 && motion.TIMING.exitMs <= 350);
  assert.ok(motion.TIMING.voucherDelayMs >= 400 && motion.TIMING.voucherDelayMs <= 600);
  assert.ok(motion.stageDurationMs() < 8000);
});

test('stage 3 (V16): false stop after turn 20, final beat completes turn 21 face-on, still 21 turns', () => {
  assert.equal(motion.FALSE_STOP_TURNS, 20);
  assert.ok(Math.abs(motion.spinAngle(motion.falseStopProgress()) - 7200) < 1e-6, 'stop lands exactly on 20 turns');
  assert.equal(motion.finalBeatAngle(0), 7200);
  assert.equal(motion.finalBeatAngle(1), 7560);
  let prev = -1;
  for (let i = 0; i <= 100; i += 1) { const a = motion.finalBeatAngle(i / 100); assert.ok(a >= prev); prev = a; }
  assert.equal(motion.completedTurns(motion.finalBeatAngle(1)), 21, 'no extra spins');
  assert.ok(motion.TIMING.falseStopMs >= 700 && motion.TIMING.falseStopMs <= 4000, 'a deliberate, visible pause');
});

test('page 1: frozen snapshot wins over everything', async () => {
  seed();
  const frozen = { key: 'occasion.kerstmis', copy: copy('frozen') };
  assert.equal(await svc.revealOccasionForGift({ occasion: 'Birthday', occasion_snapshot: frozen }), frozen);
});

test('page 1: resolves by V10 key, then saved label (EN or NL), then legacy alias, then universal', async () => {
  seed();
  assert.equal((await svc.revealOccasionForGift({ occasion_key: 'occasion.kerstmis', occasion: 'Birthday' })).key, 'occasion.kerstmis');
  assert.equal((await svc.revealOccasionForGift({ occasion: 'Birthday' })).key, 'occasion.verjaardag');
  assert.equal((await svc.revealOccasionForGift({ occasion: 'verjaardag' })).key, 'occasion.verjaardag');
  assert.equal((await svc.revealOccasionForGift({ occasion: 'Anniversary' })).key, 'occasion.relatiejubileum');
  assert.equal((await svc.revealOccasionForGift({ occasion: 'Congratulations' })).key, 'occasion.general');
  assert.equal((await svc.revealOccasionForGift({ occasion: 'Something unknown' })).key, 'occasion.general');
  assert.equal((await svc.revealOccasionForGift({ occasion: null })).key, 'occasion.general');
  const s = await svc.revealOccasionForGift({ occasion: 'Birthday' });
  assert.deepEqual(s.name, { nl: 'Verjaardag', en: 'Birthday' });
  assert.equal(s.content_version, 3);
  assert.equal(s.icon_asset, '13_verjaardag.svg');
  assert.deepEqual(s.category, { nl: 'Verjaardag & jubileum', en: 'Birthdays & anniversaries' });
});

test('page 1: migration 219 missing -> universal fallback copy, never null', async () => {
  tables.give_occasion_reveal = { data: null, error: { message: 'relation "give_occasion_reveal" does not exist' } };
  const s = await svc.revealOccasionForGift({ occasion: 'Birthday' });
  assert.equal(s.key, 'occasion.general');
  assert.ok(s.copy.nl.overline && s.copy.en.overline);
  assert.equal(await svc.defaultOccasionLabel(), 'Any occasion');
});

test('page 1 copy never carries Gift data', async () => {
  seed();
  const s = await svc.revealOccasionForGift({ occasion: 'Birthday' });
  const keys = JSON.stringify(Object.keys(s));
  for (const forbidden of ['business', 'value', 'message', 'gift', 'location', 'code', 'qr']) assert.ok(!keys.includes(forbidden), forbidden);
});

test('snapshot is attached only once, and its failure never throws', async () => {
  seed();
  updates = [];
  await svc.attachOccasionSnapshot('inst-1', 'Christmas');
  assert.equal(updates.length, 1);
  assert.equal(updates[0].table, 'gift_instances');
  assert.equal(updates[0].row.occasion_key, 'occasion.kerstmis');
  tables.give_occasion_reveal = { data: null, error: { message: 'missing' } };
  updates = [];
  await assert.doesNotReject(svc.attachOccasionSnapshot('inst-2', 'Christmas'));
});

test('checkout picker lists active occasions in order with shortcuts and the universal default', async () => {
  seed();
  const p = await svc.listOccasionPicker();
  assert.equal(p.default_key, 'occasion.general');
  assert.deepEqual(p.occasions.map((o) => o.key), ['occasion.general', 'occasion.kerstmis', 'occasion.verjaardag', 'occasion.relatiejubileum']);
  assert.equal(p.occasions.find((o) => o.is_default).value, 'Any occasion');
  assert.equal(p.occasions.find((o) => o.key === 'occasion.verjaardag').shortcut_rank, 1);
  assert.deepEqual(p.categories.map((c) => c.key), ['occasion_category.general', 'occasion_category.holidays', 'occasion_category.birthdays']);
});

test('migration 219: 61 occasions with NL/EN copy, one universal default, icons present in the app', () => {
  const sql = readFileSync(path.resolve(here, '../db/migrations/219_gift_reveal_occasions.sql'), 'utf8');
  const keys = [...sql.matchAll(/\('[a-z_.]+', '(occasion\.[a-z0-9_]+)', 'occasion_category\.[a-z]+', '([A-Za-z0-9_]+\.svg)'/g)];
  assert.equal(keys.length, 61);
  assert.equal(new Set(keys.map((k) => k[1])).size, 61);
  assert.ok(keys.some((k) => k[1] === 'occasion.general'));
  for (const [, , icon] of keys) assert.ok(existsSync(path.join(appRoot, 'public/reveal/occasions', icon)), icon);
  for (const field of ['overline', 'headline_black', 'headline_accent', 'preview_label', 'preview_text']) {
    assert.equal((sql.match(new RegExp(`"${field}": "[^"]+"`, 'g')) ?? []).length, 122, field);
  }
});
