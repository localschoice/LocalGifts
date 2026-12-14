// Admin "correct address" (14 Dec 2026): the address text, postcode and city follow the corrected map point.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY ??= 'stub';
const { addressFieldsForPoint } = await import('../services/locationAddress.service.js');
const { normalisePostcode, postcodeFromText } = await import('../services/geocode.service.js');

const city = async () => 'city-1';

test('uses the street address of the point, its postcode and the nearest city', async () => {
  const reverse = async () => ({ label: 'Zijlstraat 12, 2011 TN Haarlem', postcode: '2011 TN', city: 'Haarlem' });
  const out = await addressFieldsForPoint(52.38, 4.63, 'Olala Chocola, Zijlstraat, Haarlem, Noord-Holland, Nederland', { reverse, nearestCityId: city });
  assert.deepEqual(out, { address: 'Zijlstraat 12, 2011 TN Haarlem', postcode: '2011 TN', city_id: 'city-1' });
});

test('lookup without a street keeps the typed text and reads its postcode', async () => {
  const reverse = async () => ({ label: 'Haarlem', postcode: null, city: 'Haarlem' });
  const out = await addressFieldsForPoint(52.38, 4.63, 'Grote Houtstraat 23, 2011 SB Haarlem', { reverse, nearestCityId: city });
  assert.deepEqual(out, { address: 'Grote Houtstraat 23, 2011 SB Haarlem', postcode: '2011 SB', city_id: 'city-1' });
});

test('lookup failure falls back to the typed text; city lookup failure gives no city', async () => {
  const reverse = async () => { throw new Error('down'); };
  const out = await addressFieldsForPoint(52.38, 4.63, '  Kruisweg 70  ', { reverse, nearestCityId: async () => { throw new Error('x'); } });
  assert.deepEqual(out, { address: 'Kruisweg 70', postcode: null, city_id: null });
});

test('nothing known: no address (the caller then keeps the old one)', async () => {
  const out = await addressFieldsForPoint(1, 2, '', { reverse: async () => null, nearestCityId: async () => null });
  assert.deepEqual(out, { address: null, postcode: null, city_id: null });
});

test('postcode helpers', () => {
  assert.equal(normalisePostcode('2011le'), '2011 LE');
  assert.equal(normalisePostcode(' 1017 BS '), '1017 BS');
  assert.equal(normalisePostcode('B-1000'), 'B-1000');
  assert.equal(normalisePostcode(''), null);
  assert.equal(postcodeFromText('De Broodzaak, 612, Johan Cruijff Boulevard, Amsterdam, 1101 DS, Nederland'), '1101 DS');
  assert.equal(postcodeFromText('Haarlem'), null);
});
