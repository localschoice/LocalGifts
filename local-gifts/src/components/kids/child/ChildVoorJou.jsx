'use client';

/**
 * LocalGifts for Kids phase 2 - P05 For you in child mode: avatar + "Hoi {nickname}!", at most one personal module (ChildPersonalModule)
 * and exactly four tiles (My wishes, My places, My creations, Special days). My Gifts is not repeated here. The parent entry at the
 * bottom goes through the parent gate (manage_wishes -> the child's page in My family). No questions, ads or behaviour-based content.
 */
import Link from 'next/link';
import { Heart, MapPin, Palette, CalendarHeart, Lock, ChevronRight } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useChildMode } from '@/hooks/useChildMode';
import { useParentGate } from '@/components/kids/ParentGate';
import { Skeleton } from '@/components/ui/skeleton';
import { ChildAvatar } from './ChildAvatar';
import { ChildPersonalModule } from './ChildPersonalModule';

const TILES = [
  { key: 'wishes', href: '/kids/voor-jou/wishes', icon: Heart, tone: 'text-rose-500', title: 'kids.for_you.wishes', titleFb: 'My wishes', desc: 'kids.for_you.wishes_desc', descFb: "Things I'd love" },
  { key: 'places', href: '/kids/voor-jou/places', icon: MapPin, tone: 'text-[var(--primary-text)]', title: 'kids.for_you.places', titleFb: 'My places', desc: 'kids.for_you.places_desc', descFb: "Places I'd love to go" },
  { key: 'creations', href: '/kids/voor-jou/creations', icon: Palette, tone: 'text-violet-500', title: 'kids.for_you.creations', titleFb: 'My creations', desc: 'kids.for_you.creations_desc', descFb: 'Made by me' },
  // Special days: the Kids calendar arrives in phase 3; until then the tile is shown as "coming soon" (a link to /calendar would leave Kids
  // and open the parent gate)
  { key: 'days', href: null, soon: true, icon: CalendarHeart, tone: 'text-[var(--primary-text)]', title: 'kids.for_you.days', titleFb: 'Special days', desc: 'kids.for_you.days_desc', descFb: 'Days to look forward to' },
];

export function ChildVoorJou() {
  const { t } = useLocalization();
  const { child, loading } = useChildMode();
  const gate = useParentGate();
  const nickname = child?.nickname ?? '';

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pb-24 pt-4 lg:max-w-4xl lg:gap-7 lg:px-8 lg:pt-8" data-testid="kids-foryou" data-child-mode="">
      <div className="flex items-center gap-3" data-testid="kids-foryou-greeting">
        {loading || !child ? <Skeleton className="size-16 rounded-full" /> : <ChildAvatar avatarKey={child.avatar_key} nickname={nickname} />}
        <div className="min-w-0">
          {loading || !child
            ? <Skeleton className="h-8 w-40" />
            : <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-foreground lg:text-4xl" data-testid="kids-child-greeting">{t('kids.for_you.greeting', 'Hi {nickname}!').replace('{nickname}', nickname)}</h1>}
          <p className="text-[15px] text-muted-foreground">{t('kids.for_you.subtitle', 'This is your world.')}</p>
        </div>
      </div>
      <ChildPersonalModule />
      <nav aria-label={t('kids.nav.for_you', 'For you')} className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" data-testid="kids-foryou-tiles">
        {TILES.map(({ key, href, soon, icon: Icon, tone, title, titleFb, desc, descFb }) => soon ? (
          <div
            key={key}
            aria-disabled="true"
            className="relative flex min-h-[132px] flex-col items-center justify-center gap-2 rounded-2xl bg-card p-3 text-center opacity-80 shadow-sm ring-1 ring-black/5"
            data-testid={`kids-foryou-${key}`}
          >
            <span className="absolute right-2 top-2 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-[var(--primary-text)]">{t('kidsc.creations.soon_badge', 'Soon')}</span>
            <Icon className={`size-9 ${tone}`} strokeWidth={2} aria-hidden="true" />
            <span className="text-[15px] font-extrabold leading-tight text-foreground">{t(title, titleFb)}</span>
            <span className="text-xs leading-snug text-muted-foreground">{t(desc, descFb)}</span>
          </div>
        ) : (
          <Link
            key={key}
            href={href}
            className="flex min-h-[132px] flex-col items-center justify-center gap-2 rounded-2xl bg-card p-3 text-center shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            data-testid={`kids-foryou-${key}`}
          >
            <Icon className={`size-9 ${tone}`} strokeWidth={2} aria-hidden="true" />
            <span className="text-[15px] font-extrabold leading-tight text-foreground">{t(title, titleFb)}</span>
            <span className="text-xs leading-snug text-muted-foreground">{t(desc, descFb)}</span>
          </Link>
        ))}
      </nav>
      <button
        type="button"
        onClick={() => gate.request({ action: 'manage_wishes' })}
        className="flex w-full items-center gap-3 rounded-2xl bg-muted/60 p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        data-testid="kids-foryou-parent"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-background text-foreground"><Lock className="size-5" aria-hidden="true" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold text-foreground">{t('kids.common.parent', 'For parents and carers')}</span>
          <span className="block text-xs text-muted-foreground">{t('kidsc.foryou.parent_desc', 'Settings, family and management.')}</span>
        </span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
      </button>
    </div>
  );
}
