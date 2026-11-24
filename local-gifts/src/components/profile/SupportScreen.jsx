'use client';

/**
 * support (spec §3, screen 035, mock 035_24_Help_and_Support.png) — TASK
 * 31, Part E.
 *
 * Topic content (direct user request, added after the initial build):
 * short, real answers grounded in this app's actual behavior — not
 * fabricated features. Each bullet describes something this codebase
 * genuinely does (personalise/pay/deliver, QR-code redemption, the real
 * sign-in/reset-password/settings paths, merchant-handled refunds, the
 * real "View place" affordance) — nothing invented. Search itself stays a
 * non-functional placeholder (there's no article corpus to search yet,
 * just these 5 fixed topics) — that's still an honest scope line, just a
 * narrower one than before.
 *
 * Search — real, client-side filtering over the 5 topics' own label/sub/
 * points text (direct user request, added after the initial content
 * fix). Not a fabricated article corpus or a server call — there's
 * nothing to search beyond these 5 topics, so filtering the exact same
 * real content already on the page is the honest version of "search"
 * here, not a placeholder or a fake result count.
 *
 * "Contact support" — investigated before building, same posture the
 * merchant app's own Help page (TASK 15,
 * `src/app/business/(protected)/(shell)/more/help/page.js`) already
 * established for this exact question: checked the backend for any real
 * support address/channel (grepped for `support@`/`mailto:`/an env var) —
 * none exists. The only email-shaped config value present,
 * `RESEND_SENDER_EMAIL`, is the outbound-sending address for this
 * project's own build vendor, not a published customer support channel —
 * using it here would be presenting an internal address as if it were a
 * real "contact us," which is worse than being honest that no channel
 * exists yet. Shown disabled with a clear reason, not a fake `mailto:`.
 * Logged to `docs/KNOWN_ISSUES.md`.
 *
 * i18n (pre-launch QA #45) — local, self-contained dictionary, same
 * pattern as components/reveal/RevealScreen.jsx's own `R` object.
 * Deliberately NOT added to lib/i18n/en.js/nl.js (parallel work is
 * touching those files). Search filtering keeps matching against
 * whichever locale's topic text is CURRENTLY displayed (TOPICS is now
 * derived from `copy.topics`, so the filter and the rendered text are
 * always the same array — no separate English-only search index left
 * behind).
 */
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { Search, Gift, PackageOpen, User, RotateCcw, Briefcase, LifeBuoy, ChevronRight } from 'lucide-react';
import { PageHeader } from '@/components/customer/PageHeader';
import { useLocalization } from '@/providers/LocalizationProvider';

const TOPIC_ICONS = [Gift, PackageOpen, User, RotateCcw, Briefcase];

const COPY = {
  en: {
    pageTitle: 'Help & Support',
    searchPlaceholder: 'Search help',
    browseByTopic: 'Browse by topic',
    resultsFor: (query) => `Results for "${query}"`,
    noResults: (query) => `No help topics match "${query}".`,
    stillNeedHelp: 'Still need help?',
    stillNeedHelpBody: "Can't find what you need? We're here to help.",
    contactSupport: 'Contact support',
    contactSupportDisabledReason: 'No support contact channel is set up yet',
    topics: [
      {
        label: 'Buying & sending', sub: 'Personalising, payment and delivery',
        points: [
          'Choose to send a Gift now, schedule it for a later date, or keep it for yourself.',
          'Add a personal message for the recipient during checkout.',
          'Pay securely with iDEAL or card, the Gift is only created once payment succeeds.',
          'Sent now: the recipient gets an email right away. Scheduled: it’s delivered automatically at the time you chose.',
        ],
      },
      {
        label: 'Receiving & using', sub: 'Opening, QR codes and balances',
        points: [
          'Open the link in your Gift email to reveal it, then save it to see it under My Gifts (sign in or create a free account to save it).',
          'Choice Gifts show a remaining balance and can be used in parts across multiple visits.',
          'Surprise Gifts are redeemed in a single visit.',
          'To use a Gift, show the QR code or the secret code to staff, only staff can complete a redemption.',
        ],
      },
      {
        label: 'Account', sub: 'Sign in, security and settings',
        points: [
          'Sign in with your email and password from the Sign in page.',
          'Forgotten your password? Use "Forgot password?" on the sign-in page, the reset link expires after 30 minutes.',
          'Update your name or change your password anytime from Profile → Account details.',
          'Manage your language and notification preferences from Profile → Settings.',
        ],
      },
      {
        label: 'Refunds & orders', sub: 'Payments, refunds and order status',
        points: [
          'Refunds are handled by the business that issued your Gift, according to their own policy.',
          'To check on a Gift you’ve sent or scheduled, open Given in the app.',
          'Paid but never received your Gift? Contact support below and we’ll help track it down.',
        ],
      },
      {
        label: 'Business information', sub: 'Using Gifts at participating places',
        points: [
          'Every Gift shows the participating business it can be used at, tap "View place" for details and directions.',
          'Only staff at that business can scan or enter your code to redeem the Gift.',
          'Not all businesses accept every Gift type, check the Gift’s own details before visiting.',
        ],
      },
    ],
  },
  nl: {
    pageTitle: 'Help & Ondersteuning',
    searchPlaceholder: 'Zoek in help',
    browseByTopic: 'Blader per onderwerp',
    resultsFor: (query) => `Resultaten voor "${query}"`,
    noResults: (query) => `Geen help-onderwerpen gevonden voor "${query}".`,
    stillNeedHelp: 'Nog hulp nodig?',
    stillNeedHelpBody: 'Kun je niet vinden wat je zoekt? We helpen je graag.',
    contactSupport: 'Contact opnemen',
    contactSupportDisabledReason: 'Er is nog geen contactkanaal voor ondersteuning ingesteld',
    topics: [
      {
        label: 'Kopen & versturen', sub: 'Personaliseren, betalen en bezorgen',
        points: [
          'Kies of je een cadeau nu verstuurt, inplant voor een latere datum, of voor jezelf houdt.',
          'Voeg tijdens het afrekenen een persoonlijk bericht toe voor de ontvanger.',
          'Betaal veilig met iDEAL of kaart, het cadeau wordt pas aangemaakt zodra de betaling is gelukt.',
          'Nu verstuurd: de ontvanger krijgt direct een e-mail. Ingepland: het wordt automatisch bezorgd op het door jou gekozen moment.',
        ],
      },
      {
        label: 'Ontvangen & gebruiken', sub: 'Openen, QR-codes en saldo',
        points: [
          'Open de link in je cadeau-e-mail om het cadeau te onthullen, en sla het op om het terug te vinden bij Mijn Cadeaus (log in of maak een gratis account aan om het op te slaan).',
          'Zelf kiezen-Gifts tonen een resterend saldo en kunnen in delen worden gebruikt, verspreid over meerdere bezoeken.',
          'Verrassingen worden in één bezoek verzilverd.',
          'Om een cadeau te gebruiken, toon je de QR-code of de geheime code aan het personeel, alleen personeel kan een verzilvering afronden.',
        ],
      },
      {
        label: 'Account', sub: 'Inloggen, beveiliging en instellingen',
        points: [
          'Log in met je e-mailadres en wachtwoord via de inlogpagina.',
          'Wachtwoord vergeten? Gebruik "Wachtwoord vergeten?" op de inlogpagina, de reset-link verloopt na 30 minuten.',
          'Wijzig je naam of wachtwoord op elk moment via Profiel → Accountgegevens.',
          'Beheer je taal- en meldingsvoorkeuren via Profiel → Instellingen.',
        ],
      },
      {
        label: 'Terugbetalingen & bestellingen', sub: 'Betalingen, terugbetalingen en bestelstatus',
        points: [
          'Terugbetalingen worden afgehandeld door het bedrijf dat je cadeau heeft uitgegeven, volgens hun eigen beleid.',
          'Om de status van een verstuurd of ingepland cadeau te bekijken, open je Gegeven in de app.',
          'Betaald maar nooit je cadeau ontvangen? Neem hieronder contact op met ondersteuning, dan zoeken we het voor je uit.',
        ],
      },
      {
        label: 'Bedrijfsinformatie', sub: 'Cadeaus gebruiken bij deelnemende locaties',
        points: [
          'Elk cadeau toont het deelnemende bedrijf waar het gebruikt kan worden, tik op "Bekijk locatie" voor details en een routebeschrijving.',
          'Alleen personeel van dat bedrijf kan je code scannen of invoeren om het cadeau te verzilveren.',
          'Niet elk bedrijf accepteert elk type cadeau, controleer de details van het cadeau zelf voordat je op bezoek gaat.',
        ],
      },
    ],
  },
};

export function SupportScreen() {
  const router = useRouter();
  const { locale } = useLocalization();
  const copy = COPY[locale] ?? COPY.en;
  const TOPICS = copy.topics.map((topic, i) => ({ ...topic, icon: TOPIC_ICONS[i] }));

  // Review #14 - "Problem with a Gift" (Profile) deep-links here with
  // ?topic=refunds: open the Refunds & orders topic (4th) right away.
  const searchParams = useSearchParams();
  // `undefined` = the visitor hasn't toggled anything yet, so the deep link decides.
  const [toggledTopic, setOpenTopic] = useState(undefined);
  const deepLinkedTopic = searchParams.get('topic') === 'refunds' ? copy.topics[3]?.label ?? null : null;
  const openTopic = toggledTopic === undefined ? deepLinkedTopic : toggledTopic;
  const [query, setQuery] = useState('');

  const normalizedQuery = query.trim().toLowerCase();
  const filteredTopics = normalizedQuery
    ? TOPICS.filter(({ label, sub, points }) =>
        [label, sub, ...points].some((text) => text.toLowerCase().includes(normalizedQuery)),
      )
    : TOPICS;

  return (
    <div className="mx-auto w-full max-w-lg pb-8">
      <PageHeader onBack={() => router.back()}>
        <p className="text-center text-sm font-medium">{copy.pageTitle}</p>
      </PageHeader>

      <div className="space-y-4 p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            placeholder={copy.searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-full bg-muted py-2.5 pl-11 pr-4 text-sm outline-none focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-primary"
          />
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold">
            {normalizedQuery ? copy.resultsFor(query.trim()) : copy.browseByTopic}
          </p>
          {filteredTopics.length === 0 ? (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="rounded-2xl bg-background p-4 text-center text-sm text-muted-foreground shadow-sm ring-1 ring-black/5"
            >
              {copy.noResults(query.trim())}
            </motion.p>
          ) : (
          // motion.dev, direct user request — topics stagger in (also
          // replaying whenever the search query changes the filtered set,
          // via AnimatePresence), and each topic's answer now expands with
          // a real height animation (was `animate-in fade-in`, no height
          // transition at all — the list used to just jump taller).
          <motion.div
            layout
            className="divide-y divide-border overflow-hidden rounded-2xl bg-background shadow-sm ring-1 ring-black/5"
          >
            <AnimatePresence initial={false}>
              {filteredTopics.map(({ icon: Icon, label, sub, points }) => {
                const isOpen = openTopic === label;
                return (
                  <motion.div
                    key={label}
                    layout
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2, ease: 'easeOut' }}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenTopic(isOpen ? null : label)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center gap-3 p-3.5 text-left"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
                        <Icon className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{label}</p>
                        <p className="text-xs text-muted-foreground">{sub}</p>
                      </div>
                      <ChevronRight className={`size-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.ul
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.2, ease: 'easeOut' }}
                          className="space-y-1.5 overflow-hidden px-3.5 pb-3.5 pl-14 text-xs text-muted-foreground"
                        >
                          {points.map((point) => (
                            <li key={point} className="list-disc">{point}</li>
                          ))}
                        </motion.ul>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
          )}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut', delay: 0.1 }}
          className="rounded-2xl bg-accent p-4"
        >
          <div className="flex items-center gap-2">
            <LifeBuoy className="size-5 text-primary" />
            <p className="text-sm font-semibold">{copy.stillNeedHelp}</p>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{copy.stillNeedHelpBody}</p>
          {/* Review #10 - the real support address was confirmed by the client. */}
          <a
            href="mailto:support@localgifts.nl"
            className="mt-3 block w-full rounded-full bg-background py-2.5 text-center text-sm font-medium text-primary ring-1 ring-primary/20"
          >
            {copy.contactSupport}
          </a>
        </motion.div>
      </div>
    </div>
  );
}
