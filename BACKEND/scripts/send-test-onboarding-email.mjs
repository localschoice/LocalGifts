/** Sends a test onboarding email (new design) through the real sender, using a real business for the details.
 *  Usage: node scripts/send-test-onboarding-email.mjs you@example.com [event=submitted] [en|nl] */
import 'dotenv/config';
import supabaseAdmin from '../config/supabaseAdmin.js';
const { sendLgOnboardingStatusEmail } = await import('../lib/email.js');
const [to, event = 'submitted', locale = 'en'] = process.argv.slice(2);
if (!to) { console.error('Pass a recipient address'); process.exit(1); }
const { data: locs } = await supabaseAdmin.from('locations').select('partner_id, name, images, city:cities(name)').not('partner_id', 'is', null).limit(300);
const loc = locs.find((l) => (l.images ?? []).some((u) => /^https?:/.test(u)) && l.city?.name && !/SMOKE|TEST/i.test(l.name)) ?? locs.find((l) => (l.images ?? []).some((u) => /^https?:/.test(u)));
console.log('using business:', loc.name, '|', loc.city?.name);
const r = await sendLgOnboardingStatusEmail({ to, ownerName: 'Talha', event, locale, ctaUrl: `${process.env.LG_BUSINESS_APP_URL || 'http://localhost:3000'}/business/onboarding/review`, partnerId: loc.partner_id });
console.log('sent', r.messageId);
process.exit(0);
