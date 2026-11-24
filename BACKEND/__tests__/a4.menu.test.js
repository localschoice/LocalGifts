/**
 * __tests__/a4.menu.test.js — A4 Structured Menu rules, public selection rule, LIVE rule and image checks. Pure, no database.
 * Run: node --test __tests__/a4.menu.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MENU_STATUS, MENU_TRANSITIONS, canTransition, normalizeMenuContent, hashMenuContent, menuCounts, selectPublicMenuFormats } from '../lib/structuredMenu.js';
import { isLocationLive } from '../lib/businessLive.js';
import { inspectImage, validateImageFile } from '../lib/imageValidation.js';

const LOC = '11111111-1111-1111-1111-111111111111';
const item = (over = {}) => ({ id: 'i1', name: 'Tosti', price_cents: 750, ...over });
const menu = (items = [item()]) => ({ categories: [{ id: 'c1', name: 'Lunch', items }] });
const codes = (r) => r.errors.map((e) => e.code);

test('state machine: every allowed and refused move', () => {
  const all = Object.values(MENU_STATUS);
  const allowed = new Set(['DRAFT>IN_REVIEW', 'IN_REVIEW>CHANGES_REQUIRED', 'IN_REVIEW>APPROVED', 'APPROVED>PUBLISHED']);
  for (const from of all) for (const to of all) {
    assert.equal(canTransition(from, to), allowed.has(`${from}>${to}`), `${from} -> ${to}`);
  }
  assert.deepEqual(MENU_TRANSITIONS.PUBLISHED, []);
  assert.deepEqual(MENU_TRANSITIONS.CHANGES_REQUIRED, []);
});

test('A4-06 a draft may be incomplete, but never invalid', () => {
  assert.deepEqual(normalizeMenuContent(menu([]), LOC).errors, []);
  assert.deepEqual(normalizeMenuContent(menu([item({ price_cents: null })]), LOC).errors, []);
  assert.deepEqual(codes(normalizeMenuContent(menu([item({ name: ' ' })]), LOC)), ['name_required']);
  assert.deepEqual(codes(normalizeMenuContent(menu([item({ price_cents: -1 })]), LOC)), ['price_invalid']);
  assert.deepEqual(codes(normalizeMenuContent(menu([item({ price_cents: 7.5 })]), LOC)), ['price_invalid']);
  assert.deepEqual(codes(normalizeMenuContent(menu([item({ price_cents: '750' })]), LOC)), ['price_invalid']);
  assert.deepEqual(codes(normalizeMenuContent({ categories: [{ name: '', items: [] }] }, LOC)), ['name_required']);
  assert.deepEqual(codes(normalizeMenuContent({}, LOC)), ['invalid_content']);
  assert.equal(normalizeMenuContent(menu([item({ price_cents: 0 })]), LOC).errors.length, 0, 'free item is valid');
});

test('A4-07 submission needs a complete menu', () => {
  const forSubmit = { forSubmit: true };
  assert.deepEqual(normalizeMenuContent(menu(), LOC, forSubmit).errors, []);
  assert.deepEqual(codes(normalizeMenuContent({ categories: [] }, LOC, forSubmit)), ['menu_empty']);
  assert.deepEqual(codes(normalizeMenuContent(menu([]), LOC, forSubmit)), ['category_empty']);
  assert.deepEqual(codes(normalizeMenuContent(menu([item({ price_cents: null })]), LOC, forSubmit)), ['price_required']);
});

test('merchant text is stored as typed; images only from this location', () => {
  const clean = normalizeMenuContent(menu([item({
    name: '  Tosti kaas ', description: 'Met mosterd', name_en: 'Cheese toastie',
    image_url: `https://x/storage/v1/object/public/location-menus/${LOC}/a.jpg`,
  }), item({ id: 'i2', image_url: 'https://evil.example/a.jpg' }), item({ id: 'i3', image_url: 'https://x/location-menus/22222222-2222-2222-2222-222222222222/b.jpg' })]), LOC).content;
  const [a, b, c] = clean.categories[0].items;
  assert.equal(a.name, 'Tosti kaas');
  assert.equal(a.description, 'Met mosterd');
  assert.equal(a.name_en, 'Cheese toastie');
  assert.ok(a.image_url);
  assert.equal(b.image_url, undefined);
  assert.equal(c.image_url, undefined);
  assert.equal(b.description, undefined, 'no description invented');
  assert.equal(normalizeMenuContent(menu([{ name: 'x', price_cents: 1 }]), LOC).content.categories[0].items[0].id.length, 36, 'item gets a stable id');
});

test('content hash is order-of-keys independent and content sensitive', () => {
  assert.equal(hashMenuContent({ a: 1, b: [{ x: 1, y: 2 }] }), hashMenuContent({ b: [{ y: 2, x: 1 }], a: 1 }));
  assert.notEqual(hashMenuContent(menu()), hashMenuContent(menu([item({ price_cents: 751 })])));
  assert.deepEqual(menuCounts(menu([item(), item({ id: 'x' })])), { categories: 1, items: 2 });
});

test('public selection rule, all six cases', () => {
  const published = { status: 'PUBLISHED', content: menu() };
  assert.deepEqual(selectPublicMenuFormats({ live: false, photoCount: 3, publishedRevision: published }), [], 'not LIVE: neither');
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 3, publishedRevision: null }), ['photos'], 'photos only');
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 3, publishedRevision: published }), ['photos', 'list'], 'both');
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 0, publishedRevision: published }), ['list'], 'list only');
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 0, publishedRevision: null }), [], 'neither');
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 0, publishedRevision: { status: 'APPROVED', content: menu() } }), [], 'approved is not published');
  assert.deepEqual(selectPublicMenuFormats({ live: true, photoCount: 0, publishedRevision: { status: 'PUBLISHED', content: menu([]) } }), [], 'a blank menu never pretends to be available');
});

test('LIVE rule', () => {
  const partner = (over = {}) => ({ onboarding_status: 'live', active: true, ...over });
  const loc = (over = {}) => ({ active: true, partner_id: 'p', availability_state: 'live', partner: partner(), ...over });
  assert.equal(isLocationLive(loc()), true);
  assert.equal(isLocationLive(loc({ active: false })), false);
  assert.equal(isLocationLive(loc({ partner: partner({ active: false }) })), false, 'suspended');
  assert.equal(isLocationLive(loc({ availability_state: 'not_redeemable' })), false, 'revoked');
  assert.equal(isLocationLive(loc({ availability_state: 'stopped_for_sale' })), true, 'sales pause is not a suspension');
  for (const status of ['draft', 'in_review', 'changes_required', 'approved_awaiting_payment', 'paid_awaiting_activation', 'rejected']) {
    assert.equal(isLocationLive(loc({ partner: partner({ onboarding_status: status }) })), false, status);
  }
  assert.equal(isLocationLive({ active: true, partner_id: null }), true, 'Admin-managed location');
  assert.equal(isLocationLive(null), false);
});

const png = (w, h) => { const b = Buffer.alloc(40); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const jpeg = (w, h) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x11, 0x08]), Buffer.from([h >> 8, h & 255, w >> 8, w & 255]), Buffer.alloc(30)]);
const webp = (w, h) => { const b = Buffer.alloc(40); b.write('RIFF', 0, 'ascii'); b.write('WEBP', 8, 'ascii'); b.write('VP8X', 12, 'ascii'); b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3); return b; };

test('A4-19 image checks read the file, not the claimed type', () => {
  assert.deepEqual(inspectImage(png(800, 600)), { mimeType: 'image/png', width: 800, height: 600 });
  assert.deepEqual(inspectImage(jpeg(640, 480)), { mimeType: 'image/jpeg', width: 640, height: 480 });
  assert.deepEqual(inspectImage(webp(1000, 500)), { mimeType: 'image/webp', width: 1000, height: 500 });
  assert.equal(validateImageFile({ buffer: png(800, 600), mimetype: 'application/pdf' }).mimeType, 'image/png', 'the bytes decide');
  assert.equal(validateImageFile({ buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'.padEnd(60)), mimetype: 'image/png' }).code, 'image_invalid_type');
  assert.equal(validateImageFile({ buffer: Buffer.alloc(100), mimetype: 'image/jpeg' }).code, 'image_invalid_type');
  assert.equal(validateImageFile({ buffer: png(50, 50) }).code, 'image_too_small');
  assert.equal(validateImageFile({ buffer: png(20000, 500) }).code, 'image_too_large');
  assert.equal(validateImageFile({ buffer: Buffer.concat([png(800, 600), Buffer.alloc(6 * 1024 * 1024)]) }).code, 'image_too_large');
  assert.equal(validateImageFile(undefined).code, 'image_missing');
});
