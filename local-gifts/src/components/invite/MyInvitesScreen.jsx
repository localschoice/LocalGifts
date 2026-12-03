'use client';

/** Invite V1 03 "Mijn uitnodigingen" (via the Menu): Actief, Afgelopen and Geannuleerd, each invitation opens its own management page. */
import { useState } from 'react';
import Link from 'next/link';
import { CalendarDays, ChevronRight, MapPin, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useMyInvites } from '@/hooks/useInvites';
import { formatShortDate } from '@/lib/invite/model';
import { InviteCardFront } from './InviteCardFront';
import { InviteSignInGate } from './InviteFlow';

const TABS = ['active', 'past', 'cancelled'];

export function InviteThumb({ front }) {
  return <div className="w-16 shrink-0 overflow-hidden rounded-lg" aria-hidden="true"><InviteCardFront front={front} testId="invite-thumb" /></div>;
}

export function MyInvitesScreen() {
  const { t, locale } = useLocalization();
  const { session, loading } = useCustomerAuth();
  const [tab, setTab] = useState('active');
  const q = useMyInvites(!!session);

  if (loading) return <div className="space-y-3 p-4"><Skeleton className="h-24 w-full rounded-2xl" /></div>;
  if (!session) return <InviteSignInGate t={t} next="/invites" />;

  const all = q.data?.invites ?? [];
  const list = all.filter((i) => i.lifecycle === tab);
  const emptyKey = { active: ['inv.mine.empty_active', 'No active invitations yet.'], past: ['inv.mine.empty_past', 'No past invitations.'], cancelled: ['inv.mine.empty_cancelled', 'No cancelled invitations.'] }[tab];

  return (
    <div className="mx-auto w-full max-w-md px-4 pb-8 pt-4 md:max-w-2xl" data-testid="my-invites">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold">{t('inv.mine.title', 'My invitations')}</h1>
        <Button className="h-10 rounded-full px-4" render={<Link href="/invites/new" data-testid="my-invites-create" />} nativeButton={false}>
          <Plus className="size-4" aria-hidden="true" />{t('inv.mine.create', 'Create invitation')}
        </Button>
      </div>
      <div className="mt-4 flex gap-1 rounded-full bg-muted p-1" role="tablist">
        {TABS.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`h-9 flex-1 rounded-full text-sm font-semibold transition-colors ${tab === k ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground'}`} data-testid={`my-invites-tab-${k}`}>
            {t(`inv.mine.${k}`, k)} {all.filter((i) => i.lifecycle === k).length ? `(${all.filter((i) => i.lifecycle === k).length})` : ''}
          </button>
        ))}
      </div>

      {q.isLoading ? (
        <div className="mt-4 space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)}</div>
      ) : q.isError ? (
        <div className="mt-8 text-center" data-testid="my-invites-error">
          <p className="text-sm">{t('inv.manage.failed', 'Something went wrong. Please try again.')}</p>
          <Button variant="outline" className="mt-3 rounded-full" onClick={() => q.refetch()}>{t('inv.guest.retry', 'Try again')}</Button>
        </div>
      ) : list.length === 0 ? (
        <p className="mt-10 text-center text-sm text-muted-foreground" data-testid="my-invites-empty">{t(emptyKey[0], emptyKey[1])}</p>
      ) : (
        <ul className="mt-4 space-y-3" data-testid="my-invites-list">
          {list.map((inv) => (
            <li key={inv.id}>
              <Link href={`/invites/${inv.id}`} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 text-card-foreground hover:bg-muted" data-testid="my-invites-item">
                <InviteThumb front={inv.front} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{inv.title}</p>
                  {inv.kind === 'gift' && <p className="mt-0.5 inline-flex rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-primary" data-testid="my-invites-with-gift">{t('gi.manage.with_gift', 'With a Gift')}</p>}
                  {inv.event_date && <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="size-3.5" aria-hidden="true" />{formatShortDate(inv.event_date, locale)}{inv.start_time ? ` · ${inv.start_time}` : ''}</p>}
                  {(inv.place_name || inv.address) && <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="size-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{inv.place_name || inv.address}</span></p>}
                  {inv.rsvp_enabled && <p className="mt-1 text-xs font-semibold text-primary">{inv.totals.total === 1 ? t('inv.mine.responses_one', '1 response') : t('inv.mine.responses_n', '{n} responses').replace('{n}', inv.totals.total)}</p>}
                </div>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
