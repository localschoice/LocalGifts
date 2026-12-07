/**
 * #42 (Task 10, 24 Nov 2026): a business website without https:// is accepted and normalised; invalid input is refused; empty stays valid.
 * Run: node --test __tests__/websiteUrl.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWebsite } from '../lib/websiteUrl.js';

test('a domain without https:// becomes https://domain', () => {
  assert.deepEqual(normalizeWebsite('restaurant.nl'), { value: 'https://restaurant.nl' });
  assert.deepEqual(normalizeWebsite(' www.restaurant.nl/menu '), { value: 'https://www.restaurant.nl/menu' });
  assert.deepEqual(normalizeWebsite('https://Restaurant.NL/'), { value: 'https://restaurant.nl' });
  assert.deepEqual(normalizeWebsite('http://restaurant.nl'), { value: 'https://restaurant.nl' }); // V1.1: links are HTTPS only
});

test('empty is valid (no website)', () => {
  assert.deepEqual(normalizeWebsite(''), { value: null });
  assert.deepEqual(normalizeWebsite('   '), { value: null });
  assert.deepEqual(normalizeWebsite(null), { value: null });
});

test('invalid input is refused', () => {
  for (const bad of ['restaurant', 'rest aurant.nl', 'javascript:alert(1)', 'ftp://restaurant.nl', 'mailto:a@b.nl', '-restaurant.nl', 'https://user:pw@restaurant.nl', 'restaurant.123']) {
    assert.deepEqual(normalizeWebsite(bad), { error: 'invalid_website' }, bad);
  }
});
