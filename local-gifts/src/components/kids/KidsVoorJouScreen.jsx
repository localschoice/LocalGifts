'use client';

/**
 * LocalGifts for Kids (phase 1) - P05 Voor jou (/kids/voor-jou). Phase 1 has no child profiles (client decision 10 Dec 2026: a safe public
 * catalogue used with an adult; profiles, parent gate and personal child data come in phase 2), so:
 *   - guest: the neutral intro "Make this world your own." with "Get started with a grown-up" (sign-in, back to this page);
 *   - signed-in adult: the greeting without a name, at most one module (a Gift still to unwrap -> Kids My Gifts) and exactly four tiles
 *     linking to the features that exist today: My wishes = Wishlist, My places = saved Places, My creations = invitations (the only
 *     creation type built; cards and surprise drafts come later), Special days = Gift Calendar. "For parents and carers" opens the
 *     adult profile (the family area and its gate are phase 2).
 * No questions, suggestions, marketing or behaviour-based content here (brief P05).
 */
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Heart, MapPin, Palette, CalendarHeart, Lock, ChevronRight, Gift, Smile } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { lgCustomerApi } from '@/services/customerApi';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { ChildModeSwap } from './child/ChildModeSwap';
import { ChildVoorJou } from './child/ChildVoorJou';

const TILES = [
  { key: 'wishes', href: '/favorites/wishlist', icon: Heart, tone: 'text-rose-500', title: 'kids.for_you.wishes', titleFb: 'My wishes', desc: 'kids.for_you.wishes_desc', descFb: "Things I'd love" },
  { key: 'places', href: '/favorites/places', icon: MapPin, tone: 'text-[var(--primary-text)]', title: 'kids.for_you.places', titleFb: 'My places', desc: 'kids.for_you.places_desc', descFb: "Places I'd love to go" },
  { key: 'creations', href: '/invites', icon: Palette, tone: 'text-violet-500', title: 'kids.for_you.creations', titleFb: 'My creations', desc: 'kids.for_you.creations_desc', descFb: 'Made by me' },
  { key: 'days', href: '/calendar', icon: CalendarHeart, tone: 'text-[var(--primary-text)]', title: 'kids.for_you.days', titleFb: 'Special days', desc: 'kids.for_you.days_desc', descFb: 'Days to look forward to' },
];

function Greeting({ title, subtitle }) {
  return (
    <div className="flex items-center gap-3" data-testid="kids-foryou-greeting">
      <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-accent text-[var(--primary-text)] ring-4 ring-background" aria-hidden="true">
        <Smile className="size-9" />
      </span>
      <div className="min-w-0">
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-foreground lg:text-4xl">{title}</h1>
        {subtitle && <p className="text-[15px] text-muted-foreground">{subtitle}</p>}
      </div>
    </div>
  );
}

function GuestIntro() {
  const { t } = useLocalization();
  return (
    <section className="flex flex-col gap-5 rounded-3xl bg-gradient-to-br from-accent to-background p-6 shadow-sm ring-1 ring-black/5 lg:p-10" data-testid="kids-foryou-guest">
      <Greeting title={t('kids.for_you.guest', 'Make this world your own.')} subtitle={t('kidsp.foryou.guest_body', 'Together with a grown-up you can keep your wishes, places and special days here.')} />
      <Link
        href={`/sign-in?next=${encodeURIComponent('/kids/voor-jou')}`}
        className="inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-full bg-primary px-6 text-base font-bold text-primary-foreground shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:w-fit"
        data-testid="kids-foryou-start"
      >
        {t('kids.for_you.start', 'Get started with a grown-up')} <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
    </section>
  );
}

/** The one optional module: a received Gift still to unwrap (same list + filter as Kids My Gifts). Hidden when there is none. */
function UnopenedModule() {
  const { t } = useLocalization();
  const received = useQuery({ queryKey: ['my-gifts', 'received', 'active'], queryFn: () => lgCustomerApi.myGifts({ tab: 'received', filter: 'active' }).then((r) => r.data) });
  const has = (received.data?.items ?? []).some((i) => i.role === 'received' && !i.revealed_at);
  if (!has) return null;
  return (
    <Link href="/kids/my-gifts" className="flex items-center gap-3 rounded-2xl bg-accent p-4 shadow-sm ring-1 ring-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="kids-foryou-module">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Gift className="size-6" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-extrabold leading-tight text-foreground">{t('kids.wallet.new', 'A surprise is waiting for you!')}</span>
        <span className="mt-0.5 block text-sm font-semibold text-[var(--primary-text)]">{t('kids.wallet.unwrap', 'Unwrap your gift')}</span>
      </span>
      <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}

/** Phase 2: in child mode the personal version (child/ChildVoorJou.jsx); guests and adults keep the phase-1 screen below. */
export function KidsVoorJouScreen() {
  return <ChildModeSwap child={<ChildVoorJou />}><PhaseOneVoorJou /></ChildModeSwap>;
}

function PhaseOneVoorJou() {
  const { t } = useLocalization();
  const { session, loading } = useCustomerAuth();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pb-24 pt-4 lg:max-w-4xl lg:gap-7 lg:px-8 lg:pt-8" data-testid="kids-foryou">
      {loading && <Skeleton className="h-48 w-full rounded-3xl" />}
      {!loading && !session && <GuestIntro />}
      {!loading && session && (
        <>
          <Greeting title={t('kidsp.foryou.hello', 'Hi there!')} subtitle={t('kids.for_you.subtitle', 'This is your world.')} />
          <UnopenedModule />
          <nav aria-label={t('kids.nav.for_you', 'For you')} className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" data-testid="kids-foryou-tiles">
            {TILES.map(({ key, href, icon: Icon, tone, title, titleFb, desc, descFb }) => (
              <Link
                key={key}
                href={href}
                className="flex min-h-[132px] flex-col items-center justify-center gap-2 rounded-2xl bg-card p-3 text-center shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                data-testid={`kids-foryou-${key}`}
              >
                <Icon className={cn('size-9', tone)} strokeWidth={2} aria-hidden="true" />
                <span className="text-[15px] font-extrabold leading-tight text-foreground">{t(title, titleFb)}</span>
                <span className="text-xs leading-snug text-muted-foreground">{t(desc, descFb)}</span>
              </Link>
            ))}
          </nav>
          <Link href="/profile" className="flex items-center gap-3 rounded-2xl bg-muted/60 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="kids-foryou-parent">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-background text-foreground"><Lock className="size-5" aria-hidden="true" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold text-foreground">{t('kids.common.parent', 'For parents and carers')}</span>
              <span className="block text-xs text-muted-foreground">{t('kidsp.foryou.parent_desc', 'Your account and settings.')}</span>
            </span>
            <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
          </Link>
        </>
      )}
    </div>
  );
}
