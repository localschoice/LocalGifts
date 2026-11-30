// Nationwide regions (client letter 30 Nov 2026): Areas & Cities page (shared with Locals Choice) and the LocalGifts portal entry.
export const regions = {
  "Regions & places": "Regio's en plaatsen",
  "Regions are used by LocalGifts and Locals Choice. Switch a region on to make it and all its places selectable for customers; an inactive region stays visible but cannot be chosen.":
    "Regio's worden gebruikt door LocalGifts en Locals Choice. Zet een regio aan om de regio en al haar plaatsen kiesbaar te maken voor klanten; een inactieve regio blijft zichtbaar maar is niet te kiezen.",
  "Region name (NL)": "Regionaam (NL)",
  "Region name (EN)": "Regionaam (EN)",
  "Municipality": "Gemeente",
  "Region": "Regio",
  "Switch region on": "Regio aanzetten",
  "Switch region off": "Regio uitzetten",
  "Search a place or municipality…": "Zoek een plaats of gemeente…",
  "Areas": "Regio's",
  "Cities": "Plaatsen",
  "Add area": "Regio toevoegen",
  "Add city": "Plaats toevoegen",
  "Edit area": "Regio bewerken",
  "Edit city": "Plaats bewerken",
  "Delete area": "Regio verwijderen",
  "Delete city": "Plaats verwijderen",
  "Create area": "Regio aanmaken",
  "Create city": "Plaats aanmaken",
  "Area name": "Regionaam",
  "City name": "Plaatsnaam",
  "Select an area…": "Kies een regio…",
  "No areas yet.": "Nog geen regio's.",
  "No cities yet.": "Nog geen plaatsen.",
  "Manage areas and the cities linked to them.": "Beheer regio's en de plaatsen die erbij horen.",
};

export const regionsPatterns = [
  [/^(\d+) places$/, (n) => `${n} ${n === "1" ? "plaats" : "plaatsen"}`],
  [/^Showing (\d+) of (\d+) places\. Search to narrow the list\.$/, "$1 van $2 plaatsen getoond. Zoek om de lijst te verkleinen."],
];
