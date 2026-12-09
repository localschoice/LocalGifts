// Mollie Connect (8 Dec 2026): the Mollie status in the Confirm Go Live checklist and the partner detail modal.
const STATE = {
  "Not connected": "Niet gekoppeld",
  "Mollie needs more details": "Mollie heeft meer gegevens nodig",
  "Mollie is reviewing the account": "Mollie controleert het account",
  "iDEAL / Apple Pay not switched on": "iDEAL / Apple Pay staan niet aan",
  "Connection error, reconnect needed": "Koppelfout, opnieuw koppelen nodig",
  "Ready to receive payments": "Klaar om betalingen te ontvangen",
};

export const mollie = {
  ...STATE,
  "Mollie": "Mollie",
  "Mollie account": "Mollie-account",
  "Mollie account ready": "Mollie-account klaar",
  "Methods on": "Betaalmethoden aan",
  "Last error": "Laatste fout",
  "Last checked": "Laatst gecontroleerd",
  "Switch-over": "Overstapdatum",
  "(active)": "(actief)",
  "Mode": "Modus",
  "Test mode": "Testmodus",
  "Unknown": "Onbekend",
  "Mollie status unavailable.": "Mollie-status niet beschikbaar.",
  "Mollie Connect is not configured on the server.": "Mollie Connect is niet ingesteld op de server.",
  "Could not load the Mollie status.": "De Mollie-status kon niet worden geladen.",
  "Refreshing from Mollie did not work.": "Vernieuwen bij Mollie is niet gelukt.",
  "This business has not connected a Mollie account that can receive payments yet.": "Deze zaak heeft nog geen Mollie-account gekoppeld dat betalingen kan ontvangen.",
};

export const molliePatterns = [
  [new RegExp(`^(${Object.keys(STATE).map((k) => k.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")).join("|")}) · required from the switch-over date$`), (s) => `${STATE[s]} · verplicht vanaf de overstapdatum`],
];
