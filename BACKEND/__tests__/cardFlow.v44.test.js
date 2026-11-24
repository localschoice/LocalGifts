/**
 * Gift Flow V4.4 + V16 copy library (migration 228): card body validation (server) and the copy-library selection rules (app, shared
 * pure module). Run: node --test --experimental-test-module-mocks __tests__/cardFlow.v44.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mock } from 'node:test';

const here = path.dirname(fileURLToPath(import.meta.url));
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { from: () => ({}) } });
const svc = await import('../services/lg.cardCopy.service.js');
const lib = await import(pathToFileURL(path.resolve(here, '../../local-gifts/src/lib/reveal/cardCopy.js')).href);

test('server and app agree on the exact approved emoji (10 options, 5 skin tones for fist + folded hands)', () => {
  assert.equal(svc.CARD_EMOJI.length, 18);
  assert.deepEqual([...svc.CARD_EMOJI].sort(), [...lib.ALL_EMOJI].sort());
  assert.ok(svc.CARD_EMOJI.includes('\u{1F44A}\u{1F3FD}'), 'fist bump, medium tone');
  assert.ok(svc.CARD_EMOJI.includes('❤️‍\u{1FA79}'), 'mending heart');
});

test('card body: only approved emoji, the default heart is stored as no choice', () => {
  assert.equal(svc.sanitizeCardBody({ card_emoji: '\u{1F4A9}' }).error, 'card_emoji is not one of the approved emoji');
  assert.equal(svc.sanitizeCardBody({ card_emoji: '♡' }).fields.card_emoji, null);
  assert.equal(svc.sanitizeCardBody({ card_emoji: '\u{1F64F}\u{1F3FF}' }).fields.card_emoji, '\u{1F64F}\u{1F3FF}');
});

test('card body: omitted keys stay untouched; card_enabled must be boolean', () => {
  assert.deepEqual(svc.sanitizeCardBody({}).fields, {});
  assert.equal(svc.sanitizeCardBody({ card_enabled: 'no' }).error, 'card_enabled must be true or false');
  assert.equal(svc.sanitizeCardBody({ card_enabled: false }).fields.card_enabled, false);
});

test('card body: front needs two headline lines, texts trimmed and capped, no slash joins, unknown set id refused', () => {
  const ok = svc.sanitizeCardBody({ card_copy: { set_id: 'LG-F07', locale: 'en', front: { kicker: ' K ', headline: ['Line one /', 'Line two'], accent: 'A', closing: 'C'.repeat(200) }, back_suggestion: 'B', front_edited: true } });
  assert.equal(ok.fields.card_copy.front.headline[0], 'Line one');
  assert.equal(ok.fields.card_copy.front.closing.length, 140); // #24 (24 Nov 2026): the closing is the front's supporting text now
  assert.equal(ok.fields.card_copy.locale, 'en');
  assert.equal(ok.fields.card_copy.front_edited, true);
  assert.ok(svc.sanitizeCardBody({ card_copy: { front: { headline: ['only one'] } } }).error);
  assert.ok(svc.sanitizeCardBody({ card_copy: { set_id: 'DROP TABLE' } }).error);
  assert.equal(svc.sanitizeCardBody({ card_copy: null }).fields.card_copy, null);
});

test('card body: the name on the card is separate, trimmed and at most 40 characters', () => {
  assert.equal(svc.sanitizeCardBody({ card_display_name: '  Mama  ' }).fields.card_display_name, 'Mama');
  assert.equal(svc.sanitizeCardBody({ card_display_name: 'x'.repeat(60) }).fields.card_display_name.length, 40);
});

test('library: 35 sets, 61 occasion keys; every set reachable from at least one occasion', () => {
  assert.equal(Object.keys(lib.CARD_COPY_SETS).length, 35);
  assert.equal(Object.keys(lib.OCCASION_CARD_CANDIDATES).length, 61);
  const reached = new Set(Object.values(lib.OCCASION_CARD_CANDIDATES).flat().map((c) => c.set));
  assert.equal(reached.size, 35);
  for (const s of Object.values(lib.CARD_COPY_SETS)) {
    for (const loc of ['nl', 'en']) {
      assert.equal(s.front[loc].headline.length, 2, `${s.id} ${loc} two headline lines`);
      assert.ok(!s.front[loc].headline.some((l) => l.includes('/')), `${s.id} ${loc} no slash`);
      assert.ok(s.back[loc]?.length > 10, `${s.id} ${loc} back`);
    }
  }
});

test('selection: tone-only candidates auto, context candidates only by explicit choice, giver-joins off, self = S01', () => {
  assert.equal(lib.defaultSetFor('occasion.verjaardag'), 'LG-F07');
  assert.deepEqual(lib.candidatesFor('occasion.verjaardag').map((c) => c.set), ['LG-F07', 'LG-F06']);
  assert.equal(lib.defaultSetFor('occasion.bedankt'), null, 'personal help vs business: never guessed');
  assert.deepEqual(lib.candidatesFor('occasion.bedankt').map((c) => c.set), ['LG-F09', 'LG-F26']);
  assert.equal(lib.defaultSetFor('occasion.pasen'), null, 'fallback-only keeps the live occasion copy');
  assert.ok(!lib.candidatesFor('occasion.date_night').some((c) => c.group === 'giver_joins'), 'J sets need an explicit choice + shared-use Gift');
  assert.ok(lib.candidatesFor('occasion.date_night', { giverJoins: true, sharedUseOk: true }).some((c) => c.set === 'LG-J06'));
  assert.deepEqual(lib.candidatesFor('occasion.geslaagd', { route: 'self' }).map((c) => c.set), ['LG-S01'], 'S03 needs a real milestone');
  assert.ok(!lib.candidatesFor('occasion.verjaardag').some((c) => c.group === 'self'), 'no self text for a gift to someone else');
});

test('snapshot: empty message keeps the suggestion separate; edited front kept; fallback occasion stores no front', () => {
  const row = { key: 'occasion.verjaardag', copy: { nl: { preview_label: 'X', preview_text: 'Y' } } };
  const s1 = lib.cardSnapshot({ forWhom: 'someone', personalMessage: '' }, row, 'nl');
  assert.equal(s1.set_id, 'LG-F07');
  assert.deepEqual(s1.front.headline, ['Jij maakt', 'gewone dagen leuker']);
  assert.ok(s1.back_suggestion.length > 10);
  const edited = { kicker: 'K', headline: ['Eigen', 'tekst'], accent: '', closing: '' };
  const s2 = lib.cardSnapshot({ forWhom: 'someone', cardFront: edited, frontEdited: true }, row, 'nl');
  assert.deepEqual(s2.front.headline, ['Eigen', 'tekst']);
  assert.equal(s2.front_edited, true);
  const s3 = lib.cardSnapshot({ forWhom: 'someone' }, { key: 'occasion.pasen', copy: { nl: { preview_label: 'P', preview_text: 'Q' } } }, 'nl');
  assert.equal(s3.set_id, null);
  assert.equal(s3.front, null);
  const self = lib.cardSnapshot({ forWhom: 'myself' }, null, 'en');
  assert.equal(self.set_id, 'LG-S01');
  assert.equal(self.locale, 'en');
});

test('back variants (plural home, one parent, wedding anniversary) are offered as alternatives', () => {
  assert.equal(lib.backOptionsOf('LG-F19', 'nl').length, 2);
  assert.match(lib.backOf('LG-F20', 'en', 'oneParent'), /little one/);
  assert.match(lib.backOf('LG-F21', 'nl', 'weddingAnniversary'), /huwelijksjubileum/);
});
