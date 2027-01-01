// Review #24 - Dutch dictionary for the LG admin portal. Keys are the exact English text on screen (whitespace
// collapsed); see translator.js. Pattern rules below cover text that has numbers or names inside it.
import { part1 } from "./nl.part1";
import { part2 } from "./nl.part2";
import { part3 } from "./nl.part3";
import { extra } from "./nl.extra";
import { a4, a4Patterns } from "./nl.a4";
import { nov25 } from "./nl.nov25";
import { nov30 } from "./nl.nov30";
import { nov30Links, nov30LinksPatterns } from "./nl.nov30.links";
import { themes, themesPatterns } from "./nl.themes";
import { regions, regionsPatterns } from "./nl.regions";
import { mollie, molliePatterns } from "./nl.mollie";
import { dec22, dec22Patterns } from "./nl.dec22";
import { dec23 } from "./nl.dec23";
import { dec28 } from "./nl.dec28";
import { dec31 } from "./nl.dec31";
import { jan01 } from "./nl.jan01";

export const NL = { ...part1, ...part2, ...part3, ...extra, ...a4, ...nov25, ...nov30, ...themes, ...nov30Links, ...regions, ...mollie, ...dec22, ...dec23, ...dec28, ...dec31, ...jan01 };

const MONTHS = { Jan: "jan", Feb: "feb", Mar: "mrt", Apr: "apr", May: "mei", Jun: "jun", Jul: "jul", Aug: "aug", Sep: "sep", Sept: "sep", Oct: "okt", Nov: "nov", Dec: "dec" };
const mon = (m) => MONTHS[m] ?? m;
const WEEKDAYS = { Monday: "maandag", Tuesday: "dinsdag", Wednesday: "woensdag", Thursday: "donderdag", Friday: "vrijdag", Saturday: "zaterdag", Sunday: "zondag" };

const nlDate = (d, m, y, t) => `${d} ${mon(m)} ${y}${t ?? ""}`;

// [regex, replacement string or function]. Matched against a whole (trimmed) text node.
export const NL_PATTERNS = [
  ...a4Patterns,
  ...nov30LinksPatterns,
  ...themesPatterns,
  ...regionsPatterns,
  ...molliePatterns,
  ...dec22Patterns,
  // dates shown by the admin pages, e.g. "14 Oct 2026, 02:51" / "14 Oct 2026, 02:51:09" / "28 Sept 2026"
  [/^(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec) (\d{4})(, \d{1,2}:\d{2}(?::\d{2})?)?$/, nlDate],
  [/^(€ ?[\d.,]+) · (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec) (\d{4})(, \d{1,2}:\d{2})?$/, (a, d, m, y, t) => `${a} · ${nlDate(d, m, y, t)}`],
  [/^(€ ?[\d.,]+ )?on (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec) (\d{4})(, \d{1,2}:\d{2})?$/, (a, d, m, y, t) => `${a ?? ""}op ${nlDate(d, m, y, t)}`],
  [/^→ (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec) (\d{4})(, \d{1,2}:\d{2}(?::\d{2})?)$/, (d, m, y, t) => `→ ${nlDate(d, m, y, t)}`],
  [/^Taxonomy version: (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec) (\d{4})(, \d{1,2}:\d{2})\.$/, (d, m, y, t) => `Taxonomieversie: ${nlDate(d, m, y, t)}.`],
  [/^(\d{1,2})\/(\d{1,2}) every year$/, "$2/$1 elk jaar"],
  [/^Easter ([+-]\d+) day\(s\)$/, "Pasen $1 dag(en)"],
  [/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) #(\d) of month (\d+)$/, (w, n, m) => `${WEEKDAYS[w]} #${n} van maand ${m}`],
  // counts
  [/^(\d+) (requests?|applications?) total$/, (n, w) => `${n} ${w.startsWith("request") ? "verzoeken" : "aanvragen"} in totaal`],
  [/^(\d+) total$/, "$1 in totaal"],
  [/^(€[\d.,]+) revenue$/, "$1 omzet"],
  [/^− (€[\d.,]+) refunded$/, "− $1 terugbetaald"],
  [/^· (\d+) redeemed Gifts? payable$/, (n) => `· ${n} ${n === "1" ? "ingewisselde Gift" : "ingewisselde Gifts"} uitbetaalbaar`],
  [/^(\d+) (\w+) found$/, (n, w) => `${n} ${w} gevonden`],
  [/^Page (\d+) of (\d+)$/, "Pagina $1 van $2"],
  [/^(\d+) of (\d+)$/, "$1 van $2"],
  [/^(\d+) day\(s\)$/, "$1 dag(en)"],
  [/^(\d+) days$/, "$1 dagen"],
  [/^(\d+) hours?$/, "$1 uur"],
  [/^Step (\d+) of (\d+)$/, "Stap $1 van $2"],
  [/^Revision (\d+)$/, "Revisie $1"],
  [/^Rev\. (\d+)$/, "Rev. $1"],
  [/^View all \((\d+)\)$/, "Alles bekijken ($1)"],
];
