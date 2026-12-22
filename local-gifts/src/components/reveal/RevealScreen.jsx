'use client';

/**
 * receive.landing / receive.reveal.offer / receive.reveal.value (spec §3,
 * screens 016/017/018) + the dead-state screens this page renders inline
 * (TASK 26, Part E) — REWRITTEN for item 7 ("Gift pre-reveal page").
 *
 * ─── What changed, and why ──────────────────────────────────────────────
 * Before this task, clicking the email's "Open your gift" button (the
 * `landing` phase) showed only a thin teaser, and its own "Open my Gift"
 * button navigated straight to `/gift` (the `reveal` phase), which
 * immediately showed EVERYTHING — title, image, value, QR, redemption code
 * — with a big "Sign in to save & use my Gift" button conflating "see the
 * gift" with "create an account", which the client explicitly wants kept
 * separate ("Unwrap your gift must work without requiring an account" /
 * "Never interrupt the unwrapping flow with forced signup or login").
 *
 * Now: landing on EITHER route always shows the new pre-reveal card first
 * (sender/recipient/personal message only) with a single "Unwrap your
 * gift" action. Unwrapping flips a local `unwrapped` flag and fetches the
 * full payload — no navigation, no hard refresh, just an in-place
 * animated transition. Account creation is now a small, separate text
 * link ("Create a free account"), never a second button, shown under the
 * CTA on both the pre-reveal and (for a still-signed-out guest) the
 * post-unwrap screens — and never shown at all once a session exists,
 * per "if the recipient is already logged in, automatically save the gift
 * and hide the account prompt".
 *
 * A REAL, pre-existing gap this closes, not just new copy: the OLD single
 * `GET /api/lg/reveal/:token` call already returned the full payload —
 * including the actual redemption QR/code — the instant the landing page
 * loaded, regardless of which screen was choosing to display it. That data
 * was already sitting in the browser (inspectable in devtools) before the
 * recipient had done anything. `useRevealTeaserQuery` (new) now fetches
 * ONLY the safe subset up front; `useRevealQuery` (full payload) is only
 * ever requested once `unwrapped` is actually true. See
 * controllers/lg.public.controller.js:getRevealTeaser's own header comment.
 *
 * ─── Preserving state across signup/login ───────────────────────────────
 * The "Create a free account" link always sends the guest to
 * `/gifts/reveal/[token]/gift` (the `reveal`-phase route) after auth —
 * that route always starts pre-unwrapped-by-definition (see `initialUnwrapped`
 * below), so returning here always shows the fully revealed gift with no
 * extra tap needed, satisfying "return the recipient to the exact same
 * gift" regardless of whether they'd already tapped Unwrap before leaving.
 * Auto-claiming ("automatically save it under My Gifts") is a single,
 * phase-independent effect below — it fires the moment a session exists
 * (whether the recipient was already signed in from the start, or just
 * returned from sign-up), and does NOT force-navigate away afterward
 * (the old version did — `router.push('/my-gifts')` — which directly
 * fought "return the recipient to the exact same gift"). Claiming is
 * idempotent server-side for the owning account (lg.reveal.service.js:
 * claimGiftInstance), so calling it unconditionally whenever a session
 * exists is safe, not just convenient.
 *
 * Never renders the secure_token itself anywhere (§4) — it's read from
 * useParams() only to pass to API calls, never displayed or interpolated
 * into visible text.
 */
import { WrappedStoryPlayer, WrappedReveal } from '@/components/wrapped/WrappedStoryPlayer';
import { StatusScreen } from '@/components/customer/StatusScreen';
import { FlowHeader } from '@/components/customer/FlowHeader';
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import { IssuedVoucherCard } from '@/components/voucher/IssuedVoucherCard';
import { voucherCopy } from '@/lib/voucher/copy';
import { ConditionList } from '@/components/shared/ConditionList';
import { useState, useEffect, useRef, Suspense } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, MapPin, HelpCircle, RotateCw, Ticket, Quote, Sparkles, Users, CalendarCheck, QrCode, Share2, Coins, ChevronRight, ArrowLeft, Copy, Check, Home } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useRevealTeaserQuery, useRevealQuery } from '@/hooks/useReveal';
import { useQueryClient } from '@tanstack/react-query';
import { useRedemptionWatch } from '@/hooks/useRedemptionWatch';
import { RedemptionSuccess } from '@/components/redeemConfirm/RedemptionSuccess';
import { PageHeader } from '@/components/customer/PageHeader';
import { InvalidLinkView } from '@/components/customer/InvalidLinkView';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { formatEuro } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { parseOfferConditions } from '@/lib/offerDetails';
import { resolveCardStyle, CARD_STYLE_ART, CARD_STYLE_CONFETTI_COLORS } from '@/lib/constants/cardStyles';
import { CircularVideoPreview } from './CircularVideoPreview';
import { VideoPlayerModal } from './VideoPlayerModal';
import { CardLanding, CardOpenedView } from './CardReveal';
import { GiftRevealV10 } from './v10/GiftRevealV10';
import { UsageGuide } from '@/components/usage/UsageGuide';
import { resolveGuide } from '@/lib/usage/rules';
import { RevealShareLinkCard } from '@/components/shared/RevealShareLinkCard';
import { ReceiptCodeScreen } from './ReceiptCodeScreen';
import { readGiftAccess } from '@/lib/giftAccess';
import { receiptCopy } from '@/lib/i18n/receiptcode';

// ─── Locale copy — keyed by the PURCHASE's own locale (the buyer's choice
// at checkout), not the recipient's device/browser language — same
// reasoning lib/email.js's LG_LABELS already established: a recipient with
// an English phone should still see the Dutch page a Dutch-speaking buyer
// intended, since the buyer is who picked the language for this gift. ────
const R = {
  en: {
    forYou: (name) => (name ? `For you, ${name}` : 'You received a Gift'),
    senderLine: (sender) => `${sender} sent you a gift.`,
    messageKicker: (sender) => `A message from ${sender}`,
    videoFrom: (sender) => `A video message from ${sender}`,
    tapToPlay: 'Tap to play video',
    // Client mock (2026-09-23), "Upgrade the Gift Reveal Landing Page".
    giftFrom: (sender) => `A gift from ${sender}`,
    waitingHeadline: (name) => (name ? `Something special is waiting for you, ${name}.` : 'Something special is waiting for you.'),
    sentLocalGift: (sender) => `${sender} sent you a LocalGift.`,
    noAccountInstant: 'No account needed · Opens instantly',
    surprisePrivate: 'Your surprise stays private until you open it.',
    unwrapCta: 'Unwrap your gift',
    unwrapping: 'Unwrapping…',
    // Client doc "LG - Review" point 6 ("Add a 'For Myself' Opening Page
    // Variant") — a self-purchase (`is_gift === false`) is opened by the
    // SAME buyer who bought it, not a surprise from someone else, so the
    // sender/recipient framing above is actively wrong for this case; this
    // is its own, deliberately un-"gifted" copy set, per the exact wording
    // the client supplied.
    myGiftEyebrow: 'Your LocalGift is ready',
    myGiftHeadline: 'Something special, just for you.',
    myGiftSubheadline: 'A local moment to look forward to.',
    myGiftCta: 'Open my LocalGift',
    myGiftOpening: 'Opening…',
    myGiftNoAccount: 'No account needed',
    noAccountNeeded: 'No account needed to open',
    saveHint: 'Save your gift and find it easily later.',
    createAccount: 'Create a free account',
    savedBadge: 'Saved to My Gifts',
    saveError: 'Could not save this gift automatically, the link above will still let you find it again.',
    alreadyLinked: 'This gift has already been saved to another account, so it cannot be added to yours. If it should be yours, sign in with the account it was saved to.',
    needHelp: 'Need help?',
    heading: 'Here’s your Gift',
    from: (sender) => `From ${sender}`,
    giftCredit: 'Gift · Choice',
    available: 'available',
    useInParts: 'Use in parts, any remaining balance stays available on this Gift.',
    validUntil: (date) => `Valid until ${date}`,
    orUseCode: 'Or use this code',
    directions: 'Directions',
    help: 'Help',
    offerBadge: 'Surprise',
    valueBadge: 'Choice',
    myGift: 'My Gift',
    someone: 'Someone',
    // Item 8 — redesigned Offer/Value reveal
    remainingBalance: 'Remaining balance',
    originalValue: (amount) => `Original value ${amount}`,
    useAcrossVisits: 'Can be used across multiple visits.',
    forPeople: (n) => `For ${n} ${n === 1 ? 'person' : 'people'}`,
    reservationRequired: 'Reservation required',
    viewMenu: 'View menu',
    useYourGift: 'Use your gift',
    useYourVoucher: 'Use your voucher',
    showQrAtRegister: 'Show this QR code at the register',
    senderViewTitle: 'You sent this Gift',
    senderViewBody: 'Only the recipient can open and redeem it, so the QR code and secret code are hidden from you. You can follow its journey in Given.',
    secretCode: 'Secret code',
    copyCode: 'Copy code',
    codeCopied: 'Copied!',
    active: 'Active',
    shareGift: 'Share gift',
    backHome: 'Back to home',
    // Exception screens (mock pages 44/45 + the real refunded/cancelled states), drawn with StatusScreen.
    deadState: {
      expired: {
        title: 'This Gift has expired.',
        message: (date) => (date ? `The validity date (${date}) has passed. Redeeming is no longer available.` : 'The validity date has passed. Redeeming is no longer available.'),
        note: (wrapped) => (wrapped ? 'Your story and Gift details remain available.' : 'Your Gift details remain available.'),
        action: 'View help and conditions',
      },
      refunded: {
        title: 'Gift refunded.',
        message: (date) => (date ? `This Gift was refunded on ${date}. It is no longer available.` : 'This Gift has been refunded. It is no longer available.'),
        note: () => 'There is no active QR or code.',
        action: 'Get help',
      },
      cancelled: {
        title: 'Gift cancelled.',
        message: () => 'This Gift has been cancelled. It is no longer available.',
        note: () => 'There is no active QR or code.',
        action: 'Get help',
      },
      used: {
        title: 'This Gift has already been used.',
        message: (date, location, wrapped) => `${date ? `This Gift was redeemed on ${date}${location ? ` at ${location}` : ''}.` : 'This Gift has already been redeemed.'}${wrapped ? ' You can still watch the Wrapped story.' : ''}`,
        note: () => 'Questions? Get in touch with LocalGifts.',
        action: 'Get help',
      },
    },
    replayWrapped: 'Replay Wrapped',
    backToMyGifts: 'Back to My Gifts',
    viewPlace: 'View place',
    getHelp: 'Get help',
    linkUnavailable: 'We can’t open this Gift.',
    linkUnavailableMessage: 'Check that you received the full Gift link.',
    linkUnavailableFootnote: 'You can ask the sender to share the link again.',
    linkUnavailableHelp: 'Help with your Gift',
    // Mock page 46: a signed-in account that is not the owner of an already-saved Gift.
    linkedTitle: 'This Gift is already saved.',
    linkedMessage: 'This Gift is linked to another account.',
    linkedNote: 'Gift details stay protected; nothing is moved.',
    linkedHelp: 'Help with this Gift',
    // #70: the link is opened on a device signed in as a business (e.g. at the counter). Never saved to the business account.
    businessTitle: 'You are signed in as a business.',
    businessMessage: 'Want to redeem this Gift? Open it in the redeem screen to check it and redeem it.',
    businessNote: 'Is this Gift for you personally? Sign out and open the link again.',
    businessAction: 'Redeem this Gift',
    // Mock page 31 (Gift Received)
    forPill: (name) => (name ? `FOR ${name.toUpperCase()}` : 'FOR YOU'),
    thisGiftForPeople: (n) => `This Gift is for ${n} people.`,
    included: 'Included',
    conditionsTitle: 'Conditions',
    conditionsSub: 'View validity and use',
    saveToMyGifts: 'Save to My Gifts',
    redeemCta: 'Redeem with QR or code',
  },
  nl: {
    forYou: (name) => (name ? `Voor jou, ${name}` : 'Je hebt een cadeau ontvangen'),
    senderLine: (sender) => `${sender} heeft je een cadeau gestuurd.`,
    messageKicker: (sender) => `Een bericht van ${sender}`,
    videoFrom: (sender) => `Een videoboodschap van ${sender}`,
    tapToPlay: 'Tik om video te bekijken',
    // Client mock (2026-09-23), "Upgrade the Gift Reveal Landing Page".
    giftFrom: (sender) => `Een cadeau van ${sender}`,
    waitingHeadline: (name) => (name ? `Er wacht iets bijzonders op je, ${name}.` : 'Er wacht iets bijzonders op je.'),
    sentLocalGift: (sender) => `${sender} heeft je een LocalGift gestuurd.`,
    noAccountInstant: 'Geen account nodig · Opent direct',
    surprisePrivate: 'Je verrassing blijft privé totdat je hem opent.',
    unwrapCta: 'Pak je cadeau uit',
    unwrapping: 'Uitpakken…',
    myGiftEyebrow: 'Je LocalGift is klaar',
    myGiftHeadline: 'Iets speciaals, alleen voor jou.',
    myGiftSubheadline: 'Een lokaal moment om naar uit te kijken.',
    myGiftCta: 'Open mijn LocalGift',
    myGiftOpening: 'Openen…',
    myGiftNoAccount: 'Geen account nodig',
    noAccountNeeded: 'Geen account nodig om te openen',
    saveHint: 'Bewaar je cadeau en vind het later gemakkelijk terug.',
    createAccount: 'Maak een gratis account aan',
    savedBadge: 'Opgeslagen bij Mijn Cadeaus',
    saveError: 'Kon dit cadeau niet automatisch opslaan, via de link hierboven vind je het alsnog terug.',
    alreadyLinked: 'Dit cadeau is al opgeslagen in een ander account en kan daarom niet aan het jouwe worden toegevoegd. Hoort het bij jou, log dan in met het account waarin het is opgeslagen.',
    needHelp: 'Hulp nodig?',
    heading: 'Hier is je cadeau',
    from: (sender) => `Van ${sender}`,
    giftCredit: 'Gift · Zelf kiezen',
    available: 'beschikbaar',
    useInParts: 'In delen gebruiken, het resterende bedrag blijft beschikbaar op dit cadeau.',
    validUntil: (date) => `Geldig tot ${date}`,
    orUseCode: 'Of gebruik deze code',
    directions: 'Route',
    help: 'Hulp',
    offerBadge: 'Verrassing',
    valueBadge: 'Zelf kiezen',
    myGift: 'Mijn Cadeau',
    someone: 'Iemand',
    // Item 8 — redesigned Offer/Value reveal
    remainingBalance: 'Resterend saldo',
    originalValue: (amount) => `Oorspronkelijke waarde ${amount}`,
    useAcrossVisits: 'Kan bij meerdere bezoeken worden gebruikt.',
    forPeople: (n) => `Voor ${n} ${n === 1 ? 'persoon' : 'personen'}`,
    reservationRequired: 'Reservering vereist',
    viewMenu: 'Bekijk menu',
    useYourGift: 'Gebruik je cadeau',
    useYourVoucher: 'Gebruik je cadeaubon',
    showQrAtRegister: 'Toon deze QR-code bij de kassa',
    senderViewTitle: 'Jij hebt dit cadeau verstuurd',
    senderViewBody: 'Alleen de ontvanger kan het openen en inwisselen, daarom zijn de QR-code en geheime code voor jou verborgen. Je volgt het verloop onder Gegeven.',
    secretCode: 'Geheime code',
    copyCode: 'Code kopiëren',
    codeCopied: 'Gekopieerd!',
    active: 'Actief',
    shareGift: 'Deel cadeau',
    backHome: 'Terug naar home',
    deadState: {
      expired: {
        title: 'Dit cadeau is verlopen.',
        message: (date) => (date ? `De geldigheidsdatum (${date}) is verstreken. Inwisselen is niet meer beschikbaar.` : 'De geldigheidsdatum is verstreken. Inwisselen is niet meer beschikbaar.'),
        note: (wrapped) => (wrapped ? 'Je verhaal en cadeaugegevens blijven beschikbaar.' : 'Je cadeaugegevens blijven beschikbaar.'),
        action: 'Bekijk hulp en voorwaarden',
      },
      refunded: {
        title: 'Cadeau terugbetaald.',
        message: (date) => (date ? `Dit cadeau is terugbetaald op ${date}. Het is niet meer beschikbaar.` : 'Dit cadeau is terugbetaald. Het is niet meer beschikbaar.'),
        note: () => 'Er is geen actieve QR-code of code.',
        action: 'Hulp nodig',
      },
      cancelled: {
        title: 'Cadeau geannuleerd.',
        message: () => 'Dit cadeau is geannuleerd. Het is niet meer beschikbaar.',
        note: () => 'Er is geen actieve QR-code of code.',
        action: 'Hulp nodig',
      },
      used: {
        title: 'Dit cadeau is al gebruikt.',
        message: (date, location, wrapped) => `${date ? `Dit cadeau is ingewisseld op ${date}${location ? ` bij ${location}` : ''}.` : 'Dit cadeau is al ingewisseld.'}${wrapped ? ' Je kunt de Wrapped-story nog bekijken.' : ''}`,
        note: () => 'Heb je vragen? Neem contact op met LocalGifts.',
        action: 'Hulp nodig',
      },
    },
    replayWrapped: 'Speel Wrapped opnieuw',
    backToMyGifts: 'Terug naar Mijn Cadeaus',
    viewPlace: 'Bekijk locatie',
    getHelp: 'Hulp nodig',
    linkUnavailable: 'Dit cadeau kunnen we niet openen.',
    linkUnavailableMessage: 'Controleer of je de volledige cadeaulink hebt ontvangen.',
    linkUnavailableFootnote: 'Vraag de gever eventueel om de link opnieuw te delen.',
    linkUnavailableHelp: 'Hulp bij je cadeau',
    linkedTitle: 'Dit cadeau is al bewaard.',
    linkedMessage: 'Dit cadeau is gekoppeld aan een ander account.',
    linkedNote: 'Cadeaugegevens blijven beschermd; er wordt niets verplaatst.',
    linkedHelp: 'Hulp bij dit cadeau',
    businessTitle: 'Je bent ingelogd als zaak.',
    businessMessage: 'Wil je dit cadeau verzilveren? Open het in het verzilverscherm om het te controleren en te verzilveren.',
    businessNote: 'Is dit cadeau voor jou persoonlijk? Log uit en open de link opnieuw.',
    businessAction: 'Cadeau verzilveren',
    forPill: (name) => (name ? `VOOR ${name.toUpperCase()}` : 'VOOR JOU'),
    thisGiftForPeople: (n) => `Dit cadeau is voor ${n} personen.`,
    included: 'Inbegrepen',
    conditionsTitle: 'Voorwaarden',
    conditionsSub: 'Geldigheid en gebruik bekijken',
    saveToMyGifts: 'Bewaar in Mijn Gifts',
    redeemCta: 'Inwisselen met QR of code',
  },
};

// Statuses of a live, openable Gift (the only ones the auto-claim runs for).
const REVEAL_ALIVE = ['delivered', 'partially_redeemed', 'delivery_failed'];

export function copyFor(locale) {
  return R[locale === 'en' ? 'en' : 'nl'];
}

function localizedDate(iso, locale) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString(locale === 'en' ? 'en-GB' : 'nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
}

// The gift's own photo (a real, dedicated field, `gifts.image_url` — same
// one Gift Detail shows) is what belongs here, not the location's generic
// venue photo. Real bug, fixed per client PDF "LG - Give image fix"
// (2026-09-24): this used to fall back to `data.location?.images?.[0]` — the
// Business's own cover photo — whenever a Gift genuinely had no image of its
// own, which is exactly what that fix explicitly forbids ("never the
// Business cover"). `resolveGiftImageUrl` already falls back to the
// LocalGifts default Gift visual in that case, so no second fallback is
// needed here. For a Value gift, it resolves to one of the 4 standard
// per-denomination voucher images instead.
function giftImage(data) {
  return resolveGiftImageUrl({ type: data.type, value_cents: data.value_cents, image_url: data.gift?.image_url });
}

export function RevealScreen({ phase }) {
  return (
    <Suspense fallback={<RevealSkeleton />}>
      <RevealScreenInner phase={phase} />
      <RevealRedemptionWatch />
    </Suspense>
  );
}

// Additional task #3 (30 Nov 2026, "Redemption Confirmation"): while the holder's voucher view (`?view=voucher`, QR + code) is open,
// a redemption committed by staff shows the full-screen success state and then the updated Gift journey. A sibling of the screen on
// purpose: the screen itself may switch to its "used" state underneath without unmounting this. Never for the sender's own view (no
// QR there; the server also refuses the sender), never on the Reveal stages, the sender's preview or the code-free shared Reveal.
const REDEEM_WATCH_JOURNEY = (e) => e.key === 'received' || e.key.startsWith('redeemed-');
function RevealRedemptionWatch() {
  const { token } = useParams();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { locale: appLocale } = useLocalization();
  const { data: teaser } = useRevealTeaserQuery(token);
  const { data: full } = useRevealQuery(token, { enabled: false }); // reads what the screen fetched, never a fetch of its own
  const qrShown = searchParams.get('view') === 'voucher' && !!full && !full.sender_view
    && REDEEM_WATCH_LIVE.includes(full.status) && !!(full.qr_code_base64 || full.voucher?.gift_code || full.gift_id_public);
  const { event, dismiss } = useRedemptionWatch({ revealToken: token, enabled: qrShown });
  if (!event || !full) return null;
  return (
    <RedemptionSuccess
      event={event}
      gift={full}
      revealToken={token}
      locale={teaser?.locale ?? full.locale ?? appLocale}
      role={full.is_gift === false ? 'self' : 'received'}
      journeyFilter={REDEEM_WATCH_JOURNEY}
      onFinish={async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['reveal', token] }),
          queryClient.invalidateQueries({ queryKey: ['reveal-teaser', token] }),
        ]);
        dismiss();
      }}
    />
  );
}
const REDEEM_WATCH_LIVE = ['active', 'delivered', 'partially_redeemed'];

function RevealSkeleton() {
  return (
    <div className="mx-auto w-full max-w-lg space-y-4 p-6">
      <Skeleton className="mx-auto size-16 rounded-full" />
      <Skeleton className="mx-auto h-6 w-48" />
      <Skeleton className="h-56 w-full rounded-xl" />
    </div>
  );
}

function RevealScreenInner({ phase }) {  // LocalGifts 1.0 section 11: a gift bought with a Gift Card opens as that card (CardReveal.jsx)
  const { token } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session } = useCustomerAuth();
  const { data: teaser, isLoading: teaserLoading, isError: teaserError } = useRevealTeaserQuery(token);
  const queryClient = useQueryClient();

  // Dev/testing-only escape hatch, NOT something a real email link ever
  // sends — direct user request while repeatedly re-testing the unwrap
  // animation: once a link has been unwrapped once, this screen correctly
  // remembers that (see the sessionStorage block below) so a real
  // recipient is never asked to re-open their own gift. Appending
  // `?replay=1` to any reveal link bypasses that memory for this one load,
  // without clearing it for anyone else, so the animation can be watched
  // again without needing a private window each time.
  const forceReplay = searchParams.get('replay') === '1';

  // The `reveal`-phase route (`/gift`) is always treated as already
  // unwrapped — it's only ever reached via the post-signup/login redirect
  // or an old bookmark, both cases where showing the full gift immediately
  // is correct (see this file's own header comment, "Preserving state
  // across signup/login").
  //
  // Real gap found while verifying item 8's own "Returning from the menu
  // must restore the same Gift page and state" requirement: "View menu"
  // links to `/place/[id]`, a real navigation away from this page — a
  // plain `useState` here would reset to pre-reveal on the way back
  // (browser back re-mounts this component fresh on the `landing` route,
  // where `phase` is always `'landing'` regardless of what was on screen
  // a moment ago). Persisting to sessionStorage, keyed by token, means
  // ANY remount — back-navigation, or an accidental hard refresh — resumes
  // exactly where the recipient left off instead of asking them to
  // re-unwrap a gift they've already opened.
  // Gift Reveal V10: `?view=voucher` is the existing full voucher view (QR / code), opened from page 4's "View your voucher".
  const voucherView = searchParams.get('view') === 'voucher';
  const [unwrapped, setUnwrapped] = useState(() => {
    if (voucherView) return true;
    if (forceReplay) return false;
    if (phase === 'reveal') return true;
    if (typeof window === 'undefined' || !token) return false;
    try {
      return sessionStorage.getItem(`lg-reveal-unwrapped-${token}`) === '1';
    } catch {
      return false; // sessionStorage unavailable (private browsing, etc.) — falls back to always re-showing the pre-reveal card, never a crash
    }
  });
  const [unwrapping, setUnwrapping] = useState(false);
  // The recipient has seen the OPEN card (message + gift) and continued to the gift screen. Remembered per link like `unwrapped`.
  const [cardSeen, setCardSeen] = useState(() => {
    if (forceReplay) return false;
    if (phase === 'reveal') return true;
    if (typeof window === 'undefined' || !token) return false;
    try { return sessionStorage.getItem(`lg-reveal-card-seen-${token}`) === '1'; } catch { return false; }
  });
  function viewGiftFromCard() {
    try { sessionStorage.setItem(`lg-reveal-card-seen-${token}`, '1'); } catch { /* the card simply shows again after a reload */ }
    setCardSeen(true);
  }
  const { data: full, isLoading: fullLoading, isError: fullError, refetch: refetchFull } = useRevealQuery(token, { enabled: unwrapped });
  // Gift Wrapped 2.0: a Wrapped gift opens as a story first; once it has been watched the recipient lands on the usual Gift Received screen.
  const [storyDone, setStoryDone] = useState(() => {
    if (forceReplay || typeof window === 'undefined' || !token) return false;
    try { return sessionStorage.getItem(`lg-wrapped-done-${token}`) === '1'; } catch { return false; }
  });
  function finishStory() {
    try { sessionStorage.setItem(`lg-wrapped-done-${token}`, '1'); } catch { /* the story simply plays again after a reload */ }
    setStoryDone(true);
  }
  const [deadReplay, setDeadReplay] = useState(false);
  function replayStory() {
    try { sessionStorage.removeItem(`lg-wrapped-done-${token}`); } catch { /* nothing stored */ }
    setStoryDone(false);
  }
  function openWrapped() {
    try { sessionStorage.setItem(`lg-reveal-unwrapped-${token}`, '1'); } catch { /* resume after navigating away just will not work */ }
    setUnwrapped(true);
  }

  const [claimOutcome, setClaimOutcome] = useState(null); // null | 'saved' | 'error'
  const autoClaimTriedRef = useRef(false);
  const [playingVideoUrl, setPlayingVideoUrl] = useState(null);

  // Real bug, direct user report: for a GENUINELY invalid/not-found token
  // (teaser fetch 404s, so there's no purchase-locale data to read at
  // all), this used to hard-fall-back to 'nl' regardless of the viewer's
  // own app language — someone with the app set to English who followed a
  // broken/expired link saw the "invalid link" message in Dutch. Falls
  // back to the app's own current locale (same context every other screen
  // already reads) instead of a hardcoded literal; a real purchase's own
  // saved locale still takes priority when one exists.
  const { locale: appLocale } = useLocalization();
  const locale = teaser?.locale ?? full?.locale ?? appLocale;
  const t = copyFor(locale);
  // A gift to someone bought with a Gift Card (never a Wrapped one, never a purchase for yourself) opens as that card.
  const isCardFlow = !!teaser?.card && teaser.card_style !== 'wrapped' && teaser.is_gift !== false;

  // Auto-claim: "if the recipient is already logged in, automatically save
  // the gift and hide the account prompt" — and, combined with always
  // sending the "Create a free account" link through the `reveal`-phase
  // route, this SAME effect is what saves the gift after a guest signs up
  // too (this component remounts fresh on that route with a now-real
  // session). Runs once per mount, only once we know the gift is a real,
  // live one (not dead/invalid) and a session exists.
  useEffect(() => {
    if (autoClaimTriedRef.current) return;
    if (!session) return;
    if (!teaser || teaser.status == null) return;
    if (!REVEAL_ALIVE.includes(teaser.status)) return;
    autoClaimTriedRef.current = true;
    lgCustomerApi.claimReceivedGift(token)
      .then(() => setClaimOutcome('saved'))
      .catch((err) => setClaimOutcome(err?.response?.data?.error === 'business_account' ? 'business' : err?.response?.status === 403 ? 'sender' : err?.response?.status === 409 ? 'linked' : 'error')); // 403 = you SENT this gift (Review #21), nothing to save. Otherwise non-fatal — see t.saveError; the recipient can always reopen the email link
  }, [session, teaser, token]);

  function handleUnwrap() {
    if (unwrapped) return;
    if (!isCardFlow) setUnwrapping(true); // the card has its own opened view, no timed animation
    try {
      sessionStorage.setItem(`lg-reveal-unwrapped-${token}`, '1');
    } catch {
      // sessionStorage unavailable — the recipient can still unwrap this
      // visit, just won't resume automatically after navigating away/back.
    }
    // A deliberate delay before the data swap — long enough for the real
    // card-flip + confetti + message-reveal animation (see GiftArt above)
    // to actually play out and read as a moment, not get cut off mid-
    // animation. The real full-reveal fetch is already kicked off in
    // parallel (`unwrapped: true` below fires it immediately via
    // useRevealQuery), so this is purely about letting the "unwrap" feel
    // land before swapping to the full gift screen.
    setUnwrapped(true);
    // Direct user report: 1000ms let the open-card flip/confetti/message
    // moment through, but swapped to the full gift screen almost right
    // after — not enough time to actually look at it. Held longer so the
    // open card is something the recipient can linger on, not a blink.
    setTimeout(() => setUnwrapping(false), 2600);
  }

  // V10: the box stage starts the full fetch (this is also what marks the Gift opened for the recipient, server-side).
  function openFullGift() {
    if (unwrapped) return;
    try { sessionStorage.setItem(`lg-reveal-unwrapped-${token}`, '1'); } catch { /* no resume after navigating away */ }
    setUnwrapped(true);
  }

  function goCreateAccount() {
    router.push(`/sign-in?next=${encodeURIComponent(`/gifts/reveal/${token}/gift`)}`);
  }

  if (teaserLoading) return <RevealSkeleton />;

  if (teaserError || !teaser) {
    return <InvalidLinkView heading={t.linkUnavailable} subtext={t.linkUnavailableMessage} footnote={t.linkUnavailableFootnote} helpLabel={t.linkUnavailableHelp} backLabel={null} showLanguage={false} />;
  }

  // Gift security (7 Dec 2026): a Gift shared by the sender opens only after its Receipt code on this device; the server sent nothing
  // about the Gift yet. A stored device session the server no longer accepts (30 days passed, New code) asks for the code again.
  if (teaser.access === 'receipt_code') {
    return (
      <ReceiptCodeScreen
        token={token}
        locale={locale}
        sessionEnded={!!readGiftAccess(token)}
        onVerified={async () => {
          await queryClient.invalidateQueries({ queryKey: ['reveal-teaser', token] });
          await queryClient.invalidateQueries({ queryKey: ['reveal', token] });
        }}
      />
    );
  }
  // Saved to an account: only its owner sees the Gift through this link (signed out, or signed in as someone else, gets this screen).
  if (teaser.access === 'owner_only') {
    const rc = receiptCopy(locale);
    return (
      <StatusScreen
        testId="reveal-owner-only"
        showLanguage={false}
        title={rc('rc.o_title')}
        message={session ? rc('rc.o_body_signed_in') : rc('rc.o_body')}
        onBack={() => router.back()}
        actions={session
          ? [{ label: rc('rc.o_help'), href: '/support', variant: 'primary' }]
          : [{ label: rc('rc.o_sign_in'), href: `/sign-in?next=${encodeURIComponent(`/gifts/reveal/${token}`)}`, variant: 'primary', testId: 'reveal-owner-sign-in' }, { label: rc('rc.o_help'), href: '/support', variant: 'link' }]}
      />
    );
  }

  if (['refunded', 'cancelled'].includes(teaser.status)) {
    return <DeadStateView variant={teaser.status} data={teaser} t={t} locale={locale} />;
  }
  // Used / expired Wrapped gifts keep their story: it can be replayed, but nothing here can be redeemed (no redemption CTA).
  if (['expired', 'redeemed'].includes(teaser.status)) {
    const wrappedReplay = teaser.card_style === 'wrapped';
    if (wrappedReplay && deadReplay) {
      if (!full?.story) return <RevealSkeleton />;
      return <WrappedStoryPlayer story={full.story} mode="recipient" onFinish={() => setDeadReplay(false)} />;
    }
    return (
      <DeadStateView
        variant={teaser.status === 'expired' ? 'expired' : 'used'}
        data={teaser}
        t={t}
        locale={locale}
        onReplay={wrappedReplay ? () => { setUnwrapped(true); setDeadReplay(true); } : null}
      />
    );
  }

  // A signed-in account that is NOT the owner of an already-saved Gift (the claim answered 409) gets the protective status screen
  // only: no Gift, no QR, no code. A guest with the link, the rightful recipient and the sender are unaffected.
  if (claimOutcome === 'linked') {
    return (
      <StatusScreen
        testId="reveal-already-linked"
        showLanguage={false}
        title={t.linkedTitle}
        message={t.linkedMessage}
        note={t.linkedNote}
        onBack={() => router.back()}
        actions={[{ label: t.linkedHelp, href: '/support', variant: 'primary' }]}
      />
    );
  }
  // #70: a business account (staff at the counter opening the Gift link) is sent to the authenticated staff check with this
  // link's token; the server refused to save the Gift to the business account, and nothing of the Gift is shown here.
  if (claimOutcome === 'business') {
    return (
      <StatusScreen
        testId="reveal-business-account"
        showLanguage={false}
        title={t.businessTitle}
        message={t.businessMessage}
        note={t.businessNote}
        onBack={() => router.back()}
        actions={[{ label: t.businessAction, href: `/business/redeem?code=${encodeURIComponent(token)}`, variant: 'primary' }]}
      />
    );
  }
  // While a signed-in visitor's claim is still being answered, hold the screen: a non-owner must never see the landing / Gift flash up.
  if (session && REVEAL_ALIVE.includes(teaser.status) && claimOutcome === null) return <RevealSkeleton />;

  // Alive. Signed-in visitors never see the account prompt at all — the
  // gift is already being saved silently by the effect above.
  const showAccountPrompt = !session && claimOutcome !== 'saved';

  const videoModal = (
    <VideoPlayerModal
      videoUrl={playingVideoUrl}
      senderName={full?.sender_name || teaser?.sender_name}
      onClose={() => setPlayingVideoUrl(null)}
    />
  );

  // Gift Wrapped 2.0: the purchased presentation. Wrapped = landing -> story -> Gift Received; Classic = unchanged (the cards below).
  if (teaser.card_style === 'wrapped' && !storyDone && !(unwrapped && full && !full.story)) {
    // one component owns landing -> opening -> story, so there is never a blank page between them
    // (a Wrapped gift without its story cannot happen through checkout; the check above lets it fall back to the normal reveal)
    return <WrappedReveal senderName={teaser.sender_name} recipientName={teaser.recipient_name} locale={locale} story={full?.story ?? null} started={unwrapped} onOpen={openWrapped} onFinish={finishStory} />;
  }

  // Gift Reveal V10 (client pack 10 Nov 2026): every gift opens as the four-stage Reveal, replacing the earlier greeting cards
  // (CardReveal / PreRevealCard). V16 (17 Nov 2026, D07): a purchase for yourself now runs the same premium Reveal too, with automatic
  // self-gift wording inside GiftRevealV10 (no invented sender, no artificial note); its old one-image opening page below is no longer
  // reached from here.
  if (!voucherView) {
    return (
      <>
        <GiftRevealV10
          token={token}
          teaser={teaser}
          full={full}
          fullError={fullError}
          requestFull={openFullGift}
          refetchFull={refetchFull}
          locale={locale}
          startAtGift={phase === 'reveal'}
          forceReplay={forceReplay}
          onViewVoucher={() => router.push(`/gifts/reveal/${token}?view=voucher`)}
          onPlayVideo={setPlayingVideoUrl}
          showAccountPrompt={showAccountPrompt}
          onCreateAccount={goCreateAccount}
          claimOutcome={claimOutcome}
          shareSlot={teaser?.reveal_share_token ? <RevealShareLinkCard token={teaser.reveal_share_token} delivery={teaser.reveal_share_delivery} className="text-left" /> : null}
        />
        {videoModal}
      </>
    );
  }

  if (isCardFlow) {
    if (!unwrapped) return <><CardLanding teaser={teaser} locale={locale} onOpen={handleUnwrap} opening={false} />{videoModal}</>;
    if (!cardSeen) {
      if (fullLoading || !full) return <RevealSkeleton />;
      return <><CardOpenedView data={full} locale={locale} onViewGift={viewGiftFromCard} onPlayVideo={setPlayingVideoUrl} />{videoModal}</>;
    }
  }

  if (!unwrapped) {
    return (
      <>
        <PreRevealCard
          teaser={teaser}
          t={t}
          unwrapping={unwrapping}
          onUnwrap={handleUnwrap}
          showAccountPrompt={showAccountPrompt}
          onCreateAccount={goCreateAccount}
          onPlayVideo={setPlayingVideoUrl}
        />
        {videoModal}
      </>
    );
  }

  if (fullLoading || !full || unwrapping) {
    if (isCardFlow) return <RevealSkeleton />;
    // The moment right after tapping Unwrap, through the real card-flip +
    // confetti + message-reveal animation — held open via the `unwrapping`
    // flag even once `full` has already loaded (usually near-instant on a
    // fast connection), otherwise the data arriving right away would skip
    // straight to FullReveal and the animation would almost never actually
    // get to play. `unwrapping` clears itself via handleUnwrap's own timer.
    return (
      <>
        <PreRevealCard
          teaser={teaser}
          t={t}
          unwrapping
          onUnwrap={() => {}}
          showAccountPrompt={false}
          onCreateAccount={() => {}}
          onPlayVideo={setPlayingVideoUrl}
        />
        {videoModal}
      </>
    );
  }

  return (
    <>
      <FullReveal
        onReplay={full.story ? replayStory : null}
        data={full}
        t={t}
        locale={locale}
        claimOutcome={claimOutcome}
        showAccountPrompt={showAccountPrompt}
        onCreateAccount={goCreateAccount}
        onPlayVideo={setPlayingVideoUrl}
      />
      {teaser?.reveal_share_token && <div className="mx-auto max-w-md px-6 pb-10"><RevealShareLinkCard token={teaser.reveal_share_token} delivery={teaser.reveal_share_delivery} /></div>}
      {videoModal}
    </>
  );
}

// ─── Pre-Reveal (item 7, redesigned 2026-09-23 per client mock "Upgrade
// the Gift Reveal Landing Page") ─────────────────────────────────────────
// Recipient's name, sender's name, and the personal message are the ONLY
// gift-specific content shown here — never the gift name, business, value,
// image, QR, or secret code (those come from the separate `full` query,
// never fetched until `unwrapped` is true).

// Item 10 ("Unwrap — New Experience") — direct user request for a real
// card-opening animation, replacing the old single static-image-with-
// overlaid-text approach above. Natural pixel sizes of the two real
// supplied assets (public/revel-closed.png: a closed, ribboned card;
// public/revel-open.png: the same card open to its blank inner spread) —
// both genuinely text-free so sender/recipient/message copy renders on
// top as real text, not baked into the artwork.
const CLOSED_ART = { width: 1254, height: 1254 };
const OPEN_ART = { width: 1423, height: 1105 };

// The clickable gift artwork — header text, the closed/open card itself,
// and the dynamic message overlay — shared by both the mobile and desktop
// layouts below. Tapping/clicking anywhere on the card starts the same
// unwrap action as the primary CTA (unchanged behavior from before this
// redesign). `unwrapping` now drives a real two-stage animation: the
// closed card flips away while the open card flips in (motion/react,
// already this app's one established animation library — see this
// screen's own direct discussion of NOT adding anime.js as a second one
// just for this page), with a confetti burst firing the moment it turns,
// reusing the exact same `canvas-confetti` dependency/params pattern
// OnboardingLiveScreen.jsx already established ("a single, restrained
// burst on mount, not a repeating/continuous shower").
export function GiftArt({ className, teaser, t, displaySender, unwrapping, onUnwrap, onPlayVideo }) {
  const confettiFiredRef = useRef(false);
  // UXUI pack §10 ("Card experience") — "card style selected automatically
  // based on the chosen occasion," direct user request. `teaser.occasion`
  // is safe to read before unwrap (lg.public.controller.js's own
  // getRevealTeaser already hands it over pre-reveal, same reasoning as
  // sender/recipient name).
  const cardStyle = resolveCardStyle(teaser.occasion);
  const art = CARD_STYLE_ART[cardStyle];

  useEffect(() => {
    if (!unwrapping || confettiFiredRef.current) return;
    confettiFiredRef.current = true;
    let cancelled = false;
    import('canvas-confetti').then(({ default: confetti }) => {
      if (cancelled) return;
      confetti({
        particleCount: 90,
        spread: 80,
        startVelocity: 38,
        origin: { y: 0.45 },
        gravity: 1,
        scalar: 0.9,
        colors: CARD_STYLE_CONFETTI_COLORS[cardStyle],
      });
    });
    return () => { cancelled = true; };
  }, [unwrapping, cardStyle]);

  return (
    <div className={`relative w-full ${className}`}>
      {/* Logo + "A gift from X" + headline + subheading — plain stacked
          text above the card now (the old approach baked a measured
          percentage-position overlay onto one fixed background image;
          these new assets are isolated card art, not a full backdrop, so
          flowing text above them is simpler and just as on-brand). */}
      <div className="mb-5 flex flex-col items-center gap-2 px-6 text-center">
        <Link href="/home" aria-label="LocalGifts, Home" className="inline-flex shrink-0"><Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={217} height={66} priority className="h-8 w-auto object-contain mix-blend-multiply" /></Link>
        <div className="flex w-full max-w-60 items-center gap-2">
          <span className="h-px flex-1 bg-border" aria-hidden="true" />
          <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.15em] text-primary">{t.giftFrom(displaySender)}</span>
          <span className="h-px flex-1 bg-border" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-extrabold leading-tight tracking-tight text-foreground">{t.waitingHeadline(teaser.recipient_name)}</h1>
        <p className="text-sm text-muted-foreground">{t.sentLocalGift(displaySender)}</p>
      </div>

      <button
        type="button"
        onClick={onUnwrap}
        disabled={unwrapping}
        aria-label={t.unwrapCta}
        className="group relative mx-auto block w-full max-w-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-0"
        style={{ aspectRatio: `${CLOSED_ART.width} / ${CLOSED_ART.height}`, perspective: 1000 }}
      >
        <AnimatePresence initial={false}>
          {!unwrapping ? (
            <motion.div
              key="closed"
              className="absolute inset-0"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 0.85, rotateY: 50, transition: { duration: 0.35, ease: 'easeIn' } }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
            >
              <Image
                src={art.closed}
                alt=""
                fill
                sizes="320px"
                className="object-contain drop-shadow-xl transition-transform duration-300 group-hover:scale-[1.02] group-active:scale-95"
                unoptimized
                priority
              />

              {(teaser.personal_message || teaser.video_message_url) && (
                <div className="absolute bottom-3 right-3 max-w-[70%] -rotate-3 rounded-xl bg-white/95 p-2.5 text-left shadow-lg ring-1 ring-black/10 backdrop-blur-xs">
                  <div className="flex items-center gap-2.5">
                    {teaser.video_message_url && (
                      <div className="shrink-0">
                        <CircularVideoPreview
                          videoUrl={teaser.video_message_url}
                          onPlay={() => onPlayVideo?.(teaser.video_message_url)}
                          sizeClass="size-11"
                          title={t.tapToPlay}
                        />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-primary">
                        {teaser.video_message_url && !teaser.personal_message ? t.videoFrom(displaySender) : t.messageKicker(displaySender)}
                      </p>
                      {teaser.personal_message ? (
                        <p className="line-clamp-2 text-xs font-medium leading-snug text-foreground">{teaser.personal_message}</p>
                      ) : (
                        <p className="text-[11px] font-medium text-muted-foreground">{t.tapToPlay}</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="open"
              className="absolute inset-0 flex items-center justify-center"
              initial={{ opacity: 0, scale: 0.85, rotateY: -50 }}
              animate={{ opacity: 1, scale: 1.08, rotateY: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut', delay: 0.08 }}
            >
              <div className="relative w-full" style={{ aspectRatio: `${OPEN_ART.width} / ${OPEN_ART.height}` }}>
                <Image src={art.open} alt="" fill sizes="340px" className="object-contain" unoptimized priority />
                {/*
                  Perspective-correct text overlay on the LEFT page.

                  Image pixel geometry (1423 × 1105 px):
                    left-page left edge ≈ 7%  from left
                    spine              ≈ 50% from left  → width 43%
                    page top  ≈ 8%,  page bottom ≈ 80%  → height 72%

                  The left page fans toward the viewer from the spine, so:
                    perspectiveOrigin: '100% 50%'  (right side = spine)
                    transformOrigin:   '100% 50%'
                    transform:         rotateY(-28deg)   (tilt toward viewer on left)

                  CSS rule: `perspective` must be on the PARENT of the
                  rotated element, not the element itself.

                  overflow: hidden on the inner surface guarantees that even
                  very long messages are clipped inside the left-page boundary
                  and never visually bleed onto the right page or outside the
                  card artwork.
                */}
                <motion.div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: '7%',
                    width: '43%',
                    top: '8%',
                    height: '72%',
                    perspective: '320px',
                    perspectiveOrigin: '100% 50%',
                    pointerEvents: 'none',
                  }}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.38, duration: 0.35 }}
                >
                  {/* Inner rotated surface — matches left-page tilt.
                      overflow:hidden is critical: it clips content to this
                      box AFTER the 3-D transform is applied, keeping all
                      text inside the left page no matter how long it is. */}
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      transformOrigin: '100% 50%',
                      transform: 'rotateY(-28deg)',
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '10% 6% 14% 8%',
                      textAlign: 'center',
                      pointerEvents: 'none',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, width: '100%' }}>
                      {teaser.video_message_url && (
                        <div style={{ pointerEvents: 'auto' }}>
                          <CircularVideoPreview
                            videoUrl={teaser.video_message_url}
                            onPlay={() => onPlayVideo?.(teaser.video_message_url)}
                            sizeClass="size-10"
                            title={t.tapToPlay}
                          />
                        </div>
                      )}
                      {teaser.personal_message ? (
                        <>
                          <p style={{
                            fontFamily: 'var(--font-sans)',
                            fontSize: '9px',
                            fontWeight: 700,
                            fontStyle: 'italic',
                            textTransform: 'uppercase',
                            letterSpacing: '0.14em',
                            color: '#8B1A1A',
                            marginBottom: 4,
                            textShadow: '0 1px 2px rgba(255,255,255,0.7)',
                            width: '100%',
                          }}>
                            {t.messageKicker(displaySender)}
                          </p>
                          <p style={{
                            fontFamily: 'var(--font-sans)',
                            fontSize: '13px',
                            fontWeight: 500,
                            fontStyle: 'italic',
                            lineHeight: 1.55,
                            color: '#111111',
                            display: '-webkit-box',
                            WebkitLineClamp: 5,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                            textShadow: '0 1px 2px rgba(255,255,255,0.4)',
                            width: '100%',
                          }}>
                            {teaser.personal_message}
                          </p>
                        </>
                      ) : teaser.video_message_url ? (
                        <p style={{ fontFamily: 'var(--font-sans)', fontStyle: 'italic', fontSize: '11px', fontWeight: 600, color: '#111111', textShadow: '0 1px 2px rgba(255,255,255,0.5)', width: '100%' }}>
                          {t.videoFrom(displaySender)}
                        </p>
                      ) : (
                        <p style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, fontFamily: 'var(--font-sans)', fontStyle: 'italic', fontSize: '12px', fontWeight: 600, color: '#111111', width: '100%' }}>
                          <Sparkles style={{ width: 12, height: 12, flexShrink: 0 }} aria-hidden="true" /> {t.unwrapping}
                        </p>
                      )}
                    </div>
                  </div>
                </motion.div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </button>
    </div>
  );
}

// The natural pixel size of public/self-revel.png — the client's own
// champagne-envelope artwork, replacing the earlier CSS/gradient
// approximation once a real asset was supplied. Unlike `gift-revel.png`,
// this asset already bakes in the logo, eyebrow, headline and subheadline
// (screen 006's own text), so `MyselfGiftArt` below renders it as a plain
// image with no text overlay of its own — duplicating that copy on top of
// the picture would just double it up. The CTA button + "No account
// needed" footer live OUTSIDE this component, in `PreRevealCard`, and are
// unchanged by this swap.
const MYSELF_GIFT_ART = { width: 409, height: 580 };

// ─── "For Myself" variant (client doc "LG - Review" point 6) ────────────────
// A self-purchase (`teaser.is_gift === false`) is opened by the SAME person
// who bought it — not a surprise from someone else — so `GiftArt`'s whole
// "sender/recipient/personal-message" framing is wrong here, not just
// undesired copy. Per the client's own brief: replace the red-wrapped-
// present artwork with a champagne-coloured envelope + ivory card, keep the
// logo and red CTA, drop sender/recipient wording and the message tag
// entirely, and use the exact supplied copy — now the real supplied
// `self-revel.png` asset (direct instruction), not the earlier CSS-built
// approximation this component started with.
function MyselfGiftArt({ className, t, unwrapping, onUnwrap }) {
  return (
    <button
      type="button"
      onClick={onUnwrap}
      disabled={unwrapping}
      aria-label={t.myGiftCta}
      className={`group relative w-full overflow-hidden transition-all duration-500 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-0 ${
        unwrapping ? 'scale-[0.98] opacity-70' : ''
      } ${className}`}
      style={{ aspectRatio: `${MYSELF_GIFT_ART.width} / ${MYSELF_GIFT_ART.height}` }}
    >
      <Image
        src="/self-revel.png"
        alt=""
        fill
        sizes="(min-width: 1024px) 600px, 100vw"
        className="object-cover"
        unoptimized
        priority
      />

      {unwrapping && (
        <span className="absolute inset-0 flex items-center justify-center bg-black/10">
          <Sparkles className="size-8 animate-pulse text-white drop-shadow" aria-hidden="true" />
        </span>
      )}
    </button>
  );
}

function PreRevealCard({ teaser, t, unwrapping, onUnwrap, showAccountPrompt, onCreateAccount, onPlayVideo }) {
  const displaySender = (!teaser.sender_name || teaser.sender_name.includes('@')) ? t.someone : teaser.sender_name;
  // Client doc "LG - Review" point 6 — "select this variant automatically
  // from the existing purchase choice." `is_gift` comes straight from the
  // purchased `gift_instances` row (added to the reveal payload for this
  // task); a self-purchase (`false`) gets the whole "For Myself" treatment
  // below instead of the sender/recipient framing.
  const isForMyself = teaser.is_gift === false;

  // Client doc "LG - Review" point 6's own copy list ends with just "Below:
  // No account needed" for the myself variant — a plainer note than the
  // gifted variant's "stays private until you open it" framing, which
  // doesn't apply to a purchase with no surprise to protect. The actual
  // account-save functionality/prompt underneath is reused unchanged
  // ("reuse the current page and opening functionality").
  const accountNote = isForMyself ? (
    <div className="space-y-1 text-xs text-muted-foreground">
      <p className="font-semibold text-foreground/80">{t.myGiftNoAccount}</p>
      {showAccountPrompt && (
        <p className="pt-1">
          {t.saveHint}{' '}
          <button type="button" onClick={onCreateAccount} className="font-medium text-primary underline underline-offset-2">
            {t.createAccount}
          </button>
        </p>
      )}
    </div>
  ) : (
    <div className="space-y-1 text-xs text-muted-foreground">
      <p className="font-semibold text-foreground/80">{t.noAccountInstant}</p>
      <p>{t.surprisePrivate}</p>
      {showAccountPrompt && (
        <p className="pt-1">
          {t.saveHint}{' '}
          <button type="button" onClick={onCreateAccount} className="font-medium text-primary underline underline-offset-2">
            {t.createAccount}
          </button>
        </p>
      )}
    </div>
  );

  return (
    // One shared layout at every width — the artwork carries the logo,
    // "A gift from X", headline, subheading AND the tag message directly
    // on it (see GiftArt), so there's no separate text column left to fill
    // any more. A two-column split (tried first) left the whole right side
    // of a large screen empty once the header text moved onto the image —
    // direct user report. Fixed by growing into ONE centered, elegantly
    // proportioned card instead: full-bleed edge-to-edge on mobile
    // (matching the mock exactly), then at lg+ it picks up real size
    // (max-w growing through xl/2xl breakpoints) plus a rounded/shadowed
    // card treatment and generous vertical centering, so a big screen gets
    // one substantial, well-balanced piece — not a small card lost in a
    // sea of white, and not two mismatched columns.
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center lg:py-10">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-[#FBF1E6] to-background lg:bg-gradient-to-br lg:from-[#FBF1E6] lg:via-background lg:to-background" />

      <div className="flex w-full max-w-md flex-col items-center text-center lg:max-w-lg lg:overflow-hidden lg:rounded-[2.5rem] lg:shadow-2xl lg:ring-1 lg:ring-black/5 xl:max-w-xl">
        {isForMyself ? (
          <MyselfGiftArt className="" t={t} unwrapping={unwrapping} onUnwrap={onUnwrap} />
        ) : (
          <GiftArt
            className=""
            teaser={teaser}
            t={t}
            displaySender={displaySender}
            unwrapping={unwrapping}
            onUnwrap={onUnwrap}
            onPlayVideo={onPlayVideo}
          />
        )}
        <div className="relative flex w-full flex-1 flex-col items-center gap-4 bg-gradient-to-b from-[#FBF1E6] to-background px-6 pb-10 pt-6 lg:bg-none lg:bg-background lg:pb-10 lg:pt-8">
          <Button className="w-full" size="lg" disabled={unwrapping} onClick={onUnwrap}>
            {isForMyself ? (unwrapping ? t.myGiftOpening : t.myGiftCta) : (unwrapping ? t.unwrapping : t.unwrapCta)}
          </Button>
          {accountNote}
          <Link href="/support" className="text-sm text-muted-foreground underline">{t.needHelp}</Link>
        </div>
      </div>
    </div>
  );
}

// ─── Full Reveal (017/018) ──────────────────────────────────────────────────

// Item 8 — dispatches to the Offer or Value version of the fully-revealed
// gift page, per the client's explicit "Create separate Offer and Value
// versions" — these share a header/message/redeem-card structure but
// diverge on their middle section (fixed entitlement info vs a live
// balance), so the shared pieces are their own small components below
// rather than duplicated across two near-identical large functions.
function FullReveal(props) {
  return props.data.type === 'offer' ? <OfferReveal {...props} /> : <ValueReveal {...props} />;
}

// ─── Shared pieces ───────────────────────────────────────────────────────
// Mock page 31 ("Gift Received"): FlowHeader, hero photo with a "FOR <name>" pill, big left-aligned title, business line, soft
// info card, "Included", "Conditions" row, text links, one primary redeem block.

function RevealPageHeader({ data, t, onPlayVideo }) {
  const router = useRouter();
  const displaySender = (!data.sender_name || data.sender_name.includes('@')) ? t.someone : data.sender_name;

  return (
    <div className="mx-auto w-full max-w-lg space-y-4">
      <FlowHeader onBack={() => router.back()} showLanguage={false} />
      {(data.personal_message || data.video_message_url) && (
        <div className="px-6">
          <div className="rounded-2xl bg-muted px-5 py-4 text-left">
            <div className="flex items-start gap-3.5">
              {data.video_message_url && (
                <div className="shrink-0 pt-0.5">
                  <CircularVideoPreview
                    videoUrl={data.video_message_url}
                    onPlay={() => onPlayVideo?.(data.video_message_url)}
                    sizeClass="size-14"
                    title={t.tapToPlay}
                  />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                  {data.video_message_url && !data.personal_message ? t.videoFrom(displaySender) : t.messageKicker(displaySender)}
                </p>
                {data.personal_message && (
                  <p className="mt-1 text-base font-medium leading-relaxed text-foreground/90">{data.personal_message}</p>
                )}
                {data.video_message_url && (
                  <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-primary">
                    <span>▶</span> {t.tapToPlay}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function GiftMediaCard({ imageUrl, title, badgeLabel, gift, voucher, locale, t }) {
  const businessName = gift.location?.name;
  const cityName = gift.location?.city?.name;
  const { token } = useParams(); // 27 Nov 2026: a download through the Gift link re-checks the status with this token
  return (
    <div className="mx-auto w-full max-w-lg px-6">
      {voucher ? <IssuedVoucherCard voucher={voucher} locale={locale} downloadSource={token ? { revealToken: token } : undefined} /> : (
        <div className="relative aspect-4/3 w-full overflow-hidden rounded-3xl bg-muted">
          {isVoucherGift(gift) ? (
            <VoucherFill gift={gift} businessName={gift.location?.name} locale={locale} />
          ) : imageUrl && <Image src={imageUrl} alt={title} fill sizes="(min-width: 640px) 512px, 100vw" className="object-cover" unoptimized />}
          <span className="absolute left-3 top-3 rounded-full bg-background px-3.5 py-1.5 text-[11px] font-bold tracking-[0.12em] text-primary shadow-sm">{t.forPill(gift.recipient_name)}</span>
        </div>
      )}
      <h1 className="mt-5 text-[32px] font-extrabold leading-[1.1] tracking-tight text-navy">{title}</h1>
      <div className="mt-2 flex items-baseline justify-between gap-3">
        <p className="min-w-0 text-lg text-muted-foreground">{[businessName, cityName].filter(Boolean).join(' · ')}</p>
        <span className="shrink-0 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{badgeLabel}</span>
      </div>
    </div>
  );
}

// Direct user request (repurposing the client's own "View menu" entry): no customer-facing menu/ordering UI exists to reuse, so this
// links to the business's own location page, where every one of its Gifts is already browsable.
function ViewMenuLink({ locationId, t }) {
  if (!locationId) return null;
  return (
    <div className="mx-auto w-full max-w-lg px-6">
      <Link
        href={`/place/${locationId}`}
        className="flex min-h-14 items-center justify-between gap-2 border-y py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="flex items-center gap-2 text-lg font-bold text-navy"><MapPin className="size-5 text-primary" aria-hidden="true" /> {t.viewMenu}</span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
      </Link>
    </div>
  );
}

// "Conditions" row of the mock: a collapsible row (native details, so it is keyboard/screen-reader friendly without extra state).
function ConditionsRow({ t, children }) {
  return (
    <div className="mx-auto w-full max-w-lg px-6">
      <details className="group border-b pb-3">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
          <span>
            <span className="block text-lg font-bold text-navy">{t.conditionsTitle}</span>
            <span className="block text-sm text-muted-foreground">{t.conditionsSub}</span>
          </span>
          <ChevronRight className="size-5 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true" />
        </summary>
        <div className="pt-2 text-sm text-muted-foreground">{children}</div>
      </details>
    </div>
  );
}

// QR + secret code shown together, always (spec v3.1 A11Y-01: the readable code is exposed alongside the QR, not behind a toggle).
function RedeemCard(props) {
  // Review #21 - the sender may see their gift's story, never the recipient's QR/code.
  if (props.data.sender_view) return <SenderGiftNotice t={props.t} />;
  return <RedeemCardInner {...props} />;
}

function SenderGiftNotice({ t }) {
  return (
    <div className="mx-auto w-full max-w-lg px-6">
      <div className="rounded-2xl bg-muted p-6 text-center shadow-sm">
        <p className="text-sm font-semibold">{t.senderViewTitle}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t.senderViewBody}</p>
      </div>
    </div>
  );
}

function RedeemCardInner({ data, t, locale, heading }) {
  // Direct user request (2026-09-15) — a copy icon next to the secret code
  // so it can be copied without selecting the text by hand. `navigator.
  // clipboard.writeText` needs a secure context (https, or localhost in
  // dev) — falls back to `document.execCommand` for older/non-secure
  // contexts rather than silently doing nothing if it's unavailable.
  const [copied, setCopied] = useState(false);
  // A new Gift's public ID is not a code, and a blocked Gift has no code to show (the server sends none).
  const secretCode = data.voucher ? data.voucher.gift_code : data.gift_id_public;

  async function copyCode() {
    const code = secretCode;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = code;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access denied/unavailable — the code is still visible and
      // selectable by hand, so this fails silently rather than showing an
      // alarming error for a non-critical convenience action.
    }
  }

  if (!secretCode) return null; // the card back above already shows why this Gift cannot be used

  return (
    <div className="mx-auto w-full max-w-lg px-6">
      <div className="rounded-2xl bg-muted p-6 shadow-sm">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <QrCode className="size-4 text-primary" aria-hidden="true" />
          {heading}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">{t.showQrAtRegister}</p>

        <div className="mt-4 flex flex-col items-center gap-4">
          {data.qr_code_base64 && (
            <div className="rounded-xl border bg-white p-2 shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element -- a base64 data URI, not a Next/Image-optimizable remote asset */}
              <img src={data.qr_code_base64} alt="Redemption QR code" className="size-40" />
            </div>
          )}
          <div className="w-full border-t border-dashed pt-4 text-center">
            <p className="text-[10px] font-medium uppercase tracking-widest text-muted-foreground">{t.secretCode}</p>
            <div className="mt-1 flex items-center justify-center gap-2">
              <p className="font-mono text-lg font-bold tracking-widest text-foreground">{secretCode}</p>
              <button
                type="button"
                onClick={copyCode}
                aria-label={copied ? t.codeCopied : t.copyCode}
                title={copied ? t.codeCopied : t.copyCode}
                className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
              >
                {copied ? <Check className="size-4 text-emerald-600" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 border-t pt-4 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="size-3.5" aria-hidden="true" /> {t.active}
          </span>
          {data.expires_at && <span className="text-xs text-muted-foreground">{t.validUntil(localizedDate(data.expires_at, locale))}</span>}
        </div>
        {data.voucher?.terms_path && (
          <Link href={data.voucher.terms_path} className="mt-3 block text-center text-sm font-bold text-primary underline">{voucherCopy(locale)('voucher.terms_link')}</Link>
        )}
      </div>
    </div>
  );
}

// Dec 4 brief "Gift detail: home navigation": one compact light-grey row with two equal actions (share | back to home), in the
// content flow. The home action is always there; the share action keeps the existing handler.
function ShareGiftButton({ title, t }) {
  const action = 'flex min-h-12 min-w-0 flex-1 basis-0 items-center justify-center gap-1.5 px-2 py-2 text-[13px] leading-tight min-[360px]:gap-2 min-[360px]:px-3 min-[360px]:text-sm font-bold text-navy transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary';
  return (
    <div className="mx-auto w-full max-w-lg px-6">
      <div className="flex items-stretch overflow-hidden rounded-2xl bg-muted" data-testid="gift-action-row">
        <button
          type="button"
          onClick={() => navigator.share?.({ title, url: window.location.href }).catch(() => {})}
          className={action}
          data-testid="gift-action-share"
        >
          <Share2 className="size-4 shrink-0" aria-hidden="true" /> <span className="min-w-0 text-center">{t.shareGift}</span>
        </button>
        <span className="my-2.5 w-px shrink-0 bg-navy/15" aria-hidden="true" />
        <Link href="/home" className={action} data-testid="gift-action-home">
          <Home className="size-4 shrink-0" aria-hidden="true" /> <span className="min-w-0 text-center">{t.backHome}</span>
        </Link>
      </div>
    </div>
  );
}


// The mock's two text links under the conditions: "Replay Wrapped" (left) and "Save in My Gifts" (right). A signed-in recipient's
// Gift is saved automatically, so the right-hand link is only shown to a guest (it leads to sign-in); a saved Gift shows a quiet label.
function AccountPrompt({ claimOutcome, showAccountPrompt, onCreateAccount, onReplay, t }) {
  const saved = claimOutcome === 'saved';
  if (claimOutcome !== 'error' && !showAccountPrompt && !onReplay && !saved) return null;
  return (
    <div className="mx-auto w-full max-w-lg space-y-3 px-6">
      {claimOutcome === 'error' && (
        <p role="alert" className="rounded-2xl bg-destructive/10 px-3 py-2 text-sm text-destructive">{t.saveError}</p>
      )}
      {(onReplay || showAccountPrompt || saved) && (
        <div className="flex items-center justify-between gap-4">
          {onReplay ? (
            <button type="button" onClick={onReplay} data-testid="wrapped-replay-story" className="min-h-11 text-left text-[15px] font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              {t.replayWrapped}
            </button>
          ) : <span />}
          {showAccountPrompt ? (
            <button type="button" onClick={onCreateAccount} data-testid="reveal-save-to-my-gifts" className="min-h-11 text-right text-[15px] font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              {t.saveToMyGifts}
            </button>
          ) : saved ? (
            <span className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted-foreground"><Check className="size-4" aria-hidden="true" />{t.savedBadge}</span>
          ) : null}
        </div>
      )}
    </div>
  );
}

// ─── Offer version ───────────────────────────────────────────────────────

function OfferReveal({ data, t, locale, claimOutcome, showAccountPrompt, onCreateAccount, onPlayVideo, onReplay }) {
  const title = data.gift?.title_en || data.gift?.title_nl;
  const description = data.gift?.description_en || data.gift?.description_nl;
  const rawConditions = data.gift?.offer_conditions_en || data.gift?.offer_conditions_nl;
  // Reuses the SAME parser the business wizard's own Rules step writes with (lib/offerDetails.js): "For N people" / "Reservation
  // required" are real structured data inside the free-text conditions; anything else stays as plain text in the Conditions row.
  // There is no "Dine-in only" field anywhere in the schema, so it is not invented.
  const { peopleCount, reservationRequired: termsReservation, restText } = parseOfferConditions(rawConditions);
  // V2.6: "Zo gebruik je jouw Gift" below already says whether booking is needed for In de zaak / Afhalen; show the old line only when
  // the guide does not cover it (no In de zaak / Afhalen among the Gift's methods).
  const guideCoversBooking = resolveGuide(data.usage_guide, data.gift).methods.some((m) => m === 'on_site' || m === 'pickup');
  const reservationRequired = termsReservation && !guideCoversBooking;

  return (
    <div className="animate-in fade-in zoom-in-95 pb-10 duration-500 lg:mx-auto lg:max-w-5xl lg:px-8 lg:py-10">
      <div className="space-y-5 lg:grid lg:grid-cols-[440px_1fr] lg:gap-12 lg:space-y-0">
        {/* Left column on desktop, sticky alongside the right column while it scrolls. Mobile just stacks. */}
        <div className="space-y-5 lg:sticky lg:top-10 lg:self-start">
          <RevealPageHeader data={data} t={t} onPlayVideo={onPlayVideo} />
          <GiftMediaCard imageUrl={giftImage(data)} title={title} badgeLabel={t.offerBadge} gift={data} voucher={data.voucher} locale={t === R.en ? 'en' : 'nl'} t={t} />
        </div>

        <div className="space-y-5 lg:pt-2">
          {(peopleCount || reservationRequired) && (
            <div className="mx-auto w-full max-w-lg px-6 lg:mx-0 lg:max-w-none lg:px-0">
              <div className="space-y-2 rounded-2xl bg-muted px-5 py-4">
                {peopleCount && (
                  <p className="flex items-center gap-3 text-base font-bold text-navy"><Users className="size-5 shrink-0 text-primary" aria-hidden="true" />{t.thisGiftForPeople(peopleCount)}</p>
                )}
                {reservationRequired && (
                  <p className="flex items-center gap-3 text-sm text-muted-foreground"><CalendarCheck className="size-5 shrink-0 text-primary" aria-hidden="true" />{t.reservationRequired}</p>
                )}
              </div>
            </div>
          )}
          {description && (
            <div className="mx-auto w-full max-w-lg px-6 lg:mx-0 lg:max-w-none lg:px-0">
              <h2 className="text-xl font-extrabold text-navy">{t.included}</h2>
              <p className="mt-2 flex items-start gap-3 text-base text-foreground"><Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />{description}</p>
            </div>
          )}
          {restText && <ConditionsRow t={t}><ConditionList text={restText} /></ConditionsRow>}

          <div className="mx-auto w-full max-w-lg px-6 lg:mx-0 lg:max-w-none lg:px-0">
            <UsageGuide guide={data.usage_guide} gift={data.gift} locale={locale} location={data.location} testId="reveal-usage-guide" />
          </div>
          <ViewMenuLink locationId={data.location?.id} t={t} />
          <AccountPrompt claimOutcome={claimOutcome} showAccountPrompt={showAccountPrompt} onCreateAccount={onCreateAccount} onReplay={onReplay} t={t} />
          <RedeemCard data={data} t={t} locale={locale} heading={t.redeemCta} />
          <ShareGiftButton title={title} t={t} />
        </div>
      </div>
    </div>
  );
}

// ─── Value version ───────────────────────────────────────────────────────

function ValueReveal({ data, t, locale, claimOutcome, showAccountPrompt, onCreateAccount, onPlayVideo, onReplay }) {
  const title = `${formatEuro(data.value_cents)} ${t.giftCredit}`;
  // Partial redemption / an updated balance "after each use" is a data-freshness property: balance_cents already reflects whatever it
  // currently is server-side, and this page always renders from a fresh fetch.
  const balance = data.balance_cents ?? data.value_cents;

  return (
    <div className="animate-in fade-in zoom-in-95 pb-10 duration-500 lg:mx-auto lg:max-w-5xl lg:px-8 lg:py-10">
      <div className="space-y-5 lg:grid lg:grid-cols-[440px_1fr] lg:gap-12 lg:space-y-0">
        <div className="space-y-5 lg:sticky lg:top-10 lg:self-start">
          <RevealPageHeader data={data} t={t} onPlayVideo={onPlayVideo} />
          <GiftMediaCard imageUrl={giftImage(data)} title={title} badgeLabel={t.valueBadge} gift={data} voucher={data.voucher} locale={t === R.en ? 'en' : 'nl'} t={t} />
        </div>

        <div className="space-y-5 lg:pt-2">
          <div className="mx-auto w-full max-w-lg px-6 lg:mx-0 lg:max-w-none lg:px-0">
            <div className="flex items-start justify-between gap-4 rounded-2xl bg-muted px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t.remainingBalance}</p>
                <p className="text-3xl font-extrabold text-navy">{formatEuro(balance)}</p>
                <p className="mt-1 text-sm text-muted-foreground">{t.originalValue(formatEuro(data.value_cents))}</p>
                <p className="text-sm text-muted-foreground">{t.useAcrossVisits}</p>
              </div>
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-background">
                <Coins className="size-5 text-primary" aria-hidden="true" />
              </div>
            </div>
          </div>

          <div className="mx-auto w-full max-w-lg px-6 lg:mx-0 lg:max-w-none lg:px-0">
            <UsageGuide guide={data.usage_guide} gift={data.gift} locale={locale} location={data.location} testId="reveal-usage-guide" />
          </div>
          <ViewMenuLink locationId={data.location?.id} t={t} />
          <AccountPrompt claimOutcome={claimOutcome} showAccountPrompt={showAccountPrompt} onCreateAccount={onCreateAccount} onReplay={onReplay} t={t} />
          <RedeemCard data={data} t={t} locale={locale} heading={t.redeemCta} />
          <ShareGiftButton title={title} t={t} />
        </div>
      </div>
    </div>
  );
}

// ─── Dead / invalid states (mock pages 44/45 + refunded/cancelled) ──────────
// One StatusScreen layout for all of them: title, soft info circle, message, small note, one primary action (+ optional link).
// `onReplay` is set for a used/expired Wrapped gift: its story can be watched again, but nothing here can be redeemed.

function DeadStateView({ variant, data, t, locale, onReplay }) {
  const router = useRouter();
  const copy = t.deadState[variant];
  const wrapped = data.card_style === 'wrapped';
  const message = variant === 'expired'
    ? copy.message(localizedDate(data.expires_at, locale))
    : variant === 'refunded'
      ? copy.message(localizedDate(data.refunded_at, locale))
      : variant === 'used'
        ? copy.message(localizedDate(data.redeemed_at, locale), data.location?.name, !!onReplay)
        : copy.message();
  const actions = [];
  if (variant === 'used' && onReplay) {
    actions.push({ label: t.replayWrapped, onClick: onReplay, variant: 'primary', testId: 'wrapped-replay-dead' });
    actions.push({ label: copy.action, href: '/support', variant: 'link' });
  } else {
    actions.push({ label: copy.action, href: '/support', variant: 'primary', testId: 'dead-state-help' });
    if (onReplay) actions.push({ label: t.replayWrapped, onClick: onReplay, variant: 'link', testId: 'wrapped-replay-dead' });
  }
  return (
    <StatusScreen
      testId={`reveal-dead-${variant}`}
      showLanguage={false}
      title={copy.title}
      message={message}
      note={copy.note(wrapped)}
      onBack={() => router.back()}
      actions={actions}
    />
  );
}
