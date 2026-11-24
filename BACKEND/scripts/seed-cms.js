/**
 * scripts/seed-cms.js
 *
 * Seeds all default CMS content rows into cms_content for both NL and EN
 * locales. Re-running is safe — uses ON CONFLICT DO NOTHING so any admin
 * edits made after the first run are never overwritten.
 *
 * Usage:
 *   node scripts/seed-cms.js
 */

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

// ─── Config ───────────────────────────────────────────────────────────────────

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌  SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
  process.exit(1);
}

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// ─── CMS rows definition ──────────────────────────────────────────────────────
// Each entry: { key, content_type, max_length, nl, en }

const rows = [
  // ── HOMEPAGE — HERO ─────────────────────────────────────────────────────────
  {
    key:          'homepage.hero.title',
    content_type: 'text',
    max_length:   120,
    force:        true,
    nl:           'Geselecteerd op karakter.',
    en:           'Selected on character.',
  },
  {
    key:          'homepage.hero.title_line2',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Geliefd bij',
    en:           'Loved by',
  },
  {
    key:          'homepage.hero.title_highlight',
    content_type: 'text',
    max_length:   40,
    nl:           'locals.',
    en:           'locals.',
  },
  {
    key:          'homepage.hero.subtitle',
    content_type: 'text',
    max_length:   280,
    force:        true,
    nl:           'Ontdek lokale plekken die zijn geselecteerd op kwaliteit, karakter en waardering. Jij krijgt echte Benefits. Ondernemers betalen geen commissie over jouw bestelling of reservering.',
    en:           'Discover local places selected for quality, character and appreciation. You get real Benefits. Businesses pay no commission on your order or booking.',
  },
  {
    key:          'homepage.hero.cta_label',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Ontdek plekken',
    en:           'Discover places',
  },
  {
    key:          'homepage.hero.secondary_cta_label',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Bekijk Membership Pass',
    en:           'View Membership Pass',
  },

  // ── HOMEPAGE — SECTION 4: NOT EVERY PLACE GETS SELECTED ───────────────────
  {
    key: 'homepage.place_tips.title', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Niet elke plek komt erop.',
    en: 'Not every place gets selected.',
  },
  {
    key: 'homepage.place_tips.copy', content_type: 'text', max_length: 400,
    force: true,
    nl: 'LocalsChoice.nl is geen open lijst. We selecteren lokale plekken met kwaliteit, karakter, service en duidelijke member value.\n\nKen je een restaurant, café, shop, experience of service die volgens jou bij LocalsChoice.nl past? Tip de plek. We bekijken of deze past binnen de Area.',
    en: 'LocalsChoice.nl is not an open list. We select local places with quality, character, service and clear member value.\n\nKnow a restaurant, café, shop, experience or service that you think fits LocalsChoice.nl? Tip the place. We will review whether it fits the Area.',
  },
  {
    key: 'homepage.place_tips.look_label', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Wat we zoeken',
    en: 'What we look for',
  },
  {
    key: 'homepage.place_tips.look_1', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Kwaliteit die klopt',
    en: 'Quality that feels right',
  },
  {
    key: 'homepage.place_tips.look_2', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Service die blijft hangen',
    en: 'Service that stands out',
  },
  {
    key: 'homepage.place_tips.look_3', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Lokaal karakter',
    en: 'Local character',
  },
  {
    key: 'homepage.place_tips.look_4', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Duidelijke member value',
    en: 'Clear member value',
  },
  {
    key: 'homepage.place_tips.cta_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Tip een plek',
    en: 'Tip a place',
  },
  {
    key: 'homepage.place_tips.form_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Tip een plek',
    en: 'Tip a place',
  },
  {
    key: 'homepage.place_tips.form_place_name', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Naam plek',
    en: 'Place name',
  },
  {
    key: 'homepage.place_tips.form_city_area', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Stad of Area',
    en: 'City or Area',
  },
  {
    key: 'homepage.place_tips.form_reason', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Waarom past deze plek bij LocalsChoice.nl?',
    en: 'Why does this place fit LocalsChoice.nl?',
  },
  {
    key: 'homepage.place_tips.form_website', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Website of Instagram (optioneel)',
    en: 'Website or Instagram (optional)',
  },
  {
    key: 'homepage.place_tips.form_tipper_name', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Naam tipper (optioneel)',
    en: 'Tipper name (optional)',
  },
  {
    key: 'homepage.place_tips.form_tipper_email', content_type: 'text', max_length: 60,
    force: true,
    nl: 'E-mail tipper (optioneel)',
    en: 'Tipper email (optional)',
  },
  {
    key: 'homepage.place_tips.form_submit', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Verstuur tip',
    en: 'Send tip',
  },
  {
    key: 'homepage.place_tips.form_success', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Thanks. We hebben je tip ontvangen. LocalsChoice.nl bekijkt of deze plek past binnen de Area.',
    en: 'Thanks. We received your tip. LocalsChoice.nl will review whether this place fits the Area.',
  },

  // ── HOMEPAGE — SECTION 9: WHERE LC GROWS ───────────────────────────────────
  {
    key: 'homepage.areas.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Waar LocalsChoice.nl groeit',
    en: 'Where LocalsChoice.nl grows',
  },
  {
    key: 'homepage.areas.headline', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Live in Haarlem & Coast. Behind the scenes groeit LC verder.',
    en: 'Live in Haarlem & Coast. LC is growing behind the scenes.',
  },
  {
    key: 'homepage.areas.copy', content_type: 'text', max_length: 280,
    force: true,
    nl: 'We selecteren, bezoeken en bereiden lokale plekken voor in nieuwe Areas. Zodra de eerste selectie klopt, revealen we stap voor stap waar LocalsChoice.nl als volgende live gaat.',
    en: 'We select, visit and prepare local places in new Areas before they become visible. Once the first selection is ready, we reveal step by step where LocalsChoice.nl goes live next.',
  },
  {
    key: 'homepage.areas.live_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Nu live',
    en: 'Now live',
  },
  {
    key: 'homepage.areas.behind_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Behind the scenes',
    en: 'Behind the scenes',
  },
  {
    key: 'homepage.areas.cta_locations', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk actieve locaties',
    en: 'View active locations',
  },
  {
    key: 'homepage.areas.cta_tip', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Tip een plek',
    en: 'Tip a place',
  },

  // ── HOMEPAGE — SECTION 11: LOCAL INITIATIVES ────────────────────────────────
  {
    key: 'homepage.initiatives.title', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Lokale waarde gaat verder dan plekken alleen.',
    en: 'Local value goes beyond selected places.',
  },
  {
    key: 'homepage.initiatives.copy', content_type: 'text', max_length: 500,
    force: true,
    nl: 'LocalsChoice.nl draait om sterke lokale zaken, maar een regio wordt ook gemaakt door goede doelen, stichtingen, sportclubs, buurtprojecten, makers en maatschappelijke initiatieven.\n\nDaarom willen we lokale initiatieven kunnen bekijken en waar passend aandacht geven binnen het LC netwerk.\n\nGeen donatieplatform. Geen automatische selectie. Wel meer ruimte voor initiatieven die een Area sterker maken.',
    en: 'LocalsChoice.nl is built around strong local businesses, but a region is also shaped by good causes, foundations, sports clubs, neighbourhood projects, makers and social initiatives.\n\nThat is why we want to review local initiatives and give them attention inside the LC network where it fits.\n\nNot a donation platform. No automatic selection. More space for initiatives that make an Area stronger.',
  },
  {
    key: 'homepage.initiatives.cta_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Tip een initiatief',
    en: 'Tip an initiative',
  },
  {
    key: 'homepage.initiatives.form_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Tip een lokaal initiatief',
    en: 'Tip a local initiative',
  },
  {
    key: 'homepage.initiatives.form_intro', content_type: 'text', max_length: 280,
    force: true,
    nl: 'Ken je een goed doel, stichting, club, buurtproject, maker of maatschappelijke actie die aandacht verdient? Tip het hier. LocalsChoice.nl bekijkt of het past binnen de Area.',
    en: 'Know a good cause, foundation, club, neighbourhood project, maker or social initiative that deserves attention? Tip it here. LocalsChoice.nl will review whether it fits the Area.',
  },
  {
    key: 'homepage.initiatives.form_name', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Naam initiatief',
    en: 'Initiative name',
  },
  {
    key: 'homepage.initiatives.form_city_area', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Stad of Area',
    en: 'City or Area',
  },
  {
    key: 'homepage.initiatives.form_type', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Type initiatief',
    en: 'Type of initiative',
  },
  {
    key: 'homepage.initiatives.form_reason', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Waarom verdient dit initiatief aandacht?',
    en: 'Why does this initiative deserve attention?',
  },
  {
    key: 'homepage.initiatives.form_website', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Website of Instagram (optioneel)',
    en: 'Website or Instagram (optional)',
  },
  {
    key: 'homepage.initiatives.form_tipper_name', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Naam tipper (optioneel)',
    en: 'Tipper name (optional)',
  },
  {
    key: 'homepage.initiatives.form_tipper_email', content_type: 'text', max_length: 60,
    force: true,
    nl: 'E-mail tipper (optioneel)',
    en: 'Tipper email (optional)',
  },
  {
    key: 'homepage.initiatives.form_submit', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Verstuur tip',
    en: 'Send tip',
  },
  {
    key: 'homepage.initiatives.form_success', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Thanks. We hebben je tip ontvangen. LocalsChoice.nl bekijkt of dit initiatief past binnen de Area.',
    en: 'Thanks. We received your tip. LocalsChoice.nl will review whether this initiative fits the Area.',
  },

  // ── ABOUT PAGE (formerly "Why Locals Choice") ───────────────────────────────
  {
    key: 'about.badge', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Over ons', en: 'About',
  },

  // Hero
  {
    key: 'about.hero.title', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Kies wat de locals kiezen.',
    en: 'Choose what locals choose.',
  },
  {
    key: 'about.hero.intro', content_type: 'text', max_length: 320,
    force: true,
    nl: 'LOCALS CHOICE maakt het makkelijker om lokale zaken te ontdekken die het proberen, onthouden en opnieuw bezoeken waard zijn.',
    en: 'LOCALS CHOICE makes it easier to discover local businesses worth trying, remembering and returning to.',
  },
  {
    key: 'about.hero.line_1', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Zorgvuldig geselecteerd. Herkenbaar lokaal.',
    en: 'Carefully selected. Recognisably local.',
  },
  {
    key: 'about.hero.line_2', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Gemaakt voor mensen die beter willen kiezen én ondernemers die kwaliteit leveren.',
    en: 'Created for people who want to make better choices and entrepreneurs who deliver real quality.',
  },
  {
    key: 'about.hero.line_3', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Of je ergens woont, net bent verhuisd, voor werk in de buurt bent of een gebied voor het eerst bezoekt: je vindt sneller de plekken die lokaal echt het kiezen waard zijn.',
    en: 'Whether you live nearby, have just moved, are visiting for work or are discovering an area for the first time, you can quickly find the places genuinely worth choosing.',
  },
  {
    key: 'about.hero.cta_1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ontdek Haarlem & Coast',
    en: 'Explore Haarlem & Coast',
  },
  {
    key: 'about.hero.cta_2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voor ondernemers',
    en: 'For businesses',
  },

  // Why LOCALS CHOICE exists
  {
    key: 'about.why.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Local value should stay local.',
    en: 'Local value should stay local.',
  },
  {
    key: 'about.why.copy_1', content_type: 'text', max_length: 400,
    force: true,
    nl: 'Een goede lokale keuze maken zou eenvoudig moeten zijn.\n\nToch bepalen betaalde zichtbaarheid, eindeloze reviewlijsten en grote platforms steeds vaker wat mensen als eerste zien. Sterke lokale ondernemers blijven soms onopgemerkt, terwijl goede keuzes verdwijnen tussen honderden opties.',
    en: 'Making a good local choice should be simple.\n\nInstead, paid visibility, endless review lists and major platforms increasingly determine what people see first. Strong local businesses can remain unnoticed while the best choices disappear among hundreds of options.',
  },
  {
    key: 'about.why.copy_2', content_type: 'text', max_length: 400,
    force: true,
    nl: 'LOCALS CHOICE ontstond vanuit één eenvoudige overtuiging: lokale kwaliteit verdient het om gevonden te worden.\n\nWe bezoeken zaken, spreken met ondernemers en kijken naar wat een locatie daadwerkelijk bijzonder maakt: kwaliteit, gastvrijheid, karakter, consistentie en lokale betekenis. Niet elke zaak wordt automatisch vermeld — een plek op het platform is niet simpelweg te koop.',
    en: 'LOCALS CHOICE began with one simple belief: local quality deserves to be found.\n\nWe visit businesses, speak with entrepreneurs and look at what genuinely makes a location stand out: quality, hospitality, character, consistency and local significance. Not every business is listed automatically — a place on the platform cannot simply be bought.',
  },
  {
    key: 'about.why.tagline_1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geselecteerd om ontdekt te worden.',
    en: 'Selected to be discovered.',
  },
  {
    key: 'about.why.tagline_2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Goed genoeg om voor terug te komen.',
    en: 'Good enough to return to.',
  },

  // For everyone (locals, newcomers, visitors)
  {
    key: 'about.members.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Voor iedereen',
    en: 'For everyone',
  },
  {
    key: 'about.members.subtitle', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Voor locals én iedereen die een gebied wil ontdekken.',
    en: 'For locals and everyone who wants to discover an area.',
  },
  {
    key: 'about.members.no_1', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Als local — ontdek nieuwe favorieten die je nog niet kende.',
    en: 'As a local — discover new favourites you did not know before.',
  },
  {
    key: 'about.members.no_2', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Als nieuwkomer — leer je omgeving snel kennen.',
    en: 'As a newcomer — get to know your surroundings quickly.',
  },
  {
    key: 'about.members.no_3', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Als bezoeker — vind echt karakter, los van toeristische toplijstjes.',
    en: 'As a visitor — find real character beyond tourist rankings.',
  },
  {
    key: 'about.members.copy_1', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Ook als local ken je lang niet iedere goede zaak in je eigen omgeving. Leer je omgeving kennen, vind betrouwbare lokale adressen en ontdek wat een gebied karakter geeft — zonder toeristische toplijstjes of honderden losse reviews.',
    en: 'Even as a local, you will not know every great business around you. Get to know your surroundings, find reliable local places and give an area its character — without relying on tourist rankings or hundreds of individual reviews.',
  },
  {
    key: 'about.members.copy_2', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Een bezoeker kan een nieuwe klant worden. Een nieuwe klant kan terugkomen. Een terugkerende klant kan uitgroeien tot een echte local.',
    en: 'A visitor can become a new customer. A new customer can return. A returning customer can become a true local.',
  },
  {
    key: 'about.members.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk Benefits van vandaag',
    en: "View today's Benefits",
  },

  // For businesses
  {
    key: 'about.business.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Voor ondernemers',
    en: 'For businesses',
  },
  {
    key: 'about.business.subtitle', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Gebouwd mét lokale ondernemers.',
    en: 'Built with local entrepreneurs.',
  },
  {
    key: 'about.business.copy_1', content_type: 'text', max_length: 300,
    force: true,
    nl: 'LOCALS CHOICE is niet vanachter een bureau voor ondernemers bedacht. Het platform is ontwikkeld en wordt verder gebouwd met hun ervaringen, uitdagingen en ideeën als belangrijke basis.',
    en: 'LOCALS CHOICE was not created for entrepreneurs from behind a desk. The platform has been developed and continues to evolve with their experiences, challenges and ideas as an important foundation.',
  },
  {
    key: 'about.business.no_1', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Niet als een platform dat ondernemers dwingt tot voortdurend korting.',
    en: 'Not a platform that forces constant discounts.',
  },
  {
    key: 'about.business.no_2', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Niet als een model dat standaard meeverdient aan elke transactie.',
    en: 'Not a model that takes a share of every transaction.',
  },
  {
    key: 'about.business.no_3', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Geen betaalde ranking als basis voor zichtbaarheid.',
    en: 'No paid ranking as the basis for visibility.',
  },
  {
    key: 'about.business.no_4', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Niet nóg een kanaal dat vooral extra werk oplevert.',
    en: 'Not another channel that mainly creates extra work.',
  },
  {
    key: 'about.business.copy_2', content_type: 'text', max_length: 300,
    force: true,
    nl: 'LOCALS CHOICE helpt ondernemers om beter gevonden te worden door passende klanten onder locals, nieuwkomers en bezoekers, met meer mogelijkheden om loyale klanten te herkennen, te belonen en terugkeer te stimuleren.',
    en: 'LOCALS CHOICE helps entrepreneurs become more visible to the right customers among locals, newcomers and visitors, with more opportunities to recognise and reward loyal customers and encourage return visits.',
  },
  {
    key: 'about.business.copy_3', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Je houdt controle over je eigen aanbod en klantrelaties. Een platform voor lokale waarde moet ook waarde leveren aan de ondernemers die het mogelijk maken.',
    en: 'You retain control over your own offering and customer relationships. A platform for local value must also deliver value to the entrepreneurs who make it possible.',
  },
  {
    key: 'about.business.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Sluit je aan als ondernemer',
    en: 'Join as a business',
  },

  // Less searching. Better local choices.
  {
    key: 'about.different.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Minder zoeken. Beter lokaal kiezen.',
    en: 'Less searching. Better local choices.',
  },
  {
    key: 'about.different.card_1_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Ontdek met vertrouwen',
    en: 'Discover with confidence',
  },
  {
    key: 'about.different.card_1_copy', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Vind zorgvuldig geselecteerde restaurants, winkels, ervaringen en dienstverleners zonder eerst honderden reviews te vergelijken.',
    en: 'Find carefully selected restaurants, shops, experiences and service providers without comparing hundreds of reviews first.',
  },
  {
    key: 'about.different.card_2_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Krijg meer uit lokaal kiezen',
    en: 'Get more from choosing local',
  },
  {
    key: 'about.different.card_2_copy', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Members ontvangen toegang tot relevante Benefits bij deelnemende zaken, als extra waardering voor proberen, kiezen en terugkomen.',
    en: 'Members receive access to relevant Benefits at participating businesses — extra appreciation for trying, choosing and returning.',
  },
  {
    key: 'about.different.card_3_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Bouw je eigen lokale netwerk',
    en: 'Build your own local network',
  },
  {
    key: 'about.different.card_3_copy', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Ontdek nieuwe favorieten, bewaar de zaken die bij je passen en zie waar je steeds opnieuw voor kiest.',
    en: 'Discover new favourites, save the businesses that suit you and see which places you continue to choose.',
  },
  {
    key: 'about.different.card_4_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Steun kwaliteit dichtbij',
    en: 'Support quality nearby',
  },
  {
    key: 'about.different.card_4_copy', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Iedere bewuste lokale keuze helpt ondernemers, winkelstraten en plekken met een eigen karakter sterker te maken.',
    en: 'Every conscious local choice helps strengthen entrepreneurs, shopping streets and places with a character of their own.',
  },

  // Final CTA
  {
    key: 'about.final.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Ontdek een gebied zoals de locals het kennen.',
    en: 'Discover an area as locals know it.',
  },
  {
    key: 'about.final.copy', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Vind nieuwe favorieten. Kies met vertrouwen, ook wanneer je ergens nieuw bent. Keer terug naar zaken die kwaliteit leveren. Help lokale waarde lokaal te houden.',
    en: 'Find new favourites. Choose with confidence, even when you are somewhere new. Return to businesses that deliver quality. Help keep local value local.',
  },
  {
    key: 'about.final.cta_1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ontdek de selectie',
    en: 'Explore the selection',
  },
  {
    key: 'about.final.cta_2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk of je zaak past',
    en: 'See if your business fits',
  },

  // ── CHECKOUT PAGE ───────────────────────────────────────────────────────────
  {
    key:          'checkout.hero.title',
    content_type: 'text',
    max_length:   80,
    nl:           'Voltooi je lidmaatschap',
    en:           'Complete Your membership',
  },
  {
    key:          'checkout.hero.subtitle',
    content_type: 'text',
    max_length:   160,
    nl:           'Je digitale pas wordt direct geactiveerd na een succesvolle betaling.',
    en:           'Your Digital pass will be activated immediately after successful payment.',
  },
  {
    key:          'checkout.form.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Klantgegevens',
    en:           'Customer Information',
  },
  {
    key:          'checkout.form.name_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Volledige naam',
    en:           'Full name',
  },
  {
    key:          'checkout.form.name_placeholder',
    content_type: 'text',
    max_length:   60,
    nl:           'Voer je volledige naam in',
    en:           'Enter your full name',
  },
  {
    key:          'checkout.form.email_label',
    content_type: 'text',
    max_length:   40,
    nl:           'E-mailadres',
    en:           'Email Address',
  },
  {
    key:          'checkout.form.email_placeholder',
    content_type: 'text',
    max_length:   60,
    nl:           'Voer je e-mailadres in',
    en:           'Enter your email address',
  },
  {
    key:          'checkout.form.phone_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Telefoonnummer',
    en:           'Phone Number',
  },
  {
    key:          'checkout.form.phone_placeholder',
    content_type: 'text',
    max_length:   40,
    nl:           '+31 6 00000000',
    en:           '+1 9475893022',
  },
  {
    key:          'checkout.form.referral_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Verwijzingscode',
    en:           'Referral Code',
  },
  {
    key:          'checkout.form.referral_placeholder',
    content_type: 'text',
    max_length:   60,
    nl:           'Voer verwijzingscode in',
    en:           'Enter referral code',
  },
  {
    key:          'checkout.form.payment_title',
    content_type: 'text',
    max_length:   60,
    nl:           'Betaalmethode',
    en:           'Payment Method',
  },
  {
    key:          'checkout.success.title',
    content_type: 'text',
    max_length:   80,
    nl:           'Je lidmaatschap is klaar',
    en:           'Your membership is ready',
  },
  {
    key:          'checkout.success.subtitle',
    content_type: 'text',
    max_length:   160,
    nl:           'Je digitale pas is geactiveerd en naar je e-mail gestuurd.',
    en:           'Your digital pass has been activated and sent to your email.',
  },
  {
    key:          'checkout.success.pass_id_label',
    content_type: 'text',
    max_length:   20,
    nl:           'Pas ID:',
    en:           'Pass ID:',
  },
  {
    key:          'checkout.success.inbox_note',
    content_type: 'text',
    max_length:   120,
    nl:           'Controleer je inbox voor je beveiligde Mijn Pas-link.',
    en:           'Check your inbox for your secure My Pass link.',
  },
  {
    key:          'checkout.success.cta_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Ga naar mijn pas',
    en:           'Go To My Pass',
  },
  {
    key:          'checkout.success.how_to_label',
    content_type: 'text',
    max_length:   60,
    nl:           'Hoe gebruik ik mijn pas?',
    en:           'How to Use Your Pass',
  },
  {
    key:          'checkout.summary.change_pass_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Pas wijzigen',
    en:           'Change Pass',
  },
  {
    key:          'checkout.summary.original_price_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Originele prijs',
    en:           'Original Price',
  },
  {
    key:          'checkout.summary.discount_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Verwijzingskorting',
    en:           'Referral Discount',
  },
  {
    key:          'checkout.summary.total_label',
    content_type: 'text',
    max_length:   20,
    nl:           'Totaal',
    en:           'Total',
  },
  {
    key:          'checkout.summary.cta_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Betaling voltooien',
    en:           'Complete Payment',
  },
  {
    key: 'checkout.summary.badge_featured', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Meest gekozen', en: 'Most chosen',
  },
  {
    key: 'checkout.form.payment_note', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Je wordt doorgestuurd naar een beveiligde Mollie-checkoutpagina om te betalen.',
    en: 'You will be redirected to a secure Mollie checkout page to complete payment.',
  },
  {
    key: 'checkout.terms.agree_prefix', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ik ga akkoord met de', en: 'I agree to the',
  },
  {
    key: 'checkout.terms.link_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Algemene Voorwaarden', en: 'Terms & Conditions',
  },
  {
    key: 'checkout.pay.loading_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Doorsturen naar betaling…', en: 'Redirecting to payment…',
  },
  {
    key: 'checkout.errors.generic', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Er is iets misgegaan. Probeer het opnieuw.',
    en: 'Something went wrong. Please try again.',
  },
  {
    key: 'checkout.errors.name_required', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Volledige naam is verplicht', en: 'Full name is required',
  },
  {
    key: 'checkout.errors.email_required', content_type: 'text', max_length: 60,
    force: true,
    nl: 'E-mailadres is verplicht', en: 'Email address is required',
  },
  {
    key: 'checkout.errors.terms_required', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Je moet akkoord gaan met de algemene voorwaarden',
    en: 'You must accept the terms & conditions',
  },
  {
    key: 'checkout.errors.invalid_code', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ongeldige code', en: 'Invalid code',
  },

  // ── PASSES PAGE — SELECT (mobile choose-a-pass screen) ──────────────────────
  // NOTE: replaces the old passes.hero.* / passes.trust.* keys, which belonged
  // to the desktop hero + trust-strip sections removed in the redesign.
  {
    key: 'passes.select.header_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Mijn Pass',
    en: 'My Pass',
  },
  {
    key: 'passes.select.subtitle', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Kies je pass',
    en: 'Choose your pass',
  },
  {
    key: 'passes.select.feature_1', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Directe Benefits bij lokale plekken',
    en: 'Direct Benefits at local venues',
  },
  {
    key: 'passes.select.feature_2', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Scan QR op locatie',
    en: 'Scan QR on location',
  },
  {
    key: 'passes.select.feature_3', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Order Direct zonder commissie',
    en: 'Order Direct with no commission',
  },
  {
    key: 'passes.select.feature_4', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Unieke lokale Experiences',
    en: 'Unique local Experiences',
  },
  {
    key: 'passes.select.feature_5', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Ondersteun lokale ondernemers',
    en: 'Support local businesses',
  },
  {
    key: 'passes.select.badge_active', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Actief', en: 'Currently active',
  },
  {
    key: 'passes.select.badge_featured', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Meest gekozen', en: 'Most chosen',
  },
  {
    key: 'passes.select.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk en koop pass', en: 'View and buy pass',
  },
  {
    key: 'passes.select.existing_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Heb je al een pass?', en: 'Already have a pass?',
  },
  {
    key: 'passes.select.existing_sub', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Bekijk je pass details of gebruik Benefits.',
    en: 'View your pass details or use Benefits.',
  },
  {
    key: 'passes.select.existing_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Naar mijn pass', en: 'Go to my pass',
  },

  // ── HOMEPAGE — SEARCH (Step 1: location) ─────────────────────────────────────
  {
    key:          'homepage.search.placeholder',
    content_type: 'text',
    max_length:   60,
    force:        true,
    nl:           'Vul adres, postcode of plaats in',
    en:           'Enter address, postcode or place',
  },
  {
    key:          'homepage.search.area_label',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Gebied (LC-area)',
    en:           'Area',
  },
  {
    key:          'homepage.search.city_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Plaats (optioneel)',
    en:           'City',
  },
  {
    key:          'homepage.search.all_cities_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Alle plaatsen',
    en:           'All cities',
  },
  {
    key:          'homepage.search.manual_divider',
    content_type: 'text',
    max_length:   40,
    nl:           'of kies handmatig',
    en:           'or choose manually',
  },
  {
    key:          'homepage.search.info_hint',
    content_type: 'text',
    max_length:   120,
    nl:           'We tonen resultaten op basis van je locatie, gebied en plaats.',
    en:           "We'll show results based on your location, area and city.",
  },
  {
    key:          'homepage.search.area_picker_title',
    content_type: 'text',
    max_length:   40,
    nl:           'Kies een gebied',
    en:           'Choose an area',
  },
  {
    key:          'homepage.search.city_picker_title',
    content_type: 'text',
    max_length:   40,
    nl:           'Kies een stad',
    en:           'Choose a city',
  },

  // ── HOMEPAGE — ACTIONS ("Wat wil je lokaal doen?") ──────────────────────────
  {
    key:          'homepage.actions.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Wat wil je lokaal doen?',
    en:           'What do you want to do locally?',
  },
  {
    key:          'homepage.actions.cta_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Bekijk alles',
    en:           'View all',
  },
  // NOTE: card copy keys below are `actions.<category-slug>_title` / `_desc` — the slug
  // is whatever GET /api/categories returns (see LocalDiscoverySection.js's doActions),
  // not the old food_delivery/dine_in/pick_up fulfilment-style naming this replaces.
  {
    key:          'homepage.actions.groceries_title',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Boodschappen',
    en:           'Groceries',
  },
  {
    key:          'homepage.actions.groceries_desc',
    content_type: 'text',
    max_length:   80,
    force:        true,
    nl:           'Favoriete adressen voor elke dag',
    en:           'Favourite places for everyday essentials',
  },
  {
    key:          'homepage.actions.food_title',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Eten & Drinken',
    en:           'Eat & Drink',
  },
  {
    key:          'homepage.actions.food_desc',
    content_type: 'text',
    max_length:   80,
    force:        true,
    nl:           'Plekken waar je graag terugkomt',
    en:           'Places worth coming back to',
  },
  {
    key:          'homepage.actions.experiences_title',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Ervaringen',
    en:           'Experiences',
  },
  {
    key:          'homepage.actions.experiences_desc',
    content_type: 'text',
    max_length:   80,
    force:        true,
    nl:           'Uitjes die je bijblijven',
    en:           'Moments that stay with you',
  },
  {
    key:          'homepage.actions.services_title',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Diensten',
    en:           'Services',
  },
  {
    key:          'homepage.actions.services_desc',
    content_type: 'text',
    max_length:   80,
    force:        true,
    nl:           'Vakmensen die hun vak verstaan',
    en:           'Professionals who know their craft',
  },

  // ── HOMEPAGE — CONTEXT (Step 3: fulfilment, Groceries / Eat & Drink only) ───
  // Keyed by fulfilmentGroup ("groceries" / "eatDrink" — see LocalDiscoverySection.js's
  // FULFILMENT_BY_CATEGORY) since each category has its own title/subtitle and per-option
  // wording (e.g. "Pickup" reads differently for Groceries vs. Eat & Drink).
  {
    key:          'homepage.context.groceries_title',
    content_type: 'text',
    max_length:   80,
    nl:           'Hoe wil je je boodschappen ontvangen?',
    en:           'How would you like to receive your groceries?',
  },
  {
    key:          'homepage.context.groceries_subtitle',
    content_type: 'text',
    max_length:   80,
    nl:           'Kies wat het beste bij jou past.',
    en:           'Choose what works best for you.',
  },
  {
    key:          'homepage.context.groceries_delivery_title',
    content_type: 'text',
    max_length:   40,
    nl:           'Bezorging',
    en:           'Delivery',
  },
  {
    key:          'homepage.context.groceries_delivery_desc',
    content_type: 'text',
    max_length:   80,
    nl:           'Bezorgd op jouw adres',
    en:           'Delivered to your address',
  },
  {
    key:          'homepage.context.groceries_pickup_title',
    content_type: 'text',
    max_length:   40,
    nl:           'Afhalen',
    en:           'Pickup',
  },
  {
    key:          'homepage.context.groceries_pickup_desc',
    content_type: 'text',
    max_length:   80,
    nl:           'Bestellen en ophalen bij de locatie',
    en:           'Order and collect at the location',
  },
  {
    key:          'homepage.context.eatDrink_title',
    content_type: 'text',
    max_length:   80,
    nl:           'Hoe wil je eten of drinken?',
    en:           'How would you like to eat or drink?',
  },
  {
    key:          'homepage.context.eatDrink_subtitle',
    content_type: 'text',
    max_length:   80,
    nl:           'Kies wat past bij jouw moment.',
    en:           'Choose what suits your moment.',
  },
  {
    key:          'homepage.context.eatDrink_dine_in_title',
    content_type: 'text',
    max_length:   40,
    nl:           'Op locatie',
    en:           'On location',
  },
  {
    key:          'homepage.context.eatDrink_dine_in_desc',
    content_type: 'text',
    max_length:   80,
    nl:           'Eten of drinken bij de zaak',
    en:           'Eat or drink at the venue',
  },
  {
    key:          'homepage.context.eatDrink_pickup_title',
    content_type: 'text',
    max_length:   40,
    nl:           'Afhalen',
    en:           'Pickup',
  },
  {
    key:          'homepage.context.eatDrink_pickup_desc',
    content_type: 'text',
    max_length:   80,
    nl:           'Bestellen en zelf ophalen',
    en:           'Order and collect it yourself',
  },
  {
    key:          'homepage.context.eatDrink_delivery_title',
    content_type: 'text',
    max_length:   40,
    nl:           'Bezorgen',
    en:           'Delivery',
  },
  {
    key:          'homepage.context.eatDrink_delivery_desc',
    content_type: 'text',
    max_length:   80,
    nl:           'Bezorgd op jouw adres',
    en:           'Delivered to your address',
  },

  // ── HOMEPAGE — TODAY'S BENEFITS ("Vandaag te gebruiken") ────────────────────
  {
    key:          'homepage.todays_benefits.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Vandaag te gebruiken',
    en:           'Usable today',
  },
  {
    key:          'homepage.todays_benefits.cta_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Bekijk alle Benefits',
    en:           'View all Benefits',
  },
  {
    key:          'homepage.todays_benefits.valid_until_prefix',
    content_type: 'text',
    max_length:   40,
    nl:           'Geldig tot',
    en:           'Valid until',
  },

  // ── HOMEPAGE — SPOTLIGHT ("Benefit of the Week") ────────────────────────────
  {
    key:          'homepage.spotlight.title',
    content_type: 'text',
    max_length:   60,
    force:        true,
    nl:           'Benefit van de Week',
    en:           'Benefit of the Week',
  },

  // ── HOMEPAGE — LOCATIONS ("Geselecteerde plekken") ──────────────────────────
  {
    key:          'homepage.locations.title',
    content_type: 'text',
    max_length:   60,
    force:        true,
    nl:           'Geselecteerde plekken',
    en:           'Selected places',
  },
  {
    key:          'homepage.locations.cta_label',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Bekijk alle plekken',
    en:           'View all places',
  },

  // ── HOMEPAGE — PASSES ───────────────────────────────────────────────────────
  {
    key:          'homepage.passes.title',
    content_type: 'text',
    max_length:   100,
    force:        true,
    nl:           'Unlock member Choices bij geselecteerde lokale plekken.',
    en:           'Unlock member Choices at selected local places.',
  },
  {
    key:          'homepage.passes.subtitle',
    content_type: 'text',
    max_length:   160,
    force:        true,
    nl:           'Kies je pas en krijg toegang tot exclusieve member value.',
    en:           'Choose your pass and get access to exclusive member value.',
  },
  {
    key:          'homepage.passes.includes_title',
    content_type: 'text',
    max_length:   40,
    nl:           'Wat je krijgt',
    en:           'What you get',
  },
  {
    key:          'homepage.passes.include_1',
    content_type: 'text',
    max_length:   60,
    nl:           'Toegang tot member Choices',
    en:           'Access member Choices',
  },
  {
    key:          'homepage.passes.include_2',
    content_type: 'text',
    max_length:   60,
    nl:           'Gebruik bij geselecteerde lokale plekken',
    en:           'Use at selected local places',
  },
  {
    key:          'homepage.passes.include_3',
    content_type: 'text',
    max_length:   60,
    nl:           'Scan op locatie',
    en:           'Scan on location',
  },
  {
    key:          'homepage.passes.include_4',
    content_type: 'text',
    max_length:   60,
    nl:           'Bestel direct waar beschikbaar',
    en:           'Order direct where available',
  },
  {
    key:          'homepage.passes.include_5',
    content_type: 'text',
    max_length:   60,
    nl:           'Boek direct waar beschikbaar',
    en:           'Book direct where available',
  },
  {
    key:          'homepage.passes.include_6',
    content_type: 'text',
    max_length:   60,
    nl:           'Reserveer Choices in jouw regio',
    en:           'Reserve Choices in your area',
  },

  // ── HOMEPAGE — DIFFERENTIATORS ("Waarom LOCALS CHOICE anders is") ───────────
  {
    key:          'homepage.differentiators.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Waarom LOCALS CHOICE anders is',
    en:           'Why LOCALS CHOICE is different',
  },
  {
    key:          'homepage.differentiators.card_1_title',
    content_type: 'text',
    max_length:   60,
    nl:           'Geen random dealplatform',
    en:           'Not a random deal platform',
  },
  {
    key:          'homepage.differentiators.card_1_desc',
    content_type: 'text',
    max_length:   160,
    nl:           'We selecteren op karakter, kwaliteit en lokale waardering.',
    en:           'We select for character, quality and local appreciation.',
  },
  {
    key:          'homepage.differentiators.card_2_title',
    content_type: 'text',
    max_length:   60,
    nl:           'Geen betaalde ranking noise',
    en:           'No paid ranking noise',
  },
  {
    key:          'homepage.differentiators.card_2_desc',
    content_type: 'text',
    max_length:   160,
    nl:           'Geen plekken die omhoog betalen. Alleen puur op relevantie en waarde.',
    en:           'No places pay to rank higher. Purely on relevance and value.',
  },
  {
    key:          'homepage.differentiators.card_3_title',
    content_type: 'text',
    max_length:   60,
    nl:           'Geen platformcommissie',
    en:           'No platform commission',
  },
  {
    key:          'homepage.differentiators.card_3_desc',
    content_type: 'text',
    max_length:   200,
    nl:           'Op directe bestellingen of reserveringen via eigen kanalen. Meer lokale waarde voor ondernemers.',
    en:           'On direct orders or bookings through their own channels. More local value for businesses.',
  },
  {
    key:          'homepage.differentiators.card_4_title',
    content_type: 'text',
    max_length:   60,
    nl:           'Wel echte Benefits',
    en:           'Real Benefits, though',
  },
  {
    key:          'homepage.differentiators.card_4_desc',
    content_type: 'text',
    max_length:   160,
    nl:           'Eerlijke voordelen voor members bij plekken die wij vertrouwen.',
    en:           'Fair benefits for members at places we trust.',
  },
  {
    key:          'homepage.differentiators.cta_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Waarom LC bestaat',
    en:           'Why LC exists',
  },

  // ── HOMEPAGE — REFERRAL (dummy, no backend wiring yet) ──────────────────────
  {
    key:          'homepage.referral.title',
    content_type: 'text',
    max_length:   80,
    nl:           'Neem iemand mee in beter lokaal kiezen.',
    en:           'Bring someone along to choose local better.',
  },
  {
    key:          'homepage.referral.desc',
    content_type: 'text',
    max_length:   160,
    nl:           'Geef korting. Verdien credits. Laat lokale waarde verder groeien.',
    en:           'Give a discount. Earn credits. Help local value keep growing.',
  },
  {
    key:          'homepage.referral.cta_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Deel invite',
    en:           'Share invite',
  },

  // ── HOMEPAGE — EXPANSION ("start in Haarlem & Coast") ───────────────────────
  {
    key:          'homepage.expansion.title',
    content_type: 'text',
    max_length:   80,
    nl:           'LOCALS CHOICE start in Haarlem & Coast.',
    en:           'LOCALS CHOICE starts in Haarlem & Coast.',
  },
  {
    key:          'homepage.expansion.desc',
    content_type: 'text',
    max_length:   160,
    nl:           'Nieuwe areas volgen stap voor stap met geselecteerde lokale plekken.',
    en:           'New areas follow step by step with selected local places.',
  },
  {
    key:          'homepage.expansion.link_roadmap',
    content_type: 'text',
    max_length:   40,
    nl:           'Bekijk roadmap',
    en:           'View roadmap',
  },
  {
    key:          'homepage.expansion.link_partners',
    content_type: 'text',
    max_length:   40,
    nl:           'Voor ondernemers',
    en:           'For businesses',
  },
  {
    key:          'homepage.expansion.link_faq',
    content_type: 'text',
    max_length:   20,
    nl:           'FAQ',
    en:           'FAQ',
  },

  // ── CONTACT PAGE ────────────────────────────────────────────────────────────
  {
    key:          'contact.hero.badge',
    content_type: 'text',
    max_length:   40,
    nl:           'Contact',
    en:           'Contact',
  },
  {
    key:          'contact.hero.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Neem contact op',
    en:           'Contact Us',
  },
  {
    key:          'contact.hero.subtitle',
    content_type: 'text',
    max_length:   160,
    nl:           'Neem contact op met ons team voor zakelijke vragen of algemene vragen.',
    en:           'Get in touch with our team, business inquiries, or general questions.',
  },
  {
    key:          'contact.form.name_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Naam',
    en:           'Name',
  },
  {
    key:          'contact.form.name_placeholder',
    content_type: 'text',
    max_length:   40,
    nl:           'Jan',
    en:           'John',
  },
  {
    key:          'contact.form.fullname_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Volledige naam',
    en:           'Full name',
  },
  {
    key:          'contact.form.fullname_placeholder',
    content_type: 'text',
    max_length:   60,
    nl:           'Jan de Vries',
    en:           'John Smith',
  },
  {
    key:          'contact.form.email_label',
    content_type: 'text',
    max_length:   40,
    nl:           'E-mailadres',
    en:           'Email Address',
  },
  {
    key:          'contact.form.email_placeholder',
    content_type: 'text',
    max_length:   60,
    nl:           'jan@gmail.com',
    en:           'abc@gmail.com',
  },
  {
    key:          'contact.form.phone_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Telefoonnummer',
    en:           'Phone Number',
  },
  {
    key:          'contact.form.phone_placeholder',
    content_type: 'text',
    max_length:   40,
    nl:           '+31 6 00000000',
    en:           '+1 2938579403',
  },
  {
    key:          'contact.form.message_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Jouw bericht',
    en:           'Your Message',
  },
  {
    key:          'contact.form.submit_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Bericht versturen',
    en:           'Send Message',
  },

  // ── HOW IT WORKS — PAGE (definitieve versie) ────────────────────────────────
  // Hero
  {
    key: 'how_it_works.hero.badge', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Proces', en: 'Process',
  },
  {
    key: 'how_it_works.hero.title', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Zo werkt LOCALS CHOICE',
    en: 'How LOCALS CHOICE works',
  },
  {
    key: 'how_it_works.hero.subtitle', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Ontdek geselecteerde lokale plekken, kies een Benefit en gebruik je pass wanneer de Benefit geldig is.',
    en: 'Discover selected local places, choose a Benefit and use your pass when the Benefit is valid.',
  },
  {
    key: 'how_it_works.hero.line_1', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Je kiest eerst je Area en City.',
    en: 'First choose your Area and City.',
  },
  {
    key: 'how_it_works.hero.line_2', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Daarna ontdek je Locations met echte Benefits.',
    en: 'Then discover Locations with real Benefits.',
  },
  {
    key: 'how_it_works.hero.line_3', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Je pass staat klaar na aankoop.',
    en: 'Your pass is ready after purchase.',
  },
  {
    key: 'how_it_works.hero.line_4', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Je looptijd start pas bij je eerste geldige QR scan op een geselecteerde Location.',
    en: 'Your validity period starts with your first valid QR scan at a selected Location.',
  },
  {
    key: 'how_it_works.hero.cta_1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ontdek Benefits', en: 'Discover Benefits',
  },
  {
    key: 'how_it_works.hero.cta_2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk Membership Pass', en: 'View Membership Pass',
  },

  // 1. Discover
  {
    key: 'how_it_works.discover.badge', content_type: 'text', max_length: 40,
    force: true,
    nl: '1. Ontdek', en: '1. Discover',
  },
  {
    key: 'how_it_works.discover.title', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Vind geselecteerde Locations en Benefits',
    en: 'Find selected Locations and Benefits',
  },
  {
    key: 'how_it_works.discover.copy', content_type: 'text', max_length: 300,
    force: true,
    nl: 'In Discover zie je lokale plekken binnen jouw Area en City. Elke Location is geselecteerd op karakter, kwaliteit en lokale waardering. Elke Benefit laat direct zien:',
    en: 'In Discover, you see local places within your Area and City. Each Location is selected for character, quality and local appreciation. Each Benefit clearly shows:',
  },
  {
    key: 'how_it_works.discover.point_1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Wat je krijgt', en: 'What you get',
  },
  {
    key: 'how_it_works.discover.point_2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Wanneer het geldig is', en: 'When it is valid',
  },
  {
    key: 'how_it_works.discover.point_3', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Welke voorwaarde geldt', en: 'Which condition applies',
  },
  {
    key: 'how_it_works.discover.point_4', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Welke actie je moet volgen', en: 'Which action to follow',
  },
  {
    key: 'how_it_works.discover.types_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Benefit types', en: 'Benefit types',
  },
  {
    key: 'how_it_works.discover.type_1_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'INSTANT', en: 'INSTANT',
  },
  {
    key: 'how_it_works.discover.type_1_body', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Direct voordeel tijdens je bezoek.',
    en: 'Direct value during your visit.',
  },
  {
    key: 'how_it_works.discover.type_2_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'LOYALTY', en: 'LOYALTY',
  },
  {
    key: 'how_it_works.discover.type_2_body', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Waarde voor terugkomen, direct bestellen, volgen, reviewen of lokaal supporten.',
    en: 'Value for coming back, ordering direct, following, reviewing or supporting local.',
  },
  {
    key: 'how_it_works.discover.type_3_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'UNLOCK', en: 'UNLOCK',
  },
  {
    key: 'how_it_works.discover.type_3_body', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Vrijspelen na bezoek, besteding of actie.',
    en: 'Unlock after a visit, spend or action.',
  },
  {
    key: 'how_it_works.discover.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk Benefits van vandaag', en: "View today's Benefits",
  },

  // 2. Choose your pass
  {
    key: 'how_it_works.pass.badge', content_type: 'text', max_length: 40,
    force: true,
    nl: '2. Kies je pass', en: '2. Choose your pass',
  },
  {
    key: 'how_it_works.pass.title', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Kies de pass die bij je past',
    en: 'Choose the pass that fits you',
  },
  {
    key: 'how_it_works.pass.intro', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Voor member Benefits heb je een Membership Pass nodig.',
    en: 'You need a Membership Pass for member Benefits.',
  },
  {
    key: 'how_it_works.pass.duration_1_label', content_type: 'text', max_length: 40,
    force: true,
    nl: '3 dagen', en: '3 days',
  },
  {
    key: 'how_it_works.pass.duration_1_body', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Laagdrempelig proberen.', en: 'A simple way to try it.',
  },
  {
    key: 'how_it_works.pass.duration_2_label', content_type: 'text', max_length: 40,
    force: true,
    nl: '3 weken', en: '3 weeks',
  },
  {
    key: 'how_it_works.pass.duration_2_body', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Meer tijd om meerdere plekken te ontdekken.',
    en: 'More time to discover multiple places.',
  },
  {
    key: 'how_it_works.pass.duration_3_label', content_type: 'text', max_length: 40,
    force: true,
    nl: '3 maanden', en: '3 months',
  },
  {
    key: 'how_it_works.pass.duration_3_body', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Beste waarde.', en: 'Best value.',
  },
  {
    key: 'how_it_works.pass.copy', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Na aankoop staat je pass klaar in je account. Je verliest geen dagen voordat je hem gebruikt. Je looptijd start pas bij je eerste geldige QR scan op een geselecteerde Location.',
    en: 'After purchase, your pass is ready in your account. You do not lose days before you use it. Your validity period starts with your first valid QR scan at a selected Location.',
  },
  {
    key: 'how_it_works.pass.valid_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Een geldige QR scan betekent:', en: 'A valid QR scan means:',
  },
  {
    key: 'how_it_works.pass.valid_1', content_type: 'text', max_length: 60,
    force: true,
    nl: 'De QR hoort bij de juiste Location',
    en: 'The QR belongs to the correct Location',
  },
  {
    key: 'how_it_works.pass.valid_2', content_type: 'text', max_length: 60,
    force: true,
    nl: 'De gekozen Benefit is actief', en: 'The selected Benefit is active',
  },
  {
    key: 'how_it_works.pass.valid_3', content_type: 'text', max_length: 60,
    force: true,
    nl: 'De Benefit is geldig op dat moment', en: 'The Benefit is valid at that moment',
  },
  {
    key: 'how_it_works.pass.valid_4', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Je pass is klaar voor gebruik', en: 'Your pass is ready to use',
  },
  {
    key: 'how_it_works.pass.valid_5', content_type: 'text', max_length: 80,
    force: true,
    nl: 'De scan wordt succesvol verstuurd als aanvraag',
    en: 'The scan is successfully sent as a request',
  },
  {
    key: 'how_it_works.pass.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Kies je pass', en: 'Choose your pass',
  },

  // 3. Use your Benefit
  {
    key: 'how_it_works.use.badge', content_type: 'text', max_length: 40,
    force: true,
    nl: '3. Gebruik je Benefit', en: '3. Use your Benefit',
  },
  {
    key: 'how_it_works.use.title', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Open de Benefit en volg de actie op de kaart',
    en: 'Open the Benefit and follow the action on the card',
  },
  {
    key: 'how_it_works.use.scan_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Scan QR', en: 'Scan QR',
  },
  {
    key: 'how_it_works.use.scan_sub', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Gebruik op locatie.', en: 'Use it at the Location.',
  },
  {
    key: 'how_it_works.use.scan_body', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Open de Benefit, scan de QR code bij de Location en verstuur je aanvraag. De aanvraag krijgt eerst de status Pending. De ondernemer bevestigt of weigert de aanvraag. Pas na bevestiging telt de Benefit als gebruikt.',
    en: 'Open the Benefit, scan the QR code at the Location and send your request. The request first becomes Pending. The business confirms or rejects the request. Only after confirmation does the Benefit count as used.',
  },
  {
    key: 'how_it_works.use.order_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Order Direct', en: 'Order Direct',
  },
  {
    key: 'how_it_works.use.order_sub', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Ga naar het directe bestelkanaal van de ondernemer.',
    en: "Go to the business's direct order channel.",
  },
  {
    key: 'how_it_works.use.order_body', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Order Direct opent een extern of direct kanaal. Dit telt als activiteit, niet automatisch als gebruikte Benefit.',
    en: 'Order Direct opens an external or direct channel. This counts as activity, not automatically as a used Benefit.',
  },
  {
    key: 'how_it_works.use.book_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Book Direct', en: 'Book Direct',
  },
  {
    key: 'how_it_works.use.book_sub', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Ga naar het directe reserveringskanaal van de ondernemer.',
    en: "Go to the business's direct booking channel.",
  },
  {
    key: 'how_it_works.use.book_body', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Book Direct opent een extern of direct kanaal. Dit telt als activiteit, niet automatisch als gebruikte Benefit.',
    en: 'Book Direct opens an external or direct channel. This counts as activity, not automatically as a used Benefit.',
  },
  {
    key: 'how_it_works.use.warning_q', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Klik je buiten de geldige tijd?', en: 'Click outside the valid time?',
  },
  {
    key: 'how_it_works.use.warning_a', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Dan tonen we eerst een waarschuwing.', en: 'We show a warning first.',
  },
  {
    key: 'how_it_works.use.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Gebruik Benefits', en: 'Use Benefits',
  },

  // Final CTA
  {
    key: 'how_it_works.final.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Klaar om beter lokaal te kiezen?',
    en: 'Ready to choose better local?',
  },
  {
    key: 'how_it_works.final.copy', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Ontdek Benefits bij geselecteerde Locations in Haarlem & Coast.',
    en: 'Discover Benefits at selected Locations in Haarlem & Coast.',
  },
  {
    key: 'how_it_works.final.cta_1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ontdek Benefits', en: 'Discover Benefits',
  },
  {
    key: 'how_it_works.final.cta_2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Kies je Membership Pass', en: 'Choose your Membership Pass',
  },

  // ── BENEFITS PAGE ───────────────────────────────────────────────────────────
  {
    key:          'benefits.hero.badge',
    content_type: 'text',
    max_length:   40,
    nl:           'Voordelen',
    en:           'Benefits',
  },
  {
    key:          'benefits.hero.title',
    content_type: 'text',
    max_length:   80,
    nl:           'Ledenvoordelen',
    en:           'Member Benefits',
  },
  {
    key:          'benefits.hero.subtitle',
    content_type: 'text',
    max_length:   200,
    nl:           'Ontgrendel exclusieve beloningen, lokale ervaringen en premium ledenvoordelen met je Locals Choice pas.',
    en:           'Unlock exclusive rewards, local experiences, and premium member perks with your Locals Choice pass.',
  },
  {
    key:          'benefits.card_1.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Exclusieve ledenbeloningen',
    en:           'Exclusive Member Rewards',
  },
  {
    key:          'benefits.card_1.body',
    content_type: 'richtext',
    max_length:   400,
    nl:           'Gebruik één digitale pas om beloningen en ervaringen te ontgrendelen bij meerdere deelnemende locaties.',
    en:           'Use a single digital pass to access rewards and experiences across multiple participating locations.',
  },
  {
    key:          'benefits.card_2.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Één pas, meerdere ervaringen',
    en:           'One Pass, Multiple Experiences',
  },
  {
    key:          'benefits.card_2.body',
    content_type: 'richtext',
    max_length:   400,
    nl:           'Eén lidmaatschap geeft je toegang tot cafés, restaurants, wellness en meer — allemaal met dezelfde pas.',
    en:           'One membership gives you access to cafés, restaurants, wellness, and more — all with the same pass.',
  },
  {
    key:          'benefits.card_3.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Gecureerde lokale favorieten',
    en:           'Curated Local Favorites',
  },
  {
    key:          'benefits.card_3.body',
    content_type: 'richtext',
    max_length:   400,
    nl:           'Ontdek handpicked lokale hotspots — van verborgen restaurantjes tot unieke ervaringen die alleen leden kennen.',
    en:           'Discover handpicked local hotspots — from hidden restaurants to unique experiences only members know about.',
  },
  {
    key:          'benefits.card_4.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Steun lokale ondernemers',
    en:           'Support Local Businesses',
  },
  {
    key:          'benefits.card_4.body',
    content_type: 'richtext',
    max_length:   400,
    nl:           'Verbind je met onafhankelijke lokale ondernemers en steun hen terwijl je geniet van unieke voordelen die alleen voor leden beschikbaar zijn.',
    en:           'Connect with and support independent local businesses while enjoying unique member-only benefits.',
  },

  // ── BENEFITS — ITEMS ────────────────────────────────────────────────────────
  {
    key:          'benefits.section.title',
    content_type: 'text',
    max_length:   80,
    nl:           'De voordelen op een rij',
    en:           'Benefits at a glance',
  },
  {
    key:          'benefits.item_1.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Exclusieve ledenbeloningen',
    en:           'Exclusive Member Rewards',
  },
  {
    key:          'benefits.item_1.body',
    content_type: 'text',
    max_length:   200,
    nl:           'Toegang tot kortingen en voordelen die niet beschikbaar zijn voor gewone bezoekers.',
    en:           'Access only discounts and benefits unavailable to regular visitors.',
  },
  {
    key:          'benefits.item_2.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Gecureerde lokale favorieten',
    en:           'Curated Local Favorites',
  },
  {
    key:          'benefits.item_2.body',
    content_type: 'text',
    max_length:   200,
    nl:           'Ontdek premium restaurants, cafés en bars.',
    en:           'Discover premium restaurants, cafes, bars.',
  },
  {
    key:          'benefits.item_3.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Één pas, meerdere ervaringen',
    en:           'One Pass, Multiple Experiences',
  },
  {
    key:          'benefits.item_3.body',
    content_type: 'text',
    max_length:   200,
    nl:           'Gebruik één digitaal lidmaatschap om beloningen te ontgrendelen.',
    en:           'Use one digital membership to unlock rewards.',
  },
  {
    key:          'benefits.item_4.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Steun lokale ondernemers',
    en:           'Support Local Businesses',
  },
  {
    key:          'benefits.item_4.body',
    content_type: 'text',
    max_length:   200,
    nl:           'Geniet van betekenisvolle ervaringen terwijl je vertrouwde lokale ondernemers steunt.',
    en:           'Enjoy meaningful experiences while supporting trusted local businesses.',
  },

  // ── BENEFITS — CTA ──────────────────────────────────────────────────────────
  {
    key:          'benefits.cta.title',
    content_type: 'text',
    max_length:   120,
    nl:           'Exclusieve lokale voordelen wachten op je',
    en:           'Exclusive local rewards await',
  },
  {
    key:          'benefits.cta.subtitle',
    content_type: 'text',
    max_length:   200,
    nl:           'Van cafés tot wellnessstudio\'s, geniet van zorgvuldig geselecteerde voordelen op de beste plekken van de stad.',
    en:           'From cafés to wellness studios, enjoy handpicked benefits at the city\'s best spots.',
  },
  {
    key:          'benefits.cta.primary_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Meer info',
    en:           'Learn More',
  },
  {
    key:          'benefits.cta.secondary_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Word lid',
    en:           'Become a Member',
  },

  // ── BENEFITS — FAQ HEADER ────────────────────────────────────────────────────
  {
    key:          'benefits.faq.badge',
    content_type: 'text',
    max_length:   20,
    nl:           'FAQ',
    en:           'FAQ',
  },
  {
    key:          'benefits.faq.title',
    content_type: 'text',
    max_length:   100,
    nl:           'Veelgestelde vragen',
    en:           'Frequently Asked Question',
  },
  {
    key:          'benefits.faq.subtitle',
    content_type: 'text',
    max_length:   160,
    nl:           'Veelgestelde vragen over Locals Choice',
    en:           'Common questions about Locals Choice',
  },

  // ── PASS — SHARED & INDIVIDUAL ──────────────────────────────────────────────
  // NOTE: pass.cta_label / pass.features_label / pass.features were removed —
  // the old shared PassCard component that used them was replaced by the new
  // mobile pass-selection screen (see PASSES PAGE — SELECT below).
  {
    key:          'pass.3days.name',
    content_type: 'text',
    max_length:   40,
    nl:           '3 Dagen Pas',
    en:           '3 Days Pass',
  },
  {
    key:          'pass.3days.validity',
    content_type: 'text',
    max_length:   40,
    nl:           'Geldig voor 3 dagen',
    en:           'Valid for 3 Days',
  },
  {
    key:          'pass.3days.tagline',
    content_type: 'text',
    max_length:   80,
    nl:           'Ideaal voor een kort uitje',
    en:           'Best for a short getaway',
  },
  {
    key:          'pass.3days.description',
    content_type: 'text',
    max_length:   200,
    nl:           'Ideaal voor een weekendje weg. Geniet 3 dagen lang van alle voordelen bij deelnemende locaties.',
    en:           'Perfect for a weekend away. Enjoy all benefits at participating locations for 3 days.',
  },
  {
    key:          'pass.3days.price_label',
    content_type: 'text',
    max_length:   20,
    nl:           '€9,99',
    en:           '€9.99',
  },
  {
    key:          'pass.3weeks.name',
    content_type: 'text',
    max_length:   40,
    nl:           '3 Weken Pas',
    en:           '3 Week Pass',
  },
  {
    key:          'pass.3weeks.validity',
    content_type: 'text',
    max_length:   40,
    nl:           'Geldig voor 3 weken',
    en:           'Valid for 3 Weeks',
  },
  {
    key:          'pass.3weeks.tagline',
    content_type: 'text',
    max_length:   80,
    nl:           'Ideaal voor frequente ontdekkers',
    en:           'Best for frequent explorers',
  },
  {
    key:          'pass.3weeks.description',
    content_type: 'text',
    max_length:   200,
    nl:           'Voor de echte lokale ontdekker. Drie weken lang onbeperkt genieten van exclusieve deals in jouw stad.',
    en:           'For the true local explorer. Enjoy unlimited exclusive deals in your city for three weeks.',
  },
  {
    key:          'pass.3weeks.price_label',
    content_type: 'text',
    max_length:   20,
    nl:           '€19,99',
    en:           '€19.99',
  },
  {
    key:          'pass.3weeks.badge',
    content_type: 'text',
    max_length:   40,
    nl:           'Meest populair',
    en:           'Most popular',
  },
  {
    key:          'pass.3months.name',
    content_type: 'text',
    max_length:   40,
    nl:           '3 Maanden Pas',
    en:           '3 Month Pass',
  },
  {
    key:          'pass.3months.validity',
    content_type: 'text',
    max_length:   40,
    nl:           'Geldig voor 3 maanden',
    en:           'Valid for 3 Months',
  },
  {
    key:          'pass.3months.tagline',
    content_type: 'text',
    max_length:   80,
    nl:           'Ideaal voor vaste stadsgangers',
    en:           'Best for regular city goers',
  },
  {
    key:          'pass.3months.description',
    content_type: 'text',
    max_length:   200,
    nl:           'De beste waarde voor vaste bezoekers. Drie maanden lang profiteren van de mooiste lokale aanbiedingen.',
    en:           'Best value for regular visitors. Three months of the finest local offers.',
  },
  {
    key:          'pass.3months.price_label',
    content_type: 'text',
    max_length:   20,
    nl:           '€49,99',
    en:           '€49.99',
  },
  {
    key:          'pass.1year.name',
    content_type: 'text',
    max_length:   40,
    nl:           '1 Jaar Pas',
    en:           '1 Year Pass',
  },
  {
    key:          'pass.1year.validity',
    content_type: 'text',
    max_length:   40,
    nl:           'Geldig voor 1 jaar',
    en:           'Valid for 1 Year',
  },
  {
    key:          'pass.1year.tagline',
    content_type: 'text',
    max_length:   80,
    nl:           'Het ultieme lokale voordeel',
    en:           'The ultimate local advantage',
  },
  {
    key:          'pass.1year.description',
    content_type: 'text',
    max_length:   200,
    nl:           'Het ultieme lokale voordeel. Een heel jaar lang genieten van de beste aanbiedingen in jouw stad.',
    en:           'The ultimate local advantage. A full year of the best deals in your city.',
  },
  {
    key:          'pass.1year.price_label',
    content_type: 'text',
    max_length:   20,
    nl:           '€75,00',
    en:           '€75.00',
  },

  // ── LOCATION DETAIL PAGE ────────────────────────────────────────────────────
  // Hero
  {
    key: 'location.hero.discovering_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Je ontdekt', en: "You're discovering",
  },
  {
    key: 'location.hero.region_name', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem & Coast', en: 'Haarlem & Coast',
  },
  {
    key: 'location.hero.tagline', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Geselecteerd op karakter, kwaliteit en lokale waardering.',
    en: 'Selected for character, quality and local appreciation.',
  },
  {
    key: 'location.hero.dine_in_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Dine in', en: 'Dine in',
  },
  {
    key: 'location.hero.open_until_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Open tot', en: 'Open until',
  },
  {
    key: 'location.hero.order_direct_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bestel Direct', en: 'Order Direct',
  },
  {
    key: 'location.hero.book_direct_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Boek Direct', en: 'Book Direct',
  },
  {
    key: 'location.hero.website_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Website', en: 'Website',
  },

  // Tab navigation
  {
    key: 'location.tabs.benefits_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Benefits', en: 'Benefits',
  },
  {
    key: 'location.tabs.menu_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Menu', en: 'Menu',
  },
  {
    key: 'location.tabs.gallery_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Galerij', en: 'Gallery',
  },
  {
    key: 'location.tabs.info_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Info', en: 'Info',
  },
  {
    key: 'location.tabs.route_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Route', en: 'Route',
  },

  // Error state
  {
    key: 'location.errors.not_found', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Locatie niet gevonden.', en: 'Location not found.',
  },
  {
    key: 'location.errors.back_to_locations', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Terug naar Locaties', en: 'Back to Locations',
  },

  // Card / shared labels
  {
    key: 'location.card.about_label', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Over het café', en: 'About the cafe',
  },
  {
    key: 'location.card.menu_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Menu',
    en:           'Menu',
  },
  {
    key:          'location.card.menu_subtitle',
    content_type: 'text',
    max_length:   120,
    nl:           'Bekijk het aanbod van deze locatie.',
    en:           'Browse what\'s on offer at this location.',
  },
  {
    key:          'location.card.menu_pdf_label',
    content_type: 'text',
    max_length:   60,
    nl:           'Download PDF Menu',
    en:           'Download PDF Menu',
  },
  {
    key:          'location.card.menu_link_label',
    content_type: 'text',
    max_length:   60,
    nl:           'Bekijk online menu',
    en:           'View Online Menu',
  },
  {
    key: 'location.card.route_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Route', en: 'Route',
  },
  {
    key: 'location.card.call_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bel me', en: 'Call Me',
  },
  {
    key: 'location.card.login_to_view_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Log in om te bekijken', en: 'Log in to view',
  },
  {
    key: 'location.card.mystery_hint_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Log in om te onthullen', en: 'Log in to reveal',
  },
  {
    key:          'location.card.get_pass_label',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Koop pass',
    en:           'Get Pass',
  },

  // Benefits tab
  {
    key: 'location.benefits.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Beschikbare Benefits', en: 'Available Benefits',
  },
  {
    key: 'location.benefits.instant_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'INSTANT', en: 'INSTANT',
  },
  {
    key: 'location.benefits.instant_desc', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Direct voordeel tijdens je bezoek', en: 'Direct value during your visit',
  },
  {
    key: 'location.benefits.loyalty_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'LOYALTY', en: 'LOYALTY',
  },
  {
    key: 'location.benefits.loyalty_desc', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Waarde voor support of terugkomen', en: 'Value for supporting or returning',
  },
  {
    key: 'location.benefits.unlock_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'UNLOCK', en: 'UNLOCK',
  },
  {
    key: 'location.benefits.unlock_desc', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Vrijspelen na bezoek, besteding of actie', en: 'Unlock after a visit, spend or action',
  },
  {
    key: 'location.benefits.deals_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Benefits vandaag', en: 'Benefits today',
  },
  {
    key: 'location.benefits.count_suffix', content_type: 'text', max_length: 20,
    force: true,
    nl: 'beschikbaar', en: 'available',
  },
  {
    key: 'location.benefits.no_deals', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Op dit moment geen actieve Benefits op deze locatie.',
    en: 'No active deals at this location right now.',
  },
  {
    key: 'location.benefits.pass_prompt_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Membership Pass nodig', en: 'Membership Pass required',
  },
  {
    key: 'location.benefits.pass_prompt_desc', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Deze Benefits zijn beschikbaar voor members.',
    en: 'These Benefits are available for members.',
  },
  {
    key: 'location.benefits.pass_prompt_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk pass', en: 'View pass',
  },

  // Menu tab
  {
    key: 'location.menu.empty', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Geen menu beschikbaar voor deze locatie.',
    en: 'No menu available for this location.',
  },

  // Gallery tab
  {
    key: 'location.gallery.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Locatiegalerij', en: 'Location Gallery',
  },

  // Info tab
  {
    key: 'location.info.why_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Waarom geselecteerd?', en: 'Why selected?',
  },
  {
    key: 'location.info.selected_for_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geselecteerd voor:', en: 'Selected for:',
  },
  {
    key: 'location.info.contact_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Contact & Over', en: 'Contact & About',
  },
  {
    key: 'location.info.email_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'E-mail', en: 'Email',
  },
  {
    key: 'location.info.open_now_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Nu open', en: 'Open now',
  },
  {
    key: 'location.info.open_today_template', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Vandaag open: {hours}', en: 'Open today: {hours}',
  },

  // Route tab
  {
    key: 'location.map.empty', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Geen kaart beschikbaar voor deze locatie.',
    en: 'No map available for this location.',
  },

  // ── DEAL CARDS (shared across location detail + benefit cards) ─────────────
  {
    key:          'deal.cta.login_reveal_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Log in om te bekijken',
    en:           'Log in to reveal',
  },
  {
    key:          'deal.cta.pass_reveal_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Koop pass om te bekijken',
    en:           'Get pass to reveal',
  },
  {
    key:          'deal.cta.order_direct_label',
    content_type: 'text',
    max_length:   30,
    nl:           'Bestel direct',
    en:           'Order direct',
  },
  {
    key:          'deal.cta.book_direct_label',
    content_type: 'text',
    max_length:   30,
    nl:           'Boek direct',
    en:           'Book direct',
  },
  {
    key:          'deal.cta.scan_to_use_label',
    content_type: 'text',
    max_length:   30,
    nl:           'Scan bij locatie',
    en:           'Scan to use',
  },
  {
    key: 'deal.cta.login_full_details_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Log in voor volledige details', en: 'Log in for full details',
  },
  {
    key: 'deal.cta.pending_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'In afwachting van bevestiging', en: 'Pending confirmation',
  },
  {
    key: 'deal.cta.used_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Al gebruikt', en: 'Already used',
  },
  {
    key: 'deal.cta.used_today_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Vandaag gebruikt', en: 'Used today',
  },
  {
    key: 'deal.card.fallback_title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Benefit', en: 'Benefit',
  },
  {
    key: 'deal.card.valid_until_template', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Vandaag geldig tot {time}', en: 'Valid until {time} today',
  },
  {
    key: 'deal.card.valid_today_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Geldig vandaag', en: 'Valid today',
  },
  {
    key: 'deal.card.spend_template', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Besteed €{amount}', en: 'Spend €{amount}',
  },

  // ── MY PASS PAGE (dark/gold redesign) ───────────────────────────────────────
  // NOTE: replaces the old hero/benefits/how-to/referral/offers keys, which
  // belonged to sections removed entirely in the redesign.
  {
    key: 'mypass.account.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Account', en: 'Account',
  },
  {
    key:          'mypass.account.welcome',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Welkom terug,',
    en:           'Welcome back,',
  },
  {
    key:          'mypass.account.edit_profile',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Profiel bewerken',
    en:           'Edit profile',
  },
  {
    key: 'mypass.pass.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Mijn Pass', en: 'My Pass',
  },
  {
    key: 'mypass.pass.status_active', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Actief', en: 'Active',
  },
  {
    key: 'mypass.pass.status_expired', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Verlopen', en: 'Expired',
  },
  {
    key: 'mypass.pass.status_invalid', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Ongeldig', en: 'Invalid',
  },
  {
    key: 'mypass.pass.stat_used_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Gebruikte Benefits', en: 'Benefits used',
  },
  {
    key: 'mypass.pass.stat_month_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Deze maand', en: 'This month',
  },
  {
    key: 'mypass.pass.stat_sub', content_type: 'text', max_length: 40,
    force: true,
    nl: 'bevestigde uses', en: 'confirmed uses',
  },
  {
    key: 'mypass.pass.cta_use', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Gebruik Benefits', en: 'Use Benefits',
  },
  {
    key: 'mypass.pass.cta_details', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk pass details', en: 'View pass details',
  },
  {
    key: 'mypass.pass.days_prefix', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Nog', en: '',
  },
  {
    key: 'mypass.pass.days_suffix', content_type: 'text', max_length: 20,
    force: true,
    nl: 'dagen geldig', en: 'days remaining',
  },
  {
    key: 'mypass.invite.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Invite en credits', en: 'Invite and credits',
  },
  {
    key: 'mypass.invite.cta_secondary', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk credits', en: 'View credits',
  },
  {
    key: 'mypass.activity.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Recente activiteit', en: 'Recent activity',
  },
  {
    key: 'mypass.activity.viewall', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk alle activiteit', en: 'View all activity',
  },
  {
    key: 'mypass.empty.loading', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Laden…', en: 'Loading…',
  },
  {
    key: 'mypass.empty.loading_pass', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Je pass wordt geladen…', en: 'Loading your pass…',
  },
  {
    key: 'mypass.empty.no_pass_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen pass gevonden', en: 'No pass found',
  },
  {
    key: 'mypass.empty.no_pass_body', content_type: 'text', max_length: 140,
    force: true,
    nl: 'Controleer je bevestigingsmail en klik op de link om je pass te bekijken.',
    en: 'Check your confirmation email and click the link inside to view your pass.',
  },
  {
    key: 'mypass.empty.error_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Je pass kon niet worden geladen', en: "Couldn't load your pass",
  },
  {
    key: 'mypass.empty.error_body', content_type: 'text', max_length: 140,
    force: true,
    nl: 'De link is mogelijk ongeldig of verlopen. Controleer je e-mail.',
    en: 'The link may be invalid or expired. Please check your email.',
  },
  {
    key: 'mypass.empty.no_active_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen actieve pass', en: 'No active pass',
  },
  {
    key: 'mypass.empty.no_active_sub', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Koop een pass om member Choices te unlocken.',
    en: 'Get a pass to unlock member Choices.',
  },
  {
    key: 'mypass.empty.no_active_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk passes', en: 'View passes',
  },

  // ── LOCATIONS PAGE (Discover redesign) ──────────────────────────────────────
  // Hero
  {
    key:          'locations.hero.title',
    content_type: 'text',
    max_length:   80,
    force:        true,
    nl:           'Ontdek geselecteerde plekken',
    en:           'Discover selected places',
  },
  {
    key:          'locations.hero.subtitle',
    content_type: 'text',
    max_length:   200,
    force:        true,
    nl:           'Plekken met karakter, echte Benefits en lokale waarde die lokaal blijft.',
    en:           'Places with character, real Benefits and local value that stays local.',
  },
  {
    key:          'locations.hero.search_placeholder',
    content_type: 'text',
    max_length:   60,
    force:        true,
    nl:           'Zoek plek, Benefit of categorie',
    en:           'Search place, Benefit or category',
  },
  {
    key:          'locations.hero.all_locations_label',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Alle locaties',
    en:           'All locations',
  },

  // Benefits / Plekken toggle
  {
    key:          'locations.view_toggle.benefits_label',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Benefits',
    en:           'Benefits',
  },
  {
    key:          'locations.view_toggle.plekken_label',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Plekken',
    en:           'Places',
  },

  // Filter row — action chips
  {
    key:          'locations.action_chips.all',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Alle',
    en:           'All',
  },
  {
    key:          'locations.action_chips.food_delivery',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Food delivery',
    en:           'Food delivery',
  },
  {
    key:          'locations.action_chips.dine_in',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Dine in',
    en:           'Dine in',
  },
  {
    key:          'locations.action_chips.pick_up',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Pick up',
    en:           'Pick up',
  },
  {
    key:          'locations.action_chips.experiences',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Ervaringen',
    en:           'Experiences',
  },
  {
    key:          'locations.action_chips.services',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Services',
    en:           'Services',
  },

  // Filter row — tag chips + sort chips
  {
    key:          'locations.filters.open_now_label',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Nu open',
    en:           'Open now',
  },
  {
    key:          'locations.filters.today_chip_label',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Vandaag te gebruiken',
    en:           'Usable today',
  },
  {
    key:          'locations.filters.sort_label',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Sorteer op',
    en:           'Sort by',
  },
  {
    key:          'locations.filters.sort_recommended',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Aanbevolen',
    en:           'Recommended',
  },
  {
    key:          'locations.filters.sort_available_today',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Vandaag beschikbaar',
    en:           'Available today',
  },
  // Plekken list
  {
    key:          'locations.list.subtitle',
    content_type: 'text',
    max_length:   200,
    force:        true,
    nl:           'Plekken waar je vandaag lokaal kunt eten, genieten en Benefits gebruiken.',
    en:           'Places where you can eat, enjoy and use Benefits locally today.',
  },
  {
    key:          'locations.list.view_map_label',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Kaart',
    en:           'Map',
  },
  {
    key:          'locations.list.title_template',
    content_type: 'text',
    max_length:   100,
    force:        true,
    nl:           '{count} geselecteerde {category}plekken gevonden',
    en:           '{count} selected {category}places found',
  },
  {
    key:          'locations.list.empty_search',
    content_type: 'text',
    max_length:   100,
    force:        true,
    nl:           'Geen locaties gevonden voor "{query}"',
    en:           'No locations found for "{query}"',
  },
  {
    key:          'locations.list.empty_filtered',
    content_type: 'text',
    max_length:   100,
    force:        true,
    nl:           'Geen locaties komen overeen met de geselecteerde filters.',
    en:           'No locations match the selected filters.',
  },
  {
    key:          'locations.list.load_error',
    content_type: 'text',
    max_length:   100,
    force:        true,
    nl:           'Kon locaties niet laden. Probeer het later opnieuw.',
    en:           'Could not load locations. Please try again later.',
  },

  // Benefits list
  {
    key:          'locations.benefits.title_template',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           '{count} Benefits gevonden',
    en:           '{count} Benefits found',
  },
  {
    key:          'locations.benefits.empty_filtered',
    content_type: 'text',
    max_length:   100,
    force:        true,
    nl:           'Geen Benefits komen overeen met de geselecteerde filters.',
    en:           'No benefits match the selected filters.',
  },

  // Plekken card (DiscoverCard)
  {
    key:          'locations.card.open_label',
    content_type: 'text',
    max_length:   20,
    force:        true,
    nl:           'Open',
    en:           'Open',
  },
  {
    key:          'locations.card.closed_label',
    content_type: 'text',
    max_length:   20,
    force:        true,
    nl:           'Gesloten',
    en:           'Closed',
  },
  {
    key:          'locations.card.benefit_badge',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Benefit vandaag',
    en:           'Benefit today',
  },
  {
    key:          'locations.card.valid_until',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Geldig tot {time}',
    en:           'Valid until {time}',
  },
  {
    key:          'locations.card.benefits_count_one',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           '{count} Benefit beschikbaar',
    en:           '{count} Benefit available',
  },
  {
    key:          'locations.card.benefits_count_other',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           '{count} Benefits beschikbaar',
    en:           '{count} Benefits available',
  },
  {
    key:          'locations.card.open_until',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Open tot {time}',
    en:           'Open until {time}',
  },
  {
    key:          'locations.card.opens_today',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Opent vandaag om {time}',
    en:           'Opens today at {time}',
  },
  {
    key:          'locations.card.opens_tomorrow',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Opent morgen om {time}',
    en:           'Opens tomorrow at {time}',
  },
  {
    key:          'locations.card.opens_on_day',
    content_type: 'text',
    max_length:   50,
    force:        true,
    nl:           'Opent {day} om {time}',
    en:           'Opens {day} at {time}',
  },
  {
    key:          'locations.card.scan_qr_label',
    content_type: 'text',
    max_length:   20,
    force:        true,
    nl:           'Scan QR',
    en:           'Scan QR',
  },
  {
    key:          'locations.card.info_label',
    content_type: 'text',
    max_length:   20,
    force:        true,
    nl:           'Info',
    en:           'Info',
  },
  {
    key:          'locations.card.route_label',
    content_type: 'text',
    max_length:   20,
    force:        true,
    nl:           'Route',
    en:           'Route',
  },
  {
    key:          'locations.card.login_to_view',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Log in om te bekijken',
    en:           'Log in to view',
  },
  {
    key:          'locations.card.get_pass',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Koop pass',
    en:           'Get Pass',
  },
  {
    key:          'locations.card.locked_login',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Log in om te bekijken',
    en:           'Log in to reveal',
  },
  {
    key:          'locations.card.locked_pass',
    content_type: 'text',
    max_length:   40,
    force:        true,
    nl:           'Koop pass om te bekijken',
    en:           'Get pass to reveal',
  },

  // Benefit card (BenefitCard)
  {
    key:          'locations.benefit_card.today_tag',
    content_type: 'text',
    max_length:   20,
    force:        true,
    nl:           'Vandaag',
    en:           'Today',
  },
  {
    key:          'locations.benefit_card.live_now_tag',
    content_type: 'text',
    max_length:   20,
    force:        true,
    nl:           'Nu live',
    en:           'Live now',
  },
  {
    key:          'locations.benefit_card.use_benefit_label',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Gebruik Benefit',
    en:           'Use Benefit',
  },
  {
    key:          'locations.benefit_card.valid_today_fallback',
    content_type: 'text',
    max_length:   30,
    force:        true,
    nl:           'Geldig vandaag',
    en:           'Valid today',
  },

  // ── FOR BUSINESS — DEDICATED PAGE ──────────────────────────────────────────
  {
    key:          'for_business.page.badge',
    content_type: 'text',
    max_length:   40,
    nl:           'Voordelen',
    en:           'Benefits',
  },
  {
    key:          'for_business.page.title',
    content_type: 'text',
    max_length:   80,
    nl:           'Zakelijke voordelen',
    en:           'Business Benefits',
  },
  {
    key:          'for_business.page.subtitle',
    content_type: 'text',
    max_length:   200,
    nl:           'Vergroot je zichtbaarheid, verbind je met lokale leden en creëer betekenisvolle ervaringen via een gecureerd ontdekkingsplatform.',
    en:           'Grow your visibility, connect with local members, and create meaningful experiences through a curated discovery platform.',
  },
  {
    key:          'for_business.card_1.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Vergroot merkzichtbaarheid',
    en:           'Increase Brand Visibility',
  },
  {
    key:          'for_business.card_1.body',
    content_type: 'richtext',
    max_length:   400,
    nl:           'Presenteer je bedrijf op een gecureerd ontdekkingsplatform ontworpen om unieke lokale merken te highlighten en je te onderscheiden van traditionele advertentiekanalen.',
    en:           'Showcase your business on a curated discovery platform designed to highlight unique local brands and help you stand out from traditional advertising channels.',
  },
  {
    key:          'for_business.card_2.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Bereik lokale leden',
    en:           'Reach Local Members',
  },
  {
    key:          'for_business.card_2.body',
    content_type: 'richtext',
    max_length:   400,
    nl:           'Verbind je met actieve leden die op zoek zijn naar betrouwbare lokale ervaringen en ondernemers in de buurt.',
    en:           'Connect with active members searching for trusted local experiences and businesses nearby.',
  },
  {
    key:          'for_business.card_3.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Stimuleer betrokkenheid',
    en:           'Drive Engagement',
  },
  {
    key:          'for_business.card_3.body',
    content_type: 'richtext',
    max_length:   400,
    nl:           'Bouw sterkere verbindingen op via directe bezoeken, bestellingen en lokale ervaringen.',
    en:           'Create stronger connections through direct visits, orders, and local experiences.',
  },
  {
    key:          'for_business.card_4.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Premium netwerk',
    en:           'Premium Network',
  },
  {
    key:          'for_business.card_4.body',
    content_type: 'richtext',
    max_length:   400,
    nl:           'Word deel van een gecureerd netwerk van vertrouwde ondernemers gericht op kwaliteitservaringen.',
    en:           'Join a curated network of trusted businesses focused on quality experiences.',
  },

  // ── FOR BUSINESS — PAGE HERO ────────────────────────────────────────────────
  {
    key:          'for_business.hero.title',
    content_type: 'text',
    max_length:   80,
    nl:           'Word partner van Locals Choice',
    en:           'Become a Locals Choice partner',
  },
  {
    key:          'for_business.hero.body',
    content_type: 'richtext',
    max_length:   600,
    nl:           'Vergroot je zichtbaarheid, trek nieuwe klanten aan en bouw aan duurzame relaties met lokale consumenten. Sluit je aan bij een groeiend netwerk van de beste lokale ondernemers.',
    en:           'Increase your visibility, attract new customers, and build lasting relationships with local consumers. Join a growing network of the best local businesses.',
  },
  {
    key:          'for_business.cta.label',
    content_type: 'text',
    max_length:   40,
    nl:           'Meld je aan als partner',
    en:           'Sign up as a partner',
  },

  // ── FOR BUSINESS — HOMEPAGE BENEFITS ────────────────────────────────────────
  {
    key:          'for_business.benefit_1.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Nieuwe klanten aantrekken',
    en:           'Attract New Customers',
  },
  {
    key:          'for_business.benefit_1.body',
    content_type: 'text',
    max_length:   200,
    nl:           'Bereik betrokken lokale ervaringszoekers op zoek naar nieuwe ervaringen.',
    en:           'Reach engaged local experience seekers looking for new experiences.',
  },
  {
    key:          'for_business.benefit_2.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Herhaalsbezoeken verhogen',
    en:           'Increase Repeat Visits',
  },
  {
    key:          'for_business.benefit_2.body',
    content_type: 'text',
    max_length:   200,
    nl:           'Breng klanten terug via exclusieve beloningen.',
    en:           'Bring back customers through exclusive rewards.',
  },
  {
    key:          'for_business.benefit_3.title',
    content_type: 'text',
    max_length:   60,
    nl:           'Merkzichtbaarheid vergroten',
    en:           'Boost Brand Visibility',
  },
  {
    key:          'for_business.benefit_3.body',
    content_type: 'text',
    max_length:   200,
    nl:           'Word opgenomen in ons gecureerde spotlightplatform, ontworpen om lokale ondernemers te showcasen.',
    en:           'Get featured in our curated spotlight platform designed to showcase local businesses.',
  },

  // ── FAQ — PAGE HEADING ──────────────────────────────────────────────────────
  {
    key:          'faq.page.title',
    content_type: 'text',
    max_length:   80,
    nl:           'Veelgestelde vraag',
    en:           'Frequently Asked Question',
  },
  {
    key:          'faq.page.subtitle',
    content_type: 'text',
    max_length:   120,
    nl:           'Veelgestelde vragen over Locals Choice',
    en:           'Common questions about Locals Choice',
  },

  // ── FAQ — ITEMS ─────────────────────────────────────────────────────────────
  {
    key:          'faq.item_1.question',
    content_type: 'text',
    max_length:   120,
    nl:           'Hoe werkt de lidmaatschapspas?',
    en:           'How does the membership pass work?',
  },
  {
    key:          'faq.item_1.answer',
    content_type: 'richtext',
    max_length:   600,
    nl:           'Koop je pas, ontvang een QR-code per e-mail en toon deze bij deelnemende ondernemers om direct te genieten van exclusieve voordelen.',
    en:           'Buy your pass, receive a QR code by email, and show it at participating businesses to instantly enjoy exclusive benefits.',
  },
  {
    key:          'faq.item_2.question',
    content_type: 'text',
    max_length:   120,
    nl:           'Kan mijn pas meerdere keren worden gebruikt?',
    en:           'Can my pass be used multiple times?',
  },
  {
    key:          'faq.item_2.answer',
    content_type: 'richtext',
    max_length:   600,
    nl:           'Ja. Je kunt je pas onbeperkt gebruiken bij alle deelnemende locaties zolang hij geldig is.',
    en:           'Yes. You can use your pass unlimited times at all participating locations for as long as it is valid.',
  },
  {
    key:          'faq.item_3.question',
    content_type: 'text',
    max_length:   120,
    nl:           'Hoe krijg ik toegang tot mijn pas?',
    en:           'How do I access my pass?',
  },
  {
    key:          'faq.item_3.answer',
    content_type: 'richtext',
    max_length:   600,
    nl:           'Na aankoop ontvang je een e-mail met een directe link naar je digitale pas. Geen app nodig.',
    en:           'After purchase you receive an email with a direct link to your digital pass. No app needed.',
  },
  {
    key:          'faq.item_4.question',
    content_type: 'text',
    max_length:   120,
    nl:           'Welke ondernemers nemen deel?',
    en:           'Which businesses participate?',
  },
  {
    key:          'faq.item_4.answer',
    content_type: 'richtext',
    max_length:   600,
    nl:           'Bekijk het actuele overzicht van alle deelnemende ondernemers op onze locatiespagina.',
    en:           'Check the current overview of all participating businesses on our locations page.',
  },
  {
    key:          'faq.item_5.question',
    content_type: 'text',
    max_length:   120,
    nl:           'Wat gebeurt er als mijn pas verloopt?',
    en:           'What happens when my pass expires?',
  },
  {
    key:          'faq.item_5.answer',
    content_type: 'richtext',
    max_length:   600,
    nl:           'Je pas wordt automatisch gedeactiveerd. Je kunt eenvoudig een nieuwe pas kopen om opnieuw te genieten.',
    en:           'Your pass is automatically deactivated. You can simply purchase a new one to start enjoying again.',
  },
  {
    key:          'faq.item_6.question',
    content_type: 'text',
    max_length:   120,
    nl:           'Je moet je pas verlengen om toegang te blijven houden tot de diensten.',
    en:           'You will need to renew your pass to continue accessing the services.',
  },
  {
    key:          'faq.item_6.answer',
    content_type: 'richtext',
    max_length:   600,
    nl:           'Koop een nieuwe pas naar keuze om direct opnieuw toegang te krijgen tot alle ledenvoordelen.',
    en:           'Purchase a new pass of your choice to instantly regain access to all member benefits.',
  },
  {
    key:          'faq.item_7.question',
    content_type: 'text',
    max_length:   120,
    nl:           'Er wordt een verloopbericht naar je geregistreerde e-mail gestuurd.',
    en:           'An expiration notice will be sent to your registered email.',
  },
  {
    key:          'faq.item_7.answer',
    content_type: 'richtext',
    max_length:   600,
    nl:           'Controleer je inbox voor een herinneringsmail voordat je pas verloopt.',
    en:           'Check your inbox for a reminder email before your pass expires.',
  },
  {
    key:          'faq.item_8.question',
    content_type: 'text',
    max_length:   120,
    nl:           'Je kunt tijdelijk geen toegang hebben tot bepaalde functies.',
    en:           'You may experience a temporary loss of access to certain features.',
  },
  {
    key:          'faq.item_8.answer',
    content_type: 'richtext',
    max_length:   600,
    nl:           'Verleng je pas om direct volledige toegang te herstellen.',
    en:           'Renew your pass to restore full access immediately.',
  },
  {
    key:          'faq.item_9.question',
    content_type: 'text',
    max_length:   120,
    nl:           'Het is raadzaam om je pas minstens een week voor het verlopen te verlengen.',
    en:           'It is advisable to renew your pass at least a week before expiration.',
  },
  {
    key:          'faq.item_9.answer',
    content_type: 'richtext',
    max_length:   600,
    nl:           'Vroeg verlengen zorgt voor ononderbroken toegang tot alle partnerlocaties en deals.',
    en:           'Early renewal ensures uninterrupted access to all partner locations and deals.',
  },
  {
    key:          'faq.item_10.question',
    content_type: 'text',
    max_length:   120,
    nl:           'Sommige diensten bieden een respijtperiode na het verlopen van de pas.',
    en:           'Some services may offer a grace period after the pass expires.',
  },
  {
    key:          'faq.item_10.answer',
    content_type: 'richtext',
    max_length:   600,
    nl:           'Respijtperiodes verschillen per partner. Bekijk de details op de locatiepagina.',
    en:           'Grace periods vary by partner. Check individual location details for availability.',
  },
  {
    key:          'faq.item_11.question',
    content_type: 'text',
    max_length:   120,
    nl:           'Bekijk de algemene voorwaarden voor details over late verlengingen.',
    en:           'Check the terms and conditions for details on late renewals.',
  },
  {
    key:          'faq.item_11.answer',
    content_type: 'richtext',
    max_length:   600,
    nl:           'Bezoek onze pagina Algemene Voorwaarden voor het volledige verlengingsbeleid.',
    en:           'Visit our Terms & Conditions page for full details on renewal policies.',
  },

  // ── GLOBAL / NAV ─────────────────────────────────────────────────────────────
  {
    key:          'global.nav.signup_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Aanmelden',
    en:           'Sign Up',
  },
  {
    key:          'global.nav.logo_alt',
    content_type: 'text',
    max_length:   60,
    nl:           'Locals Choice logo',
    en:           'Locals Choice logo',
  },
  {
    key:          'global.nav.cta_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Koop je pas',
    en:           'Buy Your Pass',
  },

  // ── GLOBAL / FOOTER ──────────────────────────────────────────────────────────
  {
    key:          'global.footer.tagline',
    content_type: 'text',
    max_length:   160,
    nl:           'Ontdek gecureerde lokale favorieten en exclusieve ledenbeloningen.',
    en:           'Discover curated local favorites and unlock exclusive rewards.',
  },
  {
    key:          'global.footer.explore_title',
    content_type: 'text',
    max_length:   40,
    nl:           'Verkennen',
    en:           'Explore',
  },
  {
    key:          'global.footer.company_title',
    content_type: 'text',
    max_length:   40,
    nl:           'Bedrijf',
    en:           'Company',
  },
  {
    key:          'global.footer.contact_title',
    content_type: 'text',
    max_length:   40,
    nl:           'Contact',
    en:           'Contact',
  },
  {
    key:          'global.footer.copyright',
    content_type: 'text',
    max_length:   80,
    nl:           '© 2026 Locals Choice. Alle rechten voorbehouden.',
    en:           '© 2026 Locals Choice. All rights reserved.',
  },

  // ── GLOBAL / CONTACT ────────────────────────────────────────────────────────
  {
    key:          'global.contact.email',
    content_type: 'email',
    max_length:   100,
    nl:           'info@localschoice.nl',
    en:           'info@localschoice.nl',
  },
  {
    key:          'global.contact.phone',
    content_type: 'text',
    max_length:   30,
    nl:           '+31 20 000 0000',
    en:           '+31 20 000 0000',
  },
  {
    key:          'global.contact.address',
    content_type: 'text',
    max_length:   200,
    nl:           'Keizersgracht 1, 1015 CK Amsterdam',
    en:           'Keizersgracht 1, 1015 CK Amsterdam',
  },

  // ── LEGAL ────────────────────────────────────────────────────────────────────
  {
    key:          'legal.privacy_policy.body',
    content_type: 'richtext',
    max_length:   null,
    nl:           '<p>Locals Choice hecht veel waarde aan de bescherming van uw persoonsgegevens. In dit privacybeleid leggen wij uit welke gegevens wij verzamelen, waarom en hoe lang wij deze bewaren.</p>',
    en:           '<p>Locals Choice values the protection of your personal data. In this privacy policy we explain which data we collect, why, and how long we retain it.</p>',
  },
  {
    key:          'legal.privacy_policy.updated_at',
    content_type: 'text',
    max_length:   30,
    nl:           'Laatste update: januari 2025',
    en:           'Last updated: January 2025',
  },
  {
    key:          'legal.terms.body',
    content_type: 'richtext',
    max_length:   null,
    nl:           '<p>Door gebruik te maken van Locals Choice gaat u akkoord met onze algemene voorwaarden. Lees deze zorgvuldig door voordat u een pas aanschaft.</p>',
    en:           '<p>By using Locals Choice you agree to our terms and conditions. Please read them carefully before purchasing a pass.</p>',
  },
  {
    key:          'legal.cookies.body',
    content_type: 'richtext',
    max_length:   null,
    nl:           '<p>Wij maken gebruik van functionele en analytische cookies om onze dienstverlening te verbeteren. U kunt uw cookievoorkeuren op elk moment aanpassen.</p>',
    en:           '<p>We use functional and analytical cookies to improve our services. You can update your cookie preferences at any time.</p>',
  },

  // ── EMAIL TEMPLATES ──────────────────────────────────────────────────────────
  {
    key:          'email.confirmation.subject',
    content_type: 'text',
    max_length:   100,
    nl:           'Je Locals Choice pas is klaar!',
    en:           'Your Locals Choice pass is ready!',
  },
  {
    key:          'email.confirmation.greeting',
    content_type: 'text',
    max_length:   100,
    nl:           'Hoi {{name}}, welkom bij Locals Choice!',
    en:           'Hi {{name}}, welcome to Locals Choice!',
  },
  {
    key:          'email.confirmation.body',
    content_type: 'richtext',
    max_length:   2000,
    nl:           '<p>Je pas is actief. Toon de QR-code hieronder bij een deelnemende locatie om direct te profiteren van jouw voordelen.</p><p>Je pas is geldig tot <strong>{{expiration_date}}</strong>.</p>',
    en:           '<p>Your pass is now active. Show the QR code below at a participating location to instantly enjoy your benefits.</p><p>Your pass is valid until <strong>{{expiration_date}}</strong>.</p>',
  },
  {
    key:          'email.confirmation.cta_label',
    content_type: 'text',
    max_length:   40,
    nl:           'Bekijk mijn pas',
    en:           'View my pass',
  },
  {
    key:          'email.confirmation.footer',
    content_type: 'text',
    max_length:   200,
    nl:           'Vragen? Neem contact op via info@localschoice.nl. Je ontvangt dit bericht omdat je een Locals Choice pas hebt gekocht.',
    en:           'Questions? Contact us at info@localschoice.nl. You received this email because you purchased a Locals Choice pass.',
  },

  // ── INVITE CREDITS CARD (shared component — MyPass + MyReferral) ────────────
  {
    key: 'invite_credits.line_1', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Geef korting. Verdien credits.',
    en: 'Give a discount. Earn credits.',
  },
  {
    key: 'invite_credits.line_2', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Laat lokale waarde verder groeien.',
    en: 'Help local value keep growing.',
  },
  {
    key: 'invite_credits.code_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Jouw invite code', en: 'Your invite code',
  },
  {
    key: 'invite_credits.invites_suffix', content_type: 'text', max_length: 40,
    force: true,
    nl: 'invites gebruikt', en: 'invites used',
  },
  {
    key: 'invite_credits.credits_suffix', content_type: 'text', max_length: 40,
    force: true,
    nl: 'credits verdiend', en: 'credits earned',
  },
  {
    key: 'invite_credits.primary_default', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Deel invite', en: 'Share invite',
  },

  // ── MY REFERRAL PAGE ─────────────────────────────────────────────────────────
  {
    key: 'myreferral.page.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Invite & credits', en: 'Invite & credits',
  },
  {
    key: 'myreferral.invite.how_it_works', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Hoe het werkt', en: 'How it works',
  },
  {
    key: 'myreferral.credits.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Jouw credits', en: 'Your credits',
  },
  {
    key: 'myreferral.credits.balance_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Beschikbaar saldo', en: 'Available balance',
  },
  {
    key: 'myreferral.credits.transactions_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk transacties', en: 'View transactions',
  },
  {
    key: 'myreferral.invites.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Uitnodigingen', en: 'Invitations',
  },
  {
    key: 'myreferral.invites.error', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Kon uitnodigingen niet laden. Probeer het later opnieuw.',
    en: "Couldn't load invitations. Please try again later.",
  },
  {
    key: 'myreferral.invites.used_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Gebruikt', en: 'Used',
  },
  {
    key: 'myreferral.invites.empty', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Nog geen uitnodigingen.', en: 'No invitations yet.',
  },
  {
    key: 'myreferral.guard.login_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Inloggen vereist', en: 'Login required',
  },
  {
    key: 'myreferral.guard.login_body', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Log in om je referral dashboard te bekijken.',
    en: 'Please log in to view your referral dashboard.',
  },
  {
    key: 'myreferral.guard.login_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Inloggen', en: 'Log in',
  },
  {
    key: 'myreferral.guard.invalid_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ongeldige link', en: 'Invalid link',
  },
  {
    key: 'myreferral.guard.invalid_body', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Geen pass-token gevonden. Controleer de link in je bevestigingsmail.',
    en: 'No pass token found. Check the link from your confirmation email.',
  },
  {
    key: 'myreferral.guard.error_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Pass niet gevonden', en: 'Pass not found',
  },
  {
    key: 'myreferral.guard.error_body', content_type: 'text', max_length: 140,
    force: true,
    nl: 'Deze link is mogelijk ongeldig of verlopen. Controleer je bevestigingsmail voor de juiste link.',
    en: 'This link may be invalid or expired. Check your confirmation email for the correct link.',
  },

  // ── PASS DETAILS PAGE ────────────────────────────────────────────────────────
  {
    key: 'pass_details.page_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Pass details', en: 'Pass details',
  },
  {
    key: 'pass_details.status_active', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Actief', en: 'Active',
  },
  {
    key: 'pass_details.status_expired', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Verlopen', en: 'Expired',
  },
  {
    key: 'pass_details.status_invalid', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Ongeldig', en: 'Invalid',
  },
  {
    key: 'pass_details.dates.purchase_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Aankoopdatum', en: 'Purchase date',
  },
  {
    key: 'pass_details.dates.activation_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Activatie', en: 'Activation',
  },
  {
    key: 'pass_details.dates.expires_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Verloopt op', en: 'Expires on',
  },
  {
    key: 'pass_details.stats.used_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Gebruikte Benefits', en: 'Benefits used',
  },
  {
    key: 'pass_details.stats.month_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Deze maand', en: 'This month',
  },
  {
    key: 'pass_details.stats.sub', content_type: 'text', max_length: 40,
    force: true,
    nl: 'bevestigde uses', en: 'confirmed uses',
  },
  {
    key: 'pass_details.cta_usage', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk gebruiksoverzicht', en: 'View usage overview',
  },
  {
    key: 'pass_details.info.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Zo werkt je pass', en: 'How your pass works',
  },
  {
    key: 'pass_details.info.line_1', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Je pass looptijd start bij je eerste geldige scan.',
    en: 'Your pass validity starts at your first valid scan.',
  },
  {
    key: 'pass_details.info.line_2', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Alleen bevestigde Benefits tellen als gebruikt.',
    en: 'Only confirmed Benefits count as used.',
  },
  {
    key: 'pass_details.info.more_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Meer info', en: 'More info',
  },
  {
    key: 'pass_details.no_renew.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Pass niet verlengen', en: "Don't renew pass",
  },
  {
    key: 'pass_details.no_renew.note_prefix', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Je pass verloopt op', en: 'Your pass expires on',
  },
  {
    key: 'pass_details.empty.loading', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Je pass wordt geladen…', en: 'Loading your pass…',
  },
  {
    key: 'pass_details.empty.no_pass_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen pass gevonden', en: 'No pass found',
  },
  {
    key: 'pass_details.empty.no_pass_body', content_type: 'text', max_length: 140,
    force: true,
    nl: 'Controleer je bevestigingsmail en klik op de link om je pass te bekijken.',
    en: 'Check your confirmation email and click the link inside to view your pass.',
  },
  {
    key: 'pass_details.empty.error_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Je pass kon niet worden geladen', en: "Couldn't load your pass",
  },
  {
    key: 'pass_details.empty.error_body', content_type: 'text', max_length: 140,
    force: true,
    nl: 'De link is mogelijk ongeldig of verlopen. Controleer je e-mail.',
    en: 'The link may be invalid or expired. Please check your email.',
  },

  // ── SETTINGS PAGE ────────────────────────────────────────────────────────────
  {
    key: 'settings.page_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Instellingen', en: 'Settings',
  },
  {
    key: 'settings.profile.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Profiel', en: 'Profile',
  },
  {
    key: 'settings.profile.sub', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Naam, foto en gegevens', en: 'Name, photo and details',
  },
  {
    key: 'settings.likes.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Likes', en: 'Likes',
  },
  {
    key: 'settings.likes.sub', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Opgeslagen plekken en Benefits', en: 'Saved places and Benefits',
  },
  {
    key: 'settings.notifications.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Notificaties', en: 'Notifications',
  },
  {
    key: 'settings.notifications.sub', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Benefits, invites en pass updates', en: 'Benefits, invites and pass updates',
  },
  {
    key: 'settings.payments.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Betalingen', en: 'Payments',
  },
  {
    key: 'settings.payments.sub', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Betaalmethodes en facturen', en: 'Payment methods and invoices',
  },
  {
    key: 'settings.privacy.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Privacy', en: 'Privacy',
  },
  {
    key: 'settings.privacy.sub', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Data en cookie instellingen', en: 'Data and cookie settings',
  },
  {
    key: 'settings.support.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Support', en: 'Support',
  },
  {
    key: 'settings.support.sub', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Help en contact', en: 'Help and contact',
  },
  {
    key: 'settings.delete.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Account verwijderen', en: 'Delete account',
  },
  {
    key: 'settings.delete.sub', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Verwijder account en gegevens', en: 'Delete account and data',
  },
  {
    key: 'settings.logout.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Uitloggen', en: 'Log out',
  },
  {
    key: 'settings.logout.loading', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Uitloggen…', en: 'Logging out…',
  },

  // ── PROFILE PAGE ─────────────────────────────────────────────────────────────
  {
    key: 'profile.page_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Profiel', en: 'Profile',
  },
  {
    key: 'profile.field_full_name', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Volledige naam', en: 'Full name',
  },
  {
    key: 'profile.field_email', content_type: 'text', max_length: 40,
    force: true,
    nl: 'E-mail', en: 'Email',
  },
  {
    key: 'profile.field_member_since', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Lid sinds', en: 'Member since',
  },
  {
    key: 'profile.field_pass_activated', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Pass geactiveerd', en: 'Pass activated',
  },
  {
    key: 'profile.empty.loading', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Je profiel wordt geladen…', en: 'Loading your profile…',
  },
  {
    key: 'profile.empty.login_required', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Log in om je profiel te bekijken.', en: 'Log in to view your profile.',
  },

  // ── LIKES PAGE ───────────────────────────────────────────────────────────────
  {
    key: 'likes.page_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Likes', en: 'Likes',
  },
  {
    key: 'likes.tab_locations', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Plekken', en: 'Places',
  },
  {
    key: 'likes.tab_deals', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Benefits', en: 'Benefits',
  },
  {
    key: 'likes.load_error', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Kan je likes niet laden. Probeer het later opnieuw.', en: 'Could not load your likes. Please try again later.',
  },
  {
    key: 'likes.empty_locations', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Je hebt nog geen plekken geliked.', en: "You haven't liked any places yet.",
  },
  {
    key: 'likes.empty_deals', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Je hebt nog geen Benefits geliked.', en: "You haven't liked any Benefits yet.",
  },

  // ── ACTIVITY PAGE ────────────────────────────────────────────────────────────
  {
    key: 'activity.page_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Activiteit', en: 'Activity',
  },
  {
    key: 'activity.filter_all', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Alle', en: 'All',
  },
  {
    key: 'activity.filter_benefits', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Benefits', en: 'Benefits',
  },
  {
    key: 'activity.filter_direct', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Direct', en: 'Direct',
  },
  {
    key: 'activity.filter_credits', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Credits', en: 'Credits',
  },
  {
    key: 'activity.filter_account', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Account', en: 'Account',
  },
  {
    key: 'activity.empty', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Nog geen activiteit in deze categorie.', en: 'No activity in this category yet.',
  },

  // ── DASHBOARD PAGE (logged-in Home/Overview/My Pass/Activity tabs) ─────────
  {
    key: 'dashboard.nav.home', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Home', en: 'Home',
  },
  {
    key: 'dashboard.nav.overview', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Overzicht', en: 'Overview',
  },
  {
    key: 'dashboard.nav.pass', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Mijn Pass', en: 'My Pass',
  },
  {
    key: 'dashboard.nav.activity', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Activiteit', en: 'Activity',
  },
  {
    key: 'dashboard.account_links.profile', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Profiel', en: 'Profile',
  },
  {
    key: 'dashboard.account_links.likes', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Likes', en: 'Likes',
  },
  {
    key: 'dashboard.account_links.payments', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Betalingen', en: 'Payments',
  },
  {
    key: 'dashboard.account_links.addresses', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Adressen', en: 'Addresses',
  },
  {
    key: 'dashboard.account_links.referrals', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Mijn Referrals', en: 'My Referrals',
  },
  {
    key: 'dashboard.account_links.preferences', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Voorkeuren', en: 'Preferences',
  },
  {
    key: 'dashboard.account_links.support', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Ondersteuning', en: 'Support',
  },
  {
    key: 'dashboard.account_links.delete_account', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Account verwijderen', en: 'Delete account',
  },
  {
    key: 'dashboard.account.logout_loading', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Uitloggen…', en: 'Logging out…',
  },
  {
    key: 'dashboard.account.logout', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Uitloggen', en: 'Log out',
  },
  {
    key: 'dashboard.welcome', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Welkom terug,', en: 'Welcome back,',
  },
  {
    key: 'dashboard.pass_status.active', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Actief', en: 'Active',
  },
  {
    key: 'dashboard.pass_status.expired', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Verlopen', en: 'Expired',
  },
  {
    key: 'dashboard.pass_status.invalid', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Ongeldig', en: 'Invalid',
  },
  {
    key: 'dashboard.pass.no_pass', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Je hebt nog geen actieve pass.', en: "You don't have an active pass yet.",
  },
  {
    key: 'dashboard.pass.cta_get', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bekijk passes', en: 'View passes',
  },
  {
    key: 'dashboard.pass.days_suffix', content_type: 'text', max_length: 30,
    force: true,
    nl: 'dagen resterend', en: 'days remaining',
  },
  {
    key: 'dashboard.pass.valid_until', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Geldig tot', en: 'Valid until',
  },
  {
    key: 'dashboard.pass.member_number', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Lidnummer', en: 'Member number',
  },
  {
    key: 'dashboard.pass.cta_use', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Gebruik Benefits', en: 'Use Benefits',
  },
  {
    key: 'dashboard.pass.cta_details', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bekijk pass details', en: 'View pass details',
  },
  {
    key: 'dashboard.pass.title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Mijn Pass', en: 'My Pass',
  },
  {
    key: 'dashboard.pass.page_title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Mijn Pass', en: 'My Pass',
  },
  {
    key: 'dashboard.pass.cta_show', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Toon mijn pass', en: 'Show My Pass',
  },
  {
    key: 'dashboard.activity.empty', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Nog geen activiteit.', en: 'No activity yet.',
  },
  {
    key: 'dashboard.activity.title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Recente activiteit', en: 'Recent activity',
  },
  {
    key: 'dashboard.activity.viewall', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bekijk alle activiteit', en: 'View all activity',
  },
  {
    key: 'dashboard.activity.viewall_full', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Open volledige activiteitenpagina', en: 'Open full activity page',
  },
  {
    key: 'dashboard.invite.title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Uitnodigen en credits', en: 'Invite and credits',
  },
  {
    key: 'dashboard.invite.cta_secondary', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bekijk credits', en: 'View credits',
  },
  {
    key: 'dashboard.home.brand_line1', content_type: 'text', max_length: 30,
    force: true,
    nl: 'LOCALS CHOICE', en: 'LOCALS CHOICE',
  },
  {
    key: 'dashboard.home.brand_line2', content_type: 'text', max_length: 20,
    force: true,
    nl: 'PASS', en: 'PASS',
  },
  {
    key: 'dashboard.home.pass_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Locals Choice Pass', en: 'Locals Choice Pass',
  },
  {
    key: 'dashboard.home.recommended_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Aanbevolen voor jou', en: 'Recommended for you',
  },
  {
    key: 'dashboard.home.recommended_viewall', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Bekijk alles', en: 'View all',
  },
  {
    key: 'dashboard.home.recommend_cta_book', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Reserveer een tafel', en: 'Book a Table',
  },
  {
    key: 'dashboard.home.recommend_cta_order', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bestel nu', en: 'Order Now',
  },
  {
    key: 'dashboard.home.recommend_cta_view', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bekijk locatie', en: 'View Location',
  },
  {
    key: 'dashboard.home.recommended_empty', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Nog geen aanbevelingen hier.', en: 'No recommendations here yet.',
  },
  {
    key: 'dashboard.home.available_now_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Nu beschikbaar', en: 'Available now',
  },
  {
    key: 'dashboard.home.available_now_accepted', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Geaccepteerd', en: 'Accepted',
  },
  {
    key: 'dashboard.home.available_now_expires', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Verloopt', en: 'Expires',
  },
  {
    key: 'dashboard.home.available_now_cta', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Gebruik nu', en: 'Use Now',
  },
  {
    key: 'dashboard.home.favorites_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Jouw favorieten', en: 'Your favorites',
  },
  {
    key: 'dashboard.home.favorites_cta_book', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Reserveer opnieuw', en: 'Book Again',
  },
  {
    key: 'dashboard.home.favorites_cta_order', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bestel opnieuw', en: 'Order Again',
  },
  {
    key: 'dashboard.home.favorites_cta_visit', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bezoek opnieuw', en: 'Visit Again',
  },

  // ── HOW IT WORKS — MOBILE TIMELINE (top of page, quick 5-step summary) ─────
  {
    key: 'how_it_works.mobile.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Zo werkt het', en: 'How it works',
  },
  {
    key: 'how_it_works.mobile.step_1_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ontdek', en: 'Discover',
  },
  {
    key: 'how_it_works.mobile.step_1_desc', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Vind geselecteerde lokale plekken en exclusieve Choices.',
    en: 'Find selected local places and exclusive Choices.',
  },
  {
    key: 'how_it_works.mobile.step_2_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Kies', en: 'Choose',
  },
  {
    key: 'how_it_works.mobile.step_2_desc', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Kies een Choice die je wilt gebruiken.',
    en: 'Pick a Choice that you want to use.',
  },
  {
    key: 'how_it_works.mobile.step_3_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Gebruik op locatie', en: 'Use on location',
  },
  {
    key: 'how_it_works.mobile.step_3_desc', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Scan de QR-code bij de locatie om je Choice te activeren.',
    en: 'Scan the QR code at the venue to activate your Choice.',
  },
  {
    key: 'how_it_works.mobile.step_4_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geniet', en: 'Enjoy',
  },
  {
    key: 'how_it_works.mobile.step_4_desc', content_type: 'text', max_length: 100,
    force: true,
    nl: 'De ondernemer bevestigt en jij geniet van je voordeel.',
    en: 'The business confirms and you enjoy your benefit.',
  },
  {
    key: 'how_it_works.mobile.step_5_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Kom terug', en: 'Come back',
  },
  {
    key: 'how_it_works.mobile.step_5_desc', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Kom terug, verzamel bezoeken en unlock nog meer voordelen.',
    en: 'Return, collect visits and unlock even more benefits.',
  },

  // ── MEMBER BENEFITS PAGE — "THREE WAYS TO SAVE" ─────────────────────────────
  {
    key: 'homepage.ways.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Drie manieren om te besparen', en: 'Three Ways to Save',
  },
  {
    key: 'homepage.ways.subtitle', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Verschillende voordelen. Meer waarde. Allemaal met je lidmaatschap.',
    en: 'Different perks. More value. All with your membership.',
  },
  {
    key: 'homepage.ways.instant.type', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Instant', en: 'Instant',
  },
  {
    key: 'homepage.ways.instant.tagline', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Pak het nu.', en: 'Take it now.',
  },
  {
    key: 'homepage.ways.instant.body', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Ontvang direct een ledenvoordeel.', en: 'Receive an immediate member benefit.',
  },
  {
    key: 'homepage.ways.instant.example_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'VOORBEELD', en: 'EXAMPLE',
  },
  {
    key: 'homepage.ways.instant.example_title', content_type: 'text', max_length: 20,
    force: true,
    nl: '€10 korting', en: '€10 Off',
  },
  {
    key: 'homepage.ways.instant.example_detail', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Besteed €50', en: 'Spend €50',
  },
  {
    key: 'homepage.ways.instant.example_days', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Ma – Do', en: 'Mon – Thu',
  },
  {
    key: 'homepage.ways.support.type', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Support', en: 'Support',
  },
  {
    key: 'homepage.ways.support.tagline', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Steun lokaal. Word beloond.', en: 'Support local. Get rewarded.',
  },
  {
    key: 'homepage.ways.support.body', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Voltooi een simpele actie.', en: 'Complete a simple action.',
  },
  {
    key: 'homepage.ways.support.check1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bestel online', en: 'Order Online',
  },
  {
    key: 'homepage.ways.support.check2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Reserveer een tafel', en: 'Reserve a Table',
  },
  {
    key: 'homepage.ways.support.check3', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Laat een review achter', en: 'Leave a Review',
  },
  {
    key: 'homepage.ways.support.example_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'VOORBEELDBELONING', en: 'EXAMPLE REWARD',
  },
  {
    key: 'homepage.ways.support.example_title', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Gratis dessert', en: 'Free Dessert',
  },
  {
    key: 'homepage.ways.support.example_detail', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bestel een hoofdgerecht', en: 'Order a Main Course',
  },
  {
    key: 'homepage.ways.unlock.type', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Unlock', en: 'Unlock',
  },
  {
    key: 'homepage.ways.unlock.tagline', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Besteed meer. Unlock meer.', en: 'Spend more. Unlock more.',
  },
  {
    key: 'homepage.ways.unlock.body', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Meer besteden unlockt grotere beloningen.', en: 'Bigger spending unlocks bigger rewards.',
  },
  {
    key: 'homepage.ways.unlock.example_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'VOORBEELD', en: 'EXAMPLE',
  },
  {
    key: 'homepage.ways.unlock.tier1_spend', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Besteed €50', en: 'Spend €50',
  },
  {
    key: 'homepage.ways.unlock.tier1_reward', content_type: 'text', max_length: 20,
    force: true,
    nl: '10% korting', en: '10% Off',
  },
  {
    key: 'homepage.ways.unlock.tier2_spend', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Besteed €75', en: 'Spend €75',
  },
  {
    key: 'homepage.ways.unlock.tier2_reward', content_type: 'text', max_length: 20,
    force: true,
    nl: '20% korting', en: '20% Off',
  },
  {
    key: 'homepage.ways.unlock.tier3_spend', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Besteed €100', en: 'Spend €100',
  },
  {
    key: 'homepage.ways.unlock.tier3_reward', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Gratis item', en: 'Free Item',
  },

  // ── FOR PARTNERS PAGE — MOBILE ───────────────────────────────────────────────
  {
    key: 'homepage.mobile.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Wees onderdeel van de volgende lokale beweging.',
    en: 'Be part of the next local movement.',
  },
  {
    key: 'homepage.mobile.subtitle', content_type: 'text', max_length: 140,
    force: true,
    nl: 'Bereik meer lokale leden zonder commissies, kortingsdruk of platformafhankelijkheid.',
    en: 'Reach more local members without commissions, discount pressure or platform dependence.',
  },
  {
    key: 'homepage.mobile.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Word lid als ondernemer', en: 'Join as a business',
  },
  {
    key: 'homepage.mobile.point_1', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Zichtbaar voor lokale leden', en: 'Visible to local members',
  },
  {
    key: 'homepage.mobile.point_2', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Geen commissie, geen verborgen kosten', en: 'No commission, no hidden fees',
  },
  {
    key: 'homepage.mobile.point_3', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Flexibele Choice Benefits', en: 'Flexible Choice Benefits',
  },
  {
    key: 'homepage.mobile.point_4', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Meer directe steun van klanten', en: 'More direct support from customers',
  },
  {
    key: 'homepage.mobile.point_5', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Makkelijk te beheren & analyseren', en: 'Easy to manage & analyze',
  },

  // ── FOR PARTNERS PAGE — HERO + COPY ──────────────────────────────────────────
  {
    key: 'homepage.partner.badge', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voor ondernemers', en: 'For Partners',
  },
  {
    key: 'homepage.partner.title', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Sterke lokale ondernemers hebben geen extra kortingsplatform nodig.',
    en: "Strong local businesses don't need another discount platform.",
  },
  {
    key: 'homepage.partner.subtitle', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Ze hebben een beter lokaal systeem nodig.', en: 'They need a better local system.',
  },
  {
    key: 'homepage.partner.copy', content_type: 'text', max_length: 300,
    force: true,
    nl: 'LOCALS CHOICE geeft geselecteerde lokale ondernemers zichtbaarheid zonder commissiedruk, gedwongen kortingen of een open lijst waar elke zaak er hetzelfde uitziet.',
    en: 'LOCALS CHOICE gives selected local businesses visibility without commission pressure, forced discounting or an open directory where every business looks the same.',
  },
  {
    key: 'homepage.partner.control_lead', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ondernemers houden de controle.', en: 'Partners stay in control.',
  },
  {
    key: 'homepage.partner.decide_1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Zij bepalen de Benefit.', en: 'They decide the benefit.',
  },
  {
    key: 'homepage.partner.decide_2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Zij bepalen de timing.', en: 'They decide the timing.',
  },
  {
    key: 'homepage.partner.decide_3', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Zij bepalen de voorwaarden.', en: 'They decide the conditions.',
  },
  {
    key: 'homepage.partner.goal_1', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Het doel is niet om lokale ondernemers goedkoper te maken.',
    en: 'The goal is not to make local businesses cheaper.',
  },
  {
    key: 'homepage.partner.goal_2', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Het doel is om sterke lokale ondernemers makkelijker vindbaar, makkelijker te kiezen en waardevoller om naar terug te keren te maken.',
    en: 'The goal is to make strong local businesses easier to discover, easier to choose and more valuable to return to.',
  },
  {
    key: 'homepage.partner.strong_line', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Niet zomaar vermeld. Geselecteerd. Gezien. Versterkt.',
    en: 'Not just listed. Selected. Seen. Strengthened.',
  },
  {
    key: 'homepage.partner.cta_secondary', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Check of jouw zaak bij LOCALS CHOICE past',
    en: 'Check if your business fits LOCALS CHOICE',
  },

  // ── FOR PARTNERS PAGE — USP CARDS ────────────────────────────────────────────
  {
    key: 'homepage.partner.usp_1_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen commissiedruk', en: 'No commission pressure',
  },
  {
    key: 'homepage.partner.usp_1_body', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Geen commissie per bestelling, reservering of bezoek.',
    en: 'No commission per order, reservation or visit.',
  },
  {
    key: 'homepage.partner.usp_2_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen kortingsdump', en: 'No discount dumping',
  },
  {
    key: 'homepage.partner.usp_2_body', content_type: 'text', max_length: 140,
    force: true,
    nl: "Benefits kunnen cadeaus, upgrades, drankjes, desserts, loyaliteitsbeloningen of exclusieve extra's zijn.",
    en: 'Benefits can be gifts, upgrades, drinks, desserts, loyalty rewards or exclusive extras.',
  },
  {
    key: 'homepage.partner.usp_3_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bepaal je eigen Benefit', en: 'Control your benefit',
  },
  {
    key: 'homepage.partner.usp_3_body', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Ondernemers bepalen wat ze aanbieden, wanneer het geldt en onder welke voorwaarden.',
    en: 'Partners decide what they offer, when it applies and under which conditions.',
  },
  {
    key: 'homepage.partner.usp_4_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Meer directe lokale bezoeken', en: 'More direct local visits',
  },
  {
    key: 'homepage.partner.usp_4_body', content_type: 'text', max_length: 100,
    force: true,
    nl: 'LOCALS CHOICE zet ontdekking om in echte bezoeken en herhaalbezoeken.',
    en: 'LOCALS CHOICE turns discovery into real visits and repeat visits.',
  },
  {
    key: 'homepage.partner.usp_5_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Verdien door groei', en: 'Earn through growth',
  },
  {
    key: 'homepage.partner.usp_5_body', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Ondernemers kunnen profiteren van referral- en beloningsmogelijkheden.',
    en: 'Partners can benefit through referral and reward opportunities.',
  },
  {
    key: 'homepage.partner.usp_6_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Gecureerde zichtbaarheid', en: 'Curated visibility',
  },
  {
    key: 'homepage.partner.usp_6_body', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Ondernemers maken deel uit van een geselecteerd lokaal netwerk, geen open lijst.',
    en: 'Partners are part of a selected local network, not an open list.',
  },

  // ── FOR PARTNERS PAGE — FEATURES SECTION (shared 'for_business' prefix) ─────
  {
    key: 'for_business.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Trek meer klanten aan', en: 'Bring more customers',
  },
  {
    key: 'for_business.subtitle', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Bereik nieuwe klanten, verhoog herhaalbezoeken en word onderdeel van een gecureerde lokale membership-ervaring.',
    en: 'Reach new customers, increase repeat visits, and become part of a curated local membership experience.',
  },
  {
    key: 'for_business.cta_primary', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Word partner', en: 'Become a Partner',
  },
  {
    key: 'for_business.cta_secondary', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Meer informatie', en: 'Learn More',
  },

  // ── COMMUNITY PAGE ────────────────────────────────────────────────────────────
  {
    key: 'homepage.community.badge', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Samen groeien', en: 'Growing Together',
  },
  {
    key: 'homepage.community.title', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Nieuwe Areas. Lokale initiatieven. Eén groeiend netwerk.',
    en: 'New Areas. Local initiatives. One growing network.',
  },
  {
    key: 'homepage.community.sub', content_type: 'text', max_length: 160,
    force: true,
    nl: "Bekijk waar LocalsChoice.nl hierna uitbreidt en de lokale initiatieven die we trots ondersteunen.",
    en: "See where LocalsChoice.nl is expanding next and the local initiatives we're proud to support.",
  },
  {
    key: 'homepage.areas.live_note', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Volledige member-toegang is hier vandaag geopend.',
    en: 'Full member access is open here today.',
  },
  {
    key: 'homepage.areas.haarlem_coast_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem & Coast', en: 'Haarlem & Coast',
  },
  {
    key: 'homepage.areas.behind_area_1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Regio Rotterdam', en: 'Rotterdam Area',
  },
  {
    key: 'homepage.areas.behind_area_2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Den Haag & Kust', en: 'The Hague & Coast',
  },
  {
    key: 'homepage.areas.behind_area_3', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Leiden & Duinen', en: 'Leiden & Dunes',
  },
  {
    key: 'homepage.areas.behind_area_4', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Regio Groningen', en: 'Groningen Area',
  },
  {
    key: 'homepage.areas.behind_area_5', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Heuvelland Maastricht', en: 'Maastricht Hills',
  },
  {
    key: 'homepage.areas.behind_area_6', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Regio Brabant', en: 'Brabant Area',
  },
  {
    key: 'homepage.areas.behind_area_7', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Regio Eindhoven', en: 'Eindhoven Area',
  },
  {
    key: 'homepage.areas.behind_area_8', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Regio Twente', en: 'Twente Area',
  },
  {
    key: 'homepage.areas.behind_area_9', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Regio Amsterdam', en: 'Amsterdam Area',
  },
  {
    key: 'homepage.areas.behind_area_10', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Regio Utrecht', en: 'Utrecht Area',
  },
  {
    key: 'homepage.areas.behind_area_11', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Alkmaar & Noordkust', en: 'Alkmaar & North Coast',
  },
  {
    key: 'homepage.areas.behind_area_12', content_type: 'text', max_length: 20,
    force: true,
    nl: '& meer', en: '& more',
  },
  {
    key: 'homepage.initiatives.badge', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Lokale Initiatieven', en: 'Local Initiatives',
  },
  {
    key: 'homepage.initiatives.card_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Wat dit betekent', en: 'What this means',
  },
  {
    key: 'homepage.initiatives.point_1', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Geen donatieplatform', en: 'Not a donation platform',
  },
  {
    key: 'homepage.initiatives.point_2', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Geen automatische selectie', en: 'No automatic selection',
  },
  {
    key: 'homepage.initiatives.point_3', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Meer ruimte voor initiatieven die een Area sterker maken',
    en: 'More space for initiatives that make an Area stronger',
  },

  // ── BENEFIT DETAILS PAGE ─────────────────────────────────────────────────────
  {
    key: 'benefit_details.default_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Benefit', en: 'Benefit',
  },
  {
    key: 'benefit_details.not_found_text', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Benefit niet gevonden.', en: 'Benefit not found.',
  },
  {
    key: 'benefit_details.back_to_locations', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Terug naar Locaties', en: 'Back to Locations',
  },
  {
    key: 'benefit_details.cta_login', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Log in om te onthullen', en: 'Log in to reveal',
  },
  {
    key: 'benefit_details.cta_get_pass', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Koop pass', en: 'Get Pass',
  },
  {
    key: 'benefit_details.cta_order_direct', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bestel direct', en: 'Order direct',
  },
  {
    key: 'benefit_details.cta_book_direct', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Boek direct', en: 'Book direct',
  },
  {
    key: 'benefit_details.cta_scan_qr', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Scan QR', en: 'Scan QR',
  },
  {
    key: 'benefit_details.validity_caption', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Je looptijd start bij je eerste geldige scan.',
    en: 'Your validity period starts with your first valid scan.',
  },
  {
    key: 'benefit_details.valid_today_until_prefix', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Vandaag geldig tot', en: 'Valid today until',
  },
  {
    key: 'benefit_details.valid_today', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Vandaag geldig', en: 'Valid today',
  },
  {
    key: 'benefit_details.section_what_you_get', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Wat je krijgt', en: 'What you get',
  },
  {
    key: 'benefit_details.section_main_condition', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Belangrijkste voorwaarde', en: 'Main condition',
  },
  {
    key: 'benefit_details.section_valid_time', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geldige tijd', en: 'Valid time',
  },
  {
    key: 'benefit_details.section_extra_conditions', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Extra voorwaarden & uitzonderingen', en: 'Extra conditions & exceptions',
  },
  {
    key: 'benefit_details.section_where_to_use', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Waar te gebruiken', en: 'Where to use',
  },
  {
    key: 'benefit_details.section_how_to_use', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Hoe gebruik je deze Benefit', en: 'How to use this Benefit',
  },
  {
    key: 'benefit_details.faq_link_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Veelgestelde vragen', en: 'Frequently asked questions',
  },
  {
    key: 'benefit_details.condition_1', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Alleen geldig op locatie.', en: 'Valid at the location only.',
  },
  {
    key: 'benefit_details.condition_2', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Niet geldig in combinatie met andere aanbiedingen.',
    en: 'Not valid in combination with other offers.',
  },
  {
    key: 'benefit_details.condition_3', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Maximaal 1 Benefit per persoon.', en: 'Maximum 1 Benefit per person.',
  },
  {
    key: 'benefit_details.condition_4', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Beschikbaarheid kan afhangen van drukte of voorraad.',
    en: 'Availability may depend on busy moments or stock.',
  },
  {
    key: 'benefit_details.condition_5', content_type: 'text', max_length: 80,
    force: true,
    nl: 'De ondernemer bevestigt de aanvraag op locatie.',
    en: 'The business confirms the request at the location.',
  },
  {
    key: 'benefit_details.steps_warning', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Pas na bevestiging telt de Benefit als gebruikt.',
    en: 'Only after confirmation does the Benefit count as used.',
  },
  {
    key: 'benefit_details.map_region_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem & Coast', en: 'Haarlem & Coast',
  },
  {
    key: 'benefit_details.step_scan_1', content_type: 'text', max_length: 60,
    force: true,
    nl: "Open de Benefit en tik op 'Scan QR'.",
    en: "Open the Benefit and tap 'Scan QR'.",
  },
  {
    key: 'benefit_details.step_scan_2', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Scan de QR-code op de locatie.', en: 'Scan the QR code at the place.',
  },
  {
    key: 'benefit_details.step_order_1', content_type: 'text', max_length: 60,
    force: true,
    nl: "Open de Benefit en tik op 'Bestel direct'.",
    en: "Open the Benefit and tap 'Order direct'.",
  },
  {
    key: 'benefit_details.step_order_2', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Plaats je bestelling — de korting wordt toegepast bij het afrekenen.',
    en: 'Place your order — the discount is applied at checkout.',
  },
  {
    key: 'benefit_details.step_book_1', content_type: 'text', max_length: 60,
    force: true,
    nl: "Open de Benefit en tik op 'Boek direct'.",
    en: "Open the Benefit and tap 'Book direct'.",
  },
  {
    key: 'benefit_details.step_book_2', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Rond je reservering af bij de ondernemer.',
    en: 'Complete your booking with the business.',
  },
  {
    key: 'benefit_details.step_wait_confirmation', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Wacht op bevestiging van de ondernemer.',
    en: 'Wait for confirmation from the business.',
  },
  {
    key: 'benefit_details.badge_instant', content_type: 'text', max_length: 20,
    force: true,
    nl: 'INSTANT', en: 'INSTANT',
  },
  {
    key: 'benefit_details.badge_loyalty', content_type: 'text', max_length: 20,
    force: true,
    nl: 'LOYALTY', en: 'LOYALTY',
  },
  {
    key: 'benefit_details.badge_unlock', content_type: 'text', max_length: 20,
    force: true,
    nl: 'UNLOCK', en: 'UNLOCK',
  },

  // ── SCAN PAGE (vendor scans a customer's pass QR) ───────────────────────────
  {
    key: 'scan.brand_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Locals Choice', en: 'Locals Choice',
  },
  {
    key: 'scan.loading_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Laden…', en: 'Loading…',
  },
  {
    key: 'scan.invalid_link_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ongeldige scanlink', en: 'Invalid scan link',
  },
  {
    key: 'scan.invalid_link_body', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Deze scanlink is ongeldig. Neem contact op met je beheerder.',
    en: 'This scan link is invalid. Contact your admin.',
  },
  {
    key: 'scan.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Scan QR-code', en: 'Scan QR code',
  },
  {
    key: 'scan.subtitle', content_type: 'text', max_length: 40,
    force: true,
    nl: 'op locatie', en: 'at the location',
  },
  {
    key: 'scan.hint_scanning', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Richt de camera op de QR-code van de klant.',
    en: "Point the camera at the customer's QR code.",
  },
  {
    key: 'scan.hint_idle', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Camera wordt gestart…', en: 'Initialising camera…',
  },
  {
    key: 'scan.checking_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Pas wordt gecontroleerd…', en: 'Checking pass…',
  },
  {
    key: 'scan.checking_subtitle', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Even geduld', en: 'Please wait',
  },
  {
    key: 'scan.error_https', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Camera vereist een beveiligde verbinding (HTTPS). Vraag je beheerder om HTTPS in te schakelen.',
    en: 'Camera requires a secure connection (HTTPS). Ask your admin to enable HTTPS.',
  },
  {
    key: 'scan.error_permission', content_type: 'text', max_length: 140,
    force: true,
    nl: 'Cameratoegang is geweigerd. Sta cameratoegang toe in je browserinstellingen en probeer opnieuw.',
    en: 'Camera access was denied. Allow camera access in your browser settings and try again.',
  },
  {
    key: 'scan.error_generic', content_type: 'text', max_length: 140,
    force: true,
    nl: 'De camera kon niet worden gestart. Zorg dat geen andere app de camera gebruikt en probeer opnieuw.',
    en: 'Could not start the camera. Make sure no other app is using it, then try again.',
  },
  {
    key: 'scan.error_server', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Kon de server niet bereiken. Probeer het opnieuw.',
    en: 'Could not reach server. Please try again.',
  },
  {
    key: 'scan.retry_cta', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Probeer opnieuw', en: 'Try again',
  },

  // ── QR SCAN PAGE (generic "scan any URL" utility page) ──────────────────────
  {
    key: 'qr_scan.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Scan QR-code', en: 'Scan QR code',
  },
  {
    key: 'qr_scan.subtitle', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Richt de camera op de Locals Choice QR-code.',
    en: 'Point the camera at the Locals Choice QR code.',
  },
  {
    key: 'qr_scan.hint_scanning', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Richt de camera op de LOCALS CHOICE QR-code.',
    en: 'Point the camera at the LOCALS CHOICE QR code.',
  },
  {
    key: 'qr_scan.hint_idle', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Camera wordt gestart…', en: 'Initialising camera…',
  },
  {
    key: 'qr_scan.error_https', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Camera vereist een beveiligde verbinding (HTTPS).',
    en: 'Camera requires a secure connection (HTTPS).',
  },
  {
    key: 'qr_scan.error_permission', content_type: 'text', max_length: 140,
    force: true,
    nl: 'Cameratoegang is geweigerd. Sta cameratoegang toe in je browserinstellingen en probeer opnieuw.',
    en: 'Camera access was denied. Allow camera access in your browser settings and try again.',
  },
  {
    key: 'qr_scan.error_generic', content_type: 'text', max_length: 140,
    force: true,
    nl: 'De camera kon niet worden gestart. Zorg dat geen andere app de camera gebruikt en probeer opnieuw.',
    en: 'Could not start the camera. Make sure no other app is using it, then try again.',
  },
  {
    key: 'qr_scan.retry_cta', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Probeer opnieuw', en: 'Try again',
  },
  {
    key: 'qr_scan.result_valid_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Link gevonden', en: 'Link found',
  },
  {
    key: 'qr_scan.result_valid_body', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Tik hieronder om deze link in een nieuw tabblad te openen.',
    en: 'Tap below to open this link in a new tab.',
  },
  {
    key: 'qr_scan.open_link_cta', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Open link', en: 'Open link',
  },
  {
    key: 'qr_scan.scan_another_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Scan een andere code', en: 'Scan another code',
  },
  {
    key: 'qr_scan.result_invalid_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen geldige link', en: 'Not a valid link',
  },
  {
    key: 'qr_scan.result_invalid_body', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Deze QR-code bevat geen weblink. Probeer een andere code te scannen.',
    en: "This QR code doesn't contain a web link. Please try scanning a different code.",
  },

  // ── THANK YOU PAGE (payment success) ────────────────────────────────────────
  {
    key: 'thank_you.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Betaling gelukt!', en: 'Payment successful!',
  },
  {
    key: 'thank_you.subtitle', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Je pass is nu actief.', en: 'Your pass is now active.',
  },
  {
    key: 'thank_you.valid_until_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Geldig tot', en: 'Valid until',
  },
  {
    key: 'thank_you.cta_explore', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ontdek plekken', en: 'Explore places',
  },
  {
    key: 'thank_you.cta_my_pass', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ga naar Mijn Pas', en: 'Go to My Pass',
  },

  // ── PAYMENT FAILED PAGE ──────────────────────────────────────────────────────
  {
    key: 'payment_failed.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Betaling mislukt', en: 'Payment failed',
  },
  {
    key: 'payment_failed.subtitle', content_type: 'text', max_length: 60,
    force: true,
    nl: 'De ondernemer bevestigt jouw Choice.', en: 'The business will confirm your Choice.',
  },
  {
    key: 'payment_failed.retry_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Probeer opnieuw met', en: 'Try again with',
  },
  {
    key: 'payment_failed.method_ideal', content_type: 'text', max_length: 20,
    force: true,
    nl: 'IDEAL', en: 'IDEAL',
  },
  {
    key: 'payment_failed.method_creditcard', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Creditcard', en: 'Credit card',
  },

  // ── CLAIM PAGE (public, reached via a venue's QR code) ──────────────────────
  {
    key: 'claim.brand_name', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Locals Choice', en: 'Locals Choice',
  },
  {
    key: 'claim.location_tag', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Deelnemende locatie', en: 'Participating Location',
  },
  {
    key: 'claim.error_invalid_deal_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Benefit niet beschikbaar', en: 'Benefit unavailable',
  },
  {
    key: 'claim.error_invalid_deal_body', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Deze benefit is niet meer beschikbaar op deze locatie.',
    en: 'This benefit is no longer available at this location.',
  },
  {
    key: 'claim.error_invalid_deal_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk beschikbare benefits', en: 'View available benefits',
  },
  {
    key: 'claim.error_not_found_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Locatie niet gevonden', en: 'Location not found',
  },
  {
    key: 'claim.error_not_found_body', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Deze QR-code is mogelijk ongeldig of verlopen.',
    en: 'This QR code may be invalid or expired.',
  },
  {
    key: 'claim.login_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Log in om te claimen', en: 'Log in to claim',
  },
  {
    key: 'claim.login_body', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Log in op je Locals Choice-account om een benefit op deze locatie te claimen.',
    en: 'Sign in to your Locals Choice account to claim a benefit at this location.',
  },
  {
    key: 'claim.login_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Log in om te claimen', en: 'Log in to claim',
  },
  {
    key: 'claim.pass_required_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Pass vereist', en: 'Pass required',
  },
  {
    key: 'claim.pass_required_body', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Je hebt een actieve Locals Choice-pass nodig om deze benefit op deze locatie te claimen.',
    en: 'You need an active Locals Choice pass to claim this benefit at this location.',
  },
  {
    key: 'claim.pass_required_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Koop een pass', en: 'Get a pass',
  },
  {
    key: 'claim.hint_confirm', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bevestig benefit om te claimen', en: 'Confirm benefit to claim',
  },
  {
    key: 'claim.hint_select', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Kies een benefit om te claimen', en: 'Select a benefit to claim',
  },
  {
    key: 'claim.error_no_pass_prefix', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Een actieve Locals Choice-pass is vereist om deze benefit te claimen.',
    en: 'An active Locals Choice pass is required to claim this benefit.',
  },
  {
    key: 'claim.error_no_pass_cta', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Koop een pass →', en: 'Get a pass →',
  },
  {
    key: 'claim.cta_locked', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Koop een pass om te claimen →', en: 'Get a pass to claim →',
  },
  {
    key: 'claim.cta_pending', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Wachten op bevestiging', en: 'Pending confirmation',
  },
  {
    key: 'claim.cta_used', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Al gebruikt', en: 'Already used',
  },
  {
    key: 'claim.cta_used_today', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Vandaag gebruikt', en: 'Used today',
  },
  {
    key: 'claim.cta_claiming', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bezig met claimen…', en: 'Claiming…',
  },
  {
    key: 'claim.cta_claim', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Claim benefit →', en: 'Claim benefit →',
  },
  {
    key: 'claim.success_tag', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Claim ingediend', en: 'Claim Submitted',
  },
  {
    key: 'claim.success_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Je bent klaar!', en: "You're all set!",
  },
  {
    key: 'claim.success_body_prefix', content_type: 'text', max_length: 40,
    force: true,
    nl: 'De locatie bevestigt jouw', en: 'The venue will confirm your',
  },
  {
    key: 'claim.success_body_suffix', content_type: 'text', max_length: 20,
    force: true,
    nl: 'binnenkort.', en: 'shortly.',
  },
  {
    key: 'claim.default_benefit_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'benefit', en: 'benefit',
  },

  // ── VENDOR CLAIMS PAGE (private management page, dashboard_token gated) ─────
  {
    key: 'vendor_claims.brand_sub', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ondernemersdashboard', en: 'Vendor Dashboard',
  },
  {
    key: 'vendor_claims.invalid_link_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ongeldige link', en: 'Invalid link',
  },
  {
    key: 'vendor_claims.invalid_link_body', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Geen dashboardtoken gevonden in deze URL.',
    en: 'No dashboard token found in this URL.',
  },
  {
    key: 'vendor_claims.not_found_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Dashboard niet gevonden', en: 'Dashboard not found',
  },
  {
    key: 'vendor_claims.not_found_body', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Deze link is mogelijk ongeldig of verlopen.',
    en: 'This link may be invalid or expired.',
  },
  {
    key: 'vendor_claims.live_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Live', en: 'Live',
  },
  {
    key: 'vendor_claims.tab_all', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Alle', en: 'All',
  },
  {
    key: 'vendor_claims.section_pending', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Openstaande claims', en: 'Pending Claims',
  },
  {
    key: 'vendor_claims.section_today', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Vandaag', en: 'Today',
  },
  {
    key: 'vendor_claims.section_history', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Geschiedenis', en: 'History',
  },
  {
    key: 'vendor_claims.empty_pending', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen openstaande claims.', en: 'No pending claims.',
  },
  {
    key: 'vendor_claims.empty_today', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen afgehandelde claims vandaag.', en: 'No resolved claims today.',
  },
  {
    key: 'vendor_claims.empty_history', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Geen geschiedenis.', en: 'No history.',
  },
  {
    key: 'vendor_claims.empty_history_date', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen geschiedenis voor deze datum.', en: 'No history for this date.',
  },
  {
    key: 'vendor_claims.accept_cta', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Accepteren', en: 'Accept',
  },
  {
    key: 'vendor_claims.reject_cta', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Afwijzen', en: 'Reject',
  },
  {
    key: 'vendor_claims.error_conflict', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Deze claim is al afgehandeld — de lijst wordt vernieuwd.',
    en: 'This claim was already resolved — refreshing the list.',
  },
  {
    key: 'vendor_claims.error_generic', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Er is iets misgegaan. Probeer het opnieuw.',
    en: 'Something went wrong. Please try again.',
  },
  {
    key: 'vendor_claims.pass_suffix', content_type: 'text', max_length: 20,
    force: true,
    nl: 'pas', en: 'pass',
  },
  {
    key: 'vendor_claims.pass_3days', content_type: 'text', max_length: 20,
    force: true,
    nl: '3 Dagen', en: '3 Days',
  },
  {
    key: 'vendor_claims.pass_3weeks', content_type: 'text', max_length: 20,
    force: true,
    nl: '3 Weken', en: '3 Weeks',
  },
  {
    key: 'vendor_claims.pass_3months', content_type: 'text', max_length: 20,
    force: true,
    nl: '3 Maanden', en: '3 Months',
  },
  {
    key: 'vendor_claims.pass_1year', content_type: 'text', max_length: 20,
    force: true,
    nl: '1 Jaar', en: '1 Year',
  },

  // ── PARTNER DASHBOARD (private, dashboard_token gated) ──────────────────────
  {
    key: 'partner_dashboard.invalid_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ongeldige dashboardlink', en: 'Invalid dashboard link',
  },
  {
    key: 'partner_dashboard.invalid_body', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen token gevonden in deze URL.', en: 'No token found in this URL.',
  },
  {
    key: 'partner_dashboard.not_found_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Dashboard niet gevonden', en: 'Dashboard not found',
  },
  {
    key: 'partner_dashboard.not_found_body', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Deze link is mogelijk ongeldig of verlopen. Neem contact op met je accountmanager.',
    en: 'This link may be invalid or expired. Please contact your account manager.',
  },
  {
    key: 'partner_dashboard.welcome_prefix', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Welkom terug,', en: 'Welcome back,',
  },
  {
    key: 'partner_dashboard.partner_since_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Partner sinds', en: 'Partner since',
  },
  {
    key: 'partner_dashboard.referral_word', content_type: 'text', max_length: 20,
    force: true,
    nl: 'verwijzing', en: 'referral',
  },
  {
    key: 'partner_dashboard.referral_word_plural', content_type: 'text', max_length: 20,
    force: true,
    nl: 'verwijzingen', en: 'referrals',
  },
  {
    key: 'partner_dashboard.total_suffix', content_type: 'text', max_length: 20,
    force: true,
    nl: 'totaal', en: 'total',
  },
  {
    key: 'partner_dashboard.stat_total_rewards_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Totaal verdiende beloningen', en: 'Total Rewards Earned',
  },
  {
    key: 'partner_dashboard.stat_total_rewards_sub', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Alle geldige beloningen', en: 'All non-invalid rewards',
  },
  {
    key: 'partner_dashboard.stat_total_referrals_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Totaal verwijzingen', en: 'Total Referrals',
  },
  {
    key: 'partner_dashboard.stat_total_referrals_sub', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Passen verkocht via jouw code', en: 'Passes sold via your code',
  },
  {
    key: 'partner_dashboard.stat_pending_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'In behandeling', en: 'Pending',
  },
  {
    key: 'partner_dashboard.stat_pending_sub', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Wacht op goedkeuring', en: 'Awaiting approval',
  },
  {
    key: 'partner_dashboard.stat_paid_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Uitbetaald', en: 'Paid Out',
  },
  {
    key: 'partner_dashboard.stat_paid_sub', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Succesvol uitbetaald', en: 'Successfully paid',
  },
  {
    key: 'partner_dashboard.earnings_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Inkomsten per pastype', en: 'Earnings by Pass Type',
  },
  {
    key: 'partner_dashboard.status_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Beloningen per status', en: 'Rewards by Status',
  },
  {
    key: 'partner_dashboard.link_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Jouw verwijzingslink', en: 'Your Referral Link',
  },
  {
    key: 'partner_dashboard.link_hint', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Deel deze link — klanten komen direct op de passen-pagina met jouw korting al toegepast.',
    en: 'Share this link — customers land directly on the passes section with your discount pre-applied.',
  },
  {
    key: 'partner_dashboard.copy_link_cta', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Link kopiëren', en: 'Copy Link',
  },
  {
    key: 'partner_dashboard.copied_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Gekopieerd!', en: 'Copied!',
  },
  {
    key: 'partner_dashboard.referral_code_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Verwijzingscode', en: 'Referral code',
  },
  {
    key: 'partner_dashboard.copy_code_cta', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Code kopiëren', en: 'Copy Code',
  },
  {
    key: 'partner_dashboard.qr_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'QR-codes van jouw locaties', en: 'Your Venue QR Codes',
  },
  {
    key: 'partner_dashboard.qr_hint', content_type: 'text', max_length: 140,
    force: true,
    nl: 'Print en toon deze bij elke locatie zodat klanten kunnen scannen om benefits te claimen.',
    en: 'Print and display these at each venue so customers can scan to claim benefits.',
  },
  {
    key: 'partner_dashboard.copy_cta', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Kopiëren', en: 'Copy',
  },
  {
    key: 'partner_dashboard.history_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Verwijzingsgeschiedenis', en: 'Referral History',
  },
  {
    key: 'partner_dashboard.table_empty', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Nog geen verwijzingen.', en: 'No referrals yet.',
  },
  {
    key: 'partner_dashboard.th_pass_code', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Pascode', en: 'Pass Code',
  },
  {
    key: 'partner_dashboard.th_pass_type', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Pastype', en: 'Pass Type',
  },
  {
    key: 'partner_dashboard.th_reward', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Beloning', en: 'Reward',
  },
  {
    key: 'partner_dashboard.th_status', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Status', en: 'Status',
  },
  {
    key: 'partner_dashboard.th_date', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Datum', en: 'Date',
  },
  {
    key: 'partner_dashboard.prev_cta', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Vorige', en: 'Prev',
  },
  {
    key: 'partner_dashboard.next_cta', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Volgende', en: 'Next',
  },
  {
    key: 'partner_dashboard.page_info_prefix', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Pagina', en: 'Page',
  },
  {
    key: 'partner_dashboard.page_info_of', content_type: 'text', max_length: 10,
    force: true,
    nl: 'van', en: 'of',
  },
  {
    key: 'partner_dashboard.pass_3days', content_type: 'text', max_length: 20,
    force: true,
    nl: '3 Dagen', en: '3 Days',
  },
  {
    key: 'partner_dashboard.pass_3weeks', content_type: 'text', max_length: 20,
    force: true,
    nl: '3 Weken', en: '3 Weeks',
  },
  {
    key: 'partner_dashboard.pass_3months', content_type: 'text', max_length: 20,
    force: true,
    nl: '3 Maanden', en: '3 Months',
  },
  {
    key: 'partner_dashboard.pass_1year', content_type: 'text', max_length: 20,
    force: true,
    nl: '1 Jaar', en: '1 Year',
  },

  // ── CTA WARNING MODAL (Order/Book/Scan tapped outside valid window) ────────
  {
    key: 'cta_warning_modal.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Mogelijk nu niet beschikbaar', en: 'Might not be available right now',
  },
  {
    key: 'cta_warning_modal.desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Dit voordeel is mogelijk op dit moment niet geldig. Het kanaal van de aanbieder bepaalt de uiteindelijke beschikbaarheid en afhandeling.',
    en: 'This benefit may not be valid at this moment. The vendor channel handles final availability and fulfillment.',
  },
  {
    key: 'cta_warning_modal.cancel_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Annuleren', en: 'Cancel',
  },
  {
    key: 'cta_warning_modal.continue_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Toch doorgaan', en: 'Continue anyway',
  },

  // ── ORDER / BOOK DIRECT MODAL ────────────────────────────────────────────────
  {
    key: 'order_book_modal.call_venue_label', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Bel de locatie', en: 'Call the venue',
  },
  {
    key: 'order_book_modal.order.title_template', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Bestel direct bij {name}', en: 'Order direct from {name}',
  },
  {
    key: 'order_book_modal.order.cta_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ga naar bestelpagina', en: 'Go to order page',
  },
  {
    key: 'order_book_modal.order.footer', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Je wordt doorgestuurd naar het eigen bestelsysteem van de locatie.',
    en: "You will be redirected to the venue's own ordering system.",
  },
  {
    key: 'order_book_modal.order.benefit_1_title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Geen commissie', en: 'No commission',
  },
  {
    key: 'order_book_modal.order.benefit_1_desc', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Je bestelt rechtstreeks bij de locatie', en: 'You order directly with the venue',
  },
  {
    key: 'order_book_modal.order.benefit_2_title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Steun lokaal', en: 'Support local',
  },
  {
    key: 'order_book_modal.order.benefit_2_desc', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Je steunt de lokale onderneming', en: 'You support the local business',
  },
  {
    key: 'order_book_modal.order.benefit_3_title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Beste ervaring', en: 'Best experience',
  },
  {
    key: 'order_book_modal.order.benefit_3_desc', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Direct contact en service', en: 'Direct service and contact',
  },
  {
    key: 'order_book_modal.order.benefit_4_title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Snel en makkelijk', en: 'Fast and easy',
  },
  {
    key: 'order_book_modal.order.benefit_4_desc', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Bestel en betaal via hun eigen platform', en: 'Order and pay on their platform',
  },
  {
    key: 'order_book_modal.book.title_template', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Boek direct bij {name}', en: 'Book direct at {name}',
  },
  {
    key: 'order_book_modal.book.cta_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ga naar boekingspagina', en: 'Go to booking page',
  },
  {
    key: 'order_book_modal.book.footer', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Je wordt doorgestuurd naar het eigen boekingssysteem van de locatie.',
    en: "You will be redirected to the venue's own booking system.",
  },
  {
    key: 'order_book_modal.book.benefit_1_title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Direct contact', en: 'Direct contact',
  },
  {
    key: 'order_book_modal.book.benefit_1_desc', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Boek rechtstreeks bij de locatie', en: 'Book directly with the venue',
  },
  {
    key: 'order_book_modal.book.benefit_2_title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Beste beschikbaarheid', en: 'Best availability',
  },
  {
    key: 'order_book_modal.book.benefit_2_desc', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Altijd de laatste beschikbaarheid', en: 'Always the latest availability',
  },
  {
    key: 'order_book_modal.book.benefit_3_title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Steun lokaal', en: 'Support local',
  },
  {
    key: 'order_book_modal.book.benefit_3_desc', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Je steunt de lokale onderneming', en: 'You support the local business',
  },
  {
    key: 'order_book_modal.book.benefit_4_title', content_type: 'text', max_length: 30,
    force: true,
    nl: 'Geen boekingskosten', en: 'No booking fees',
  },
  {
    key: 'order_book_modal.book.benefit_4_desc', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Je boekt zonder extra kosten', en: 'You book without extra costs',
  },

  // ── PRIVACY POLICY PAGE ─────────────────────────────────────────────────────
  {
    key: 'privacy.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Privacybeleid', en: 'Privacy Policy',
  },
  {
    key: 'privacy.updated', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Laatst bijgewerkt: juli 2026', en: 'Last updated: July 2026',
  },
  {
    key: 'privacy.intro', content_type: 'text', max_length: 400,
    force: true,
    nl: 'Dit Privacybeleid legt uit welke persoonsgegevens Locals Choice verzamelt, waarom we deze verzamelen en hoe je hier controle over hebt. Door Locals Choice te gebruiken, ga je akkoord met de hier beschreven werkwijze.',
    en: 'This Privacy Policy explains what personal data Locals Choice collects, why we collect it, and how you can control it. By using Locals Choice, you agree to the practices described here.',
  },
  {
    key: 'privacy.s1.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Welke informatie we verzamelen', en: 'Information we collect',
  },
  {
    key: 'privacy.s1.p1', content_type: 'text', max_length: 400,
    force: true,
    nl: 'Wanneer je een account aanmaakt, verzamelen we je naam, e-mailadres en, als je inlogt met Google, de basisprofielgegevens die Google met ons deelt. Als je een profielfoto toevoegt, bewaren we die ook.',
    en: "When you create an account, we collect your name, email address and, if you sign in with Google, the basic profile information Google shares with us. If you add a profile photo, we store that too.",
  },
  {
    key: 'privacy.s1.p2', content_type: 'text', max_length: 400,
    force: true,
    nl: 'Wanneer je contact met ons opneemt via het contactformulier, verzamelen we je naam, e-mailadres, telefoonnummer en het bericht dat je ons stuurt.',
    en: "When you reach out through our contact form we collect your name, email address, phone number and the message you send us.",
  },
  {
    key: 'privacy.s1.p3', content_type: 'text', max_length: 400,
    force: true,
    nl: 'Wanneer je een Membership Pass koopt, wordt de betaling verwerkt door onze betaalprovider via iDEAL of creditcard. Wij slaan je volledige kaart- of bankgegevens niet zelf op.',
    en: "When you purchase a Membership Pass, payment is processed by our payment provider using iDEAL or credit card. We do not store your full card or bank details ourselves.",
  },
  {
    key: 'privacy.s1.p4', content_type: 'text', max_length: 500,
    force: true,
    nl: 'We slaan gegevens op over je gebruik van de dienst: je Membership Pass en de looptijd ervan, Choices die je inwisselt of als favoriet opslaat, activiteitengeschiedenis, verwijzings- en partnercodes, en je globale locatie wanneer je locatiegebaseerde functies gebruikt, zoals het vinden van plekken in de buurt.',
    en: "We store data related to your use of the service: your Membership Pass and its validity period, Choices you redeem or save as likes, activity history, referral and partner codes, and your approximate location when you use location-based features such as finding nearby places.",
  },
  {
    key: 'privacy.s2.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Cookies en lokale opslag', en: 'Cookies and local storage',
  },
  {
    key: 'privacy.s2.p1', content_type: 'text', max_length: 500,
    force: true,
    nl: "We gebruiken de lokale opslag van je browser (geen tracking cookies van derden) om praktische zaken te onthouden, zoals je themavoorkeur, je actieve sessie, je pastoken en eventuele verwijzings- of partnercode waarmee je bent binnengekomen. Deze gegevens blijven op je apparaat en worden alleen naar onze servers gestuurd om je ingelogd te houden en de juiste pass of verwijzing toe te passen.",
    en: "We use your browser's local storage (not third-party tracking cookies) to remember practical things like your theme preference, your active session, your pass token, and any referral or partner code you arrived with. This data stays on your device and is sent to our servers only to keep you signed in and to apply the correct pass or referral.",
  },
  {
    key: 'privacy.s3.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Hoe we je informatie gebruiken', en: 'How we use your information',
  },
  {
    key: 'privacy.s3.p1', content_type: 'text', max_length: 300,
    force: true,
    nl: 'We gebruiken je informatie om je account aan te maken en te beheren, pasaankopen te verwerken, je Choices te laten inwisselen bij partnerlocaties, te reageren op je contactverzoeken en de dienst te verbeteren.',
    en: "We use your information to create and manage your account, process pass purchases, let you redeem Choices at partner locations, respond to your contact requests, and improve the service.",
  },
  {
    key: 'privacy.s3.p2', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Als je je aanmeldt als zakelijke partner, gebruiken we je informatie om je partnerdashboard, de Benefits die je aanbiedt en claims daarop te beheren.',
    en: "If you sign up as a business partner, we use your information to manage your partner dashboard, the Benefits you offer, and claims made against them.",
  },
  {
    key: 'privacy.s4.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Met wie we het delen', en: 'Who we share it with',
  },
  {
    key: 'privacy.s4.p1', content_type: 'text', max_length: 400,
    force: true,
    nl: 'We delen gegevens met de dienstverleners die Locals Choice mogelijk maken, waaronder onze backend/database-provider en onze betaalprovider, uitsluitend om de dienst te leveren. We delen met een partnerlocatie alleen de minimale informatie die nodig is om een Choice te valideren — bijvoorbeeld dat een pass geldig is — niet je volledige profiel.',
    en: "We share data with the service providers that power Locals Choice, including our backend/database provider and our payment provider, strictly to deliver the service. We share the minimum information a partner location needs to validate a Choice — for example, that a pass is valid — not your full profile.",
  },
  {
    key: 'privacy.s4.p2', content_type: 'text', max_length: 100,
    force: true,
    nl: 'We verkopen je persoonsgegevens niet.', en: 'We do not sell your personal data.',
  },
  {
    key: 'privacy.s5.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Bewaartermijn', en: 'Data retention',
  },
  {
    key: 'privacy.s5.p1', content_type: 'text', max_length: 400,
    force: true,
    nl: 'We bewaren je accountgegevens zolang je account actief is. Als je je account verwijdert, verwijderen of anonimiseren we je persoonsgegevens, behalve waar we wettelijk verplicht zijn gegevens te bewaren (bijvoorbeeld transactiegegevens) voor juridische of administratieve doeleinden.',
    en: "We keep your account data for as long as your account is active. If you delete your account, we remove or anonymise your personal data, except where we are required to keep records (for example, transaction records) for legal or accounting purposes.",
  },
  {
    key: 'privacy.s6.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Jouw rechten', en: 'Your rights',
  },
  {
    key: 'privacy.s6.p1', content_type: 'text', max_length: 400,
    force: true,
    nl: 'Je kunt de meeste van je gegevens inzien en bijwerken via je accountinstellingen. Je kunt op elk moment een kopie van je gegevens opvragen, ons vragen deze te corrigeren, of je account verwijderen. Bij het verwijderen van je account worden je profiel, passen en activiteitengeschiedenis verwijderd, met inachtneming van de hierboven genoemde bewaartermijnen.',
    en: "You can access and update most of your information from your account settings. You can request a copy of your data, ask us to correct it, or delete your account at any time. Deleting your account removes your profile, passes and activity history, subject to the retention rules above.",
  },
  {
    key: 'privacy.s7.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Privacy van kinderen', en: "Children's privacy",
  },
  {
    key: 'privacy.s7.p1', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Locals Choice richt zich niet op kinderen jonger dan 16 jaar. We verzamelen niet bewust persoonsgegevens van kinderen.',
    en: "Locals Choice is not directed at children under 16. We do not knowingly collect personal data from children.",
  },
  {
    key: 'privacy.s8.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Wijzigingen in dit beleid', en: 'Changes to this policy',
  },
  {
    key: 'privacy.s8.p1', content_type: 'text', max_length: 200,
    force: true,
    nl: 'We kunnen dit Privacybeleid van tijd tot tijd bijwerken. Bij belangrijke wijzigingen laten we dit weten via de app of per e-mail.',
    en: "We may update this Privacy Policy from time to time. If we make material changes, we will let you know through the app or by email.",
  },
  {
    key: 'privacy.s9.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Contact met ons opnemen', en: 'Contact us',
  },
  {
    key: 'privacy.s9.p1', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Heb je vragen over dit Privacybeleid of over hoe we met je gegevens omgaan? Neem contact met ons op via demo@gmail.com.',
    en: "If you have questions about this Privacy Policy or how we handle your data, contact us at demo@gmail.com.",
  },

  // ── TERMS & CONDITIONS PAGE ─────────────────────────────────────────────────
  {
    key: 'terms.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Algemene Voorwaarden', en: 'Terms & Conditions',
  },
  {
    key: 'terms.updated', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Laatst bijgewerkt: juli 2026', en: 'Last updated: July 2026',
  },
  {
    key: 'terms.intro', content_type: 'text', max_length: 400,
    force: true,
    nl: 'Deze Algemene Voorwaarden zijn van toepassing op je gebruik van Locals Choice, inclusief het kopen van een Membership Pass en het inwisselen van Choices bij partnerbedrijven. Door de dienst te gebruiken, ga je akkoord met deze voorwaarden.',
    en: "These Terms & Conditions govern your use of Locals Choice, including buying a Membership Pass and redeeming Choices at partner businesses. By using the service, you agree to these terms.",
  },
  {
    key: 'terms.s1.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Je account', en: 'Your account',
  },
  {
    key: 'terms.s1.p1', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Je hebt een account nodig om een Membership Pass te kopen of Choices in te wisselen. Je bent verantwoordelijk voor het beveiligen van je inloggegevens en voor alle activiteit onder je account.',
    en: "You need an account to buy a Membership Pass or redeem Choices. You are responsible for keeping your login details secure and for all activity under your account.",
  },
  {
    key: 'terms.s2.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Membership Passes', en: 'Membership Passes',
  },
  {
    key: 'terms.s2.p1', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Een Membership Pass geeft toegang tot Choices bij geselecteerde lokale plekken. Je pass wordt uitgegeven zodra de betaling is bevestigd, en de looptijd start bij je eerste geldige scan, niet bij de aankoopdatum.',
    en: "A Membership Pass unlocks Choices at selected local businesses. Your pass is issued once payment is confirmed, and its validity period starts with your first valid scan, not the purchase date.",
  },
  {
    key: 'terms.s2.p2', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Er wordt geen pass geactiveerd totdat de betaling is geslaagd. Als een betaling mislukt, kun je het opnieuw proberen met iDEAL of creditcard vanaf het betaalscherm.',
    en: "No pass is activated until payment succeeds. If a payment fails, you can retry with iDEAL or credit card from the payment screen.",
  },
  {
    key: 'terms.s3.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Choices en inwisseling', en: 'Choices and redemption',
  },
  {
    key: 'terms.s3.p1', content_type: 'text', max_length: 400,
    force: true,
    nl: 'Een Choice is een voordeel dat wordt aangeboden door een partnerbedrijf — een korting, weggevertje of extraatje. Elke Choice laat zien wat je krijgt, wanneer het geldig is en welke voorwaarden gelden (bijvoorbeeld één keer per bezoek in te wisselen).',
    en: "A Choice is a benefit offered by a partner business — a discount, freebie or perk. Each Choice shows what you get, when it is valid and which conditions apply (for example, one redemption per visit).",
  },
  {
    key: 'terms.s3.p2', content_type: 'text', max_length: 400,
    force: true,
    nl: "Een Choice wordt pas als gebruikt beschouwd zodra het partnerbedrijf je QR-scan bevestigt. Het gebruik van 'Order direct' of 'Book direct' stuurt je door naar het eigen bestel- of boekingssysteem van het bedrijf en telt als activiteit, niet automatisch als een gebruikte Choice.",
    en: 'A Choice is used only once the partner business confirms your QR scan. Using "Order direct" or "Book direct" sends you to the business\'s own ordering or booking system and counts as activity, not automatically as a used Choice.',
  },
  {
    key: 'terms.s3.p3', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Wij selecteren de bedrijven op het platform, maar we hebben geen controle over hoe zij opereren. De beschikbaarheid van een Choice op enig moment is ter beoordeling van het bedrijf dat deze aanbiedt.',
    en: "We select the businesses on the platform, but we do not control how they operate. Availability of a Choice at any given time is at the discretion of the business offering it.",
  },
  {
    key: 'terms.s4.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Betalingen en terugbetalingen', en: 'Payments and refunds',
  },
  {
    key: 'terms.s4.p1', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Betalingen worden verwerkt door onze externe betaalprovider. Recht op terugbetaling hangt af van je pastype en hoeveel je er al van hebt gebruikt — neem contact op met support en we helpen je verder.',
    en: "Payments are processed by our third-party payment provider. Refund eligibility depends on your pass type and how much of it you have used — contact support and we will help you out.",
  },
  {
    key: 'terms.s5.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Verwijzingen en partnercodes', en: 'Referrals and partner codes',
  },
  {
    key: 'terms.s5.p1', content_type: 'text', max_length: 400,
    force: true,
    nl: 'Als je een verwijzings- of partnerlink gebruikt, wordt de bijbehorende code op je apparaat opgeslagen en kan deze jou of de verwijzende partij recht geven op de op dat moment beschreven voordelen. We kunnen verwijzingsvoorwaarden op elk moment aanpassen of intrekken voor toekomstig gebruik.',
    en: "If you use a referral or partner link, the associated code is stored on your device and may entitle you or the referring party to benefits described at the time. We may adjust or withdraw referral terms for future use at any time.",
  },
  {
    key: 'terms.s6.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Voor zakelijke partners', en: 'For business partners',
  },
  {
    key: 'terms.s6.p1', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Als je jouw bedrijf aanmeldt bij Locals Choice, ben je verantwoordelijk voor de juistheid van je vermelding en de Benefits die je aanbiedt, en voor het honoreren van geldige Choices die members via je partnerdashboard presenteren.',
    en: "If you list your business on Locals Choice, you are responsible for the accuracy of your listing and the Benefits you offer, and for honouring valid Choices presented by members through your partner dashboard.",
  },
  {
    key: 'terms.s7.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Aanvaardbaar gebruik', en: 'Acceptable use',
  },
  {
    key: 'terms.s7.p1', content_type: 'text', max_length: 300,
    force: true,
    nl: 'Je gaat ermee akkoord de dienst niet te misbruiken — inclusief het proberen te vervalsen of dupliceren van passen en QR-codes, het doorverkopen van passen, of het gebruiken van het platform voor onwettige doeleinden.',
    en: "You agree not to misuse the service — including attempting to forge or duplicate passes and QR codes, reselling passes, or using the platform for any unlawful purpose.",
  },
  {
    key: 'terms.s8.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Aansprakelijkheid', en: 'Liability',
  },
  {
    key: 'terms.s8.p1', content_type: 'text', max_length: 500,
    force: true,
    nl: 'Locals Choice verbindt members met onafhankelijke lokale bedrijven. Wij zijn niet verantwoordelijk voor de kwaliteit van goederen of diensten die door deze bedrijven worden geleverd. Voor zover wettelijk toegestaan, is onze aansprakelijkheid voor claims met betrekking tot de dienst beperkt tot het bedrag dat je hebt betaald voor je Membership Pass.',
    en: "Locals Choice connects members with independent local businesses. We are not responsible for the quality of goods or services provided by those businesses. To the extent permitted by law, our liability for any claim relating to the service is limited to the amount you paid for your Membership Pass.",
  },
  {
    key: 'terms.s9.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Wijzigingen in deze voorwaarden', en: 'Changes to these terms',
  },
  {
    key: 'terms.s9.p1', content_type: 'text', max_length: 300,
    force: true,
    nl: 'We kunnen deze Algemene Voorwaarden van tijd tot tijd bijwerken. Voortgezet gebruik van Locals Choice na het van kracht worden van wijzigingen betekent dat je de bijgewerkte voorwaarden accepteert.',
    en: "We may update these Terms & Conditions from time to time. Continued use of Locals Choice after changes take effect means you accept the updated terms.",
  },
  {
    key: 'terms.s10.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Toepasselijk recht', en: 'Governing law',
  },
  {
    key: 'terms.s10.p1', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Op deze voorwaarden is Nederlands recht van toepassing.', en: 'These terms are governed by the laws of the Netherlands.',
  },
  {
    key: 'terms.s11.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Contact met ons opnemen', en: 'Contact us',
  },
  {
    key: 'terms.s11.p1', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Vragen over deze Algemene Voorwaarden? Neem contact met ons op via demo@gmail.com.',
    en: "Questions about these Terms & Conditions? Contact us at demo@gmail.com.",
  },

  // ── COMING SOON PAGE ────────────────────────────────────────────────────────

  // Header
  {
    key: 'coming_soon.header.logo', content_type: 'text', max_length: 40,
    force: true,
    nl: 'LOCALS CHOICE', en: 'LOCALS CHOICE',
  },
  {
    key: 'coming_soon.header.theme_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Thema', en: 'Theme',
  },
  {
    key: 'coming_soon.shared.for_businesses_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voor ondernemers', en: 'For businesses',
  },

  // Header menu (Coming Soon has its own short menu, not the full site nav)
  {
    key: 'coming_soon.menu.early_access', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Early Access', en: 'Early Access',
  },
  {
    key: 'coming_soon.menu.first_selection', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Eerste selectie', en: 'First Selection',
  },
  {
    key: 'coming_soon.menu.for_businesses', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voor ondernemers', en: 'For Businesses',
  },
  {
    key: 'coming_soon.menu.haarlem_coast', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem & Coast', en: 'Haarlem & Coast',
  },
  {
    key: 'coming_soon.menu.what_we_stand_for', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Waar wij voor staan', en: 'What We Stand For',
  },
  {
    key: 'coming_soon.menu.login', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Inloggen', en: 'Log In',
  },

  // Hero
  {
    key: 'coming_soon.hero.badge', content_type: 'text', max_length: 40,
    force: true,
    nl: 'BINNENKORT IN', en: 'LAUNCHING IN',
  },
  {
    key: 'coming_soon.hero.area', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem & Coast', en: 'Haarlem & Coast',
  },
  {
    key: 'coming_soon.hero.title', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Er komt iets nieuws aan.', en: 'Something new is coming.',
  },
  {
    key: 'coming_soon.hero.subtitle', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Ontdek zorgvuldig geselecteerde plekken met meer vertrouwen. Kom terug en krijg meer.',
    en: 'Discover carefully selected places with more confidence. Come back and get more.',
  },
  {
    key: 'coming_soon.hero.cta_primary', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Krijg als eerste toegang', en: 'Get Early Access',
  },
  {
    key: 'coming_soon.hero.business_tagline', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Geen commissie. Volledige regie over je Benefits.', en: 'No commission. Full control over your Benefits.',
  },

  // Mystery Cards (horizontally scrollable carousel)
  {
    key: 'coming_soon.mystery.eyebrow', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Mystery Cards', en: 'Mystery Cards',
  },
  {
    key: 'coming_soon.mystery.card1_tagline', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Een lokale favoriet komt eraan', en: 'A local favourite is coming',
  },
  {
    key: 'coming_soon.mystery.card1_meta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem · Restaurant', en: 'Haarlem · Restaurant',
  },
  {
    key: 'coming_soon.mystery.card1_status', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geselecteerd', en: 'Selected',
  },
  {
    key: 'coming_soon.mystery.card2_tagline', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Geselecteerd voor explorers', en: 'Selected for explorers',
  },
  {
    key: 'coming_soon.mystery.card2_meta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Zandvoort · Koffie', en: 'Zandvoort · Coffee',
  },
  {
    key: 'coming_soon.mystery.card2_status', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Aanbevolen door locals', en: 'Recommended by locals',
  },
  {
    key: 'coming_soon.mystery.card3_tagline', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Een vertrouwde lokale plek', en: 'A trusted local place',
  },
  {
    key: 'coming_soon.mystery.card3_meta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Heemstede · Wellness', en: 'Heemstede · Wellness',
  },
  {
    key: 'coming_soon.mystery.card3_status', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geselecteerd', en: 'Selected',
  },
  {
    key: 'coming_soon.mystery.card4_tagline', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Een verzorgde lokale keuze', en: 'A polished local choice',
  },
  {
    key: 'coming_soon.mystery.card4_meta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem · Kapper', en: 'Haarlem · Hair salon',
  },
  {
    key: 'coming_soon.mystery.card4_status', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geselecteerd', en: 'Selected',
  },
  {
    key: 'coming_soon.mystery.card5_tagline', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Een frisse kustfavoriet', en: 'A refreshing coastal favourite',
  },
  {
    key: 'coming_soon.mystery.card5_meta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bloemendaal · Lunch', en: 'Bloemendaal · Lunch',
  },
  {
    key: 'coming_soon.mystery.card5_status', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Getipt door locals', en: 'Tipped by locals',
  },

  // The three promises
  {
    key: 'coming_soon.promises.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'De drie beloften', en: 'The three promises',
  },
  {
    key: 'coming_soon.promises.item1_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bewust geselecteerd', en: 'Selected with care',
  },
  {
    key: 'coming_soon.promises.item1_desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Lokale plekken worden zorgvuldig beoordeeld op kwaliteit, karakter, gastvrijheid en reputatie.',
    en: 'Local places are carefully reviewed for quality, character, hospitality and reputation.',
  },
  {
    key: 'coming_soon.promises.item2_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Loyaliteit wordt beloond', en: 'Loyalty pays off',
  },
  {
    key: 'coming_soon.promises.item2_desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Wie terugkomt en loyaal wordt, kan steeds meer waarde ontvangen.',
    en: 'Members can receive more value as they return and become more loyal.',
  },
  {
    key: 'coming_soon.promises.item3_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Beter passende momenten', en: 'Better matched moments',
  },
  {
    key: 'coming_soon.promises.item3_desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Benefits verbinden de juiste member met de juiste zaak op momenten die voor beide passen.',
    en: 'Benefits connect the right member with the right business at moments that suit both sides.',
  },

  // The first selection is taking shape (revealed-soon rows + 30-day stats, one section)
  {
    key: 'coming_soon.first_selection.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'De eerste selectie krijgt vorm', en: 'The first selection is taking shape',
  },
  {
    key: 'coming_soon.first_selection.copy', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Een eerste blik op wat we voorbereiden in Haarlem & Coast.',
    en: 'A first look at what we are preparing in Haarlem & Coast.',
  },
  {
    key: 'coming_soon.first_selection.card1_tagline', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Een karaktervolle smaakmaker', en: 'A characterful local taste',
  },
  {
    key: 'coming_soon.first_selection.card1_meta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem · Bakkerij', en: 'Haarlem · Bakery',
  },
  {
    key: 'coming_soon.first_selection.card1_status1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geselecteerd', en: 'Selected',
  },
  {
    key: 'coming_soon.first_selection.card1_status2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Onthulling volgt', en: 'Reveal coming soon',
  },
  {
    key: 'coming_soon.first_selection.card2_tagline', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Een lokale stop aan de kust', en: 'A local stop by the coast',
  },
  {
    key: 'coming_soon.first_selection.card2_meta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Zandvoort · Lunch', en: 'Zandvoort · Lunch',
  },
  {
    key: 'coming_soon.first_selection.card2_status1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Aanbevolen door locals', en: 'Recommended by locals',
  },
  {
    key: 'coming_soon.first_selection.card2_status2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'In beoordeling', en: 'Under review',
  },
  {
    key: 'coming_soon.first_selection.card3_tagline', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Een moment om op te laden', en: 'A moment to recharge',
  },
  {
    key: 'coming_soon.first_selection.card3_meta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bloemendaal · Ervaring', en: 'Bloemendaal · Experience',
  },
  {
    key: 'coming_soon.first_selection.card3_status1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geselecteerd', en: 'Selected',
  },
  {
    key: 'coming_soon.first_selection.card3_status2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Onthulling volgt', en: 'Reveal coming soon',
  },
  {
    key: 'coming_soon.first_selection.stats_eyebrow', content_type: 'text', max_length: 40,
    force: true,
    nl: 'IN DE MAAND JULI', en: 'IN JULY',
  },
  {
    key: 'coming_soon.first_selection.stat1_value', content_type: 'text', max_length: 10,
    force: true,
    nl: '31', en: '31',
  },
  {
    key: 'coming_soon.first_selection.stat1_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'plekken bezocht', en: 'places visited',
  },
  {
    key: 'coming_soon.first_selection.stat2_value', content_type: 'text', max_length: 10,
    force: true,
    nl: '8', en: '8',
  },
  {
    key: 'coming_soon.first_selection.stat2_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'getipt door locals', en: 'tipped by locals',
  },
  {
    key: 'coming_soon.first_selection.stat3_value', content_type: 'text', max_length: 10,
    force: true,
    nl: '12', en: '12',
  },
  {
    key: 'coming_soon.first_selection.stat3_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'definitief geselecteerd', en: 'definitively selected',
  },
  {
    key: 'coming_soon.first_selection.stat4_value', content_type: 'text', max_length: 10,
    force: true,
    nl: '29', en: '29',
  },
  {
    key: 'coming_soon.first_selection.stat4_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Benefits voorbereid', en: 'Benefits prepared',
  },
  {
    key: 'coming_soon.first_selection.disclaimer', content_type: 'text', max_length: 220,
    force: true,
    nl: 'Niet iedere bezochte of aanbevolen plek haalt de selectie. We kiezen alleen Locations die wij zelf met vertrouwen zouden aanraden.',
    en: 'Not every place we visit or receive as a recommendation makes the selection. We only choose Locations that we would confidently recommend ourselves.',
  },
  {
    key: 'coming_soon.first_selection.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Tip een lokale favoriet', en: 'Recommend a Local Favourite',
  },

  // Early Access — conversion section below First Selection
  {
    key: 'coming_soon.early_access.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Ontdek als eerste wat eraan komt', en: 'Be the first to discover what is coming',
  },
  {
    key: 'coming_soon.early_access.copy', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Ontvang selectie-updates, onthullingen en bericht zodra LOCALS CHOICE opent in Haarlem & Coast.',
    en: 'Receive selection updates, reveals and a notification as soon as LOCALS CHOICE opens in Haarlem & Coast.',
  },
  {
    key: 'coming_soon.early_access.email_placeholder', content_type: 'text', max_length: 40,
    force: true,
    nl: 'E-mailadres', en: 'Email address',
  },
  {
    key: 'coming_soon.early_access.submit', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Krijg Early Access', en: 'Get Early Access',
  },
  {
    key: 'coming_soon.early_access.success', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Je staat op de lijst — we houden je op de hoogte.', en: "You're on the list — we'll be in touch.",
  },
  {
    key: 'coming_soon.early_access.disclaimer', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Geen spam. Alleen belangrijke updates rond de eerste selectie en launch.',
    en: 'No spam. Only important updates about the first selection and launch.',
  },

  // For businesses
  {
    key: 'coming_soon.business.badge', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voor ondernemers', en: 'For businesses',
  },
  {
    key: 'coming_soon.business.title', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Lokale groei zonder platformcommissie',
    en: 'Local growth without platform commission',
  },
  {
    key: 'coming_soon.business.intro', content_type: 'text', max_length: 200,
    force: true,
    nl: 'LOCALS CHOICE brengt passende Members en lokale ondernemers samen, zonder commissie over rechtstreekse bestellingen of boekingen.',
    en: 'LOCALS CHOICE connects relevant Members with local businesses without charging commission on direct orders or bookings.',
  },
  {
    key: 'coming_soon.business.item1_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen platformcommissie', en: 'No platform commission',
  },
  {
    key: 'coming_soon.business.item1_desc', content_type: 'text', max_length: 160,
    force: true,
    nl: 'De opbrengst van rechtstreekse omzet blijft bij uw zaak.',
    en: 'Revenue from direct transactions remains with your business.',
  },
  {
    key: 'coming_soon.business.item2_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Uw Benefit. Uw voorwaarden.', en: 'Your Benefit. Your terms.',
  },
  {
    key: 'coming_soon.business.item2_desc', content_type: 'text', max_length: 160,
    force: true,
    nl: 'U bepaalt wat u aanbiedt, wanneer het actief is en onder welke voorwaarden.',
    en: 'You decide what you offer, when it is active and under which conditions.',
  },
  {
    key: 'coming_soon.business.item3_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Waardevolle momenten', en: 'Valuable moments',
  },
  {
    key: 'coming_soon.business.item3_desc', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Gebruik Benefits voor extra bezoek, hogere besteding, kennismaking of loyaliteit.',
    en: 'Use Benefits to generate additional visits, higher spending, introductions or loyalty.',
  },
  {
    key: 'coming_soon.business.item4_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Groei mee', en: 'Grow with us',
  },
  {
    key: 'coming_soon.business.item4_desc', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Verdien mee aan memberships die aantoonbaar via uw zaak worden verkocht.',
    en: 'Earn from memberships that can be directly attributed to your business.',
  },
  {
    key: 'coming_soon.business.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Lees meer voor ondernemers', en: 'Learn more for businesses',
  },

  // Our journey / roadmap
  {
    key: 'coming_soon.journey.badge', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Onze reis begint hier', en: 'Our journey starts here',
  },
  {
    key: 'coming_soon.journey.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'We groeien gebied voor gebied.', en: 'Expanding area by area.',
  },
  {
    key: 'coming_soon.journey.subtitle', content_type: 'text', max_length: 120,
    force: true,
    nl: 'We starten dichtbij huis en bouwen vanuit Haarlem & Coast verder.',
    en: 'We are starting close to home and building outward from Haarlem & Coast.',
  },
  {
    key: 'coming_soon.journey.next_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Daarna', en: 'Next',
  },
  {
    key: 'coming_soon.journey.featured_badge', content_type: 'text', max_length: 40,
    force: true,
    nl: 'EERSTE LAUNCH AREA', en: 'FIRST LAUNCH AREA',
  },
  {
    key: 'coming_soon.journey.featured_area', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem & Coast', en: 'Haarlem & Coast',
  },
  {
    key: 'coming_soon.journey.featured_tagline', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Haarlem, Heemstede, Bloemendaal, Overveen, Aerdenhout, Bentveld, Bennebroek, Vogelenzang, Zandvoort, Santpoort-Noord, Santpoort-Zuid, Driehuis, Velserbroek, Velsen-Zuid en IJmuiden.',
    en: 'Haarlem, Heemstede, Bloemendaal, Overveen, Aerdenhout, Bentveld, Bennebroek, Vogelenzang, Zandvoort, Santpoort-Noord, Santpoort-Zuid, Driehuis, Velserbroek, Velsen-Zuid and IJmuiden.',
  },
  {
    key: 'coming_soon.journey.featured_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk Haarlem & Coast', en: 'Explore Haarlem & Coast',
  },
  {
    key: 'coming_soon.journey.area_rotterdam', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Rotterdam Area', en: 'Rotterdam Area',
  },
  {
    key: 'coming_soon.journey.area_the_hague', content_type: 'text', max_length: 40,
    force: true,
    nl: 'The Hague & Coast', en: 'The Hague & Coast',
  },
  {
    key: 'coming_soon.journey.area_leiden', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Leiden & Dunes', en: 'Leiden & Dunes',
  },
  {
    key: 'coming_soon.journey.area_groningen', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Groningen Area', en: 'Groningen Area',
  },
  {
    key: 'coming_soon.journey.area_maastricht', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Maastricht Hills', en: 'Maastricht Hills',
  },
  {
    key: 'coming_soon.journey.more_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Meer Areas volgen', en: 'More Areas to follow',
  },

  // What LOCALS CHOICE Stands For
  {
    key: 'coming_soon.stand_for.badge', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Waar LOCALS CHOICE voor staat', en: 'What LOCALS CHOICE Stands For',
  },
  {
    key: 'coming_soon.stand_for.title', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Meer voor jou. Meer over voor de zaak.', en: 'More for you. More stays with the business.',
  },
  {
    key: 'coming_soon.stand_for.p1', content_type: 'text', max_length: 260,
    force: true,
    nl: 'Actuele benefits bij plekken die geliefd zijn bij locals.',
    en: 'No extra LC costs after buying your Pass. No commission for the business. Just current Benefits at places loved by locals.',
  },
  {
    key: 'coming_soon.stand_for.p2', content_type: 'text', max_length: 280,
    force: true,
    nl: 'De zaak zet benefits alleen aan wanneer ze echt iets opleveren. Zo blijft wat anders naar platforms verdwijnt beschikbaar voor betere service, sterkere benefits en gezonde marge.',
    en: 'Businesses activate Benefits only when they genuinely add value. That means money that would otherwise disappear into platform fees can stay available for better service, stronger Benefits and healthy margins.',
  },
  {
    key: 'coming_soon.stand_for.p4_prefix', content_type: 'text', max_length: 260,
    force: true,
    nl: 'Daarom is een Locals Choice member geen kostenpost, maar ',
    en: 'That is why an LC member is not a cost, but a ',
  },
  {
    key: 'coming_soon.stand_for.p4_highlight', content_type: 'text', max_length: 40,
    force: true,
    nl: 'gewenst bezoek', en: 'welcome customer',
  },
  {
    key: 'coming_soon.stand_for.p4_suffix', content_type: 'text', max_length: 10,
    force: true,
    nl: '.', en: '.',
  },
  {
    key: 'coming_soon.stand_for.value_for_you', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Meer waarde voor jou.', en: 'More value for you.',
  },
  {
    key: 'coming_soon.stand_for.value_for_business', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Meer rendement en controle voor de zaak.', en: 'More retained revenue and control for the business.',
  },
  {
    key: 'coming_soon.stand_for.cta', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Ontdek de 10 principes van LOCALS CHOICE', en: 'Discover the 10 Principles of LOCALS CHOICE',
  },

  // Footer (page-local — Coming Soon is a standalone marketing page)
  {
    key: 'coming_soon.footer.tagline', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Meer voor jou. Meer over voor de zaak.', en: 'More for you. More stays with the business.',
  },
  {
    key: 'coming_soon.footer.nav_business', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voor ondernemers', en: 'For Businesses',
  },
  {
    key: 'coming_soon.footer.nav_recommend', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Tip een lokale favoriet', en: 'Recommend a Local Favourite',
  },
  {
    key: 'coming_soon.footer.nav_haarlem_coast', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem & Coast', en: 'Haarlem & Coast',
  },
  {
    key: 'coming_soon.footer.nav_commandments', content_type: 'text', max_length: 40,
    force: true,
    nl: 'De 10 principes', en: 'The 10 Principles',
  },
  {
    key: 'coming_soon.footer.nav_contact', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Contact', en: 'Contact',
  },
  {
    key: 'coming_soon.footer.nav_privacy', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Privacy', en: 'Privacy',
  },
  {
    key: 'coming_soon.footer.nav_terms', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voorwaarden', en: 'Terms',
  },
  {
    key: 'coming_soon.footer.nav_instagram', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Instagram', en: 'Instagram',
  },
  {
    key: 'coming_soon.footer.copyright', content_type: 'text', max_length: 40,
    force: true,
    nl: '© LOCALS CHOICE', en: '© LOCALS CHOICE',
  },

  // ── COMING SOON — FORMS ─────────────────────────────────────────────────────

  // Early Access form
  {
    key: 'coming_soon.form.early_access.heading', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Krijg Early Access', en: 'Get Early Access',
  },
  {
    key: 'coming_soon.form.early_access.intro', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Ontvang als eerste updates, locatie-onthullingen en nieuws over de opbouw van LOCALS CHOICE in jouw Area.',
    en: 'Be the first to receive updates, location reveals and news about the LOCALS CHOICE rollout in your Area.',
  },
  {
    key: 'coming_soon.form.early_access.field_first_name', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voornaam', en: 'First name',
  },
  {
    key: 'coming_soon.form.early_access.field_email', content_type: 'text', max_length: 40,
    force: true,
    nl: 'E-mailadres', en: 'Email address',
  },
  {
    key: 'coming_soon.form.early_access.field_city_area', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Plaats / Area', en: 'City / Area',
  },
  {
    key: 'coming_soon.form.early_access.field_categories', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Favoriete categorieën (optioneel)', en: 'Favourite categories (optional)',
  },
  {
    key: 'coming_soon.form.early_access.field_favorite_business', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Favoriete lokale zaak (optioneel)', en: 'Favourite local business (optional)',
  },
  {
    key: 'coming_soon.form.early_access.submit', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Meld mij aan', en: 'Join Early Access',
  },
  {
    key: 'coming_soon.form.early_access.confirm_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Je staat op de Early Access-lijst', en: 'You are on the Early Access list',
  },
  {
    key: 'coming_soon.form.early_access.confirm_copy', content_type: 'text', max_length: 160,
    force: true,
    nl: 'We houden je als eerste op de hoogte van nieuwe onthullingen en de voortgang in jouw Area.',
    en: 'You will be among the first to hear about new reveals and progress in your Area.',
  },

  // Tip a local favourite form
  {
    key: 'coming_soon.form.tip.eyebrow', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Tip nu een lokale favoriet', en: 'Tip a local favourite',
  },
  {
    key: 'coming_soon.form.tip.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Lokale zaak tippen', en: 'Tip a local business',
  },
  {
    key: 'coming_soon.form.tip.intro', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Welke lokale plek verdient volgens jou een plek in LOCALS CHOICE?',
    en: 'Which local place deserves a spot in LOCALS CHOICE?',
  },
  {
    key: 'coming_soon.form.tip.field_business_name', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Naam van de zaak', en: 'Business name',
  },
  {
    key: 'coming_soon.form.tip.field_city', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Plaats', en: 'City',
  },
  {
    key: 'coming_soon.form.tip.field_category', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Categorie', en: 'Category',
  },
  {
    key: 'coming_soon.form.tip.field_reason', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Waarom verdient deze zaak selectie?', en: 'Why does this business deserve selection?',
  },
  {
    key: 'coming_soon.form.tip.field_website', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Website of social media (optioneel)', en: 'Website or social media (optional)',
  },
  {
    key: 'coming_soon.form.tip.field_email', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Jouw e-mailadres', en: 'Your email address',
  },
  {
    key: 'coming_soon.form.tip.submit', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Verstuur mijn tip', en: 'Submit my recommendation',
  },
  {
    key: 'coming_soon.form.tip.disclaimer', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Een voordracht betekent niet automatisch dat een zaak wordt geselecteerd.',
    en: 'A recommendation does not automatically mean that a business will be selected.',
  },

  // Choose categories form
  {
    key: 'coming_soon.form.categories.title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Categorieën kiezen', en: 'Choose categories',
  },
  {
    key: 'coming_soon.form.categories.subtitle', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Wat wil jij lokaal meer ontdekken?', en: 'What would you like to discover more of locally?',
  },
  {
    key: 'coming_soon.form.categories.option_food', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Eten & drinken', en: 'Food & drink',
  },
  {
    key: 'coming_soon.form.categories.option_groceries', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Boodschappen', en: 'Groceries',
  },
  {
    key: 'coming_soon.form.categories.option_experiences', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Ervaringen', en: 'Experiences',
  },
  {
    key: 'coming_soon.form.categories.option_services', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Services', en: 'Services',
  },
  {
    key: 'coming_soon.form.categories.submit', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voorkeuren opslaan', en: 'Save preferences',
  },

  // ── THE 10 PRINCIPLES OF LOCALS CHOICE PAGE ─────────────────────────────────
  // Reached from the Coming Soon page's "What We Stand For" CTA and footer link.
  {
    key: 'ten_principles.badge', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Waar LOCALS CHOICE voor staat', en: 'What LOCALS CHOICE Stands For',
  },
  {
    key: 'ten_principles.title', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Meer voor jou. Meer over voor de zaak.', en: 'More for you. More stays with the business.',
  },
  {
    key: 'ten_principles.p1', content_type: 'text', max_length: 260,
    force: true,
    nl: 'Actuele benefits bij plekken die geliefd zijn bij locals.',
    en: 'No extra LC costs after buying your Pass. No commission for the business. Just current Benefits at places loved by locals.',
  },
  {
    key: 'ten_principles.p2', content_type: 'text', max_length: 280,
    force: true,
    nl: 'De zaak zet benefits alleen aan wanneer ze echt iets opleveren. Zo blijft wat anders naar platforms verdwijnt beschikbaar voor betere service, sterkere benefits en gezonde marge.',
    en: 'Businesses activate Benefits only when they genuinely add value. That means money that would otherwise disappear into platform fees can stay available for better service, stronger Benefits and healthy margins.',
  },
  {
    key: 'ten_principles.p4_prefix', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Daarom is een Locals Choice member geen kostenpost, maar ',
    en: 'That is why an LC member is not a cost, but a ',
  },
  {
    key: 'ten_principles.p4_highlight', content_type: 'text', max_length: 40,
    force: true,
    nl: 'gewenst bezoek', en: 'welcome customer',
  },
  {
    key: 'ten_principles.p4_suffix', content_type: 'text', max_length: 80,
    force: true,
    nl: '.', en: '.',
  },

  // For you (1-4)
  {
    key: 'ten_principles.section1_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voor jou', en: 'For you',
  },
  {
    key: 'ten_principles.item1_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Ontdek plekken die het waard zijn', en: 'Discover places worth choosing',
  },
  {
    key: 'ten_principles.item1_desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Geen eindeloze marktplaats of betaalde topposities. LOCALS CHOICE selecteert plekken met kwaliteit, karakter en echte lokale waardering.',
    en: 'No endless marketplace or paid rankings. LOCALS CHOICE selects places with quality, character and genuine local appreciation.',
  },
  {
    key: 'ten_principles.item2_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Krijg Benefits die echt iets toevoegen', en: 'Receive Benefits that add real value',
  },
  {
    key: 'ten_principles.item2_desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Denk aan een extra, upgrade, bijzondere ervaring, exclusief voordeel of betere service. Geen voordeel dat alleen aantrekkelijk klinkt.',
    en: 'Think of an extra, an upgrade, a special experience, exclusive value or better service. Not an offer that only sounds attractive.',
  },
  {
    key: 'ten_principles.item3_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Ontvang Benefits die passen bij het moment', en: 'Receive Benefits that match the moment',
  },
  {
    key: 'ten_principles.item3_desc', content_type: 'text', max_length: 220,
    force: true,
    nl: 'Locaties kunnen hun Benefits aanpassen aan het seizoen, hun beschikbaarheid en wat er op dat moment speelt. Zo blijft het aanbod actueel, relevant en verrassend.',
    en: 'Locations can adjust their Benefits according to the season, availability and what is happening at that moment. This keeps the offer current, relevant and surprising.',
  },
  {
    key: 'ten_principles.item4_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Eén pass. Alles inbegrepen.', en: 'One pass. Everything included.',
  },
  {
    key: 'ten_principles.item4_desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Na aankoop van je pass rekent LOCALS CHOICE geen administratiekosten, gebruikskosten, claimkosten of andere platformtoeslagen.',
    en: 'After purchasing your pass, LOCALS CHOICE does not charge administration fees, usage fees, claim fees or any other platform surcharges.',
  },

  // For the business (5-8)
  {
    key: 'ten_principles.section2_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voor de zaak', en: 'For the business',
  },
  {
    key: 'ten_principles.item5_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Betaal geen commissie over je eigen omzet', en: 'Pay no commission on your own revenue',
  },
  {
    key: 'ten_principles.item5_desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'LOCALS CHOICE pakt geen percentage van een Benefit, bestelling of boeking. De opbrengst van een LC member blijft bij de zaak.',
    en: 'LOCALS CHOICE does not take a percentage of a Benefit, order or booking. The revenue generated by an LC member stays with the business.',
  },
  {
    key: 'ten_principles.item6_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Bepaal zelf wanneer een Benefit loont', en: 'Decide when a Benefit makes sense',
  },
  {
    key: 'ten_principles.item6_desc', content_type: 'text', max_length: 220,
    force: true,
    nl: 'Zet Benefits aan, pauzeer ze of pas ze aan op basis van drukte, capaciteit, voorraad, seizoen of beschikbaarheid. Niet het platform, maar de zaak houdt de controle.',
    en: 'Activate, pause or adjust Benefits according to demand, capacity, stock, season or availability. The business stays in control, not the platform.',
  },
  {
    key: 'ten_principles.item7_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Maak van iedere LC member gewenst bezoek', en: 'Make every LC member a welcome guest',
  },
  {
    key: 'ten_principles.item7_desc', content_type: 'text', max_length: 220,
    force: true,
    nl: 'Gebruik Benefits voor meer bezoek op een rustig moment, een hogere besteding, nieuwe gasten, herhaalbezoek of een sterkere relatie met bestaande klanten.',
    en: 'Use Benefits to attract visits during quieter moments, increase spending, welcome new guests, encourage repeat visits or strengthen relationships with existing customers.',
  },
  {
    key: 'ten_principles.item8_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Ook een topdraaiende locatie wint', en: 'Successful locations benefit too',
  },
  {
    key: 'ten_principles.item8_desc', content_type: 'text', max_length: 280,
    force: true,
    nl: 'Een populaire zaak hoeft geen onnodige korting te geven. Benefits kunnen gericht worden ingezet voor loyaliteit, exclusieve momenten, premium extra’s of direct klantcontact. Zodra een Benefit niet meer nodig is, kan de zaak deze aanpassen of uitschakelen.',
    en: 'A popular location does not need to offer unnecessary discounts. Benefits can be used selectively for loyalty, exclusive moments, premium extras or direct customer relationships. When a Benefit is no longer needed, the business can adjust or deactivate it.',
  },

  // For both (9-10)
  {
    key: 'ten_principles.section3_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voor beiden', en: 'For both',
  },
  {
    key: 'ten_principles.item9_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Laat iedere Benefit een slimme ruil zijn', en: 'Make every Benefit a smart exchange',
  },
  {
    key: 'ten_principles.item9_desc', content_type: 'text', max_length: 220,
    force: true,
    nl: 'De member ontvangt duidelijke waarde. De zaak bepaalt zelf wat zij ervoor terug wil krijgen, zoals bezoek, omzet, kennismaking, een hogere besteding of loyaliteit.',
    en: 'The member receives clear value. The business decides what it wants in return, such as visits, revenue, discovery, higher spending or loyalty.',
  },
  {
    key: 'ten_principles.item10_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Laat lokale waarde lokaal blijven', en: 'Keep local value local',
  },
  {
    key: 'ten_principles.item10_desc', content_type: 'text', max_length: 220,
    force: true,
    nl: 'Wat niet verdwijnt naar commissies en toeslagen, blijft beschikbaar voor de zaak en haar gasten. Voor betere Benefits, betere service en een sterkere lokale omgeving.',
    en: 'What does not disappear into commissions and surcharges remains available for the business and its guests. For better Benefits, better service and a stronger local community.',
  },

  // Closing
  {
    key: 'ten_principles.closing_title', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Meer waarde voor jou. Meer rendement en controle voor de zaak.',
    en: 'More value for you. More return and control for the business.',
  },
  {
    key: 'ten_principles.closing_copy', content_type: 'text', max_length: 220,
    force: true,
    nl: 'LOCALS CHOICE brengt members en lokale favorieten rechtstreeks samen. Niet door lokaal steeds goedkoper te maken, maar door de beschikbare waarde eerlijker te verdelen.',
    en: 'LOCALS CHOICE brings members and local favourites together directly. Not by constantly making local cheaper, but by distributing the available value more fairly.',
  },
  {
    key: 'ten_principles.cta_primary', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Ontdek binnenkort de eerste geselecteerde locaties', en: 'Discover the first selected locations soon',
  },
  {
    key: 'ten_principles.cta_secondary', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Meld je aan voor Early Access', en: 'Sign up for Early Access',
  },

  // ── AREA: HAARLEM & COAST PAGE ──────────────────────────────────────────────
  {
    key: 'area_haarlem_coast.hero.badge', content_type: 'text', max_length: 60,
    force: true,
    nl: 'BINNENKORT IN HAARLEM & COAST', en: 'COMING SOON IN HAARLEM & COAST',
  },
  {
    key: 'area_haarlem_coast.hero.title', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Locals Choice is nu live in Haarlem & Coast.',
    en: 'Locals Choice is now live in Haarlem & Coast.',
  },
  {
    key: 'area_haarlem_coast.hero.subtitle', content_type: 'text', max_length: 200,
    force: true,
    nl: 'We selecteren lokale plekken met karakter, kwaliteit en echte lokale waardering.',
    en: 'We select local places for character, quality and genuine local appreciation.',
  },
  {
    key: 'area_haarlem_coast.hero.email_placeholder', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Jouw e-mailadres', en: 'Your email address',
  },
  {
    key: 'area_haarlem_coast.hero.email_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Houd mij op de hoogte', en: 'Keep me updated',
  },
  {
    key: 'area_haarlem_coast.hero.privacy_note', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Geen spam. Alleen relevante updates over de selectie en onthulling.',
    en: 'No spam. Only relevant updates about the selection and reveal.',
  },
  {
    key: 'area_haarlem_coast.hero.business_link', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Voor ondernemers', en: 'For businesses',
  },
  {
    key: 'area_haarlem_coast.hero.badge_seal_center', content_type: 'text', max_length: 10,
    force: true,
    nl: 'LC', en: 'LC',
  },
  {
    key: 'area_haarlem_coast.hero.badge_seal_top', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geselecteerd op karakter', en: 'Selected on character',
  },
  {
    key: 'area_haarlem_coast.hero.badge_seal_bottom', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geprezen door locals', en: 'Praised by locals',
  },

  // Hero — mystery cards row
  {
    key: 'area_haarlem_coast.mystery.card1_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Een lokale favoriet komt eraan', en: 'A local favourite is coming',
  },
  {
    key: 'area_haarlem_coast.mystery.card1_meta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem · Restaurant', en: 'Haarlem · Restaurant',
  },
  {
    key: 'area_haarlem_coast.mystery.card1_status', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geselecteerd', en: 'Selected',
  },
  {
    key: 'area_haarlem_coast.mystery.card1_caption', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Onthulling volgt', en: 'Reveal soon',
  },
  {
    key: 'area_haarlem_coast.mystery.card2_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Geselecteerd voor explorers', en: 'Selected for explorers',
  },
  {
    key: 'area_haarlem_coast.mystery.card2_meta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Zandvoort · Koffie', en: 'Zandvoort · Coffee',
  },
  {
    key: 'area_haarlem_coast.mystery.card2_status', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geselecteerd', en: 'Selected',
  },
  {
    key: 'area_haarlem_coast.mystery.card2_caption', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Onthulling volgt', en: 'Reveal soon',
  },
  {
    key: 'area_haarlem_coast.mystery.card3_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Een vertrouwde lokale plek', en: 'A trusted local place',
  },
  {
    key: 'area_haarlem_coast.mystery.card3_meta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Heemstede · Wellness', en: 'Heemstede · Wellness',
  },
  {
    key: 'area_haarlem_coast.mystery.card3_status', content_type: 'text', max_length: 40,
    force: true,
    nl: 'In beoordeling', en: 'Under review',
  },
  {
    key: 'area_haarlem_coast.mystery.card3_caption', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Binnenkort meer', en: 'More coming soon',
  },

  // Hero — "What Locals Choice stands for" values row
  {
    key: 'area_haarlem_coast.values.eyebrow', content_type: 'text', max_length: 60,
    force: true,
    nl: 'WAAR LOCALS CHOICE VOOR STAAT', en: 'WHAT LOCALS CHOICE STANDS FOR',
  },
  {
    key: 'area_haarlem_coast.values.item1_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Bewust geselecteerd', en: 'Selected with care',
  },
  {
    key: 'area_haarlem_coast.values.item1_desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'We beoordelen lokale plekken zorgvuldig op kwaliteit, karakter, gastvrijheid en reputatie.',
    en: 'We carefully review local places for quality, character, hospitality and reputation.',
  },
  {
    key: 'area_haarlem_coast.values.item2_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Geprezen door locals', en: 'Praised by locals',
  },
  {
    key: 'area_haarlem_coast.values.item2_desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Aanbevelingen van locals helpen ons ontdekken welke plekken werkelijk worden gewaardeerd.',
    en: 'Recommendations from locals help us discover which places are truly appreciated.',
  },
  {
    key: 'area_haarlem_coast.values.item3_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Loyaliteit krijgt meer', en: 'Loyalty gets more',
  },
  {
    key: 'area_haarlem_coast.values.item3_desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Wie terugkomt en loyaal wordt, kan steeds meer waarde ontvangen.',
    en: 'Those who return and become loyal can receive increasingly more value.',
  },
  {
    key: 'area_haarlem_coast.values.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk onze principes', en: 'View our principles',
  },

  // ── SELECTION UPDATE ─────────────────────────────────────────────────────
  {
    key: 'area_haarlem_coast.selection_update.badge_line1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'SELECTIE-UPDATE', en: 'SELECTION UPDATE',
  },
  {
    key: 'area_haarlem_coast.selection_update.badge_line2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'DE AFGELOPEN 30 DAGEN', en: 'THE LAST 30 DAYS',
  },
  {
    key: 'area_haarlem_coast.selection_update.stat1_value', content_type: 'text', max_length: 10,
    force: true,
    nl: '36', en: '36',
  },
  {
    key: 'area_haarlem_coast.selection_update.stat1_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Plekken bezocht', en: 'Places visited',
  },
  {
    key: 'area_haarlem_coast.selection_update.stat2_value', content_type: 'text', max_length: 10,
    force: true,
    nl: '15', en: '15',
  },
  {
    key: 'area_haarlem_coast.selection_update.stat2_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'In beoordeling', en: 'Under review',
  },
  {
    key: 'area_haarlem_coast.selection_update.stat3_value', content_type: 'text', max_length: 10,
    force: true,
    nl: '8', en: '8',
  },
  {
    key: 'area_haarlem_coast.selection_update.stat3_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geselecteerd', en: 'Selected',
  },
  {
    key: 'area_haarlem_coast.selection_update.stat4_value', content_type: 'text', max_length: 10,
    force: true,
    nl: '19', en: '19',
  },
  {
    key: 'area_haarlem_coast.selection_update.stat4_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Benefits voorbereid', en: 'Benefits prepared',
  },
  {
    key: 'area_haarlem_coast.selection_update.copy', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Niet iedere bezochte plek haalt de selectie. We kiezen alleen Locations die wij zelf zouden aanraden.',
    en: 'Not every place we visit makes the selection. We only choose Locations we would recommend ourselves.',
  },
  {
    key: 'area_haarlem_coast.selection_update.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Tip een lokale favoriet', en: 'Tip a local favourite',
  },
  {
    key: 'area_haarlem_coast.selection_update.disclaimer', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Een aanbeveling is een waardevol lokaal signaal. Iedere aangedragen plek wordt onafhankelijk beoordeeld.',
    en: 'A recommendation is a valuable local signal. Every submitted place is reviewed independently.',
  },

  // ── FOR BUSINESSES (area page) ──────────────────────────────────────────
  {
    key: 'area_haarlem_coast.business.eyebrow', content_type: 'text', max_length: 40,
    force: true,
    nl: 'VOOR ONDERNEMERS', en: 'FOR BUSINESSES',
  },
  {
    key: 'area_haarlem_coast.business.title', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Een eerlijker model voor lokale groei.', en: 'A fairer model for local growth.',
  },
  {
    key: 'area_haarlem_coast.business.item1_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen commissie', en: 'No commission',
  },
  {
    key: 'area_haarlem_coast.business.item1_desc', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Geen commissie over rechtstreekse bestellingen of boekingen.',
    en: 'No commission on direct orders or bookings.',
  },
  {
    key: 'area_haarlem_coast.business.item2_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Uw Benefit, uw regels', en: 'Your Benefit, your rules',
  },
  {
    key: 'area_haarlem_coast.business.item2_desc', content_type: 'text', max_length: 160,
    force: true,
    nl: 'U bepaalt wat u aanbiedt, voor wie, wanneer en onder welke voorwaarden.',
    en: 'You decide what you offer, for whom, when and under which conditions.',
  },
  {
    key: 'area_haarlem_coast.business.item3_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'De juiste members', en: 'The right members',
  },
  {
    key: 'area_haarlem_coast.business.item3_desc', content_type: 'text', max_length: 160,
    force: true,
    nl: 'Bereik passende klanten op momenten waarop extra bezoek echt waardevol is.',
    en: 'Reach suitable customers at moments when extra visits are truly valuable.',
  },
  {
    key: 'area_haarlem_coast.business.cta', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Ontdek LOCALS CHOICE voor ondernemers', en: 'Discover LOCALS CHOICE for businesses',
  },

  // ── JOURNEY / ROADMAP STRIP ─────────────────────────────────────────────
  {
    key: 'area_haarlem_coast.journey.kicker', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Onze reis begint hier', en: 'Our journey starts here',
  },
  {
    key: 'area_haarlem_coast.journey.featured_badge', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Eerste launch area', en: 'First launch area',
  },
  {
    key: 'area_haarlem_coast.journey.featured_area', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem & Coast', en: 'Haarlem & Coast',
  },
  {
    key: 'area_haarlem_coast.journey.featured_tagline', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Waar het begint.', en: 'Where it begins.',
  },
  {
    key: 'area_haarlem_coast.journey.featured_cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk de roadmap', en: 'View the roadmap',
  },
  {
    key: 'area_haarlem_coast.journey.status_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Binnenkort', en: 'Coming soon',
  },
  {
    key: 'area_haarlem_coast.journey.more_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Meer Areas', en: 'More Areas',
  },
  {
    key: 'area_haarlem_coast.journey.more_status', content_type: 'text', max_length: 40,
    force: true,
    nl: 'volgen', en: 'to follow',
  },

  // ── BUSINESS PAGE (formerly "For Partners") — HERO ──────────────────────────
  {
    key: 'business_page.hero.eyebrow', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Voor sterke lokale zaken',
    en: 'For strong local businesses',
  },
  {
    key: 'business_page.hero.title_line1', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Meer van de juiste klanten.',
    en: 'More of the right customers.',
  },
  {
    key: 'business_page.hero.title_line2', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Zonder commissie.',
    en: 'Without commission.',
  },
  {
    key: 'business_page.hero.subtitle', content_type: 'text', max_length: 200,
    force: true,
    nl: 'Ontvang directe bestellingen, bouw loyale relaties op en houd volledige controle over je aanbod en voorwaarden.',
    en: 'Receive direct orders, build loyal relationships and stay in full control of your offer and conditions.',
  },
  {
    key: 'business_page.hero.cta', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bekijk of jouw zaak past',
    en: 'See if your business fits',
  },
  {
    key: 'business_page.hero.badge_1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Geen commissie',
    en: 'No commission',
  },
  {
    key: 'business_page.hero.badge_2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Volledige controle',
    en: 'Full control',
  },
  {
    key: 'business_page.hero.badge_3', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bewust geselecteerd',
    en: 'Consciously selected',
  },

  // ── BUSINESS PAGE — DASHBOARD PROOF CARD ────────────────────────────────────
  {
    key: 'business_page.dashboard.item1_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Nieuwe order',
    en: 'New order',
  },
  {
    key: 'business_page.dashboard.item1_value', content_type: 'text', max_length: 20,
    force: true,
    nl: '€42,50',
    en: '€42.50',
  },
  {
    key: 'business_page.dashboard.item2_value', content_type: 'text', max_length: 10,
    force: true,
    nl: '18',
    en: '18',
  },
  {
    key: 'business_page.dashboard.item2_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Terugkerende Members',
    en: 'Returning Members',
  },
  {
    key: 'business_page.dashboard.item3_value', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Vrijdag',
    en: 'Friday',
  },
  {
    key: 'business_page.dashboard.item3_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Volgende uitbetaling',
    en: 'Next payout',
  },
  {
    key: 'business_page.dashboard.item4_value', content_type: 'text', max_length: 20,
    force: true,
    nl: '€0',
    en: '€0',
  },
  {
    key: 'business_page.dashboard.item4_label', content_type: 'text', max_length: 40,
    force: true,
    nl: 'LC-commissie',
    en: 'LC commission',
  },

  // ── BUSINESS PAGE — MAIN BENEFITS (scrollable feature cards) ───────────────
  {
    key: 'business_page.features.title', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Alles wat je nodig hebt. In één omgeving.',
    en: 'Everything you need. In one place.',
  },
  {
    key: 'business_page.features.item1_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Benefits',
    en: 'Benefits',
  },
  {
    key: 'business_page.features.item1_desc', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Maak en beheer je aanbiedingen',
    en: 'Create and manage your offers',
  },
  {
    key: 'business_page.features.item2_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Orders',
    en: 'Orders',
  },
  {
    key: 'business_page.features.item2_desc', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Ontvang en beheer bestellingen',
    en: 'Receive and manage orders',
  },
  {
    key: 'business_page.features.item3_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Klanten',
    en: 'Customers',
  },
  {
    key: 'business_page.features.item3_desc', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Bekijk relaties en bouw loyaliteit',
    en: 'View relationships and build loyalty',
  },
  {
    key: 'business_page.features.item4_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Menu & beschikbaarheid',
    en: 'Menu & availability',
  },
  {
    key: 'business_page.features.item4_desc', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Beheer menu, openingstijden en capaciteit',
    en: 'Manage menu, opening hours and capacity',
  },
  {
    key: 'business_page.features.item5_title', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Resultaten',
    en: 'Results',
  },
  {
    key: 'business_page.features.item5_desc', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Inzicht in prestaties en uitbetalingen',
    en: 'Insight into performance and payouts',
  },

  // ── BUSINESS PAGE — BENEFIT CONTROL ─────────────────────────────────────────
  {
    key: 'business_page.benefit_control.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Jij bepaalt wat werkt.',
    en: 'You decide what works.',
  },
  {
    key: 'business_page.benefit_control.subtitle', content_type: 'text', max_length: 80,
    force: true,
    nl: 'Een Benefit hoeft geen standaardkorting te zijn.',
    en: 'A Benefit doesn’t have to be a standard discount.',
  },
  {
    key: 'business_page.benefit_control.active_tag', content_type: 'text', max_length: 40,
    force: true,
    nl: 'ACTIEVE BENEFIT',
    en: 'ACTIVE BENEFIT',
  },
  {
    key: 'business_page.benefit_control.example_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Gratis side vanaf €25 besteding',
    en: 'Free side from €25 spend',
  },
  {
    key: 'business_page.benefit_control.days', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Dinsdag t/m donderdag',
    en: 'Tuesday–Thursday',
  },
  {
    key: 'business_page.benefit_control.hours', content_type: 'text', max_length: 40,
    force: true,
    nl: '14:00 – 17:00',
    en: '14:00–17:00',
  },
  {
    key: 'business_page.benefit_control.audience', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Nieuwe Members',
    en: 'New Members only',
  },
  {
    key: 'business_page.benefit_control.limit', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Max. 20 keer',
    en: 'Max. 20 uses',
  },
  {
    key: 'business_page.benefit_control.btn_edit', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bewerken',
    en: 'Edit',
  },
  {
    key: 'business_page.benefit_control.btn_pause', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Pauzeren',
    en: 'Pause',
  },
  {
    key: 'business_page.benefit_control.status_active', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Actief',
    en: 'Active',
  },

  // ── BUSINESS PAGE — CUSTOMER LOYALTY ────────────────────────────────────────
  {
    key: 'business_page.loyalty.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Van nieuwe bezoeker naar vaste local.',
    en: 'From new visitor to regular local.',
  },
  {
    key: 'business_page.loyalty.subtitle', content_type: 'text', max_length: 100,
    force: true,
    nl: 'Elke Member ontwikkelt per zaak een permanente status.',
    en: 'Every Member builds a permanent status per business.',
  },
  {
    key: 'business_page.loyalty.step_1', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Nieuw',
    en: 'New',
  },
  {
    key: 'business_page.loyalty.step_2', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Visited',
    en: 'Visited',
  },
  {
    key: 'business_page.loyalty.step_3', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Returning',
    en: 'Returning',
  },
  {
    key: 'business_page.loyalty.step_4', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Regular',
    en: 'Regular',
  },
  {
    key: 'business_page.loyalty.step_5', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Top Local',
    en: 'Top Local',
  },
  {
    key: 'business_page.loyalty.member_initial', content_type: 'text', max_length: 4,
    force: true,
    nl: 'S',
    en: 'S',
  },
  {
    key: 'business_page.loyalty.member_name', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Sophie',
    en: 'Sophie',
  },
  {
    key: 'business_page.loyalty.member_status', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Regular',
    en: 'Regular',
  },
  {
    key: 'business_page.loyalty.member_meta', content_type: 'text', max_length: 60,
    force: true,
    nl: '4 bezoeken · Laatste bezoek: 6 dagen geleden',
    en: '4 visits · Last visit: 6 days ago',
  },

  // ── BUSINESS PAGE — DIRECT ORDERING ─────────────────────────────────────────
  {
    key: 'business_page.orders.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Directe orders. Zonder commissie.',
    en: 'Direct orders. No commission.',
  },
  {
    key: 'business_page.orders.subtitle', content_type: 'text', max_length: 120,
    force: true,
    nl: 'Bestellingen, afhalen en reserveringen overzichtelijk in één omgeving.',
    en: 'Orders, pickups and reservations organised in one place.',
  },
  {
    key: 'business_page.orders.order_id', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Order #1048',
    en: 'Order #1048',
  },
  {
    key: 'business_page.orders.price', content_type: 'text', max_length: 20,
    force: true,
    nl: '€42,50',
    en: '€42.50',
  },
  {
    key: 'business_page.orders.pickup', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Afhalen om 18:30',
    en: 'Pickup at 18:30',
  },
  {
    key: 'business_page.orders.paid_label', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Betaald',
    en: 'Paid',
  },
  {
    key: 'business_page.orders.benefit_tag', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Benefit toegepast',
    en: 'Benefit applied',
  },
  {
    key: 'business_page.orders.accept_btn', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Accepteren',
    en: 'Accept',
  },
  {
    key: 'business_page.orders.step_1', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Nieuw',
    en: 'New',
  },
  {
    key: 'business_page.orders.step_2', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Voorbereiden',
    en: 'Preparing',
  },
  {
    key: 'business_page.orders.step_3', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Klaar',
    en: 'Ready',
  },
  {
    key: 'business_page.orders.step_4', content_type: 'text', max_length: 20,
    force: true,
    nl: 'Afgehaald',
    en: 'Completed',
  },
  {
    key: 'business_page.orders.info_1', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Geen commissie over je omzet',
    en: 'No commission on your revenue',
  },
  {
    key: 'business_page.orders.info_2_title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Uitbetaling 2x per week: dinsdag en vrijdag',
    en: 'Payout 2x per week: Tuesday and Friday',
  },
  {
    key: 'business_page.orders.info_2_desc', content_type: 'text', max_length: 140,
    force: true,
    nl: 'Kosten van betaalprovider & transacties zijn voor rekening van jouw zaak.',
    en: "Payment provider and transaction costs are for your business's account.",
  },

  // ── BUSINESS PAGE — SELECTION (map preview) ─────────────────────────────────
  {
    key: 'business_page.selection.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Geselecteerd in Haarlem & Coast.',
    en: 'Selected in Haarlem & Coast.',
  },
  {
    key: 'business_page.selection.desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'We selecteren op kwaliteit, karakter en lokale meerwaarde. Geen overvolle lijsten, wel de beste zaken dicht bij elkaar.',
    en: 'We select for quality, character and local added value. No overcrowded lists, just the best businesses close together.',
  },
  {
    key: 'business_page.selection.pin_1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Bloemendaal',
    en: 'Bloemendaal',
  },
  {
    key: 'business_page.selection.pin_2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Haarlem',
    en: 'Haarlem',
  },
  {
    key: 'business_page.selection.pin_3', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Zandvoort',
    en: 'Zandvoort',
  },
  {
    key: 'business_page.selection.pin_4', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Heemstede',
    en: 'Heemstede',
  },

  // ── BUSINESS PAGE — FINAL CTA ────────────────────────────────────────────────
  {
    key: 'business_page.final.title', content_type: 'text', max_length: 60,
    force: true,
    nl: 'Past jouw zaak bij LOCALS CHOICE?',
    en: 'Does your business fit LOCALS CHOICE?',
  },
  {
    key: 'business_page.final.desc', content_type: 'text', max_length: 200,
    force: true,
    nl: 'We starten met een zorgvuldig geselecteerde groep sterke lokale ondernemingen in Haarlem & Coast.',
    en: 'We start with a carefully selected group of strong local businesses in Haarlem & Coast.',
  },
  {
    key: 'business_page.final.meta_1', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Vrijblijvend',
    en: 'No obligation',
  },
  {
    key: 'business_page.final.meta_2', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Enkele minuten',
    en: 'A few minutes',
  },
  {
    key: 'business_page.final.meta_3', content_type: 'text', max_length: 40,
    force: true,
    nl: 'Persoonlijke beoordeling',
    en: 'Personal review',
  },

  // ── ADDRESS — confirm/edit sheet (AddressConfirmSheet.js) ───────────────────
  {
    key: 'address.confirm_title', content_type: 'text', max_length: 40,
    nl: 'Bevestig je adres',
    en: 'Confirm your address',
  },
  {
    key: 'address.save_title', content_type: 'text', max_length: 40,
    nl: 'Adres opslaan',
    en: 'Save an address',
  },
  {
    key: 'address.confirm_hint', content_type: 'text', max_length: 160,
    nl: 'We hebben het dichtstbijzijnde adres gevonden — controleer en bewerk het voordat het gebruikt wordt.',
    en: "We found the closest matching address — check and edit it before it's used.",
  },
  {
    key: 'address.locating_address_label', content_type: 'text', max_length: 40,
    nl: 'Adres zoeken…',
    en: 'Finding your address…',
  },
  {
    key: 'address.geocode_failed_label', content_type: 'text', max_length: 120,
    nl: 'We konden je adres niet automatisch bepalen.',
    en: "Couldn't detect your address automatically.",
  },
  {
    key: 'address.enter_manually_label', content_type: 'text', max_length: 40,
    nl: 'Handmatig invoeren',
    en: 'Enter it manually',
  },
  {
    key: 'address.street_label', content_type: 'text', max_length: 30,
    nl: 'Straat',
    en: 'Street',
  },
  {
    key: 'address.house_number_label', content_type: 'text', max_length: 30,
    nl: 'Huisnummer',
    en: 'House number',
  },
  {
    key: 'address.addition_label', content_type: 'text', max_length: 30,
    nl: 'Toevoeging (optioneel)',
    en: 'Addition (optional)',
  },
  {
    key: 'address.postal_code_label', content_type: 'text', max_length: 30,
    nl: 'Postcode',
    en: 'Postcode',
  },
  {
    key: 'address.city_label', content_type: 'text', max_length: 30,
    nl: 'Plaats',
    en: 'City',
  },
  {
    key: 'address.country_label', content_type: 'text', max_length: 30,
    nl: 'Land',
    en: 'Country',
  },
  {
    key: 'address.missing_house_number_label', content_type: 'text', max_length: 160,
    nl: 'Geen huisnummer gevonden — voeg er een toe voordat je dit adres voor bezorging gebruikt.',
    en: 'No house number detected — add one before using this address for delivery.',
  },
  {
    key: 'address.label_heading', content_type: 'text', max_length: 20,
    nl: 'Label',
    en: 'Label',
  },
  {
    key: 'address.label_home', content_type: 'text', max_length: 20,
    nl: 'Thuis',
    en: 'Home',
  },
  {
    key: 'address.label_work', content_type: 'text', max_length: 20,
    nl: 'Werk',
    en: 'Work',
  },
  {
    key: 'address.label_sport', content_type: 'text', max_length: 20,
    nl: 'Sport',
    en: 'Sport',
  },
  {
    key: 'address.label_other', content_type: 'text', max_length: 20,
    nl: 'Overig',
    en: 'Other',
  },
  {
    key: 'address.label_custom', content_type: 'text', max_length: 20,
    nl: 'Aangepast',
    en: 'Custom',
  },
  {
    key: 'address.custom_label_placeholder', content_type: 'text', max_length: 40,
    nl: 'Geef dit adres een naam',
    en: 'Name this address',
  },
  {
    key: 'address.set_default_label', content_type: 'text', max_length: 40,
    nl: 'Instellen als standaardadres',
    en: 'Set as default address',
  },
  {
    key: 'address.saving_label', content_type: 'text', max_length: 20,
    nl: 'Opslaan…',
    en: 'Saving…',
  },
  {
    key: 'address.save_cta', content_type: 'text', max_length: 30,
    nl: 'Adres opslaan',
    en: 'Save address',
  },
  {
    key: 'address.confirm_cta', content_type: 'text', max_length: 30,
    nl: 'Adres bevestigen',
    en: 'Confirm address',
  },

  // ── ADDRESS SETTINGS — My LC → Adresinstellingen (AddressSettings.js) ───────
  {
    key: 'address.settings_title', content_type: 'text', max_length: 40,
    nl: 'Adresinstellingen',
    en: 'Address settings',
  },
  {
    key: 'address.active_section_title', content_type: 'text', max_length: 40,
    nl: 'Actief adres',
    en: 'Active address',
  },
  {
    key: 'address.active_badge', content_type: 'text', max_length: 60,
    nl: 'Gebruikt in de hele app & bij checkout',
    en: 'Used across the app & checkout',
  },
  {
    key: 'address.edit_label', content_type: 'text', max_length: 20,
    nl: 'Wijzigen',
    en: 'Edit',
  },
  {
    key: 'address.no_active_address', content_type: 'text', max_length: 160,
    nl: 'Nog geen actief adres — gebruik "Mijn locatie gebruiken" op Home om er een in te stellen.',
    en: 'No active address yet — use "Use my current location" on Home to set one.',
  },
  {
    key: 'address.saved_section_title', content_type: 'text', max_length: 40,
    nl: 'Opgeslagen adressen',
    en: 'Saved addresses',
  },
  {
    key: 'address.add_new_label', content_type: 'text', max_length: 40,
    nl: '+ Nieuw adres toevoegen',
    en: '+ Add new address',
  },
  {
    key: 'address.loading_label', content_type: 'text', max_length: 20,
    nl: 'Laden…',
    en: 'Loading…',
  },
  {
    key: 'address.no_saved_addresses', content_type: 'text', max_length: 60,
    nl: 'Nog geen opgeslagen adressen.',
    en: 'No saved addresses yet.',
  },
  {
    key: 'address.default_badge', content_type: 'text', max_length: 20,
    nl: 'Standaard',
    en: 'Default',
  },
  {
    key: 'address.active_now_badge', content_type: 'text', max_length: 20,
    nl: 'Actief',
    en: 'Active',
  },
  {
    key: 'address.set_active_label', content_type: 'text', max_length: 40,
    nl: 'Instellen als actief',
    en: 'Set as active',
  },
  {
    key: 'address.geocode_required_error', content_type: 'text', max_length: 160,
    nl: 'We konden dit adres niet op de kaart vinden — controleer de spelling of voeg meer details toe.',
    en: "Couldn't locate this address on the map — check the spelling or add more detail.",
  },
  {
    key: 'address.switch_confirm_title', content_type: 'text', max_length: 60,
    nl: 'Je huidige adres eerst opslaan?',
    en: 'Save your current address first?',
  },
  {
    key: 'address.switch_confirm_body', content_type: 'text', max_length: 160,
    nl: 'Je huidige actieve adres is nergens opgeslagen — als je nu wisselt, ben je het definitief kwijt.',
    en: "Your current active address isn't saved anywhere — switching now will lose it for good.",
  },
  {
    key: 'address.switch_save_first_label', content_type: 'text', max_length: 40,
    nl: 'Eerst opslaan',
    en: 'Save it first',
  },
  {
    key: 'address.switch_anyway_label', content_type: 'text', max_length: 40,
    nl: 'Wisselen zonder opslaan',
    en: 'Switch without saving',
  },
  {
    key: 'address.cancel_label', content_type: 'text', max_length: 30,
    nl: 'Annuleren',
    en: 'Cancel',
  },

  // ── FULFILMENT — checkout-override "save as active" (FulfilmentPage.js) ─────
  {
    key: 'fulfilment.save_as_active_label', content_type: 'text', max_length: 60,
    nl: 'Dit adres ook voor toekomstige bestellingen gebruiken',
    en: 'Use this address for future orders too',
  },
  {
    key: 'fulfilment.missing_house_number_hint', content_type: 'text', max_length: 160,
    nl: 'We konden geen huisnummer vinden — zorg dat het adres er een bevat.',
    en: "We couldn't detect a house number — please make sure the address includes one.",
  },

  // ── CART FLOW — AllCartsPage.js + CartPage.js (prefix "cart") ───────────────
  {
    key: 'cart.title', content_type: 'text', max_length: 40,
    nl: 'Je winkelwagen',
    en: 'Your cart',
  },
  {
    key: 'cart.login_required', content_type: 'text', max_length: 80,
    nl: 'Log in om je winkelwagen te bekijken.',
    en: 'Log in to view your cart.',
  },
  {
    key: 'cart.login_cta', content_type: 'text', max_length: 20,
    nl: 'Inloggen',
    en: 'Log in',
  },
  {
    key: 'cart.continue_cta', content_type: 'text', max_length: 30,
    nl: 'Doorgaan',
    en: 'Continue',
  },
  {
    key: 'cart.done_label', content_type: 'text', max_length: 20,
    nl: 'Klaar',
    en: 'Done',
  },
  {
    key: 'cart.edit_label', content_type: 'text', max_length: 20,
    nl: 'Bewerken',
    en: 'Edit',
  },
  {
    key: 'cart.status_closed_tag', content_type: 'text', max_length: 100,
    nl: 'Deze locatie neemt op dit moment geen bestellingen aan',
    en: "This location isn't accepting orders right now",
  },
  {
    key: 'cart.status_busy_tag', content_type: 'text', max_length: 100,
    nl: 'Deze locatie is druk — bestellingen kunnen langer duren dan normaal',
    en: 'This location is busy — orders may take longer than usual',
  },
  {
    key: 'cart.empty_desc', content_type: 'text', max_length: 60,
    nl: 'Je winkelwagen is leeg.',
    en: 'Your cart is empty.',
  },
  {
    key: 'cart.browse_menu_label', content_type: 'text', max_length: 40,
    nl: 'Bekijk het menu',
    en: 'Browse the menu',
  },
  {
    key: 'cart.unavailable_warning', content_type: 'text', max_length: 40,
    nl: 'Niet langer beschikbaar',
    en: 'No longer available',
  },
  {
    key: 'cart.benefit_title', content_type: 'text', max_length: 40,
    nl: 'Kies een Benefit',
    en: 'Choose a Benefit',
  },
  {
    key: 'cart.benefit_max_label', content_type: 'text', max_length: 20,
    nl: 'Maximaal 1',
    en: 'Maximum 1',
  },
  {
    key: 'cart.eligible_now_label', content_type: 'text', max_length: 30,
    nl: 'Nu geldig',
    en: 'Eligible now',
  },
  {
    key: 'cart.saves_label', content_type: 'text', max_length: 20,
    nl: 'bespaart',
    en: 'saves',
  },
  {
    key: 'cart.no_benefit_label', content_type: 'text', max_length: 30,
    nl: 'Geen Benefit',
    en: 'No Benefit',
  },
  {
    key: 'cart.no_benefit_desc', content_type: 'text', max_length: 40,
    nl: 'Doorgaan zonder Benefit',
    en: 'Continue without a Benefit',
  },
  {
    key: 'cart.all_carts_title', content_type: 'text', max_length: 40,
    nl: 'Je winkelwagens',
    en: 'Your carts',
  },
  {
    key: 'cart.all_carts_empty', content_type: 'text', max_length: 80,
    nl: 'Je hebt nog geen openstaande winkelwagens.',
    en: "You don't have any open carts yet.",
  },
  {
    key: 'cart.items_label', content_type: 'text', max_length: 20,
    nl: 'items',
    en: 'items',
  },
  {
    key: 'cart.view_cart_label', content_type: 'text', max_length: 40,
    nl: 'Bekijk je winkelwagen',
    en: 'View your cart',
  },

  // ── CART FLOW — FulfilmentPage.js (prefix "fulfilment") ──────────────────────
  {
    key: 'fulfilment.time_title', content_type: 'text', max_length: 40,
    nl: 'Kies een tijd',
    en: 'Choose a time',
  },
  {
    key: 'fulfilment.slot_unavailable_label', content_type: 'text', max_length: 60,
    nl: 'Niet beschikbaar — kies een andere tijd',
    en: 'Not available — pick another time',
  },
  {
    key: 'fulfilment.title', content_type: 'text', max_length: 40,
    nl: 'Afhalen of bezorgen',
    en: 'Pickup or Delivery',
  },
  {
    key: 'fulfilment.login_required', content_type: 'text', max_length: 60,
    nl: 'Log in om door te gaan.',
    en: 'Log in to continue.',
  },
  {
    key: 'fulfilment.login_cta', content_type: 'text', max_length: 20,
    nl: 'Inloggen',
    en: 'Log in',
  },
  {
    key: 'fulfilment.pickup_label', content_type: 'text', max_length: 30,
    nl: 'Afhalen',
    en: 'Pickup',
  },
  {
    key: 'fulfilment.delivery_label', content_type: 'text', max_length: 30,
    nl: 'Bezorgen',
    en: 'Delivery',
  },
  {
    key: 'fulfilment.dine_in_label', content_type: 'text', max_length: 30,
    nl: 'Op locatie',
    en: 'On Location',
  },
  {
    key: 'fulfilment.status_closed_tag', content_type: 'text', max_length: 100,
    nl: 'Deze locatie neemt op dit moment geen bestellingen aan',
    en: "This location isn't accepting orders right now",
  },
  {
    key: 'fulfilment.status_busy_tag', content_type: 'text', max_length: 100,
    nl: 'Deze locatie is druk — bestellingen kunnen langer duren dan normaal',
    en: 'This location is busy — orders may take longer than usual',
  },
  {
    key: 'fulfilment.mismatch_title', content_type: 'text', max_length: 120,
    nl: 'Deze items zijn niet beschikbaar voor {method} — verwijder ze om door te gaan',
    en: "These items aren't available for {method} — remove them to continue",
  },
  {
    key: 'fulfilment.remove_label', content_type: 'text', max_length: 20,
    nl: 'Verwijderen',
    en: 'Remove',
  },
  {
    key: 'fulfilment.address_label', content_type: 'text', max_length: 40,
    nl: 'Bezorgadres',
    en: 'Delivery address',
  },
  {
    key: 'fulfilment.address_placeholder', content_type: 'text', max_length: 60,
    nl: 'Zoek een adres om de pin te verplaatsen',
    en: 'Search an address to move the pin',
  },
  {
    key: 'fulfilment.searching_label', content_type: 'text', max_length: 20,
    nl: 'Zoeken…',
    en: 'Searching…',
  },
  {
    key: 'fulfilment.map_loading_label', content_type: 'text', max_length: 30,
    nl: 'Kaart laden…',
    en: 'Loading map…',
  },
  {
    key: 'fulfilment.drag_pin_hint', content_type: 'text', max_length: 60,
    nl: 'Sleep de pin naar je exacte bezorgadres',
    en: 'Drag the pin to your exact delivery spot',
  },
  {
    key: 'fulfilment.locating_label', content_type: 'text', max_length: 30,
    nl: 'Locatie bepalen…',
    en: 'Locating…',
  },
  {
    key: 'fulfilment.use_my_location_label', content_type: 'text', max_length: 40,
    nl: 'Gebruik mijn huidige locatie',
    en: 'Use my current location',
  },
  {
    key: 'fulfilment.checking_area_label', content_type: 'text', max_length: 40,
    nl: 'Bezorggebied controleren…',
    en: 'Checking delivery eligibility…',
  },
  {
    key: 'fulfilment.inside_zone_label', content_type: 'text', max_length: 60,
    nl: 'Binnen de bezorgzone {zone}',
    en: 'Inside the {zone} delivery zone',
  },
  {
    key: 'fulfilment.inside_area_label', content_type: 'text', max_length: 40,
    nl: 'Binnen het bezorggebied',
    en: 'Inside the delivery area',
  },
  {
    key: 'fulfilment.free_delivery_label', content_type: 'text', max_length: 30,
    nl: 'Gratis bezorging',
    en: 'Free delivery',
  },
  {
    key: 'fulfilment.outside_area_label', content_type: 'text', max_length: 60,
    nl: 'Sorry, we bezorgen nog niet op dit adres',
    en: "Sorry, we don't deliver to this address yet",
  },
  {
    key: 'fulfilment.party_size_label', content_type: 'text', max_length: 30,
    nl: 'Aantal gasten',
    en: 'Party size',
  },
  {
    key: 'fulfilment.party_size_decrease_label', content_type: 'text', max_length: 40,
    nl: 'Aantal gasten verlagen',
    en: 'Decrease party size',
  },
  {
    key: 'fulfilment.party_size_increase_label', content_type: 'text', max_length: 40,
    nl: 'Aantal gasten verhogen',
    en: 'Increase party size',
  },
  {
    key: 'fulfilment.party_size_guest_singular', content_type: 'text', max_length: 20,
    nl: '1 gast',
    en: '1 guest',
  },
  {
    key: 'fulfilment.party_size_guest_plural', content_type: 'text', max_length: 20,
    nl: '{n} gasten',
    en: '{n} guests',
  },
  {
    key: 'fulfilment.party_size_max_hint', content_type: 'text', max_length: 40,
    nl: 'Max. {max} gasten per tijdslot',
    en: 'Max {max} guests per time slot',
  },
  {
    key: 'fulfilment.today_label', content_type: 'text', max_length: 20,
    nl: 'Vandaag',
    en: 'Today',
  },
  {
    key: 'fulfilment.tomorrow_label', content_type: 'text', max_length: 20,
    nl: 'Morgen',
    en: 'Tomorrow',
  },
  {
    key: 'fulfilment.slot_full_label', content_type: 'text', max_length: 80,
    nl: 'Dat tijdstip is net volgeboekt — kies een andere tijd.',
    en: 'That time just filled up — please choose another.',
  },
  {
    key: 'fulfilment.fully_booked_today', content_type: 'text', max_length: 80,
    nl: 'Volgeboekt voor de rest van vandaag — probeer morgen.',
    en: 'Fully booked for the rest of today — try tomorrow.',
  },
  {
    key: 'fulfilment.fully_booked_tomorrow', content_type: 'text', max_length: 40,
    nl: 'Morgen volgeboekt.',
    en: 'Fully booked for tomorrow.',
  },
  {
    key: 'fulfilment.custom_label', content_type: 'text', max_length: 20,
    nl: 'Aangepast',
    en: 'Custom',
  },
  {
    key: 'fulfilment.earliest_label', content_type: 'text', max_length: 30,
    nl: 'Eerst beschikbaar',
    en: 'Earliest available',
  },
  {
    key: 'fulfilment.earliest_desc', content_type: 'text', max_length: 60,
    nl: 'Beschikbaarheid wordt gecontroleerd vóór betaling',
    en: 'Capacity is checked before payment',
  },
  {
    key: 'fulfilment.ready_in_label', content_type: 'text', max_length: 30,
    nl: 'klaar over ~{min} min',
    en: 'ready in ~{min} min',
  },
  {
    key: 'fulfilment.no_slots', content_type: 'text', max_length: 60,
    nl: 'Geen tijdslots beschikbaar voor deze dag.',
    en: 'No time slots available for this day.',
  },
  {
    key: 'fulfilment.arrival_estimate_title', content_type: 'text', max_length: 30,
    nl: 'Verwachte aankomst',
    en: 'Estimated arrival',
  },
  {
    key: 'fulfilment.arrival_estimate_busy_note', content_type: 'text', max_length: 60,
    nl: 'Het is nu druk, dus het kan iets langer duren',
    en: "It's busy right now, so it may take a bit longer",
  },
  {
    key: 'fulfilment.delivery_fee_label', content_type: 'text', max_length: 30,
    nl: 'Bezorgkosten',
    en: 'Delivery fee',
  },
  {
    key: 'fulfilment.free_delivery_reached_label', content_type: 'text', max_length: 20,
    nl: 'Gratis',
    en: 'Free',
  },
  {
    key: 'fulfilment.free_delivery_more_label', content_type: 'text', max_length: 60,
    nl: '{fee} · nog {amount} voor gratis bezorging',
    en: '{fee} · spend {amount} more for free delivery',
  },
  {
    key: 'fulfilment.minimum_order_label', content_type: 'text', max_length: 30,
    nl: 'Minimale bestelling',
    en: 'Minimum order',
  },
  {
    key: 'fulfilment.minimum_reached_label', content_type: 'text', max_length: 20,
    nl: 'bereikt',
    en: 'reached',
  },
  {
    key: 'fulfilment.minimum_more_label', content_type: 'text', max_length: 40,
    nl: 'nog {amount} nodig',
    en: 'spend {amount} more',
  },
  {
    key: 'fulfilment.saving_label', content_type: 'text', max_length: 20,
    nl: 'Opslaan…',
    en: 'Saving…',
  },
  {
    key: 'fulfilment.continue_label', content_type: 'text', max_length: 30,
    nl: 'Doorgaan',
    en: 'Continue',
  },

  // ── CART FLOW — ContactDetailsPage.js (prefix "contact_details") ────────────
  {
    key: 'contact_details.title', content_type: 'text', max_length: 40,
    nl: 'Contactgegevens',
    en: 'Contact Details',
  },
  {
    key: 'contact_details.login_required', content_type: 'text', max_length: 60,
    nl: 'Log in om door te gaan.',
    en: 'Log in to continue.',
  },
  {
    key: 'contact_details.login_cta', content_type: 'text', max_length: 20,
    nl: 'Inloggen',
    en: 'Log in',
  },
  {
    key: 'contact_details.name_label', content_type: 'text', max_length: 30,
    nl: 'Volledige naam',
    en: 'Full name',
  },
  {
    key: 'contact_details.name_placeholder', content_type: 'text', max_length: 40,
    nl: 'Jan Jansen',
    en: 'John Doe',
  },
  {
    key: 'contact_details.phone_label', content_type: 'text', max_length: 30,
    nl: 'Telefoonnummer',
    en: 'Phone number',
  },
  {
    key: 'contact_details.phone_placeholder', content_type: 'text', max_length: 30,
    nl: '+31 6 12345678',
    en: '+31 6 12345678',
  },
  {
    key: 'contact_details.email_label', content_type: 'text', max_length: 30,
    nl: 'E-mailadres',
    en: 'Email address',
  },
  {
    key: 'contact_details.email_placeholder', content_type: 'text', max_length: 40,
    nl: 'jan.jansen@email.com',
    en: 'john.doe@email.com',
  },
  {
    key: 'contact_details.saving_label', content_type: 'text', max_length: 20,
    nl: 'Opslaan…',
    en: 'Saving…',
  },
  {
    key: 'contact_details.continue_label', content_type: 'text', max_length: 30,
    nl: 'Doorgaan',
    en: 'Continue',
  },

  // ── CART FLOW — CheckoutPage.js (prefix "checkout") ──────────────────────────
  // Note: distinct from the "checkout.hero.*" / "checkout.form.*" / etc. keys
  // above, which belong to the separate pass-purchase checkout flow.
  {
    key: 'checkout.title', content_type: 'text', max_length: 40,
    nl: 'Afrekenen',
    en: 'Checkout',
  },
  {
    key: 'checkout.login_required', content_type: 'text', max_length: 60,
    nl: 'Log in om door te gaan.',
    en: 'Log in to continue.',
  },
  {
    key: 'checkout.login_cta', content_type: 'text', max_length: 20,
    nl: 'Inloggen',
    en: 'Log in',
  },
  {
    key: 'checkout.delivery_label', content_type: 'text', max_length: 30,
    nl: 'Bezorgen',
    en: 'Delivery',
  },
  {
    key: 'checkout.dine_in_label', content_type: 'text', max_length: 30,
    nl: 'Op locatie',
    en: 'On Location',
  },
  {
    key: 'checkout.pickup_label', content_type: 'text', max_length: 30,
    nl: 'Afhalen',
    en: 'Pickup',
  },
  {
    key: 'checkout.err_cart_empty', content_type: 'text', max_length: 60,
    nl: 'Je winkelwagen is leeg.',
    en: 'Your cart is empty.',
  },
  {
    key: 'checkout.err_fulfilment_required', content_type: 'text', max_length: 60,
    nl: 'Kies eerst afhalen of bezorgen.',
    en: 'Please choose pickup or delivery first.',
  },
  {
    key: 'checkout.err_contact_required', content_type: 'text', max_length: 60,
    nl: 'Vul eerst je contactgegevens in.',
    en: 'Please add your contact details first.',
  },
  {
    key: 'checkout.err_invalid_slot', content_type: 'text', max_length: 100,
    nl: 'Dat tijdslot is niet meer beschikbaar — kies een ander.',
    en: 'That time slot is no longer available — please pick another.',
  },
  {
    key: 'checkout.err_outside_delivery_area', content_type: 'text', max_length: 100,
    nl: 'Dit adres valt niet meer binnen het bezorggebied.',
    en: 'This address is no longer in the delivery area.',
  },
  {
    key: 'checkout.err_payment_provider', content_type: 'text', max_length: 100,
    nl: 'Betaling kon niet worden gestart — probeer het opnieuw.',
    en: 'Payment could not be started — please try again.',
  },
  {
    key: 'checkout.err_orders_closed', content_type: 'text', max_length: 100,
    nl: 'Deze locatie neemt momenteel geen bestellingen aan.',
    en: 'This location is not accepting orders right now.',
  },
  {
    key: 'checkout.err_items_not_available', content_type: 'text', max_length: 160,
    nl: 'Sommige items in je winkelwagen zijn niet beschikbaar voor deze afhandeling — verwijder ze hieronder.',
    en: 'Some items in your cart are not available for this fulfilment method — remove them below.',
  },
  {
    key: 'checkout.status_closed_tag', content_type: 'text', max_length: 100,
    nl: 'Deze locatie neemt op dit moment geen bestellingen aan',
    en: "This location isn't accepting orders right now",
  },
  {
    key: 'checkout.status_busy_tag', content_type: 'text', max_length: 100,
    nl: 'Deze locatie is druk — bestellingen kunnen langer duren dan normaal',
    en: 'This location is busy — orders may take longer than usual',
  },
  {
    key: 'checkout.edit_label', content_type: 'text', max_length: 20,
    nl: 'Bewerken',
    en: 'Edit',
  },
  {
    key: 'checkout.party_size_summary', content_type: 'text', max_length: 20,
    nl: '{n} gasten',
    en: '{n} guests',
  },
  {
    key: 'checkout.arrival_estimate_label', content_type: 'text', max_length: 40,
    nl: 'Komt rond {window} aan',
    en: 'Arrives around {window}',
  },
  {
    key: 'checkout.arrival_estimate_busy_note', content_type: 'text', max_length: 60,
    nl: 'het is nu druk, dus het kan iets langer duren',
    en: "it's busy right now, so it may take a bit longer",
  },
  {
    key: 'checkout.dine_in_table_note', content_type: 'text', max_length: 100,
    nl: 'Je tafel wordt toegewezen zodra de locatie je bestelling accepteert.',
    en: 'Your table will be assigned once the venue accepts your order.',
  },
  {
    key: 'checkout.mismatch_title', content_type: 'text', max_length: 120,
    nl: 'Deze items zijn niet beschikbaar voor {method} — verwijder ze om door te gaan',
    en: "These items aren't available for {method} — remove them to continue",
  },
  {
    key: 'checkout.remove_label', content_type: 'text', max_length: 20,
    nl: 'Verwijderen',
    en: 'Remove',
  },
  {
    key: 'checkout.contact_title', content_type: 'text', max_length: 40,
    nl: 'Contactgegevens',
    en: 'Contact details',
  },
  {
    key: 'checkout.payment_title', content_type: 'text', max_length: 40,
    nl: 'Betaalmethode',
    en: 'Payment method',
  },
  {
    key: 'checkout.change_label', content_type: 'text', max_length: 20,
    nl: 'Wijzigen',
    en: 'Change',
  },
  {
    key: 'checkout.payment_sub', content_type: 'text', max_length: 60,
    nl: 'Veilig betalen via LOCALS CHOICE',
    en: 'Secure payment through LOCALS CHOICE',
  },
  {
    key: 'checkout.note_label', content_type: 'text', max_length: 40,
    nl: 'Opmerking bij bestelling (optioneel)',
    en: 'Order note (optional)',
  },
  {
    key: 'checkout.note_placeholder', content_type: 'text', max_length: 60,
    nl: 'Bel me alstublieft bij aankomst.',
    en: 'Please call when you arrive.',
  },
  {
    key: 'checkout.items_label', content_type: 'text', max_length: 20,
    nl: 'Items',
    en: 'Items',
  },
  {
    key: 'checkout.delivery_fee_label', content_type: 'text', max_length: 20,
    nl: 'Bezorging',
    en: 'Delivery',
  },
  {
    key: 'checkout.free_label', content_type: 'text', max_length: 20,
    nl: 'Gratis',
    en: 'Free',
  },
  {
    key: 'checkout.packaging_label', content_type: 'text', max_length: 20,
    nl: 'Verpakking',
    en: 'Packaging',
  },
  {
    key: 'checkout.benefit_label', content_type: 'text', max_length: 20,
    nl: 'Benefit',
    en: 'Benefit',
  },
  {
    key: 'checkout.total_label', content_type: 'text', max_length: 20,
    nl: 'Totaal',
    en: 'Total',
  },
  {
    key: 'checkout.disclaimer', content_type: 'text', max_length: 280,
    nl: 'De betaling wordt eerst afgerond. De Locatie accepteert of weigert daarna de bestelling. Bij een weigering volgt automatisch een volledige terugbetaling naar de oorspronkelijke betaalmethode.',
    en: 'Payment is completed first. The Location then accepts or declines the order. A decline triggers an automatic full refund to the original payment method.',
  },
  {
    key: 'checkout.paying_label', content_type: 'text', max_length: 20,
    nl: 'Doorverwijzen…',
    en: 'Redirecting…',
  },
  {
    key: 'checkout.pay_cta', content_type: 'text', max_length: 40,
    nl: 'Betalen en bestellen',
    en: 'Pay and place order',
  },
];

// ─── Build flat insert array (one row per key × locale) ───────────────────────

function buildInsertRows(forceOnly = false) {
  const inserts = [];
  for (const entry of rows) {
    if (forceOnly && !entry.force) continue;
    inserts.push({
      key:          entry.key,
      locale:       'nl',
      value:        entry.nl,
      content_type: entry.content_type,
      max_length:   entry.max_length ?? null,
    });
    inserts.push({
      key:          entry.key,
      locale:       'en',
      value:        entry.en,
      content_type: entry.content_type,
      max_length:   entry.max_length ?? null,
    });
  }
  return inserts;
}

// ─── Seed ─────────────────────────────────────────────────────────────────────

async function seed() {
  console.log('');
  console.log('🌱  Seeding CMS content...');

  const CHUNK = 100;
  let inserted = 0;

  // Pass 1 — insert new rows, skip existing (preserves any admin edits)
  const inserts = buildInsertRows(false);
  for (let i = 0; i < inserts.length; i += CHUNK) {
    const chunk = inserts.slice(i, i + CHUNK);

    const { error } = await db
      .from('cms_content')
      .upsert(chunk, { onConflict: 'key,locale', ignoreDuplicates: true });

    if (error) {
      console.error('❌  Seed failed:', error.message);
      process.exit(1);
    }

    inserted += chunk.length;
  }

  // Pass 2 — force-update rows marked with force: true (content has changed)
  const forceInserts = buildInsertRows(true);
  let forceUpdated = 0;
  for (let i = 0; i < forceInserts.length; i += CHUNK) {
    const chunk = forceInserts.slice(i, i + CHUNK);
    const { error } = await db
      .from('cms_content')
      .upsert(chunk, { onConflict: 'key,locale', ignoreDuplicates: false });
    if (error) {
      console.error('❌  Force-update failed:', error.message);
      process.exit(1);
    }
    forceUpdated += chunk.length;
  }

  console.log('');
  console.log(`✅  CMS seeded: ${inserted} rows inserted, ${forceUpdated} rows force-updated`);
  console.log(`    (${rows.length} keys × 2 locales)`);
  console.log('');
}

seed().catch((err) => {
  console.error('❌  Unexpected error:', err.message);
  process.exit(1);
});
