/**
 * Developer Addendum 16 Nov 2026 (point 2): the business chooses which approved, non-empty menu formats are public.
 * Run: node --test --experimental-test-module-mocks __tests__/menu.visibility.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { selectPublicMenuFormats, MENU_STATUS } from '../lib/structuredMenu.js';

const published = { status: MENU_STATUS.PUBLISHED, content: { categories: [{ name: 'Lunch', items: [{ name: 'Soep', price_cents: 650 }] }] } };
const empty = { status: MENU_STATUS.PUBLISHED, content: { categories: [] } };

test('both (default): every approved, non-empty format', () => {
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 3, publishedRevision: published }), ['photos', 'list']);
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 3, publishedRevision: published, visibility: 'both' }), ['photos', 'list']);
});
test('photos only / list only hide the other format', () => {
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 3, publishedRevision: published, visibility: 'photos' }), ['photos']);
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 3, publishedRevision: published, visibility: 'list' }), ['list']);
});
test('visibility never shows an empty, unapproved or non-LIVE format', () => {
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 0, publishedRevision: published, visibility: 'photos' }), []);
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 2, publishedRevision: empty, visibility: 'list' }), []);
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 2, publishedRevision: { ...published, status: 'in_review' }, visibility: 'list' }), []);
  assert.deepEqual(selectPublicMenuFormats({ live: false, photoCount: 2, publishedRevision: published }), []);
});
