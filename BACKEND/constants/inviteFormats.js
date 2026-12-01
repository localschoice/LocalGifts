/**
 * constants/inviteFormats.js
 *
 * Invite V2 (client package 1 Dec 2026): the ONE central invitation format library. Each format = a moment (key, NL/EN label, search tags,
 * tile emoji), the default card front (custom background colour + text lines with font / size / colour) and the default personal message.
 * The nine `featured` moments are the brief's nine suggestions, in its order; the others are found through search.
 *
 * DEFAULT TEXTS: written by LocalGifts as starting points (the client's final library is still open, V2 page 4). Migration 264 seeds
 * table lg_invite_formats from exactly these values; the table is the source the app reads, so Admin / the client can replace any text
 * there without a code change. This file is the fallback while migration 264 is not applied yet, and the seed's reference.
 *
 * Line sizes are in card units: the card front is 320 units wide (the app scales them to the real card width).
 */

const HEAD = '#9B1C2C'; // overline red
const INK = '#3A1F1D'; // warm dark brown-black

const line = (text, font, size, color = INK) => ({ text, font, size, color });

export const INVITE_FORMATS = [
  {
    key: 'verjaardag', sort_order: 10, featured: true, emoji: '🎂', bg_color: '#F9E1DC',
    label_nl: 'Verjaardag', label_en: 'Birthday',
    tags: ['verjaardag', 'jarig', 'birthday', 'feest', 'party', 'taart', 'cake'],
    lines_nl: [line('JE BENT UITGENODIGD', 'sans', 13, HEAD), line('Samen mijn', 'italic', 38), line('verjaardag vieren!', 'italic', 38)],
    lines_en: [line("YOU'RE INVITED", 'sans', 13, HEAD), line('Come celebrate', 'italic', 38), line('my birthday!', 'italic', 38)],
    message_nl: 'Ik word een jaartje ouder en vier dat graag met jou. Ik hoop dat je erbij bent!',
    message_en: "I'm turning a year older and would love to celebrate with you. I hope you can make it!",
  },
  {
    key: 'samen_tafelen', sort_order: 20, featured: true, emoji: '🍽️', bg_color: '#F3E7D7',
    label_nl: 'Samen tafelen', label_en: 'Dinner together',
    tags: ['tafelen', 'eten', 'diner', 'dinner', 'lunch', 'brunch', 'restaurant', 'etentje'],
    lines_nl: [line('UITNODIGING', 'sans', 13, HEAD), line('Samen', 'script', 40), line('tafelen', 'serif', 52)],
    lines_en: [line('INVITATION', 'sans', 13, HEAD), line('Dinner', 'script', 40), line('together', 'serif', 52)],
    message_nl: 'Een avond met lekker eten en goed gezelschap. Schuif je aan?',
    message_en: 'An evening of good food and great company. Will you join us at the table?',
  },
  {
    key: 'samen_eropuit', sort_order: 30, featured: true, emoji: '🧺', bg_color: '#E3EEDF',
    label_nl: 'Samen eropuit', label_en: 'Day out together',
    tags: ['eropuit', 'uitje', 'dagje uit', 'day out', 'trip', 'picknick', 'picnic', 'wandelen'],
    lines_nl: [line('ZIN IN EEN UITJE?', 'sans', 13, HEAD), line('Samen', 'script', 40), line('eropuit!', 'serif', 50)],
    lines_en: [line('FANCY A DAY OUT?', 'sans', 13, HEAD), line("Let's go", 'script', 40), line('together!', 'serif', 50)],
    message_nl: 'Tijd voor een dag samen eropuit. Ga je mee?',
    message_en: 'Time for a day out together. Are you in?',
  },
  {
    key: 'feest_borrel', sort_order: 40, featured: true, emoji: '🥂', bg_color: '#FBE7D3',
    label_nl: 'Feest & borrel', label_en: 'Party & drinks',
    tags: ['feest', 'borrel', 'party', 'drinks', 'proosten', 'cheers', 'vrijdagmiddagborrel'],
    lines_nl: [line('JE BENT UITGENODIGD', 'sans', 13, HEAD), line('Feest &', 'serif', 46), line('borrel', 'script', 42)],
    lines_en: [line("YOU'RE INVITED", 'sans', 13, HEAD), line('Party &', 'serif', 46), line('drinks', 'script', 42)],
    message_nl: 'Proosten, kletsen en het glas heffen. Vier je het met ons mee?',
    message_en: 'Cheers, chats and raised glasses. Will you celebrate with us?',
  },
  {
    key: 'jubileum', sort_order: 50, featured: true, emoji: '🎊', bg_color: '#F4EBD0',
    label_nl: 'Jubileum', label_en: 'Anniversary',
    tags: ['jubileum', 'anniversary', 'jaar', 'years', 'getrouwd', 'werkjubileum'],
    lines_nl: [line('WE VIEREN HET', 'sans', 13, HEAD), line('Ons', 'script', 40), line('jubileum', 'serif', 50)],
    lines_en: [line("WE'RE CELEBRATING", 'sans', 13, HEAD), line('Our', 'script', 40), line('anniversary', 'serif', 44)],
    message_nl: 'Een mijlpaal om samen bij stil te staan. We vieren het graag met jou.',
    message_en: "A milestone worth marking together. We'd love to celebrate it with you.",
  },
  {
    key: 'liefde', sort_order: 60, featured: true, emoji: '❤️', bg_color: '#F8D9DD',
    label_nl: 'Liefde', label_en: 'Love',
    tags: ['liefde', 'love', 'date', 'valentijn', 'valentine', 'romantisch', 'romantic'],
    lines_nl: [line('VOOR JOU', 'sans', 13, HEAD), line('Een avond', 'italic', 38), line("met z'n tweeën", 'script', 38)],
    lines_en: [line('FOR YOU', 'sans', 13, HEAD), line('An evening', 'italic', 38), line('for the two of us', 'script', 34)],
    message_nl: 'Even alleen wij twee. Ik kijk er nu al naar uit.',
    message_en: "Just the two of us. I'm already looking forward to it.",
  },
  {
    key: 'mijlpaal', sort_order: 70, featured: true, emoji: '🏆', bg_color: '#E2E8F3',
    label_nl: 'Mijlpaal', label_en: 'Milestone',
    tags: ['mijlpaal', 'milestone', 'geslaagd', 'diploma', 'graduation', 'promotie', 'pensioen', 'retirement'],
    lines_nl: [line('HET IS ZOVER', 'sans', 13, HEAD), line('Een mijlpaal', 'serif', 42), line('om te vieren', 'script', 38)],
    lines_en: [line("IT'S TIME", 'sans', 13, HEAD), line('A milestone', 'serif', 42), line('to celebrate', 'script', 38)],
    message_nl: 'Er is iets bijzonders bereikt en dat vieren we graag samen.',
    message_en: "Something special has been achieved, and we'd love to celebrate it together.",
  },
  {
    key: 'feestdagen', sort_order: 80, featured: true, emoji: '🎄', bg_color: '#E4EEE6',
    label_nl: 'Feestdagen', label_en: 'Holidays',
    tags: ['feestdagen', 'holidays', 'kerst', 'christmas', 'oud en nieuw', 'new year', 'pasen', 'easter'],
    lines_nl: [line('FIJNE FEESTDAGEN', 'sans', 13, HEAD), line('Samen de', 'italic', 36), line('feestdagen vieren', 'italic', 36)],
    lines_en: [line('HAPPY HOLIDAYS', 'sans', 13, HEAD), line('Celebrate the', 'italic', 36), line('holidays together', 'italic', 36)],
    message_nl: 'De mooiste dagen van het jaar vier je samen. Kom je ook?',
    message_en: 'The best days of the year are for celebrating together. Will you join us?',
  },
  {
    key: 'zomaar_samen', sort_order: 90, featured: true, emoji: '☕', bg_color: '#F1E4D8',
    label_nl: 'Zomaar samen', label_en: 'Just because',
    tags: ['zomaar', 'samen', 'just because', 'koffie', 'coffee', 'afspreken', 'meet up', 'bijpraten'],
    lines_nl: [line('ZOMAAR', 'sans', 13, HEAD), line('Even', 'script', 40), line('samen zijn', 'serif', 46)],
    lines_en: [line('JUST BECAUSE', 'sans', 13, HEAD), line("Let's spend", 'script', 38), line('time together', 'serif', 40)],
    message_nl: 'Geen speciale reden, gewoon tijd voor elkaar. Zin om af te spreken?',
    message_en: 'No special reason, just time for each other. Fancy meeting up?',
  },
  // Found through search ("Meer momenten zoeken").
  {
    key: 'high_tea', sort_order: 110, featured: false, emoji: '🫖', bg_color: '#F6DCD3',
    label_nl: 'High tea', label_en: 'High tea',
    tags: ['high tea', 'thee', 'tea', 'vriendinnen', 'friends', 'taartjes'],
    lines_nl: [line('Uitnodiging', 'script', 40), line('High Tea', 'serif', 52), line('met vriendinnen', 'sans', 22)],
    lines_en: [line('Invitation', 'script', 40), line('High Tea', 'serif', 52), line('with friends', 'sans', 22)],
    message_nl: 'Zin in een gezellige high tea samen? Ik zou het superleuk vinden als je erbij bent!',
    message_en: "Fancy a lovely high tea together? I'd love for you to be there!",
  },
  {
    key: 'bruiloft', sort_order: 120, featured: false, emoji: '💍', bg_color: '#F5EFE6',
    label_nl: 'Bruiloft', label_en: 'Wedding',
    tags: ['bruiloft', 'trouwen', 'wedding', 'huwelijk', 'marriage'],
    lines_nl: [line('WIJ GAAN TROUWEN', 'sans', 13, HEAD), line('Vier je', 'script', 40), line('het met ons?', 'italic', 38)],
    lines_en: [line("WE'RE GETTING MARRIED", 'sans', 13, HEAD), line('Will you', 'script', 40), line('celebrate with us?', 'italic', 34)],
    message_nl: 'We zeggen ja tegen elkaar en willen deze dag graag met jou delen.',
    message_en: "We're saying yes to each other and would love to share this day with you.",
  },
  {
    key: 'nieuw_leven', sort_order: 130, featured: false, emoji: '🍼', bg_color: '#E6EEF5',
    label_nl: 'Nieuw leven', label_en: 'New baby',
    tags: ['baby', 'babyshower', 'kraamfeest', 'geboorte', 'birth', 'new baby', 'nieuw leven'],
    lines_nl: [line('KOM JE KIJKEN?', 'sans', 13, HEAD), line('Welkom', 'script', 42), line('kleine schat', 'italic', 38)],
    lines_en: [line('COME AND MEET', 'sans', 13, HEAD), line('Welcome', 'script', 42), line('little one', 'italic', 38)],
    message_nl: 'Ons gezin is gegroeid! Kom je kennismaken en een beschuitje met muisjes eten?',
    message_en: 'Our family has grown! Come and say hello over something sweet.',
  },
  {
    key: 'housewarming', sort_order: 140, featured: false, emoji: '🏡', bg_color: '#EFE8DA',
    label_nl: 'Housewarming', label_en: 'Housewarming',
    tags: ['housewarming', 'verhuizen', 'nieuw huis', 'new home', 'moving'],
    lines_nl: [line('NIEUW ADRES', 'sans', 13, HEAD), line('Kom je', 'script', 40), line('binnen?', 'serif', 50)],
    lines_en: [line('NEW ADDRESS', 'sans', 13, HEAD), line('Come on', 'script', 40), line('in!', 'serif', 52)],
    message_nl: 'We zijn verhuisd en laten je graag ons nieuwe plekje zien. Kom je proosten?',
    message_en: "We've moved and would love to show you our new place. Come and raise a glass!",
  },
  {
    key: 'afscheid', sort_order: 150, featured: false, emoji: '👋', bg_color: '#E9E4F0',
    label_nl: 'Afscheid', label_en: 'Farewell',
    tags: ['afscheid', 'farewell', 'goodbye', 'vertrek', 'leaving', 'pensioen'],
    lines_nl: [line('TOT ZIENS', 'sans', 13, HEAD), line('Een mooi', 'italic', 38), line('afscheid', 'serif', 48)],
    lines_en: [line('SEE YOU SOON', 'sans', 13, HEAD), line('A proper', 'italic', 38), line('farewell', 'serif', 48)],
    message_nl: 'Voordat ik vertrek wil ik graag nog één keer samen proosten. Ben je erbij?',
    message_en: "Before I go, I'd love to raise a glass together one more time. Will you be there?",
  },
  {
    key: 'eigen', sort_order: 190, featured: false, emoji: '✉️', bg_color: '#F7F1E8',
    label_nl: 'Eigen uitnodiging', label_en: 'Your own invitation',
    tags: ['eigen', 'leeg', 'blanco', 'own', 'blank', 'anders', 'other', 'overig'],
    lines_nl: [line('Uitnodiging', 'script', 44)],
    lines_en: [line('Invitation', 'script', 44)],
    message_nl: 'Ik zou het heel leuk vinden als je erbij bent!',
    message_en: "I'd love for you to be there!",
  },
];

export const INVITE_FORMAT_KEYS = INVITE_FORMATS.map((f) => f.key);
