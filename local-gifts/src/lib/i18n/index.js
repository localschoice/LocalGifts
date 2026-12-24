/**
 * TASK 32R, Part B — the static i18n dictionary this app actually uses.
 *
 * Replaces the TASK 33 `LocalizationProvider`'s CMS-fetch design,
 * which blocked the entire customer app behind a network call and only
 * ever showed real Dutch text where a human had manually populated a CMS
 * row — see `src/providers/LocalizationProvider.jsx`'s own doc comment for
 * the full reasoning. This is a plain, bundled-at-build-time dictionary —
 * no network fetch required to render a single page, matching this
 * project's own established preference for simple, dependency-light state
 * (`discoverStore.js`'s Zustand+persist, `formatCustomer.js`'s plain
 * helpers) over adding a new runtime dependency for something that should
 * be static. `next-intl` was considered and rejected: it's built around
 * routing-based locale segments (`/en/...`, `/nl/...`) or a request-scoped
 * server config this app's existing flat route structure
 * (`customerRoutes.js`, no locale segment anywhere in the URL space) isn't
 * built around — adopting it would mean restructuring routes, not just
 * adding translations. A hand-rolled dictionary + the existing
 * `t(key, fallback)` call-site signature (already used at ~180 real call
 * sites across 9 screens) needed zero call-site changes, only a corrected
 * provider underneath.
 */
import en from './en';
import nl from './nl';
import w05 from './w05';
import a4 from './a4';
import occasions from './occasions';
import giftflow from './giftflow';
import purchase from './purchase';
import selfreveal from './selfreveal';
import storepage from './storepage';
import account from './account';
import howitworks from './howitworks';
import header from './header';
import calendar from './calendar';
import brand from './brand';
import giftpage from './giftpage';
import suggest from './suggest';
import answers30nov from './answers30nov';
import themes from './themes';
import regions from './regions';
import ontdek from './ontdek';
import wishlist from './wishlist';
import invite from './invite';
import navprofile from './navprofile';
import giftinvite from './giftinvite';
import receiptcode from './receiptcode';
import voorjou from './voorjou';
import kids from './kids';
import kidsScreensA from './kidsscreens/a';
import kidsScreensB from './kidsscreens/b';
import kidsFamily from './kidsfamily';
import kidsChild from './kidschild';
import consent from './consent';
import givehome from './givehome';

export const SUPPORTED_LOCALES = ['en', 'nl'];

// Review #24 - Dutch is the first-visit default. (A signed-in account's saved language still wins.)
export const DEFAULT_LOCALE = 'nl';

export const dictionaries = { en: { ...en, ...w05.en, ...a4.en, ...occasions.en, ...giftflow.en, ...purchase.en, ...storepage.en, ...brand.en, ...giftpage.en, ...account.en, ...howitworks.en, ...calendar.en, ...header.en, ...suggest.en, ...answers30nov.en, ...themes.en, ...selfreveal.en, ...regions.en, ...ontdek.en, ...wishlist.en, ...invite.en, ...navprofile.en, ...giftinvite.en, ...receiptcode.en, ...voorjou.en, ...consent.en, ...givehome.en, ...kids.en, ...kidsScreensA.en, ...kidsScreensB.en, ...kidsChild.en, ...kidsFamily.en }, nl: { ...nl, ...w05.nl, ...a4.nl, ...occasions.nl, ...giftflow.nl, ...purchase.nl, ...storepage.nl, ...brand.nl, ...giftpage.nl, ...account.nl, ...howitworks.nl, ...calendar.nl, ...header.nl, ...suggest.nl, ...answers30nov.nl, ...themes.nl, ...selfreveal.nl, ...regions.nl, ...ontdek.nl, ...wishlist.nl, ...invite.nl, ...navprofile.nl, ...giftinvite.nl, ...receiptcode.nl, ...voorjou.nl, ...consent.nl, ...givehome.nl, ...kids.nl, ...kidsScreensA.nl, ...kidsScreensB.nl, ...kidsChild.nl, ...kidsFamily.nl } };
