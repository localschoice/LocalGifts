'use client';

/**
 * LocalGifts 1.0 section 11 + A1 - the recipient's card experience for a gift bought with a Gift Card. The card is the one that was bought:
 * theme and art come from the Gift's own content version, an older card keeps its drawn look:
 *   1. CardLanding      the CLOSED card (front cover: the title the buyer chose) + "Open your card"
 *   2. CardOpenedView   the card OPEN: the personal message (and optional video) on the left, the actual gift on the right, "View your gift"
 * "View your gift" then continues into the existing gift / redeem screen, unchanged. The gift itself is only fetched after the recipient
 * opens the card (the teaser never carries it), exactly like the earlier unwrap.
 */
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GiftCardFront } from '@/components/giftcard/GiftCardFront';
import { GiftCardInside } from '@/components/giftcard/GiftCardInside';

const COPY = {
  en: {
    from: (s) => `A gift from ${s}`,
    waiting: (n) => (n ? `Something special is waiting for you, ${n}.` : 'Something special is waiting for you.'),
    open: 'Open your card',
    noAccount: 'No account needed · Opens instantly',
    help: 'Need help?',
    someone: 'Someone special',
    watch: 'Watch the video message',
    view: 'View your gift',
  },
  nl: {
    from: (s) => `Een cadeau van ${s}`,
    waiting: (n) => (n ? `Er wacht iets bijzonders op je, ${n}.` : 'Er wacht iets bijzonders op je.'),
    open: 'Open je kaart',
    noAccount: 'Geen account nodig · Opent direct',
    help: 'Hulp nodig?',
    someone: 'Iemand speciaal',
    watch: 'Bekijk de videoboodschap',
    view: 'Bekijk je cadeau',
  },
};
const copyFor = (locale) => COPY[locale] ?? COPY.en;
const displaySender = (name, c) => (!name || name.includes('@') ? c.someone : name);

function Backdrop({ children }) {
  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center px-5 py-10">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-[#FBF1E6] to-background" />
      {children}
    </div>
  );
}

export function CardLanding({ teaser, locale, onOpen, opening }) {
  const c = copyFor(locale);
  const reduce = useReducedMotion();
  const card = teaser.card;
  return (
    <Backdrop>
      <div className="flex w-full max-w-sm flex-col items-center gap-5 text-center" data-testid="card-landing">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/localgifts-logo.svg" alt="LocalGifts" className="h-9 w-auto mix-blend-multiply" />
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary" data-testid="card-landing-from">{c.from(displaySender(teaser.sender_name, c))}</p>
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 24, rotate: -2 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 160, damping: 18 }}
          className="w-full max-w-[320px]"
        >
          <GiftCardFront theme={card.theme} title={card.title} subtitle={card.subtitle} artVersion={card.art_version} code={card.template_code} testId="card-landing-front" />
        </motion.div>
        <p className="text-lg font-bold text-navy">{c.waiting(teaser.recipient_name)}</p>
        <Button className="w-full" size="lg" disabled={opening} onClick={onOpen} data-testid="card-open">{c.open}</Button>
        <p className="text-xs font-semibold text-muted-foreground">{c.noAccount}</p>
        <Link href="/support" className="text-sm text-muted-foreground underline">{c.help}</Link>
      </div>
    </Backdrop>
  );
}

export function CardOpenedView({ data, locale, onViewGift, onPlayVideo }) {
  const c = copyFor(locale);
  const reduce = useReducedMotion();
  const gift = { ...data.gift, type: data.type, value_cents: data.value_cents, location: data.location };
  return (
    <Backdrop>
      <motion.div
        initial={reduce ? false : { opacity: 0, rotateX: 18, y: 20 }}
        animate={{ opacity: 1, rotateX: 0, y: 0 }}
        transition={{ type: 'spring', stiffness: 140, damping: 18 }}
        className="flex w-full max-w-3xl flex-col items-center gap-4"
        data-testid="card-opened"
      >
        <GiftCardInside
          recipientName={data.recipient_name}
          senderName={data.sender_name}
          message={data.personal_message}
          gift={gift}
          locale={locale}
          onViewGift={onViewGift}
          artVersion={data.card?.art_version}
          code={data.card?.template_code}
          videoSlot={data.video_message_url ? (
            <button type="button" onClick={() => onPlayVideo?.(data.video_message_url)} data-testid="card-play-video" className="flex min-h-11 items-center gap-2 self-start rounded-full bg-white px-4 text-sm font-semibold text-primary shadow-sm ring-1 ring-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <Play className="size-4 fill-current" aria-hidden="true" />
              {c.watch}
            </button>
          ) : null}
        />
      </motion.div>
    </Backdrop>
  );
}
