/**
 * scripts/seed-loci-offer-gifts.js
 *
 * Adds 3 published Offer Gifts to the (active, Eat & Drink) "Loci Gifts" location, fully tagged for #52 Give 2.0 (outcomes,
 * goal wishes, attributes) so the Give wizard has real Gifts to match: different price bands, atmospheres and participants.
 * The Give category is filled automatically by migration 183's trigger. Idempotent: a Gift with the same English title at
 * that location is left alone. Usage: node scripts/seed-loci-offer-gifts.js
 */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';

const LOCATION_ID = '0a9432df-7b0c-4917-a29c-f80f4f9648af'; // Loci Gifts, Eat & Drink, active

const GIFTS = [
  {
    title_en: 'Romantic Candlelight Dinner for Two',
    title_nl: 'Romantisch kaarslichtdiner voor twee',
    description_en: 'A three-course candlelight dinner for two at Loci, with a welcome drink and a table by the window.',
    description_nl: 'Een driegangen kaarslichtdiner voor twee bij Loci, met een welkomstdrankje en een tafel bij het raam.',
    price_cents: 5900,
    inclusions: ['Welcome drink', 'Three-course menu', 'Table by the window'],
    conditions_en: 'Excl. drinks other than the welcome drink. Reservation required.',
    conditions_nl: 'Excl. andere drankjes dan het welkomstdrankje. Reserveren verplicht.',
    outcomes: ['evening_taken_care_of', 'quality_time'],
    goalWishes: ['gw_i_love_you', 'gw_anniversary', 'gw_dinner_together', 'gw_time_for_us'],
    attributes: ['attr_for_two', 'attr_romantic', 'attr_tasty_food', 'attr_booking_required', 'attr_on_location'],
  },
  {
    title_en: 'Coffee & Cake Moment',
    title_nl: 'Koffie & taart moment',
    description_en: 'Coffee or tea with a slice of homemade cake. A small, warm thank-you for one or two people.',
    description_nl: 'Koffie of thee met een stuk huisgemaakte taart. Een kleine, warme bedankt voor een of twee personen.',
    price_cents: 2200,
    inclusions: ['Coffee or tea', 'Homemade cake'],
    conditions_en: 'Valid on weekdays, no reservation needed.',
    conditions_nl: 'Geldig op doordeweekse dagen, reserveren niet nodig.',
    outcomes: ['moment_to_self', 'quality_time'],
    goalWishes: ['gw_thank_you', 'gw_just_because', 'gw_thinking_of_you', 'gw_cheer_up'],
    attributes: ['attr_for_one', 'attr_for_two', 'attr_cosy', 'attr_coffee_sweet', 'attr_flexible', 'attr_weekdays'],
  },
  {
    title_en: "Chef's Tasting Menu for Two",
    title_nl: 'Chefs proefmenu voor twee',
    description_en: "Seven small courses chosen by the chef, with a matching wine for each. An evening to remember.",
    description_nl: 'Zeven kleine gangen gekozen door de chef, elk met een bijpassende wijn. Een avond om nooit te vergeten.',
    price_cents: 11500,
    inclusions: ['Seven-course tasting menu', 'Wine pairing', 'Reserved table'],
    conditions_en: 'Reservation required at least 3 days ahead. Vegetarian option on request.',
    conditions_nl: 'Minimaal 3 dagen vooraf reserveren. Vegetarische optie op aanvraag.',
    outcomes: ['treat_themselves', 'something_different', 'evening_taken_care_of'],
    goalWishes: ['gw_birthday', 'gw_special_moment', 'gw_you_deserve_this', 'gw_achievement'],
    attributes: ['attr_for_two', 'attr_luxury', 'attr_tasty_food', 'attr_drinks_social', 'attr_booking_required', 'attr_weekend'],
  },
];

const { data: location } = await supabaseAdmin.from('locations').select('id, name, main_category_id, active').eq('id', LOCATION_ID).single();
if (!location?.active) throw new Error('Loci Gifts location not found or not active');

// Reuse a real photo and a real subcategory from existing Eat & Drink Gifts, so the cards do not look empty.
const { data: withImage } = await supabaseAdmin.from('gifts').select('image_url').eq('location_id', LOCATION_ID).not('image_url', 'is', null).limit(1);
const { data: labels } = await supabaseAdmin.from('category_labels').select('id').eq('main_category_id', location.main_category_id).ilike('name', 'Lunch').limit(1);
const imageUrl = withImage?.[0]?.image_url ?? null;
const labelId = labels?.[0]?.id ?? null;

const { data: attrRows } = await supabaseAdmin.from('give_taxonomy_items').select('id, system_key').eq('group', 'attribute');
const { data: wishRows } = await supabaseAdmin.from('give_taxonomy_items').select('id, system_key').eq('group', 'goal_wish');
const attrId = new Map(attrRows.map((r) => [r.system_key, r.id]));
const wishId = new Map(wishRows.map((r) => [r.system_key, r.id]));

for (const g of GIFTS) {
  const { data: existing } = await supabaseAdmin.from('gifts').select('id').eq('location_id', LOCATION_ID).eq('title_en', g.title_en).maybeSingle();
  if (existing) { console.log('exists, skipped:', g.title_en); continue; }

  const { data: gift, error } = await supabaseAdmin.from('gifts').insert({
    location_id: LOCATION_ID,
    type: 'offer',
    status: 'published',
    title_en: g.title_en,
    title_nl: g.title_nl,
    description_en: g.description_en,
    description_nl: g.description_nl,
    category: 'eat_drink',
    category_label_id: labelId,
    price_cents: g.price_cents,
    offer_conditions_en: g.conditions_en,
    offer_conditions_nl: g.conditions_nl,
    inclusions: g.inclusions,
    validity_days: 90,
    image_url: imageUrl,
    images: imageUrl ? [imageUrl] : [],
  }).select('id').single();
  if (error) throw error;

  const rows = [
    supabaseAdmin.from('gift_give_wishes').insert(g.outcomes.map((wish_key) => ({ gift_id: gift.id, wish_key }))),
    supabaseAdmin.from('gift_give_goal_wishes').insert(g.goalWishes.map((k) => ({ gift_id: gift.id, goal_wish_id: wishId.get(k) }))),
    supabaseAdmin.from('gift_attributes').insert(g.attributes.map((k) => ({ gift_id: gift.id, attribute_id: attrId.get(k) }))),
  ];
  for (const r of await Promise.all(rows)) if (r.error) throw r.error;
  const { data: cat } = await supabaseAdmin.from('gift_give_category').select('category_id').eq('gift_id', gift.id).maybeSingle();
  console.log('created:', g.title_en, `€${g.price_cents / 100}`, cat ? '(Give category set)' : '(NO Give category!)');
}
