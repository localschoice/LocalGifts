/**
 * A2 email audit: what the real templates in lib/email*.js render. Resend and Supabase are stubbed, so nothing can be sent or reached. Every
 * send is captured as the exact payload Resend would have received.
 * Run: node --test --experimental-test-module-mocks __tests__/a2.emailRender.test.js
 * Set A2_SAMPLE_DIR to also write the rendered samples there.
 */
import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

process.env.SUPABASE_URL = 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY = 'stub';
process.env.RESEND_API_KEY = 'stub';
process.env.LG_FRONTEND_URL = 'https://localgifts.nl';
process.env.LG_BUSINESS_APP_URL = 'https://localgifts.nl';

const sent = [];
mock.module('resend', { namedExports: { Resend: class { emails = { send: async (payload, options) => { sent.push({ ...payload, options }); return { data: { id: `msg-${sent.length}` }, error: null }; } }; } } });

const dbRows = {
  locations: { id: 'loc-1', name: 'Bistro Noor <b>', images: ['http://insecure.invalid/a.jpg', 'https://stub.invalid/b.jpg'], city: { name: 'Zandvoort' } },
  gift_instances: { location: { name: 'Bistro Noor', images: ['https://stub.invalid/b.jpg'], city: { name: 'Zandvoort' } } },
};
const chain = (table) => {
  const q = new Proxy({}, { get: (_t, k) => (k === 'then' ? (ok) => ok({ data: [], error: null }) : k === 'maybeSingle' ? async () => ({ data: dbRows[table] ?? null, error: null }) : () => q) });
  return q;
};
mock.module('@supabase/supabase-js', { namedExports: { createClient: () => ({ from: chain, auth: {}, storage: { from: () => ({}) } }) } });

const email = await import('../lib/email.js');
const { resolveOccasionCopy, resolveOccasionId, cleanSenderName } = await import('../lib/email.occasion.js');
const occasionData = (await import('../lib/email.occasionCopy.js')).default;
const { buildGiftInviteEmail } = await import('../lib/email.giftReceived.js');

const SECRET = { business: 'Bistro Noor', city: 'Zandvoort', title: 'Diner voor Twee', message: 'Ik hou van je, geheim', code: 'ABCD2345', gift_id: 'LG-AAAA2345', redemption: 'tttttttttttttttttttt', image: 'vouchers/' };
const TOKEN = 'a'.repeat(64);
const OCCASIONS = [...Object.keys(occasionData.dictionary), 'Birthday', 'Thank you', 'Congratulations', 'Get well', 'Just because', 'Other occasion', 'Another occasion', 'Christmas', "Valentine's Day", "Mother's Day", "Father's Day", 'Anniversary', 'New start', '', null, 'Iets onbekends'];

const sample = (name, m) => {
  if (!process.env.A2_SAMPLE_DIR) return;
  mkdirSync(process.env.A2_SAMPLE_DIR, { recursive: true });
  writeFileSync(`${process.env.A2_SAMPLE_DIR}/${name}.html`, m.html);
  writeFileSync(`${process.env.A2_SAMPLE_DIR}/${name}.txt`, `Subject: ${m.subject}\nTo: ${m.to}\n\n${m.text ?? '(no text part: Resend derives one)'}\n`);
};

/** Every string a mail client can show or fetch: subject, preheader, HTML (with alt, src and href) and text. */
function assertNoLeak(m, label) {
  const everything = `${m.subject}\n${m.html}\n${m.text ?? ''}`;
  for (const [what, value] of Object.entries(SECRET)) assert.ok(!everything.includes(value), `${label}: ${what} leaked`);
  assert.ok(!/€|\bEUR\b|\d+[.,]\d{2}\b/.test(everything.replace(/<style[\s\S]*?<\/style>/, '').replace(/style="[^"]*"/g, '')), `${label}: an amount leaked`);
  assert.ok(!m.subject.includes(TOKEN), `${label}: token in subject`);
  const withoutLink = m.html.replaceAll(`href="https://localgifts.nl/gifts/reveal/${TOKEN}"`, '');
  assert.ok(!withoutLink.includes(TOKEN), `${label}: token outside the button link`);
  const images = [...m.html.matchAll(/<img[^>]+src="([^"]+)"/g)].map((x) => x[1]);
  assert.deepEqual(images, ['https://slcihhzhwbodncrxnohi.supabase.co/storage/v1/object/public/location-images/email/send-you-a-gift.jpg'], `${label}: only the generic hero image`);
  assert.ok(!/\{\{|undefined|null/.test(`${m.subject}${m.text}`), `${label}: unfilled placeholder`);
}

beforeEach(() => { sent.length = 0; });

test('the copy module is the client file, unchanged', () => {
  const pack = process.env.A2_OCCASION_JSON;
  if (pack && existsSync(pack)) assert.deepEqual(occasionData, JSON.parse(readFileSync(pack, 'utf8')));
  assert.equal(Object.keys(occasionData.dictionary).length, 20);
});

test('secrecy: every occasion x G01/G02 x NL/EN x named/no sender shows nothing of the Gift', async () => {
  let count = 0;
  for (const occasion of OCCASIONS) for (const locale of ['nl', 'en']) for (const senderName of ['Jan', null, 'jan@stub.invalid']) {
    // The old callers' extra arguments are passed on purpose: the function must not use them.
    await email.sendLgGiftReceivedEmail({ to: 'r@stub.invalid', recipientName: 'Sophie', senderName, secureToken: TOKEN, occasion, locale, giftTitle: SECRET.title, businessName: SECRET.business, valueCents: 5000, personalMessage: SECRET.message });
    await email.sendLgUnopenedGiftReminderEmail({ to: 'r@stub.invalid', recipientName: 'Sophie', senderName, secureToken: TOKEN, occasion, locale, giftTitle: SECRET.title });
    count += 2;
  }
  assert.equal(sent.length, count);
  sent.forEach((m, i) => assertNoLeak(m, `mail ${i} ${m.subject}`));
});

test('G01 follows the client example word for word, with a preheader, one CTA and a text part', async () => {
  await email.sendLgGiftReceivedEmail({ to: 'r@stub.invalid', recipientName: 'Sophie', senderName: 'Jan', secureToken: TOKEN, occasion: 'Birthday', locale: 'nl' });
  const [m] = sent;
  assert.equal(m.subject, 'Jan feliciteert je met je verjaardag!');
  assert.ok(m.html.includes('Jan heeft iets voor je klaargezet.'));
  assert.ok(m.html.includes('Van harte gefeliciteerd! Jan heeft aan je gedacht en een verrassing voor je klaargezet. Wat het is? Dat ontdek je als je het opent.'));
  assert.ok(m.html.includes('Pak je cadeau uit'));
  assert.ok(m.html.includes('heeft iets bijzonders voor je klaargezet.'), 'preheader');
  assert.ok(m.text.includes(`Pak je cadeau uit: https://localgifts.nl/gifts/reveal/${TOKEN}`));
  assert.equal([...m.html.matchAll(/<a href="[^"]*" style="display:block/g)].length, 1);
  sample('G01_birthday_NL', m);
});

test('occasion: each value the app saves finds its copy; empty and unknown use the fallback', () => {
  const expected = { Birthday: 'birthday', 'Thank you': 'thank_you', Congratulations: 'celebration', 'Get well': 'get_well', 'Just because': 'just_because', 'Other occasion': 'other', 'Another occasion': 'other', Christmas: 'christmas', "Valentine's Day": 'valentines', "Mother's Day": 'mothers_day', "Father's Day": 'fathers_day', Anniversary: 'anniversary', 'New start': 'new_start' };
  for (const [saved, id] of Object.entries(expected)) assert.equal(resolveOccasionId(saved), id, saved);
  for (const saved of ['', null, undefined, 'Iets onbekends']) assert.equal(resolveOccasionId(saved), 'unknown');
});

test('sender: no name, or an email address, uses the neutral fallback and is never shown', () => {
  assert.equal(cleanSenderName('jan@stub.invalid'), null);
  assert.equal(cleanSenderName('   '), null);
  assert.equal(cleanSenderName(' Jan\n de  Vries '), 'Jan de Vries');
  const nl = resolveOccasionCopy({ phase: 'first', occasion: 'Birthday', locale: 'nl', senderName: 'jan@stub.invalid' }).copy;
  assert.equal(nl.subject, 'De afzender heeft een cadeau voor je.');
  const en = resolveOccasionCopy({ phase: 'reminder', occasion: 'Get well', locale: 'en', senderName: null }).copy;
  assert.equal(en.subject, 'You still have a Gift from the sender to open');
});

test('G02 differs from G01, and get-well keeps its gentle reminder copy', () => {
  const opts = { occasion: 'Get well', locale: 'nl', senderName: 'Jan', recipientName: 'Sophie', revealUrl: 'https://localgifts.nl/x', helpUrl: 'https://localgifts.nl/support' };
  const first = buildGiftInviteEmail({ ...opts, phase: 'first' });
  const reminder = buildGiftInviteEmail({ ...opts, phase: 'reminder' });
  assert.notEqual(first.subject, reminder.subject);
  assert.equal(reminder.subject, occasionData.dictionary.get_well.reminder.nl.subject.replace('{{sender_name}}', 'Jan'));
  sample('G02_get_well_NL', { ...reminder, to: 'r' });
});

test('a sender or recipient name cannot inject HTML into the recipient email', async () => {
  await email.sendLgGiftReceivedEmail({ to: 'r@stub.invalid', recipientName: '<img src=x onerror=alert(1)>', senderName: 'Jan"><script>x</script>', secureToken: TOKEN, occasion: 'Birthday', locale: 'en' });
  assert.ok(!sent[0].html.includes('<script>x'));
  assert.ok(!sent[0].html.includes('<img src=x'));
});

const receipt = (over = {}) => ({ to: 'buyer@stub.invalid', buyerName: 'Ben', giftTitle: 'Tegoed', isGift: true, recipientName: 'Sophie', deliveryMode: 'now', locationName: 'Bistro Noor', amountCents: 5199, valueCents: 5000, giftAmountCents: 5000, cardFeeCents: 199, videoFeeCents: 0, isValueGift: true, reference: 'tr_1', locale: 'nl', ...over });

test('receipt NL: paid lines, Gift Service (23 Nov 2026), no video row, no other service-fee line, total reconciles, Dutch amounts', async () => {
  await email.sendLgGiftBuyerReceiptEmail(receipt());
  const [m] = sent;
  assert.equal(m.to, 'buyer@stub.invalid');
  assert.ok(m.html.includes('>Gift Service<') && m.html.includes('Incl. unieke QR-code') && m.html.includes('€1,99') && m.html.includes('€50,00') && m.html.includes('€51,99'));
  assert.ok(!m.html.includes('Cadeaukaart') && !m.html.includes('Gift Service – Video'));
  assert.ok(!/Servicekosten<|Service fee<|andere servicekosten/i.test(m.html));
  sample('O01_receipt_NL', m);
});

test('receipt EN with video: Gift Service + Gift Service – Video, video only because it was bought', async () => {
  await email.sendLgGiftBuyerReceiptEmail(receipt({ locale: 'en', amountCents: 5298, videoFeeCents: 99, cardStyle: 'wrapped' }));
  const [m] = sent;
  assert.ok(m.html.includes('>Gift Service<') && m.html.includes('>Gift Service – Video<') && m.html.includes('€0.99') && m.html.includes('€52.98'));
  sample('O01_receipt_video_EN', m);
});

test('receipt for yourself (23 Nov 2026): Gift Service row, and the Reveal-only link only when there is one', async () => {
  await email.sendLgGiftBuyerReceiptEmail(receipt({ isGift: false, recipientName: null, amountCents: 5199, cardFeeCents: 199 }));
  assert.ok(sent[0].html.includes('>Gift Service<') && !sent[0].html.includes('/reveal-share/'));
  sent.length = 0;
  await email.sendLgGiftBuyerReceiptEmail(receipt({ isGift: false, recipientName: null, amountCents: 5199, cardFeeCents: 199, revealShareToken: 'abcdefghijklmnopqrstuvwxyzABCDEF' }));
  assert.ok(sent[0].html.includes('/reveal-share/abcdefghijklmnopqrstuvwxyzABCDEF') && sent[0].html.includes('Deel je Gift Reveal'));
});

test('receipt: without a recipient name it never prints the buyer address as the recipient, and escapes the name', async () => {
  await email.sendLgGiftBuyerReceiptEmail(receipt({ recipientName: null }));
  assert.ok(!sent[0].html.includes('buyer@stub.invalid'));
  await email.sendLgGiftBuyerReceiptEmail(receipt({ recipientName: '<b>x</b>' }));
  assert.ok(!sent[1].html.includes('<b>x</b>'));
});

test('receipt: a scheduled date is written in the language of the email', async () => {
  await email.sendLgGiftBuyerReceiptEmail(receipt({ deliveryMode: 'scheduled', scheduledAt: '2026-10-05T10:00:00Z' }));
  assert.ok(sent[0].html.includes('05 okt'));
  await email.sendLgGiftBuyerReceiptEmail(receipt({ deliveryMode: 'scheduled', scheduledAt: '2026-10-05T10:00:00Z', locale: 'en' }));
  assert.ok(sent[1].html.includes('05 Oct 2026'));
});

test('receipt for a shared Gift says the buyer shares it', async () => {
  await email.sendLgGiftBuyerReceiptEmail(receipt({ deliveryMode: 'share' }));
  assert.ok(sent[0].html.includes('zelf te delen'));
});

test('review invite: names the place, NL without a name has no stray space, name is escaped', async () => {
  await email.sendLgReviewInviteEmail({ to: 'r@stub.invalid', recipientName: null, locationName: 'Bistro & Co', reviewToken: 'tok', locale: 'nl' });
  assert.ok(sent[0].html.includes('Hoi,') && !sent[0].html.includes('Hoi ,'));
  assert.ok(sent[0].html.includes('Bistro &amp; Co'));
  sample('F01_review_NL', sent[0]);
});

test('revealed email: the Gift row is labelled as the Gift, Value shows the amount, Offer none', async () => {
  await email.sendLgGiftRevealedEmail({ to: 'r@stub.invalid', recipientName: 'Sophie', senderName: 'Jan', giftTitle: 'Diner <1>', locationName: 'Bistro', valueCents: null, expiresAt: '2028-11-06T22:00:00Z', viewUrl: 'https://localgifts.nl/x', locale: 'nl' });
  assert.ok(sent[0].html.includes('>Cadeau<') && sent[0].html.includes('Diner &lt;1&gt;') && !sent[0].html.includes('Waarde'));
  assert.ok(!sent[0].html.includes('>Bedrijf<'));
});

test('merchant redemption: Value names the amount, Offer names none', async () => {
  await email.sendLgGiftRedeemedEmail({ to: 'm@stub.invalid', ownerName: 'Noor', giftTitle: 'Tegoed', redeemedAmountCents: 2000, locale: 'nl' });
  await email.sendLgGiftRedeemedEmail({ to: 'm@stub.invalid', ownerName: 'Noor', giftTitle: 'Diner', redeemedAmountCents: null, locale: 'en' });
  assert.ok(sent[0].html.includes('€20,00'));
  assert.ok(!sent[1].html.includes('€'));
  sample('S03_redeemed_offer_EN', sent[1]);
});

test('balance email: partial use and what is left, in Dutch amounts, no code', async () => {
  await email.sendLgGiftBalanceEmail({ to: 'r@stub.invalid', instanceId: 'i', usedCents: 1250, remainingCents: 3750, locale: 'nl' });
  assert.ok(sent[0].html.includes('€12,50') && sent[0].html.includes('€37,50'));
  assert.ok(!sent[0].html.includes(SECRET.code));
  sample('R02_balance_NL', sent[0]);
});

test('delivery failed: a retry is only promised when one is coming', async () => {
  await email.sendLgDeliveryFailedEmail({ to: 'm@stub.invalid', ownerName: 'Noor', giftTitle: 'Tegoed', recipientEmail: 'r@stub.invalid', willRetry: false, locale: 'en' });
  await email.sendLgDeliveryFailedEmail({ to: 'm@stub.invalid', ownerName: 'Noor', giftTitle: 'Tegoed', recipientEmail: 'r@stub.invalid', willRetry: true, locale: 'en' });
  assert.ok(!/retry/i.test(sent[0].html));
  assert.ok(/retry automatically/.test(sent[1].html));
});

test('onboarding: B04 carries the real note, escaped; paid is not live; live says live', async () => {
  await email.sendLgOnboardingStatusEmail({ to: 'o@stub.invalid', ownerName: 'Noor Bakker', event: 'changes_required', note: 'Foto <vervangen>', locale: 'nl', ctaUrl: 'https://localgifts.nl/business', partnerId: 'p' });
  await email.sendLgOnboardingStatusEmail({ to: 'o@stub.invalid', ownerName: 'Noor Bakker', event: 'paid', locale: 'nl', ctaUrl: 'https://localgifts.nl/business/onboarding/activate', partnerId: 'p' });
  await email.sendLgOnboardingStatusEmail({ to: 'o@stub.invalid', ownerName: 'Noor Bakker', event: 'live', locale: 'en', partnerId: 'p' });
  const [b04, b07, b08] = sent;
  assert.ok(b04.html.includes('Foto &lt;vervangen&gt;'));
  assert.ok(!/live/i.test(b07.subject) && !/staat live op/.test(b07.html));
  assert.ok(b07.html.includes('Activatie bezig'));
  assert.ok(/is live on LocalGifts/.test(b08.subject));
  assert.ok(!b08.html.includes('Bistro Noor <b>'), 'the name is escaped in HTML');
  ['B04', 'B07', 'B08'].forEach((n, i) => sample(`${n}_onboarding`, sent[i]));
});

test('every Localgifts template renders NL and EN with its own language tag and absolute https images', async () => {
  for (const locale of ['nl', 'en']) {
    sent.length = 0;
    await email.sendLgGiftReceivedEmail({ to: 'a@stub.invalid', senderName: 'Jan', secureToken: TOKEN, occasion: 'Birthday', locale });
    await email.sendLgUnopenedGiftReminderEmail({ to: 'a@stub.invalid', senderName: 'Jan', secureToken: TOKEN, occasion: 'Birthday', locale });
    await email.sendLgGiftBuyerReceiptEmail(receipt({ locale }));
    await email.sendLgReviewInviteEmail({ to: 'a@stub.invalid', locationName: 'B', reviewToken: 't', locale });
    await email.sendLgGiftRevealedEmail({ to: 'a@stub.invalid', senderName: 'Jan', giftTitle: 'T', locationName: 'B', valueCents: 100, viewUrl: 'https://localgifts.nl/x', locale });
    await email.sendLgGiftBalanceEmail({ to: 'a@stub.invalid', instanceId: 'i', usedCents: 100, remainingCents: 100, locale });
    await email.sendLgNewSaleEmail({ to: 'a@stub.invalid', ownerName: 'N', giftTitle: 'T', amountCents: 100, locale });
    await email.sendLgGiftRedeemedEmail({ to: 'a@stub.invalid', ownerName: 'N', giftTitle: 'T', redeemedAmountCents: 100, locale });
    await email.sendLgDeliveryFailedEmail({ to: 'a@stub.invalid', ownerName: 'N', giftTitle: 'T', recipientEmail: 'r@stub.invalid', locale });
    await email.sendLgDeliveryFailedBuyerAlertEmail({ to: 'a@stub.invalid', buyerName: null, giftTitle: 'T', recipientEmail: 'r@stub.invalid', locale });
    await email.sendLgWeeklySummaryEmail({ to: 'a@stub.invalid', ownerName: 'N', periodStart: '2026-10-05T10:00:00Z', periodEnd: '2026-10-12T10:00:00Z', salesCount: 1, revenueCents: 150, redemptionsCount: 1, deliveryFailuresCount: 0, reviewsCount: 0, locale });
    await email.sendLgPayoutPaidEmail({ to: 'a@stub.invalid', name: 'N', amountCents: 150, reference: 'R', locale });
    await email.sendLgBusinessUpdateEmail({ to: 'a@stub.invalid', ownerName: 'N', updates: [{ entityType: 'gift', entityLabel: 'T<1>', fieldChanges: { f: { label_en: 'Price', label_nl: 'Prijs', before: '<b>', after: 'x' } } }], locale });
    await email.sendLgCalendarReminderEmail({ to: 'a@stub.invalid', recipientName: null, momentName: 'Kerst <1>', daysRemaining: 3, findGiftUrl: 'https://localgifts.nl/give', locale });
    for (const event of ['submitted', 'approved', 'paid', 'live', 'changes_required', 'rejected']) await email.sendLgOnboardingStatusEmail({ to: 'a@stub.invalid', ownerName: 'N', event, note: 'n', locale, ctaUrl: 'https://localgifts.nl/business', partnerId: 'p' });
    assert.equal(sent.length, 20);
    for (const m of sent) {
      assert.ok(m.html.includes(`<html lang="${locale}">`), `${m.subject}: language`);
      for (const [, src] of m.html.matchAll(/<img[^>]+src="([^"]+)"/g)) assert.match(src, /^https:\/\//, `${m.subject}: image`);
      assert.ok(!/undefined|\bnull\b|\{\{/.test(m.html.replace(/<style[\s\S]*?<\/style>/, '')), `${m.subject}: placeholder`);
      assert.ok(!/<b>|<1>/.test(m.html), `${m.subject}: unescaped`);
      assert.ok(!/\bHoi ,|\bHoi there/.test(m.html), `${m.subject}: greeting`);
    }
    if (locale === 'nl') assert.ok(!sent.some((m) => /€\d+\.\d\d/.test(m.html)), 'no English amount in a Dutch email');
    if (locale === 'nl') sample('S08_weekly_NL', sent.find((m) => /weekoverzicht/.test(m.subject)));
  }
});

test('idempotency: the key given by a trigger reaches Resend; without one no option is sent', async () => {
  await email.sendLgGiftBuyerReceiptEmail(receipt({ idempotencyKey: 'lg-receipt:p1' }));
  await email.sendLgGiftReceivedEmail({ to: 'a@stub.invalid', senderName: 'Jan', secureToken: TOKEN, occasion: 'Birthday' });
  assert.deepEqual(sent[0].options, { idempotencyKey: 'lg-receipt:p1' });
  assert.equal(sent[1].options, undefined);
});
