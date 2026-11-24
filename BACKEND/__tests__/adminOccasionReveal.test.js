/**
 * Gift Reveal V10: Admin edits each occasion's Reveal page-1 copy (services/adminOccasionReveal.service.js).
 * Run: node --test --experimental-test-module-mocks __tests__/adminOccasionReveal.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from './helpers/voucherHarness.js';

const { validateRevealInput, revealKeyFor, isMissingTable, listOccasionReveal, saveOccasionReveal } = await import('../services/adminOccasionReveal.service.js');

const side = (p) => ({ overline: `${p} OVER`, headline_black: `${p} black`, headline_accent: `${p} accent`, preview_label: `${p} LABEL`, preview_text: `${p} text`, icon_alt: `${p} alt` });
const valid = (extra = {}) => ({ category_key: 'occasion_category.general', icon_asset: '00_general.svg', icon_accent: '#E92720', icon_background: '#fff3f2', copy: { nl: side('nl'), en: side('en') }, shortcut_rank: 3, ...extra });
const ADMIN = '00000000-0000-0000-0000-0000000000ad';

beforeEach(() => {
  db.reset();
  db.seed('give_taxonomy_items', [
    { id: 'item-general', system_key: 'other_occasion', group: 'occasion', label_nl: 'Universeel', label_en: 'Any occasion', active: true, display_order: 0 },
    { id: 'item-new', system_key: 'Graduation Party!', group: 'occasion', label_nl: 'Feest', label_en: 'Party', active: true, display_order: 2 },
    { id: 'item-cat', system_key: 'food', group: 'category', label_nl: 'Eten', label_en: 'Food', active: true, display_order: 0 },
  ]);
  db.seed('give_occasion_categories', [{ key: 'occasion_category.general', label_nl: 'Algemeen', label_en: 'General', display_order: 0, active: true }]);
  db.seed('give_occasion_reveal', [{ item_id: 'item-general', reveal_key: 'occasion.general', category_key: 'occasion_category.general', icon_asset: '00_general.svg', icon_accent: null, icon_background: null, copy: { nl: side('nl'), en: side('en') }, shortcut_rank: null, content_version: 1, updated_at: '2026-11-10T10:00:00.000Z' }]);
});

// ─── pure validator ───────────────────────────────────────────────────────────

test('validator: a complete body passes and is trimmed; empty optionals become null', () => {
  const body = valid({ icon_asset: '', icon_accent: null, shortcut_rank: '' });
  body.copy.nl.overline = '  IETS  ';
  body.copy.en.icon_alt = '   ';
  const r = validateRevealInput(body);
  assert.equal(r.ok, true);
  assert.equal(r.value.copy.nl.overline, 'IETS');
  assert.equal(r.value.icon_asset, null);
  assert.equal(r.value.icon_accent, null);
  assert.equal(r.value.shortcut_rank, null);
  assert.equal('icon_alt' in r.value.copy.en, false, 'a blank alt text is dropped, not stored');
});

test('validator: all five text fields are required in both NL and EN, max 80 chars', () => {
  const body = valid();
  body.copy.nl.headline_accent = '   ';
  delete body.copy.en.preview_text;
  body.copy.en.overline = 'x'.repeat(81);
  const r = validateRevealInput(body);
  assert.equal(r.ok, false);
  assert.equal(r.errors['copy.nl.headline_accent'], 'required');
  assert.equal(r.errors['copy.en.preview_text'], 'required');
  assert.equal(r.errors['copy.en.overline'], 'too_long');
  assert.equal(validateRevealInput(valid({ copy: { nl: side('nl') } })).errors['copy.en'], 'required');
  assert.equal(validateRevealInput(valid({ copy: null })).errors.copy, 'required');
});

test('validator: icon alt optional up to 120; colours #RRGGBB; rank 1..12; icon filename .svg; category required', () => {
  const longAlt = valid(); longAlt.copy.nl.icon_alt = 'a'.repeat(121);
  assert.equal(validateRevealInput(longAlt).errors['copy.nl.icon_alt'], 'too_long');
  const okAlt = valid(); okAlt.copy.nl.icon_alt = 'a'.repeat(120);
  assert.equal(validateRevealInput(okAlt).ok, true);
  assert.equal(validateRevealInput(valid({ icon_accent: 'red' })).errors.icon_accent, 'invalid');
  assert.equal(validateRevealInput(valid({ icon_background: '#FFF' })).errors.icon_background, 'invalid');
  for (const bad of [0, 13, 2.5, 'x']) assert.equal(validateRevealInput(valid({ shortcut_rank: bad })).errors.shortcut_rank, 'invalid', String(bad));
  assert.equal(validateRevealInput(valid({ shortcut_rank: 12 })).value.shortcut_rank, 12);
  for (const bad of ['../x.svg', 'x.png', 'a b.svg', 'x.svg/y']) assert.equal(validateRevealInput(valid({ icon_asset: bad })).errors.icon_asset, 'invalid', bad);
  assert.equal(validateRevealInput(valid({ category_key: ' ' })).errors.category_key, 'required');
  assert.equal(validateRevealInput(undefined).ok, false);
});

test('reveal key: V10 keys are kept, anything else becomes occasion.<slug>', () => {
  assert.equal(revealKeyFor('occasion.kerstmis'), 'occasion.kerstmis');
  assert.equal(revealKeyFor('birthday'), 'occasion.birthday');
  assert.equal(revealKeyFor('Graduation Party!'), 'occasion.graduation_party');
  assert.equal(revealKeyFor(''), 'occasion.item');
});

test('missing-table detection', () => {
  assert.equal(isMissingTable({ code: '42P01' }), true);
  assert.equal(isMissingTable({ code: 'PGRST205', message: "Could not find the table 'public.give_occasion_reveal'" }), true);
  assert.equal(isMissingTable({ code: '23505' }), false);
  assert.equal(isMissingTable(null), false);
});

// ─── service ──────────────────────────────────────────────────────────────────

test('list: every occasion item (not other groups), its reveal or null, categories, icons in use', async () => {
  const out = await listOccasionReveal();
  assert.deepEqual(out.items.map((i) => i.item_id), ['item-general', 'item-new']);
  assert.equal(out.items[0].reveal.reveal_key, 'occasion.general');
  assert.equal(out.items[1].reveal, null);
  assert.equal(out.categories.length, 1);
  assert.deepEqual(out.icons, ['00_general.svg']);
  assert.equal(out.migration_pending, undefined);
});

test('list: tolerates migration 219 not being applied', async () => {
  db.failNext = { give_occasion_reveal: { select: { code: '42P01', message: 'relation "give_occasion_reveal" does not exist' } } };
  const out = await listOccasionReveal();
  assert.equal(out.migration_pending, true);
  assert.deepEqual(out.categories, []);
  assert.ok(out.items.every((i) => i.reveal === null));
});

test('save: first save creates the row with a generated, immutable reveal key and audits it', async () => {
  const r = await saveOccasionReveal('item-new', valid(), ADMIN);
  assert.equal(r.current.reveal_key, 'occasion.graduation_party');
  const row = db.rows('give_occasion_reveal').find((x) => x.item_id === 'item-new');
  assert.equal(row.updated_by, ADMIN);
  assert.equal(row.shortcut_rank, 3);
  const audit = db.rows('give_admin_audit_events').at(-1);
  assert.equal(audit.action, 'occasion_reveal_created');
  assert.equal(audit.entity_type, 'give_occasion_reveal');
  assert.equal(audit.entity_id, 'item-new');
});

test('save: update needs a matching expected_updated_at (409 otherwise) and never changes the reveal key', async () => {
  assert.equal((await saveOccasionReveal('item-general', valid(), ADMIN)).conflict, true, 'missing expected_updated_at');
  assert.equal((await saveOccasionReveal('item-general', valid({ expected_updated_at: '2026-11-09T00:00:00Z' }), ADMIN)).conflict, true);
  const r = await saveOccasionReveal('item-general', valid({ expected_updated_at: '2026-11-10T10:00:00.000Z', reveal_key: 'occasion.hacked' }), ADMIN);
  assert.equal(r.current.reveal_key, 'occasion.general');
  assert.equal(r.current.copy.en.overline, 'en OVER');
  assert.equal(db.rows('give_admin_audit_events').at(-1).action, 'occasion_reveal_updated');
});

test('save: unknown item, non-occasion item, unknown category, invalid body, missing tables', async () => {
  assert.equal((await saveOccasionReveal('nope', valid(), ADMIN)).notFound, true);
  assert.equal((await saveOccasionReveal('item-cat', valid(), ADMIN)).notFound, true);
  assert.deepEqual((await saveOccasionReveal('item-new', valid({ category_key: 'occasion_category.nope' }), ADMIN)).invalid, { category_key: 'unknown' });
  assert.ok((await saveOccasionReveal('item-new', valid({ icon_accent: 'x' }), ADMIN)).invalid.icon_accent);
  db.failNext = { give_occasion_reveal: { select: { code: 'PGRST205', message: 'Could not find the table' } } };
  assert.equal((await saveOccasionReveal('item-new', valid(), ADMIN)).migrationPending, true);
  assert.equal(db.rows('give_occasion_reveal').length, 1, 'nothing written');
});
