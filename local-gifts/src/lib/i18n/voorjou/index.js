// Haarlem pilot "Voor jou" (brief V7.2 + 03_Question_Library.csv, client answers 10 Dec 2026). Question titles / options and the
// cold-start lines are the client's exact copy (marked "CSV" / "brief"); the remaining lines (marked "own") follow the LocalGifts tone.
const voorjou = {
  en: {
    'vj.tab': 'For you', // brief
    'vj.title': 'For you', // brief
    'vj.greeting': 'Good to see you.', // brief
    'vj.profile_aria': 'My profile', // own
    'vj.section.ahead': 'Something to look forward to', // own (mock-up "Om naar uit te kijken")
    'vj.gifts.title': 'Something nice is waiting for you', // own (mock-up)
    'vj.gifts.one': 'You still have a Gift to enjoy.', // own (mock-up)
    'vj.gifts.many': 'You still have {n} Gifts to enjoy.', // own
    'vj.gifts.cta_one': 'View your Gift', // own (mock-up)
    'vj.gifts.cta_many': 'View your Gifts', // own
    'vj.cal.title': 'Something to celebrate soon', // own (mock-up)
    'vj.cal.cta': 'Get inspired', // own (mock-up)
    'vj.cal.resume': 'Continue', // own
    'vj.cal.today': 'Today', // own
    'vj.cal.in_days': 'in {n} days', // own
    'vj.cal.tomorrow': 'tomorrow', // own
    'vj.inv.share_title': 'Your invitation is waiting for replies', // own
    'vj.inv.share_text': '{title}: nobody has replied yet. Share your invitation.', // own
    'vj.inv.soon_title': 'Coming up: {title}', // own
    'vj.inv.soon_text': '{yes} coming · {maybe} maybe · {no} not coming', // own
    'vj.inv.cta': 'View invitation', // own
    'vj.q.Q01.title': 'What are you in the mood for?', // CSV
    'vj.q.Q01.together': 'Enjoy something together', // CSV
    'vj.q.Q01.experience': 'Try an experience', // CSV
    'vj.q.Q01.me_time': 'Time for myself', // CSV
    'vj.q.Q01.surprise': 'Surprise someone', // CSV
    'vj.q.Q02.title': 'Who are you looking for something special for?', // CSV
    'vj.q.Q02.myself': 'For myself', // CSV
    'vj.q.Q02.someone_else': 'For someone else', // CSV
    'vj.q.Q02.together': 'To enjoy together', // CSV
    'vj.q.Q03.title': 'Would you do it again?', // CSV
    'vj.q.Q03.text': 'You recently redeemed a Gift at {name}.', // own (mock-up)
    'vj.q.Q03.text_plain': 'You recently redeemed a Gift.', // own
    'vj.q.Q03.return': 'I would love to come back', // CSV
    'vj.q.Q03.give': 'Lovely to give as a Gift', // CSV
    'vj.q.Q03.maybe': 'Maybe', // CSV
    'vj.q.Q03.prefer_new': 'I would rather discover something new', // CSV
    'vj.q.Q03.hint': 'You can pick more than one.', // own
    'vj.q.Q03.confirm': 'Confirm', // own (mock-up "Bevestig")
    'vj.q.Q03.thanks': 'Thank you for your answer.', // own
    'vj.q.error': 'Something went wrong. Please try again.', // own
    'vj.skip': 'Skip', // mock-up
    'vj.close': 'Close', // own
    'vj.recipient.title': 'Who are you looking for something for?', // brief "Voor wie zoek je iets?"
    'vj.recipient.myself': 'For myself', // own
    'vj.recipient.someone_else': 'For someone else', // own
    'vj.recipient.unknown': 'Not sure yet', // own (neutral answer)
    'vj.budget.title': 'What is your budget?', // own
    'vj.budget.all': 'All budgets', // brief
    'vj.help.title': 'Discover something special nearby', // brief
    'vj.help.text': 'Tell us what you are in the mood for and we will show matching Gifts right away.', // own
    'vj.help.open': 'Help me choose', // own
    'vj.suggest.title': 'Maybe something for you', // own (mock-up)
    'vj.suggest.local_title': 'Local inspiration', // own
    'vj.suggest.empty': 'There are no Gifts available in this area yet.', // own
    'vj.suggest.broaden': 'Choose a wider area', // own
    'vj.suggest.later': 'Discover later', // own
    'vj.signin.text': 'Sign in to see your Gifts, moments and invitations here.', // own
    'vj.signin.cta': 'Sign in', // own
  },
  nl: {
    'vj.tab': 'Voor jou',
    'vj.title': 'Voor jou',
    'vj.greeting': 'Fijn dat je er bent.',
    'vj.profile_aria': 'Mijn profiel',
    'vj.section.ahead': 'Om naar uit te kijken',
    'vj.gifts.title': 'Er wacht iets leuks op je',
    'vj.gifts.one': 'Je hebt nog een Gift om van te genieten.',
    'vj.gifts.many': 'Je hebt nog {n} Gifts om van te genieten.',
    'vj.gifts.cta_one': 'Bekijk je Gift',
    'vj.gifts.cta_many': 'Bekijk je Gifts',
    'vj.cal.title': 'Binnenkort iets te vieren',
    'vj.cal.cta': 'Doe inspiratie op',
    'vj.cal.resume': 'Doorgaan',
    'vj.cal.today': 'Vandaag',
    'vj.cal.in_days': 'over {n} dagen',
    'vj.cal.tomorrow': 'morgen',
    'vj.inv.share_title': 'Je uitnodiging wacht op reacties',
    'vj.inv.share_text': '{title}: nog niemand heeft gereageerd. Deel je uitnodiging.',
    'vj.inv.soon_title': 'Binnenkort: {title}',
    'vj.inv.soon_text': '{yes} komen · {maybe} misschien · {no} niet',
    'vj.inv.cta': 'Bekijk uitnodiging',
    'vj.q.Q01.title': 'Waar heb je zin in?',
    'vj.q.Q01.together': 'Samen genieten',
    'vj.q.Q01.experience': 'Iets beleven',
    'vj.q.Q01.me_time': 'Tijd voor mezelf',
    'vj.q.Q01.surprise': 'Iemand verrassen',
    'vj.q.Q02.title': 'Voor wie zoek je iets leuks?',
    'vj.q.Q02.myself': 'Voor mezelf',
    'vj.q.Q02.someone_else': 'Voor iemand anders',
    'vj.q.Q02.together': 'Om samen te genieten',
    'vj.q.Q03.title': 'Voor herhaling vatbaar?',
    'vj.q.Q03.text': 'Je hebt onlangs een Gift bij {name} ingewisseld.',
    'vj.q.Q03.text_plain': 'Je hebt onlangs een Gift ingewisseld.',
    'vj.q.Q03.return': 'Hier kom ik graag terug',
    'vj.q.Q03.give': 'Leuk om cadeau te geven',
    'vj.q.Q03.maybe': 'Misschien',
    'vj.q.Q03.prefer_new': 'Liever iets nieuws ontdekken',
    'vj.q.Q03.hint': 'Je kunt meer dan één antwoord kiezen.',
    'vj.q.Q03.confirm': 'Bevestig',
    'vj.q.Q03.thanks': 'Bedankt voor je antwoord.',
    'vj.q.error': 'Er ging iets mis. Probeer het opnieuw.',
    'vj.skip': 'Overslaan',
    'vj.close': 'Sluiten',
    'vj.recipient.title': 'Voor wie zoek je iets?',
    'vj.recipient.myself': 'Voor mezelf',
    'vj.recipient.someone_else': 'Voor iemand anders',
    'vj.recipient.unknown': 'Weet ik nog niet',
    'vj.budget.title': 'Wat is je budget?',
    'vj.budget.all': 'Alle budgetten',
    'vj.help.title': 'Ontdek iets leuks dichtbij',
    'vj.help.text': 'Vertel waar je zin in hebt, dan zie je meteen passende Gifts.',
    'vj.help.open': 'Help mij kiezen',
    'vj.suggest.title': 'Misschien iets voor jou',
    'vj.suggest.local_title': 'Lokale inspiratie',
    'vj.suggest.empty': 'Er zijn in deze omgeving nog geen Gifts beschikbaar.',
    'vj.suggest.broaden': 'Kies een grotere omgeving',
    'vj.suggest.later': 'Later ontdekken',
    'vj.signin.text': 'Log in om je Gifts, momenten en uitnodigingen hier te zien.',
    'vj.signin.cta': 'Inloggen',
  },
};

export default voorjou;
