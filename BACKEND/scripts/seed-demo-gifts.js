import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../.env') });
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

/**
 * Demo-prep for talhasifat23@gmail.com's account ("Café De Hoek" partner,
 * 2 real locations: FitZone Gym, Café De Test) — 2026-09-06, direct user
 * request ahead of a meeting.
 *
 * What this does, in order:
 *   1. Deletes the one unused duplicate draft "Gift Card 50" at Café De
 *      Test (0 gift_instances, confirmed safe — a genuine dead duplicate,
 *      not real content).
 *   2. Renames the 2 existing "[TEST]"-prefixed published gifts to real
 *      titles and gives them real descriptions (they had none) — NOT
 *      deleted, since deleting a published/purchased gift would violate
 *      the real gift_instances RESTRICT constraint and, more importantly,
 *      break any customer who already owns one.
 *   3. Unpublishes (status -> draft, NOT deleted) "The Quiet Afternoon Tea
 *      Escape" — a real, previously-purchased offer (4 gift_instances)
 *      thematically mismatched for FitZone Gym (tea/pastries at a gym).
 *      Draft keeps it fully intact for its existing owners' My Gifts/Use
 *      screens; it just stops appearing in Discover.
 *   4. Adds 3 new, real, published gifts — 2 offers at FitZone Gym, 1
 *      value at Café De Test — rounding the account out to a clean,
 *      demo-ready set: both locations show a real value AND a real offer.
 */

const FITZONE_ID = '8a06b836-5ac9-4912-a2cb-ee7650d55a03';
const CAFE_ID = '63bf7af6-ab8a-4a2e-b1a2-e997cce17dad';

async function main() {
  console.log('\n🎁 Demo gift seed for talhasifat23@gmail.com\n');

  // 1. Delete the unused duplicate draft
  const { error: delErr, count: delCount } = await sb
    .from('gifts')
    .delete({ count: 'exact' })
    .eq('id', '7f296f0b-2a51-4607-afb5-a2205a85d45d')
    .eq('status', 'draft'); // extra safety — only ever delete if still a draft
  if (delErr) throw new Error(`delete duplicate draft failed: ${delErr.message}`);
  console.log(`Deleted unused duplicate draft "Gift Card 50": ${delCount} row(s)`);

  // 2. Rename + describe the two [TEST]-prefixed gifts
  const { error: r1Err } = await sb
    .from('gifts')
    .update({
      title_en: 'Brunch for Two',
      title_nl: 'Brunch voor Twee',
      description_en: 'A relaxed weekend brunch for two — fresh pastries, eggs, coffee and juice.',
      description_nl: 'Een ontspannen weekendbrunch voor twee — verse gebakjes, eieren, koffie en jus.',
    })
    .eq('id', 'c92248b4-3a49-4fea-9b91-428c7952519f');
  if (r1Err) throw new Error(`rename Brunch for Two failed: ${r1Err.message}`);
  console.log('Renamed "[TEST] Brunch for Two" -> "Brunch for Two" (+ real description)');

  const { error: r2Err } = await sb
    .from('gifts')
    .update({
      title_en: '€40 FitZone Credit',
      title_nl: '€40 FitZone Tegoed',
      description_en: 'Flexible credit to spend on any class, day pass or membership top-up at FitZone Gym.',
      description_nl: 'Flexibel tegoed te besteden aan elke les, dagpas of lidmaatschap-aanvulling bij FitZone Gym.',
    })
    .eq('id', '62467c34-2c53-463f-bdad-3de372423a97');
  if (r2Err) throw new Error(`rename FitZone Credit failed: ${r2Err.message}`);
  console.log('Renamed "[TEST] €40 FitZone Credit" -> "€40 FitZone Credit" (+ real description)');

  // 3. Unpublish the mismatched tea/pastry offer at FitZone
  const { error: unpubErr } = await sb
    .from('gifts')
    .update({ status: 'draft' })
    .eq('id', 'd5c39490-b8ee-43d9-8d98-958ec6df2cc1');
  if (unpubErr) throw new Error(`unpublish Tea Escape failed: ${unpubErr.message}`);
  console.log('Unpublished "The Quiet Afternoon Tea Escape" (thematic mismatch for a gym; kept intact for existing owners)');

  // 4. Add 3 new, real, published gifts
  const newGifts = [
    {
      location_id: FITZONE_ID,
      type: 'offer',
      title_en: '1-on-1 Personal Training Session',
      title_nl: '1-op-1 Personal Training Sessie',
      description_en: 'A 60-minute one-on-one session with a certified personal trainer, tailored to your goals.',
      description_nl: 'Een sessie van 60 minuten met een gecertificeerde personal trainer, afgestemd op jouw doelen.',
      category: 'services',
      price_cents: 3500,
      value_cents: null,
      offer_conditions_en: 'One session per voucher. Booking required, subject to trainer availability.',
      offer_conditions_nl: 'Eén sessie per voucher. Reservering vereist, afhankelijk van trainerbeschikbaarheid.',
      validity_days: 90,
      status: 'published',
    },
    {
      location_id: FITZONE_ID,
      type: 'offer',
      title_en: '5-Class Group Fitness Pack',
      title_nl: '5-Lessen Groepsfitness Pakket',
      description_en: 'Five group classes of your choice — yoga, spin, HIIT or more.',
      description_nl: 'Vijf groepslessen naar keuze — yoga, spinning, HIIT en meer.',
      category: 'services',
      price_cents: 4500,
      value_cents: null,
      offer_conditions_en: 'Valid for any group class. 5 classes included, use within 60 days.',
      offer_conditions_nl: 'Geldig voor elke groepsles. 5 lessen inbegrepen, te gebruiken binnen 60 dagen.',
      validity_days: 60,
      status: 'published',
    },
    {
      location_id: CAFE_ID,
      type: 'value',
      title_en: '€25 Café De Test Gift Card',
      title_nl: '€25 Café De Test Cadeaubon',
      description_en: 'A smaller-denomination gift card to spend on anything at Café De Test.',
      description_nl: 'Een cadeaubon van kleinere waarde, te besteden aan alles bij Café De Test.',
      category: 'eat_drink',
      price_cents: 2250,
      value_cents: 2500,
      offer_conditions_en: null,
      offer_conditions_nl: null,
      validity_days: 90,
      status: 'published',
    },
  ];

  for (const g of newGifts) {
    const { data, error } = await sb.from('gifts').insert(g).select('id,title_en').single();
    if (error) throw new Error(`insert "${g.title_en}" failed: ${error.message}`);
    console.log(`Added "${data.title_en}" (${g.type}) at ${g.location_id === FITZONE_ID ? 'FitZone Gym' : 'Café De Test'} — id ${data.id}`);
  }

  console.log('\nDone.\n');
}

main().catch((err) => {
  console.error('❌', err);
  process.exit(1);
});
