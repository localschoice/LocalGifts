/**
 * Gift Wrapped 2.0 - the look and the words of the nine vibes, and the small UI strings of the story player.
 *
 * The story is rendered in the language it was bought in (`story.locale`), not the viewer's app language, so these strings live
 * here instead of the app dictionaries. EVERYTHING in this file is PLACEHOLDER creative until the client signs off the nine vibes
 * (owner item R10): the structure, rules and slide order are fixed by the spec, the wording and colours are not.
 */

// Visual theme per vibe: a gradient (inline style, so it is independent of Tailwind's purge) + a lucide icon name.
export const VIBE_THEME = {
  romantic: { from: '#9f1239', to: '#f43f5e', icon: 'heart' },
  heartfelt: { from: '#b45309', to: '#f59e0b', icon: 'heart-handshake' },
  celebratory: { from: '#a21caf', to: '#f97316', icon: 'party-popper' },
  funny: { from: '#ca8a04', to: '#fb923c', icon: 'smile' },
  mysterious: { from: '#312e81', to: '#7e22ce', icon: 'sparkles' },
  adventurous: { from: '#047857', to: '#0ea5e9', icon: 'compass' },
  elegant: { from: '#1c1917', to: '#78716c', icon: 'gem' },
  uplifting: { from: '#0369a1', to: '#fbbf24', icon: 'sun' },
  comforting: { from: '#1e40af', to: '#7dd3fc', icon: 'cloud-sun' },
  // Wrapped 3.0 vibes (dry, cheeky, sweet, stylish, encouraging; the other four above are shared)
  dry: { from: '#0f3d4a', to: '#2f8f9d', icon: 'coffee' },
  cheeky: { from: '#be123c', to: '#f97316', icon: 'zap' },
  sweet: { from: '#be185d', to: '#f472b6', icon: 'flower' },
  stylish: { from: '#18181b', to: '#6d28d9', icon: 'gem' },
  encouraging: { from: '#0f766e', to: '#d97706', icon: 'rocket' },
};

// Per-vibe lines. {hook}: first slide, {buildup}: slide that discloses nothing about the Gift, {finale}: closing line, {emotionEmpty}: shown
// on the message slide when the buyer wrote no message and added no video.
export const VIBE_COPY = {
  romantic: {
    en: { hook: 'Something made with love', buildup: 'Close your eyes for a second. Something lovely is waiting.', finale: 'With all the love it was chosen with.', emotionEmpty: 'Chosen with love, just for you.' },
    nl: { hook: 'Met liefde uitgekozen', buildup: 'Sluit heel even je ogen. Er wacht iets moois.', finale: 'Met alle liefde waarmee het is uitgekozen.', emotionEmpty: 'Met liefde uitgekozen, speciaal voor jou.' },
  },
  heartfelt: {
    en: { hook: 'A little something, from the heart', buildup: 'Someone thought of you. Something good is on its way.', finale: 'Enjoy every moment of it.', emotionEmpty: 'Chosen with care, just for you.' },
    nl: { hook: 'Een klein cadeautje, vanuit het hart', buildup: 'Iemand dacht aan jou. Er komt iets moois aan.', finale: 'Geniet van elk moment.', emotionEmpty: 'Met zorg uitgekozen, speciaal voor jou.' },
  },
  celebratory: {
    en: { hook: 'Time to celebrate!', buildup: 'The party is about to start. Ready for what is next?', finale: 'Here is to a great day!', emotionEmpty: 'A reason to celebrate, just for you.' },
    nl: { hook: 'Tijd voor een feestje!', buildup: 'Het feest gaat zo beginnen. Klaar voor wat nu komt?', finale: 'Op een fantastische dag!', emotionEmpty: 'Een reden om te vieren, speciaal voor jou.' },
  },
  funny: {
    en: { hook: 'Psst, you have mail. The good kind.', buildup: 'No peeking. This is the part where the drumroll goes.', finale: 'Told you it was good.', emotionEmpty: 'No big speech. Just something nice.' },
    nl: { hook: 'Psst, er is post voor je. Het leuke soort.', buildup: 'Niet gluren. Dit is het stukje met de tromroffel.', finale: 'Zie je wel, het is leuk.', emotionEmpty: 'Geen grote speech. Gewoon iets leuks.' },
  },
  mysterious: {
    en: { hook: 'Something is waiting for you', buildup: 'It is hidden for now. Take one more step.', finale: 'Now you know. Enjoy the surprise.', emotionEmpty: 'A little secret, just for you.' },
    nl: { hook: 'Er wacht iets op jou', buildup: 'Het is nog verborgen. Zet nog één stap.', finale: 'Nu weet je het. Geniet van de verrassing.', emotionEmpty: 'Een klein geheimpje, speciaal voor jou.' },
  },
  adventurous: {
    en: { hook: 'An adventure is calling', buildup: 'Pack your curiosity. The next step is a good one.', finale: 'Off you go. Make it a good one.', emotionEmpty: 'A little adventure, just for you.' },
    nl: { hook: 'Een avontuur roept', buildup: 'Neem je nieuwsgierigheid mee. De volgende stap is een goede.', finale: 'Daar ga je. Maak er wat moois van.', emotionEmpty: 'Een klein avontuur, speciaal voor jou.' },
  },
  elegant: {
    en: { hook: 'A gift, thoughtfully chosen', buildup: 'Something refined is waiting for you.', finale: 'With compliments.', emotionEmpty: 'Thoughtfully chosen, just for you.' },
    nl: { hook: 'Een zorgvuldig gekozen cadeau', buildup: 'Er wacht iets moois en verfijnds op je.', finale: 'Met complimenten.', emotionEmpty: 'Zorgvuldig gekozen, speciaal voor jou.' },
  },
  uplifting: {
    en: { hook: 'Here is a little ray of sunshine', buildup: 'Something bright is on its way to you.', finale: 'Go on, let it brighten your day.', emotionEmpty: 'A bit of sunshine, just for you.' },
    nl: { hook: 'Hier is een straaltje zon', buildup: 'Er komt iets moois aan.', finale: 'Laat het je dag maar mooier maken.', emotionEmpty: 'Een beetje zon, speciaal voor jou.' },
  },
  comforting: {
    en: { hook: 'You are in someone\'s thoughts', buildup: 'Take a breath. Something kind is on its way.', finale: 'Take your time, and be kind to yourself.', emotionEmpty: 'Something kind, just for you.' },
    nl: { hook: 'Er wordt aan je gedacht', buildup: 'Haal even adem. Er komt iets liefs aan.', finale: 'Neem de tijd en wees lief voor jezelf.', emotionEmpty: 'Iets liefs, speciaal voor jou.' },
  },
};

// UI strings of the player itself.
export const PLAYER_COPY = {
  en: {
    preview: 'Preview', close: 'Close preview', back: 'Back', next: 'Next', replay: 'Replay', skip: 'Skip', open: 'Open my gift', done: 'Done',
    stepOf: (i, n) => `Step ${i} of ${n}`, forYou: 'For you', for: (name) => `For ${name}`, from: (name) => `From ${name}`,
    playVideo: 'Play video', videoError: 'The video could not be played. You can continue without it.', messageLabel: 'A message for you',
    giftFor: (merchant) => `at ${merchant}`, credit: (amount) => `A ${amount} credit to spend`, creditNote: 'This is a Choice Gift: you choose what to spend it on at this business.',
    offerNote: 'This is a fixed arrangement, not spendable credit.', validDays: (n) => `Valid for ${n} days after you open it`, validUntil: (date) => `Valid until ${date}`,
    conditions: 'Good to know', includes: 'Includes',
    togetherTitle: (who) => `${who} is coming with you`, togetherTitleNoSender: 'You are invited to enjoy it together',
    togetherBody: 'This gift is made to be enjoyed together.', togetherNote: 'Nothing extra is added: no extra credit, no booking and no date are arranged by this.', togetherTerms: 'Terms for enjoying it together',
    landingTitle: (who) => (who ? `${who} has a gift for you` : 'There is a gift for you'), landingOpen: 'Open', landingHint: 'Tap to start. You decide when to move on.',
    replayStory: 'Replay the story', opening: 'Opening…',
    senderMessage: (who) => (who ? `A message from ${who}` : 'A personal message'), videoTitle: 'One more thing', videoLabel: (who) => (who ? `A video from ${who}` : 'A video message'),
  },
  nl: {
    preview: 'Voorbeeld', close: 'Voorbeeld sluiten', back: 'Terug', next: 'Volgende', replay: 'Opnieuw', skip: 'Overslaan', open: 'Open mijn cadeau', done: 'Klaar',
    stepOf: (i, n) => `Stap ${i} van ${n}`, forYou: 'Voor jou', for: (name) => `Voor ${name}`, from: (name) => `Van ${name}`,
    playVideo: 'Video afspelen', videoError: 'De video kon niet worden afgespeeld. Je kunt zonder verder.', messageLabel: 'Een bericht voor jou',
    giftFor: (merchant) => `bij ${merchant}`, credit: (amount) => `Een tegoed van ${amount} om te besteden`, creditNote: 'Dit is een Zelf kiezen-Gift: jij kiest waaraan je het bij deze zaak besteedt.',
    offerNote: 'Dit is een vast arrangement, geen tegoed om vrij te besteden.', validDays: (n) => `${n} dagen geldig nadat je het opent`, validUntil: (date) => `Geldig tot ${date}`,
    conditions: 'Goed om te weten', includes: 'Inbegrepen',
    togetherTitle: (who) => `${who} gaat met je mee`, togetherTitleNoSender: 'Je bent uitgenodigd om het samen te beleven',
    togetherBody: 'Dit cadeau is gemaakt om samen van te genieten.', togetherNote: 'Er wordt niets extra\'s toegevoegd: geen extra tegoed, geen reservering en geen datum.', togetherTerms: 'Voorwaarden om het samen te beleven',
    landingTitle: (who) => (who ? `${who} heeft een cadeau voor je` : 'Er is een cadeau voor je'), landingOpen: 'Openen', landingHint: 'Tik om te beginnen. Jij bepaalt wanneer je verdergaat.',
    replayStory: 'Het verhaal opnieuw bekijken', opening: 'Openen…',
    senderMessage: (who) => (who ? `Een boodschap van ${who}` : 'Een persoonlijke boodschap'), videoTitle: 'Nog één ding', videoLabel: (who) => (who ? `Een video van ${who}` : 'Een videoboodschap'),
  },
};

export const vibeCopy = (vibeKey, locale) => (VIBE_COPY[vibeKey] ?? VIBE_COPY.heartfelt)[locale === 'en' ? 'en' : 'nl'];
// Snapshots of the Wrapped 3.0 story engine carry their own text (story.*); the legacy vibe copy above is only for older snapshots.
export const WRAPPED_V3 = 'wrapped-3.0.0';
export const isV3Story = (story) => story?.template_version === WRAPPED_V3;
export const playerCopy = (locale) => PLAYER_COPY[locale === 'en' ? 'en' : 'nl'];
