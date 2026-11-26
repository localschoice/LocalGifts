// business.promote — Promote & Sales Pack (main Promote page, Print card
// (A5), Socials, and the shared PromoteTemplate / lib/promoteRender.js the
// printable/shareable card rendering reuses). The PromoteTemplate strings
// are shown on materials meant for the business's OWN customers, but are
// translated per the account's own locale (same rule as everything else
// this dashboard generates) — see PromoteTemplate.jsx's own usage.
// Written by hand to match this project's existing real Dutch copy tone
// (see src/lib/i18n/nl.js) — not machine-translated.
const en = {
  'promote.page.title': 'Promote',
  'promote.page.subtitle': 'Get more customers with your LocalGifts page.',
  'promote.page.link.section_title': 'Your LocalGifts page',
  'promote.page.link.open': 'Open page',
  'promote.page.link.copy': 'Copy link',
  'promote.page.link.copied': 'Copied',
  'promote.page.link.share': 'Share',
  'promote.page.qr.section_title': 'Your QR code',
  'promote.page.qr.alt': 'Your LocalGifts QR code',
  'promote.page.qr.download': 'Download QR',
  'promote.page.materials.section_title': 'Marketing materials',
  'promote.page.materials.print_card': 'Print card (A5)',
  'promote.page.materials.socials': 'Socials',

  'promote.print_card.title': 'Print card (A5)',
  'promote.print_card.subtitle': 'Download and print this card for your counter or table.',
  'promote.print_card.preparing': 'Preparing…',
  'promote.print_card.download': 'Download A5 (PDF)',

  'promote.socials.title': 'Socials',
  'promote.socials.subtitle': 'Download and share these ready-made visuals.',
  'promote.socials.tab.post': 'Post (1:1)',
  'promote.socials.tab.story': 'Story (9:16)',
  'promote.socials.download': 'Download',
  'promote.socials.share': 'Share',
  'promote.socials.share_text': 'Give as a gift — scan and discover our Gifts',

  'promote.template.headline_lead': 'Give ',
  'promote.template.headline_trail': 'as a gift',
  'promote.template.tagline': 'Scan and discover our Gifts',
  'promote.template.error': 'This preview could not be loaded. Please try again.',
  'promote.export.error': 'The file could not be created. Check your connection and try again.',
};

const nl = {
  'promote.page.title': 'Promoten',
  'promote.page.subtitle': 'Krijg meer klanten met je LocalGifts-pagina.',
  'promote.page.link.section_title': 'Jouw LocalGifts-pagina',
  'promote.page.link.open': 'Pagina openen',
  'promote.page.link.copy': 'Link kopiëren',
  'promote.page.link.copied': 'Gekopieerd',
  'promote.page.link.share': 'Delen',
  'promote.page.qr.section_title': 'Jouw QR-code',
  'promote.page.qr.alt': 'Jouw LocalGifts QR-code',
  'promote.page.qr.download': 'QR downloaden',
  'promote.page.materials.section_title': 'Marketingmateriaal',
  'promote.page.materials.print_card': 'Printkaart (A5)',
  'promote.page.materials.socials': 'Social media',

  'promote.print_card.title': 'Printkaart (A5)',
  'promote.print_card.subtitle': 'Download en print deze kaart voor je balie of tafel.',
  'promote.print_card.preparing': 'Bezig met voorbereiden…',
  'promote.print_card.download': 'A5 downloaden (PDF)',

  'promote.socials.title': 'Social media',
  'promote.socials.subtitle': 'Download en deel deze kant-en-klare visuals.',
  'promote.socials.tab.post': 'Post (1:1)',
  'promote.socials.tab.story': 'Story (9:16)',
  'promote.socials.download': 'Downloaden',
  'promote.socials.share': 'Delen',
  'promote.socials.share_text': 'Geef als cadeau — scan en ontdek onze Cadeaus',

  'promote.template.headline_lead': 'Geef ',
  'promote.template.headline_trail': 'cadeau',
  'promote.template.tagline': 'Scan en ontdek onze Cadeaus',
  'promote.template.error': 'Deze voorbeeldweergave kon niet worden geladen. Probeer het opnieuw.',
  'promote.export.error': 'Het bestand kon niet worden gemaakt. Controleer je verbinding en probeer het opnieuw.',
};

export default { en, nl };
