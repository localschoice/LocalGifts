// 30 Nov 2026 Admin screens: Google listing links (client answer 4) and the Gift Calendar annual dates warning (LG.pdf point 4).
// Keys are the exact English text on screen (see translator.js); patterns cover text with numbers inside.
export const nov30Links = {
  // Google listings
  "Google listings": "Google-vermeldingen",
  "Store Page links to Google listings: automatic only when the name and the address clearly match. Check the uncertain ones; a rejected listing is never linked automatically again.":
    "Koppelingen van de Winkelpagina met Google-vermeldingen: alleen automatisch als naam en adres duidelijk overeenkomen. Controleer de onzekere; een afgewezen vermelding wordt nooit meer automatisch gekoppeld.",
  "Store Page: Google listing": "Winkelpagina: Google-vermelding",
  "The linked Google listing gives the Store Page its Google stars, reviews and opening hours. A listing is linked automatically only when the name and the address clearly match; an uncertain match waits for your decision. A rejected listing is never linked automatically again.":
    "De gekoppelde Google-vermelding levert de Google-sterren, reviews en openingstijden op de Winkelpagina. Een vermelding wordt alleen automatisch gekoppeld als naam en adres duidelijk overeenkomen; een onzekere match wacht op jouw beslissing. Een afgewezen vermelding wordt nooit meer automatisch gekoppeld.",
  "Approve and reject are available once database migration 253 is applied. Until then only a listing you pick here is linked.":
    "Goedkeuren en afwijzen zijn beschikbaar zodra databasemigratie 253 is uitgevoerd. Tot die tijd wordt alleen een vermelding gekoppeld die je hier kiest.",
  "Available once database migration 253 is applied.": "Beschikbaar zodra databasemigratie 253 is uitgevoerd.",
  "Google listing links are available once database migration 253 is applied.": "Koppelingen met Google-vermeldingen zijn beschikbaar zodra databasemigratie 253 is uitgevoerd.",
  "Not linked: the Store Page shows LocalGifts reviews and opening hours only.": "Niet gekoppeld: de Winkelpagina toont alleen LocalGifts-reviews en -openingstijden.",
  "Uncertain match: not shown until you decide": "Onzekere match: niet zichtbaar tot je beslist",
  "A listing picked by the business is saved; it is checked the next time the Store Page is opened.": "Er is een vermelding opgeslagen die de zaak koos; die wordt gecontroleerd zodra de Winkelpagina weer wordt geopend.",
  "Automatic linking is switched off on the server (GOOGLE_PLACES_AUTO_LINK).": "Automatisch koppelen staat uit op de server (GOOGLE_PLACES_AUTO_LINK).",
  "Pick the listing yourself": "Kies de vermelding zelf",
  "Or paste a Google Place ID (ChIJ…)": "Of plak een Google Place ID (ChIJ…)",
  "Google Place ID": "Google Place ID",
  "Link this listing": "Deze vermelding koppelen",
  "Hide rejected and unlinked listings": "Afgewezen en ontkoppelde vermeldingen verbergen",
  "Linked automatically": "Automatisch gekoppeld",
  "Automatic": "Automatisch",
  "Approved": "Goedgekeurd",
  "To check": "Te controleren",
  "Unlinked": "Ontkoppeld",
  "Rejected": "Afgewezen",
  "Approve": "Goedkeuren",
  "Reject": "Afwijzen",
  "Unlink": "Ontkoppelen",
  "Link again": "Opnieuw koppelen",
  "Name and address match": "Naam en adres komen overeen",
  "Name matches, within 100 m": "Naam komt overeen, binnen 100 m",
  "Only the name matches": "Alleen de naam komt overeen",
  "Name matches, but the address differs": "Naam komt overeen, maar het adres wijkt af",
  "Only the address matches (another business at this address?)": "Alleen het adres komt overeen (een andere zaak op dit adres?)",
  "Name matches, but more than 500 m away": "Naam komt overeen, maar meer dan 500 m verderop",
  "Name and address do not match": "Naam en adres komen niet overeen",
  "Found automatically": "Automatisch gevonden",
  "Picked by the business": "Gekozen door de zaak",
  "Picked by Admin": "Gekozen door Admin",
  "Replaced by another listing.": "Vervangen door een andere vermelding.",
  "Nothing here.": "Niets hier.",
  "Could not load the Google listings.": "De Google-vermeldingen konden niet worden geladen.",
  "Status": "Status",
  // Gift Calendar annual dates
  "Add the dates": "Datums toevoegen",
  "Specific dates: none yet": "Specifieke datums: nog geen",
};

export const nov30LinksPatterns = [
  [/^(\d+) m away$/, "$1 m afstand"],
  [/^Rejected and unlinked listings \((\d+)\)$/, "Afgewezen en ontkoppelde vermeldingen ($1)"],
  [/^\((\d+) Google reviews\)$/, "($1 Google-reviews)"],
  [/^Gift Calendar: (\d+) occasions? without a date$/, (n) => `Giftkalender: ${n} ${n === "1" ? "gelegenheid" : "gelegenheden"} zonder datum`],
  [/^These occasions get their date per year\. Without one they do not appear in customers' calendars \(checked: ([\d +]+)\)\.$/,
    "Deze gelegenheden krijgen per jaar een datum. Zonder datum verschijnen ze niet in de kalender van klanten (gecontroleerd: $1)."],
  [/^Date missing for ([\d, ]+)$/, "Datum ontbreekt voor $1"],
  [/^Specific dates: ([\d, ]+)$/, "Specifieke datums: $1"],
];
