'use client';

/**
 * Gift Reveal V10 (client pack "LocalGifts_Gift_Reveal_V10_REFINED", 10 Nov 2026): one dynamic four-stage recipient experience.
 *
 *   1/4 Expectation   occasion teaser (Admin-managed copy + icon, frozen on the Gift at purchase); never the Gift, business, value or message
 *   2/4 Postcard      the sender's saved message in unjoined handwriting; a playable video stamp only when a real video exists
 *   3/4 Gift box      21 accelerating turns, ribbon release, the real voucher rises, then page 4 on its own (GiftBoxStage.jsx)
 *   4/4 Your Gift     a still page: the real voucher front, business, Gift type, amount / balance, status and the real expiry date;
 *                     "View your voucher" opens the existing authorized voucher view (QR / code / redemption, unchanged)
 *
 * V16 (17 Nov 2026, delta only): pages 1-2 are now one physical scene (EnvelopeCardStage.jsx): the envelope opens, the same card comes
 * out, its front types and turns, the back types the message. A real, unwatched video asks once before the box ("Heb je de videoboodschap
 * ook gezien?"); the box has the false stop + lid; subtle haptics where supported. A purchase for yourself runs the same Reveal with
 * automatic self-gift wording (no invented sender, no artificial note). Existing copy, data and opening rules are unchanged.
 *
 * Opening rules (client answer 7): first opening plays all four stages; later visits open page 4 directly; "View the Gift Reveal" replays.
 * No login is needed anywhere. The full Gift (and the recipient's `revealed_at`) is only fetched when the box stage begins, so pages 1-2
 * run on the safe teaser payload only (see RevealScreen.jsx's header for the teaser / full split).
 * Copy follows the PURCHASE locale, like the rest of the reveal (RevealScreen.jsx), not the device language.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { Logo } from '@/components/shared/Logo';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { VoucherCardFront } from '@/components/voucher/VoucherCardFront';
import { fromIssuedVoucher } from '@/lib/voucher/model';
import { formatEuro } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { supportingOf } from '@/lib/reveal/cardCopy';
import { envelopeFrom, envelopeTitle } from '@/lib/reveal/envelopeCopy';
import { GiftBoxStage } from './GiftBoxStage';
import { EnvelopeCardStage } from './EnvelopeCardStage';
import { DeliveryRequestPanel } from '../DeliveryRequestPanel';
import { UsageGuide } from '@/components/usage/UsageGuide';
import { InvitationRevealScene } from '@/components/invite/InvitationRevealScene';
import './reveal-v10.css';

const C = {
  nl: {
    s1Description: (name) => (name ? `Een bericht. Een verrassing. Alleen voor jou, ${name}.` : 'Een bericht. Een verrassing. Alleen voor jou.'),
    from: (s) => `Van ${s}`,
    forName: (name) => (name ? `Voor ${name}` : 'Voor jou'),
    forWord: 'Voor',
    openCard: 'Open je kaart',
    back: 'Terug',
    s2Overline: (s) => `Een bericht van ${s}`,
    s2HeadBlack: 'Speciaal',
    s2HeadAccent: (name) => (name ? `voor jou, ${name}.` : 'voor jou.'),
    s2Description: 'Er is iets liefs voor je geschreven.',
    s2CardLabel: 'Een persoonlijke kaart',
    s2Flip: 'Draai om voor je cadeau',
    videoStamp: (s) => `Videobericht van ${s} afspelen`,
    skip: 'Animatie overslaan',
    s4Overline: 'Jouw cadeau',
    s4Head: (name) => (name ? `Dit is voor jou, ${name}.` : 'Dit is voor jou.'),
    s4Description: (s) => `Met aandacht uitgekozen door ${s}.`,
    typeValue: 'Zelf kiezen',
    typeOffer: 'Verrassing',
    balanceOf: (b, v) => `Saldo ${b} van ${v}`,
    partlyUsed: 'Deels gebruikt',
    validUntil: (d) => `Geldig t/m ${d}`,
    viewVoucher: 'Bekijk je voucher',
    replay: 'Bekijk de Gift Reveal opnieuw',
    createAccount: 'Maak een gratis account om je cadeau te bewaren',
    saved: 'Bewaard in Mijn Gifts',
    someone: 'Iemand',
    loadError: 'Je cadeau kon niet worden geladen. Probeer het opnieuw.',
    retry: 'Opnieuw proberen',
    // V16
    flipCard: 'Draai kaart om',
    viewFront: 'Bekijk voorkant',
    next: 'Volgende',
    unwrap: 'Pak mijn cadeau uit',
    videoAskOverline: 'Een persoonlijk moment',
    videoAskTitle: 'Heb je de videoboodschap ook gezien?',
    videoAskBody: 'Er staat een persoonlijke video voor je klaar. Bekijk hem nu, of open meteen je cadeau.',
    videoAskWatch: 'Toon video',
    videoAskContinue: 'Ga door en open cadeau',
    selfEnvelopeFrom: 'Een cadeau voor jezelf',
    selfOverline: 'Voor jezelf',
    selfHeadBlack: 'Even iets',
    selfHeadAccent: 'voor jezelf.',
    selfDescription: 'Een moment om zelf van te genieten.',
    selfCardLabel: 'Speciaal voor jou',
    selfCardText: 'Omdat jij het verdient.',
    selfCardFrom: 'Door jou uitgekozen',
    selfFooter: 'Voor jezelf',
    selfBackOverline: 'Jouw moment',
    selfBackBlack: 'Helemaal',
    selfBackAccent: 'voor jou.',
    selfBackDescription: 'Je cadeau ligt klaar.',
    selfNote: 'Geniet ervan.\n\nJe cadeau ligt klaar, pak het uit wanneer jij wilt.',
    selfChosen: 'Door jou uitgekozen.',
  },
  en: {
    s1Description: (name) => (name ? `A message. A surprise. Just for you, ${name}.` : 'A message. A surprise. Just for you.'),
    from: (s) => `From ${s}`,
    forName: (name) => (name ? `For ${name}` : 'For you'),
    forWord: 'For',
    openCard: 'Open your card',
    back: 'Back',
    s2Overline: (s) => `A message from ${s}`,
    s2HeadBlack: 'Especially',
    s2HeadAccent: (name) => (name ? `for you, ${name}.` : 'for you.'),
    s2Description: 'Someone has written a personal message for you.',
    s2CardLabel: 'Your personal card',
    s2Flip: 'Flip to reveal your gift',
    videoStamp: (s) => `Play video message from ${s}`,
    skip: 'Skip animation',
    s4Overline: 'Your gift',
    s4Head: (name) => (name ? `This is for you, ${name}.` : 'This is for you.'),
    s4Description: (s) => `Thoughtfully chosen by ${s}.`,
    typeValue: 'Choice',
    typeOffer: 'Surprise',
    balanceOf: (b, v) => `Balance ${b} of ${v}`,
    partlyUsed: 'Partly used',
    validUntil: (d) => `Valid until ${d}`,
    viewVoucher: 'View your voucher',
    replay: 'View the Gift Reveal again',
    createAccount: 'Create a free account to keep your gift',
    saved: 'Saved to My Gifts',
    someone: 'Someone',
    loadError: 'Your gift could not be loaded. Please try again.',
    retry: 'Try again',
    // V16
    flipCard: 'Flip card',
    viewFront: 'View front',
    next: 'Next',
    unwrap: 'Unwrap my gift',
    videoAskOverline: 'A personal moment',
    videoAskTitle: 'Have you watched your video message?',
    videoAskBody: 'There is a personal video waiting for you. Watch it now, or open your gift straight away.',
    videoAskWatch: 'Show video',
    videoAskContinue: 'Continue and open gift',
    selfEnvelopeFrom: 'A gift to yourself',
    selfOverline: 'For yourself',
    selfHeadBlack: 'Something',
    selfHeadAccent: 'just for you.',
    selfDescription: 'A moment to enjoy, for yourself.',
    selfCardLabel: 'Especially for you',
    selfCardText: 'Because you deserve it.',
    selfCardFrom: 'Chosen by you',
    selfFooter: 'For yourself',
    selfBackOverline: 'Your moment',
    selfBackBlack: 'All',
    selfBackAccent: 'for you.',
    selfBackDescription: 'Your gift is ready.',
    selfNote: 'Enjoy it.\n\nYour gift is ready, unwrap it whenever you like.',
    selfChosen: 'Chosen by you.',
  },
};

const STAGE_KEY = (token) => `lg-reveal-v10-stage-${token}`;

function readStage(token) {
  try { return Number(sessionStorage.getItem(STAGE_KEY(token))) || 0; } catch { return 0; }
}
function writeStage(token, stage) {
  try { sessionStorage.setItem(STAGE_KEY(token), String(stage)); } catch { /* resume after a reload just will not work */ }
}

function senderOf(teaser, t) {
  const s = teaser?.sender_name;
  return !s || s.includes('@') ? t.someone : s;
}

function localizedDate(iso, locale) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString(locale === 'en' ? 'en-GB' : 'nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Amsterdam' });
}

function Header() {
  return (
    <header className="flex justify-center border-b border-border/70 pb-4 pt-3">
      {/* Client 20 Nov 2026: the header logo goes Home. Inert inside the sender's checkout preview (see RevealPreviewOverlay). */}
      <Link href="/home" aria-label="LocalGifts, Home" className="inline-flex" data-logo-link=""><Logo /></Link>
    </header>
  );
}

function Shell({ children, testId }) {
  return (
    <div className="theme-light mx-auto flex min-h-dvh w-full max-w-md flex-col bg-white px-6 pb-[max(20px,env(safe-area-inset-bottom))]" data-testid={testId}>
      <Header />
      {children}
    </div>
  );
}

function Cta({ children, onClick, testId, disabled }) {
  return (
    <Button onClick={onClick} disabled={disabled} className="h-12 w-full rounded-xl text-base font-semibold" data-testid={testId}>
      {children}
      <ArrowRight className="size-4" aria-hidden="true" />
    </Button>
  );
}

/**
 * A purchase for yourself WITHOUT a chosen Gift Reveal keeps the automatic self-gift wording (V16 D07). 23 Nov 2026: a Self Receive Gift
 * WITH a Gift Reveal (guided / editor) is made to be shown or shared, so it reads like any personal Reveal: occasion, card and "From ...".
 */
function plainSelf(teaser) {
  return teaser.is_gift === false && !teaser.personalised;
}

// ─── 1-2/4 Envelope + card (V16) ──────────────────────────────────────────────
/** Everything the envelope and both sides of the card say, from the existing copy and the real Gift data. */
function sceneCopy(teaser, occasion, locale, t) {
  const self = plainSelf(teaser);
  const sender = senderOf(teaser, t);
  // Gift Flow V4.4: the name ON the card is the buyer's own choice; the delivery recipient name is the fallback.
  const name = teaser.card_display_name?.trim() || teaser.recipient_name?.trim() || null;
  const oc = occasion?.copy?.[locale] ?? occasion?.copy?.nl;
  const occasionName = occasion?.name?.[locale] ?? occasion?.name?.nl;
  const message = teaser.personal_message?.trim() || null;
  // V16 copy library (2A/2B), frozen on the Gift: the approved front, and the suggested back used only when no own message was written.
  const lib = teaser.card_copy ?? null;
  const libFront = lib?.front && (lib.front.headline?.[0] || lib.front.kicker) ? lib.front : null;
  const suggestion = lib?.back_suggestion?.trim() || null;
  // #24 (24 Nov 2026): the card front = Title / Main message (two lines) / Supporting text / Sender, all chosen and editable by the buyer.
  // Frozen on the Gift (card_copy.front); an older Gift without it shows the occasion's own texts in the same four parts.
  const toCard = (f) => ({ label: f.kicker ?? '', text: [f.headline?.[0], f.headline?.[1]].filter(Boolean).join('\n'), accent: null, closing: supportingOf(f) || null, personal: true });
  const occasionFront = oc && (oc.overline || oc.headline_black)
    ? toCard({ kicker: oc.overline, headline: [oc.headline_black, oc.headline_accent], closing: t.s1Description(name) })
    : null;
  const cardFront = libFront ? toCard(libFront) : null;
  // without a personal card there is no card front: the page then keeps the occasion's own heading
  const onCard = teaser.card_enabled !== false && !!(cardFront ?? occasionFront);
  return {
    self,
    // V9 section 13 (3 Dec 2026): the closed envelope says "Een cadeau voor jou" + "Van [naam]"; a plain purchase for yourself has no
    // sender, so its envelope only says "Een cadeau voor jezelf". `variant` is chosen by the caller (teaser.card_type, set by checkout).
    envelope: self
      ? { variant: 'gift', title: t.selfEnvelopeFrom, from: null }
      : { variant: teaser.card_type === 'invitation' ? 'invitation' : 'gift', title: envelopeTitle(teaser.card_type, locale), from: envelopeFrom(sender, locale) ?? t.from(sender) },
    front: self ? {
      overline: t.selfOverline, headlineBlack: t.selfHeadBlack, headlineAccent: t.selfHeadAccent, description: t.selfDescription,
      label: t.selfCardLabel, text: t.selfCardText, from: t.selfCardFrom, footer: t.selfFooter, ...(cardFront ? { ...cardFront, personal: false } : {}),
    } : {
      // the page above the card only says who it is for: every text on the front itself is the buyer's own (editable) card front
      overline: onCard ? t.forName(name) : oc?.overline,
      headlineBlack: onCard ? null : oc?.headline_black,
      headlineAccent: onCard ? null : oc?.headline_accent,
      description: onCard ? null : t.s1Description(name),
      label: oc?.preview_label, text: oc?.preview_text ?? '', ...(cardFront ?? occasionFront ?? {}), from: t.from(sender),
      footer: <>{name ? <>{t.forWord} <strong className="font-semibold text-navy">{name}</strong></> : t.forName(null)}{occasionName ? ` · ${occasionName}` : ''}</>,
    },
    back: self ? {
      overline: t.selfBackOverline, headlineBlack: t.selfBackBlack, headlineAccent: t.selfBackAccent, description: t.selfBackDescription,
      message: message ?? suggestion ?? t.selfNote, senderLabel: t.selfCardFrom, cardLabel: lib?.card_label ?? t.selfCardLabel,
    } : {
      overline: t.s2Overline(sender), headlineBlack: t.s2HeadBlack, headlineAccent: t.s2HeadAccent(name), description: t.s2Description,
      // the back without an own message: the frozen suggestion, else the occasion's own preview text and label (#24 default card)
      message: message ?? suggestion ?? oc?.preview_text ?? t.from(sender), senderLabel: sender,
      // 30 Nov 2026 (postcard back): the sender signs by hand under the message, as on the sender's own editor
      signature: message || suggestion || oc?.preview_text ? t.from(sender) : null,
      ...(lib?.card_label ? { cardLabel: lib.card_label } : !lib?.set_id && oc?.preview_label ? { cardLabel: oc.preview_label } : {}),
    },
    emoji: teaser.card_emoji || null,
    cardless: !self && teaser.card_enabled === false,
    icon: !self && occasion?.icon_asset ? { src: `/reveal/occasions/${occasion.icon_asset}`, alt: oc?.icon_alt ?? '', background: occasion.icon_background } : null,
  };
}

/** D03: asked once, only when a real video exists and was not opened yet. Both choices work; neither traps the recipient. */
function VideoAskDialog({ t, onWatch, onContinue }) {
  const firstRef = useRef(null);
  useEffect(() => { firstRef.current?.focus(); }, []);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-6 backdrop-blur-[2px]" data-testid="reveal-video-ask">
      <div role="alertdialog" aria-modal="true" aria-labelledby="reveal-video-ask-title" aria-describedby="reveal-video-ask-body" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">{t.videoAskOverline}</p>
        <h2 id="reveal-video-ask-title" className="mt-2 text-xl font-extrabold leading-snug text-navy">{t.videoAskTitle}</h2>
        <p id="reveal-video-ask-body" className="mt-2 text-sm leading-relaxed text-muted-foreground">{t.videoAskBody}</p>
        <div className="mt-5 space-y-2.5">
          <Button ref={firstRef} onClick={onWatch} className="h-12 w-full rounded-xl text-base font-semibold" data-testid="reveal-video-ask-watch">{t.videoAskWatch}</Button>
          <Button variant="outline" onClick={onContinue} className="h-12 w-full rounded-xl text-base font-semibold" data-testid="reveal-video-ask-continue">{t.videoAskContinue}</Button>
        </div>
      </div>
    </div>
  );
}

const WATCHED_KEY = (token) => `lg-reveal-video-watched-${token}`;

/** Watched state of the video message: remembered per link (sessionStorage) for the recipient, in memory for the sender preview. */
function useVideoDecision({ token, videoUrl, onPlayVideo, onProceed }) {
  const [watched, setWatched] = useState(() => {
    if (!token || typeof window === 'undefined') return false;
    try { return sessionStorage.getItem(WATCHED_KEY(token)) === '1'; } catch { return false; }
  });
  const [asking, setAsking] = useState(false);
  const askedRef = useRef(false);
  const markWatched = () => {
    setWatched(true);
    if (token) { try { sessionStorage.setItem(WATCHED_KEY(token), '1'); } catch { /* asks again after a reload at most */ } }
  };
  const play = (url) => { markWatched(); onPlayVideo?.(url); };
  const unwrap = () => {
    if (videoUrl && !watched && !askedRef.current) { askedRef.current = true; setAsking(true); return; }
    onProceed();
  };
  const dialogProps = {
    onWatch: () => { setAsking(false); play(videoUrl); },
    onContinue: () => { setAsking(false); onProceed(); },
  };
  return { play, unwrap, asking, dialogProps };
}

function CardScene({ token, teaser, locale, t, startAt, onCardReady, onProceed, onPlayVideo, testId }) {
  const copy = sceneCopy(teaser, teaser.occasion_reveal, locale, t);
  // A skipped personal card (Gift Flow V4.4) has no message or video: nothing to ask about.
  const videoUrl = teaser.card_enabled === false ? null : (teaser.video_message_url || null);
  const video = useVideoDecision({ token, videoUrl, onPlayVideo, onProceed });
  return (
    <Shell testId={testId}>
      <EnvelopeCardStage
        copy={copy}
        t={t}
        startAt={startAt}
        onCardReady={onCardReady}
        onUnwrap={video.unwrap}
        onPlayVideo={video.play}
        videoUrl={copy.cardless ? null : videoUrl}
        occasionIcon={copy.icon}
        emoji={copy.emoji}
        cardless={copy.cardless}
      />
      {video.asking && <VideoAskDialog t={t} {...video.dialogProps} />}
    </Shell>
  );
}

// ─── 4/4 Your Gift (static) ───────────────────────────────────────────────────
function StaticGiftStage({ token, teaser, full, locale, t, onViewVoucher, onReplay, showAccountPrompt, onCreateAccount, claimOutcome, shareSlot = null }) {
  const sender = senderOf(full ?? teaser, t);
  const name = (full?.recipient_name ?? teaser.recipient_name)?.trim() || null;
  const card = full?.voucher ? fromIssuedVoucher(full.voucher, locale) : null;
  const city = full?.location?.city?.name;
  const isValue = full?.type === 'value';
  const value = full?.value_cents ?? null;
  const balance = full?.balance_cents ?? value;
  const offerTitle = locale === 'en' ? full?.gift?.title_en || full?.gift?.title_nl : full?.gift?.title_nl || full?.gift?.title_en;
  const expiry = localizedDate(full?.expires_at, locale);
  return (
    <Shell testId="reveal-stage-4">
      <main className="flex flex-1 flex-col pt-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">{t.s4Overline}</p>
        <h1 className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight text-navy">{t.s4Head(name)}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{plainSelf(teaser) ? t.selfChosen : t.s4Description(sender)}</p>

        <div className="mt-6" data-testid="reveal-static-voucher">
          {!full ? (
            <Skeleton className="aspect-[1600/1009] w-full rounded-2xl" />
          ) : card ? (
            <VoucherCardFront card={card} locale={locale} className="overflow-hidden rounded-[5%] shadow-lg" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- an older Gift without a voucher payload: its own approved image
            <img src={resolveGiftImageUrl({ type: full.type, value_cents: full.value_cents, image_url: full.gift?.image_url })} alt="" className="aspect-[1600/1009] w-full rounded-2xl object-cover" />
          )}
        </div>

        {full && (
          <dl className="mt-5 divide-y divide-border/70 border-t border-border/70 text-sm" data-testid="reveal-gift-details">
            <div className="py-3 font-semibold text-navy" data-testid="reveal-business">{full.location?.name}{city ? ` · ${city}` : ''}</div>
            <div className="py-3 text-navy" data-testid="reveal-type">
              {isValue ? t.typeValue : t.typeOffer}
              {!isValue && offerTitle ? <span className="text-muted-foreground"> · {offerTitle}</span> : null}
            </div>
            {isValue && value != null && (
              <div className="flex items-center justify-between py-3 text-navy" data-testid="reveal-amount">
                <span className="font-semibold">{balance != null && balance < value ? t.balanceOf(formatEuro(balance), formatEuro(value)) : formatEuro(value)}</span>
                {full.status === 'partially_redeemed' && <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{t.partlyUsed}</span>}
              </div>
            )}
            {expiry && <div className="py-3 text-muted-foreground" data-testid="reveal-validity">{t.validUntil(expiry)}</div>}
          </dl>
        )}
        {/* Gebruik & Contact V2.6: "Zo gebruik je jouw Gift" (the method choice stays on this screen; the voucher / QR stays one tap away). */}
        {full && <UsageGuide guide={full.usage_guide} gift={full.gift} locale={locale} location={full.location} className="mt-6" testId="reveal-usage-guide" />}
        {/* Home Delivery (16 Nov 2026): request / status of the included delivery; renders nothing for a Gift without one. */}
        {full && full.type === 'offer' && token && <DeliveryRequestPanel token={token} locale={locale} />}
      </main>
      <div className="space-y-3 pt-6 text-center">
        <Button onClick={onViewVoucher} disabled={!full} className="h-12 w-full rounded-xl text-base font-semibold" data-testid="reveal-view-voucher">{t.viewVoucher}</Button>
        {/* 23 Nov 2026: Self Receive + Gift Reveal - the owner's Reveal-only link to share (rendered by RevealScreen). */}
        {shareSlot}
        {claimOutcome === 'saved' && (
          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><CheckCircle2 className="size-3.5 text-success" aria-hidden="true" />{t.saved}</p>
        )}
        {showAccountPrompt && (
          <button type="button" onClick={onCreateAccount} className="block w-full text-xs text-muted-foreground underline underline-offset-2" data-testid="reveal-create-account">{t.createAccount}</button>
        )}
        <button type="button" onClick={onReplay} className="block w-full text-xs text-muted-foreground underline underline-offset-2" data-testid="reveal-replay">{t.replay}</button>
      </div>
    </Shell>
  );
}

/**
 * @param props.teaser          safe teaser payload (occasion_reveal, opened, names, message, video)
 * @param props.full            full reveal payload or undefined (fetched only once `requestFull` was called)
 * @param props.fullError       the full fetch failed
 * @param props.requestFull     starts the full fetch (marks the Gift opened server-side for the recipient)
 * @param props.startAtGift     open page 4 directly (later visits, the post-login route)
 * @param props.forceReplay     ?replay=1: always start at page 1
 */
export function GiftRevealV10({ token, teaser, full, fullError, requestFull, refetchFull, locale, startAtGift, forceReplay, onViewVoucher, onPlayVideo, showAccountPrompt, onCreateAccount, claimOutcome, shareSlot = null }) {
  const t = C[locale === 'en' ? 'en' : 'nl'];
  const [stage, setStage] = useState(() => {
    if (forceReplay) return 1;
    if (startAtGift) return 4;
    const stored = typeof window === 'undefined' ? 0 : readStage(token);
    if (stored >= 3) return 4; // a reload during or after the box lands on the still page, never a second spin
    if (stored) return stored;
    return teaser.opened ? 4 : 1;
  });
  const voucherCard = useMemo(() => (full?.voucher ? fromIssuedVoucher(full.voucher, locale) : null), [full, locale]);

  useEffect(() => {
    writeStage(token, stage);
    if (stage >= 3) requestFull();
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- requestFull is a stable setter wrapper
  }, [stage, token]);

  // The box waits for the Gift; if it cannot load, page 4 shows the retry instead of a spin about nothing.
  const shown = stage === 3 && fullError ? 4 : stage;

  // One scene from envelope to card back: it is only remounted by a replay, never by moving from slide 1 to slide 2.
  const [sceneKey, setSceneKey] = useState(0);
  return (
    <div data-testid="gift-reveal-v10" data-stage={shown}>
      {/* V9 (3 Dec 2026): a Gift sent with an Invitation opens as that invitation (envelope -> front -> back), "Bekijk de Gift" -> the box */}
      {(shown === 1 || shown === 2) && teaser.invitation && (
        <InvitationRevealScene key={sceneKey} view={teaser.invitation} locale={locale} startAt={shown === 2 ? 'card' : 'envelope'} onReady={() => setStage(2)} onViewGift={() => setStage(3)} testId={`reveal-stage-${shown}`} />
      )}
      {(shown === 1 || shown === 2) && !teaser.invitation && (
        <CardScene
          key={sceneKey}
          token={token}
          teaser={teaser}
          locale={locale === 'en' ? 'en' : 'nl'}
          t={t}
          startAt={shown === 2 ? 'card' : 'envelope'}
          onCardReady={() => setStage(2)}
          onProceed={() => setStage(3)}
          onPlayVideo={onPlayVideo}
          testId={`reveal-stage-${shown}`}
        />
      )}
      {shown === 3 && (
        <Shell testId="reveal-stage-3-shell">
          <GiftBoxStage voucherCard={voucherCard} locale={locale} ready={!!full} onDone={() => setStage(4)} skipLabel={t.skip} />
        </Shell>
      )}
      {shown === 4 && (fullError && !full ? (
        <Shell testId="reveal-stage-4-error">
          <main className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
            <p className="text-sm text-muted-foreground">{t.loadError}</p>
            <Button variant="outline" onClick={() => refetchFull?.()}>{t.retry}</Button>
          </main>
        </Shell>
      ) : (
        <StaticGiftStage
          token={token}
          teaser={teaser}
          full={full}
          locale={locale}
          t={t}
          onViewVoucher={onViewVoucher}
          onReplay={() => { setSceneKey((k) => k + 1); setStage(1); }}
          showAccountPrompt={showAccountPrompt}
          onCreateAccount={onCreateAccount}
          claimOutcome={claimOutcome}
          shareSlot={shareSlot}
        />
      ))}
    </div>
  );
}

// ─── Sender preview (ONE MASTER 13 Nov 2026 §07 / R1-R4) ─────────────────────
/**
 * The same four recipient pages, driven by the sender's in-progress checkout draft instead of an issued Gift. Pages 1-3 are the real
 * recipient stages; page 3's 21-turn box only runs when `playKey` > 0 (explicit play / full run), otherwise it stands still. Page 4 shows
 * the selected Gift as the recipient will receive it, but never a code, QR, Gift ID, balance or expiry: those only exist after issue.
 *
 * @param props.slide          1..4 (controlled)
 * @param props.onSlideChange  (n) => void
 * @param props.teaser         draft in teaser shape: occasion_reveal, recipient_name, sender_name, personal_message, video_message_url
 * @param props.voucherCard    the selected Gift as a preview voucher (lib/voucher/model fromGiftPreview: no code / QR / expiry)
 * @param props.gift           { businessName, city, isValue, amountCents, offerTitle }
 * @param props.playKey        0 = box at rest; any new value replays the motion once
 * @param props.sceneRun       a new value replays the envelope on slide 1 (V16)
 */
export function GiftRevealPreview({ sceneRun = 0, slide, onSlideChange, teaser, voucherCard, gift, locale, playKey = 0, onPlayVideo }) {
  const loc = locale === 'en' ? 'en' : 'nl';
  const t = C[loc];
  return (
    <div data-testid="gift-reveal-preview" data-slide={slide}>
      {/* Slide 1 plays the envelope and hands over to slide 2 when the card stands; a tab click on 2 opens the card directly. */}
      {(slide === 1 || slide === 2) && teaser.invitation && (
        <InvitationRevealScene
          key={`inv-${sceneRun}`}
          view={teaser.invitation}
          locale={loc}
          startAt={slide === 2 ? 'card' : 'envelope'}
          onReady={() => onSlideChange(2)}
          onViewGift={() => onSlideChange(3)}
          testId={`reveal-preview-stage-${slide}`}
        />
      )}
      {(slide === 1 || slide === 2) && !teaser.invitation && (
        <CardScene
          key={slide === 1 ? `envelope-${sceneRun}` : 'card'}
          token={null}
          teaser={teaser}
          locale={loc}
          t={t}
          startAt={slide === 2 ? 'card' : 'envelope'}
          onCardReady={() => onSlideChange(2)}
          onProceed={() => onSlideChange(3)}
          onPlayVideo={onPlayVideo ?? (() => {})}
          testId={`reveal-preview-stage-${slide}`}
        />
      )}
      {slide === 3 && (
        <Shell testId="reveal-preview-stage-3">
          <GiftBoxStage key={playKey} voucherCard={voucherCard} locale={loc} ready={playKey > 0} onDone={() => { if (playKey > 0) onSlideChange(4); }} skipLabel={t.skip} />
        </Shell>
      )}
      {slide === 4 && (
        <Shell testId="reveal-preview-stage-4">
          <main className="flex flex-1 flex-col pt-8">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">{t.s4Overline}</p>
            <h1 className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight text-navy">{t.s4Head(teaser.recipient_name?.trim() || null)}</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">{plainSelf(teaser) ? t.selfChosen : t.s4Description(senderOf(teaser, t))}</p>
            <div className="mt-6" data-testid="reveal-preview-voucher">
              {voucherCard ? <VoucherCardFront card={voucherCard} locale={loc} className="overflow-hidden rounded-[5%] shadow-lg" /> : <Skeleton className="aspect-[1600/1009] w-full rounded-2xl" />}
            </div>
            <dl className="mt-5 divide-y divide-border/70 border-t border-border/70 text-sm" data-testid="reveal-preview-details">
              <div className="py-3 font-semibold text-navy">{gift.businessName}{gift.city ? ` · ${gift.city}` : ''}</div>
              <div className="py-3 text-navy">
                {gift.isValue ? t.typeValue : t.typeOffer}
                {!gift.isValue && gift.offerTitle ? <span className="text-muted-foreground"> · {gift.offerTitle}</span> : null}
              </div>
              {gift.isValue && gift.amountCents != null && <div className="py-3 font-semibold text-navy">{formatEuro(gift.amountCents)}</div>}
            </dl>
          </main>
        </Shell>
      )}
    </div>
  );
}
