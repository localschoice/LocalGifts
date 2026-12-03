'use client';

/**
 * Gift Reveal & Invite integration (client brief FINAL V9, 3 Dec 2026, section 7): the opening of a Gift-linked invitation. The existing
 * Invite Reveal (invitation envelope -> front -> back), and on the back "Bekijk de Gift" / "View the Gift", which opens the Gift presentation
 * directly, whatever the RSVP. Used by the Gift Reveal (recipient link, Reveal-only share link, the sender's preview) in place of the card
 * scene; the Gift itself (and who may redeem it) is decided by the page that renders this, never here.
 */
import Link from 'next/link';
import { Gift } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/shared/Logo';
import { dictionaries } from '@/lib/i18n';
import { InviteRevealStage } from './InviteRevealStage';

/** A t(key, fallback) bound to the Gift's own language (the Reveal follows the purchase locale, not the visitor's app language). */
export function tFor(locale) {
  const dict = dictionaries[locale === 'en' ? 'en' : 'nl'] ?? {};
  return (key, fallback) => dict[key] ?? fallback ?? key;
}

export function InvitationRevealScene({ view, locale, startAt = 'envelope', onReady, onViewGift, testId = 'invitation-reveal', t: tProp = null }) {
  const loc = locale === 'en' ? 'en' : 'nl';
  const t = tProp ?? tFor(loc);
  return (
    <div className="theme-light mx-auto flex min-h-dvh w-full max-w-md flex-col bg-white px-5 pb-[max(20px,env(safe-area-inset-bottom))]" data-testid={testId}>
      <header className="mb-4 flex justify-center border-b border-border/70 pb-4 pt-3">
        <Link href="/home" aria-label="LocalGifts, Home" className="inline-flex" data-logo-link=""><Logo /></Link>
      </header>
      <InviteRevealStage
        view={view}
        locale={loc}
        t={t}
        startAt={startAt}
        onReady={onReady}
        envelopeVariant="invitation"
        backAction={onViewGift ? (
          <Button onClick={onViewGift} className="h-12 w-full gap-2 rounded-xl text-base font-semibold" data-testid="invite-view-gift">
            <Gift className="size-4" aria-hidden="true" />{t('gi.view_gift', 'View the Gift')}
          </Button>
        ) : null}
      />
    </div>
  );
}
