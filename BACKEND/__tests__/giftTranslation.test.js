/** A5: Gift text completeness + Admin confirmation rule (pure parts). */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mock } from 'node:test';

const here = path.dirname(fileURLToPath(import.meta.url));
let row = null; const updates = [];
const chain = () => {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: row, error: null }), update: (u) => { updates.push(u); return { eq: async () => ({ error: null }) }; } };
  return q;
};
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { from: () => chain() } });
const tr = await import('../services/giftTranslation.service.js');

test('missingTranslations: title always; other pairs only when one side has text', () => {
  assert.deepEqual(tr.missingTranslations({ title_nl: 'Diner', title_en: '' }), ['title_en']);
  assert.deepEqual(tr.missingTranslations({ title_nl: 'Diner', title_en: 'Dinner', description_nl: 'Lekker', description_en: null }), ['description_en']);
  assert.deepEqual(tr.missingTranslations({ title_nl: 'Diner', title_en: 'Dinner' }), []);
  assert.deepEqual(tr.missingTranslations({ title_nl: '  ', title_en: 'Dinner' }), ['title_nl']);
});

test('approval needs complete text and an explicit Admin confirmation; confirmation stamps it', async () => {
  row = { id: 'g1', title_nl: 'Diner', title_en: '', translation_checked_at: null };
  assert.equal((await tr.confirmGiftTranslations('g1', { confirmed: true })).error, 'translations_incomplete');
  row = { id: 'g1', title_nl: 'Diner', title_en: 'Dinner', translation_checked_at: null };
  assert.equal((await tr.confirmGiftTranslations('g1', { confirmed: false })).error, 'translations_not_confirmed');
  updates.length = 0;
  assert.equal((await tr.confirmGiftTranslations('g1', { confirmed: true, adminId: 'a1' })).ok, true);
  assert.ok(updates[0].translation_checked_at && updates[0].translation_checked_by === 'a1');
  row = { ...row, translation_checked_at: '2026-11-18T10:00:00Z' };
  assert.equal((await tr.confirmGiftTranslations('g1', { confirmed: false })).ok, true, 'already checked: no new confirmation needed');
});

test('a change touching Gift text needs a new confirmation; other changes do not', async () => {
  row = { id: 'g1', title_nl: 'Diner', title_en: 'Dinner', translation_checked_at: '2026-11-18T10:00:00Z' };
  assert.equal((await tr.confirmGiftTranslations('g1', { confirmed: false, proposed: { title_nl: 'Diner voor twee' } })).error, 'translations_not_confirmed');
  assert.equal((await tr.confirmGiftTranslations('g1', { confirmed: false, proposed: { price_cents: 5000 } })).ok, true);
  assert.equal((await tr.confirmGiftTranslations('g1', { confirmed: true, proposed: { title_nl: 'Diner voor twee', title_en: '' } })).error, 'translations_incomplete');
});
