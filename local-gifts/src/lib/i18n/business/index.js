/**
 * Client doc "LG - Review" point 4 ("Main language must control the
 * complete account experience") — the business dashboard had NO i18n
 * mechanism at all before this (confirmed by investigation: zero
 * `t()`/dictionary/provider hits anywhere under `app/business/**` or
 * `components/business/**`, 100% hardcoded English JSX). This mirrors
 * `src/lib/i18n/index.js` (the customer app's own, proven design)
 * exactly in shape — same `t(key, fallback)` call-site signature, same
 * flat-dictionary-per-locale structure, same reasoning for rejecting a
 * routing-based i18n library (this app's flat route structure has no
 * locale URL segment to build one around).
 *
 * Split into one file per feature area (gifts.js, sales.js, shell.js, …)
 * instead of two giant en.js/nl.js files like the customer app — purely a
 * scale/maintainability choice for this much larger surface (~35 pages +
 * a dozen shared components vs. the customer app's ~9 screens), not a
 * different architecture. Each feature file exports `{ en, nl }`; this
 * index merges them into the same flat `dictionaries.en`/`dictionaries.nl`
 * shape the provider expects. Adding a new feature area means adding one
 * import + one spread here, nothing else about the provider changes.
 */
import shell from './shell';
import gifts from './gifts';
import sales from './sales';
import menu from './menu';
import promote from './promote';
import onboarding from './onboarding';
import settings from './settings';
import redeem from './redeem';
import misc from './misc';
import logo from './logo';
import maker from './maker';
import launchPartner from './launchPartner';
import selectedPartner from './selectedPartner';
import delivery from './delivery';
import dashboardV2 from './dashboardV2';
import bizcenter from './bizcenter';
import refundResend from './refundResend';
import giftVideo from './giftVideo';
import mollie from './mollie';
import usage from '../usage';
import consent from '../consent';
import w05 from '../w05';
import a3 from '../a3';
import a4 from '../a4';

export const SUPPORTED_LOCALES = ['en', 'nl'];
export const DEFAULT_LOCALE = 'nl'; // Review #24 - Dutch is the first-visit default (a signed-in business's saved language wins)

const modules = [shell, gifts, sales, menu, promote, onboarding, settings, redeem, misc, launchPartner, selectedPartner, w05, a3, a4, delivery, dashboardV2, logo, maker, bizcenter, refundResend, giftVideo, mollie, consent, usage];

export const dictionaries = {
  en: Object.assign({}, ...modules.map((m) => m.en)),
  nl: Object.assign({}, ...modules.map((m) => m.nl)),
};
