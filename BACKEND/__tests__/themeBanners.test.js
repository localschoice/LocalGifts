import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import { THEME_KEYS, THEME_FOR_HOLIDAY, THEME_FOR_ROW_KEY, themeForCarousel } from '../lib/themeBanners.js';

test('29 themes, each mapping points at a known theme', () => {
  assert.equal(THEME_KEYS.length, 29);
  for (const t of [...Object.values(THEME_FOR_HOLIDAY), ...Object.values(THEME_FOR_ROW_KEY)]) assert.ok(THEME_KEYS.includes(t), t);
});

test('every theme has its three images in the customer app', () => {
  const root = new URL('../../local-gifts/public/themes/', import.meta.url);
  if (!existsSync(root)) return; // backend-only checkout
  for (const t of THEME_KEYS) {
    assert.deepEqual(readdirSync(new URL(`${t}/`, root)).sort(), ['01-carrousel-banner.webp', '02-geven-banner.webp', '03-resultaten-banner.webp'], t);
  }
});

test('a holiday row maps through its holiday, a fixed row through its key', () => {
  assert.equal(themeForCarousel({ kind: 'seasonal', key: 'moederdag', holiday_key: 'mothers_day' }), 'mothers-day');
  assert.equal(themeForCarousel({ kind: 'seasonal', key: 'anything', holiday_key: 'eid_al_adha' }), 'eid-al-adha');
  assert.equal(themeForCarousel({ kind: 'seasonal', key: 'kerst', holiday_key: null }), 'christmas');
  assert.equal(themeForCarousel({ kind: 'seasonal', key: 'halloween', holiday_key: null }), 'halloween');
});

test('evergreen and unknown rows have no theme', () => {
  assert.equal(themeForCarousel({ kind: 'evergreen', key: 'blij' }), null);
  assert.equal(themeForCarousel({ kind: 'seasonal', key: 'black-friday', holiday_key: 'black_friday' }), null);
  assert.equal(themeForCarousel(null), null);
});
