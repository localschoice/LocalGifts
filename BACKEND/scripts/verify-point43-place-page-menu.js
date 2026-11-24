/**
 * scripts/verify-point43-place-page-menu.js
 *
 * Pre-launch 50-point check #43 — "Place page + menu / price list": does
 * the Place page correctly show Business info / Gifts / About / menu /
 * opening hours / categories, with menu working beyond restaurants and the
 * agreed See All behaviour?
 *
 * Real gaps found and fixed this round:
 *   1. `getLgLocationPage`/GIFT_CARD_FIELDS never selected `locations.category`
 *      — the frontend's own `{place.category && ...}` line was already
 *      written but silently never rendered (confirmed via a real GET
 *      before the fix). Fixed by adding `category` to both selects.
 *   2. The Gifts section's "View all (N)" button had no onClick at all,
 *      and nothing more to reveal even if it had one (the gift list is
 *      already unpaginated and fully rendered) — removed as dead/misleading.
 *
 * Usage: node scripts/verify-point43-place-page-menu.js
 * Requires: backend on :3001.
 */
import 'dotenv/config';
import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
let pass = 0, fail = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  ✅ ${label}`); }
  else { fail++; console.log(`  ❌ ${label}${extra ? ` — ${extra}` : ''}`); }
}

async function main() {
  console.log('\n🧪 Pre-launch #43 — Place page + menu / price list\n');

  // A non-restaurant business (Shopping) — the real test for "menu/price
  // list working beyond restaurants," not just Eat & Drink.
  const { data: location } = await supabaseAdmin.from('locations').insert({
    name: `[SMOKE TEST] Point43 Shop ${RUN}`, slug: `smoke-point43-${RUN}`, category: 'Shopping',
    description_nl: '[SMOKE TEST] Een leuke winkel.', description_en: '[SMOKE TEST] A nice shop.',
    address: '1 Point43 St', active: true, website: 'https://example.com',
    contact: { phone: '+31612345678', email: 'shop@example.com' },
    opening_hours: { monday: '09:00-18:00', tuesday: '09:00-18:00' },
    coordinates: { lat: 52.3805, lng: 4.6373 },
    scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
  }).select().single();
  const { data: gift } = await supabaseAdmin.from('gifts').insert({
    location_id: location.id, type: 'value', title_nl: '[SMOKE TEST] Point43 Gift', title_en: '[SMOKE TEST] Point43 Gift',
    category: 'groceries', price_cents: 1500, value_cents: 1500, status: 'published',
  }).select().single();
  const { data: menuItem } = await supabaseAdmin.from('lg_menu_items').insert({
    location_id: location.id, category: 'Featured items', name_nl: '[SMOKE TEST] Item', name_en: '[SMOKE TEST] Item',
    price: 12.5, active: true,
  }).select().single();

  console.log('── 1. Business information, About, opening hours, categories all present ──');
  const res = await fetch(`${API}/api/lg/locations/${location.id}`);
  const body = await res.json();
  check('Place page request succeeds', res.status === 200, JSON.stringify(body).slice(0, 200));
  check('Business information present (name, address, website, contact)',
    body.name === location.name && body.address === location.address && body.website === location.website && body.contact?.phone === location.contact.phone);
  check('About / description present', body.description_en === location.description_en || body.description_nl === location.description_nl);
  check('Opening hours present', body.opening_hours?.monday === '09:00-18:00');
  check('[THE CORE FIX] category is now present (was silently missing before this fix)', body.category === 'Shopping', JSON.stringify(body.category));

  console.log('\n── 2. Gifts shown ──');
  check('The published Gift for this location appears', (body.gifts ?? []).some((g) => g.id === gift.id));

  console.log('\n── 3. Menu/price list works BEYOND restaurants (this is a Shopping business) ──');
  check('has_menu is true for a non-restaurant business with active menu items', body.has_menu === true, `location.category=Shopping, has_menu=${body.has_menu}`);
  const menuRes = await fetch(`${API}/api/lg/locations/${location.id}/menu`);
  const menuBody = await menuRes.json();
  check('The dedicated menu endpoint returns the real item for this non-restaurant business', (Array.isArray(menuBody) ? menuBody : menuBody.items ?? []).some((i) => i.id === menuItem.id), JSON.stringify(menuBody).slice(0, 200));

  console.log('\n── 4. Same fix reflected on the Discover Places listing (same root cause, same field) ──');
  const placesRes = await fetch(`${API}/api/lg/places?lat=52.3805&lng=4.6373&radius_km=5`);
  const placesBody = await placesRes.json();
  const placeRow = (placesBody.places ?? []).find((p) => p.id === location.id);
  check('The Discover Places listing also now carries category for this same location (PlaceCard.jsx reads the identical field)', placeRow?.category === 'Shopping', JSON.stringify(placeRow));

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);

  console.log('Cleaning up…');
  await supabaseAdmin.from('lg_menu_items').delete().eq('id', menuItem.id);
  await supabaseAdmin.from('gifts').delete().eq('id', gift.id);
  await supabaseAdmin.from('locations').delete().eq('id', location.id);
  console.log('✅ Cleaned up.\n');

  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
