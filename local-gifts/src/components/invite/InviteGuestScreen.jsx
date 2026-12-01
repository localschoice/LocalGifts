'use client';

/**
 * Invite V1 02 "Ontvanger": the public invitation (no account). Opens with the Invite Reveal, then the optional RSVP, calendar, route and
 * Wishlist blocks. A cancelled invitation stays reachable through the same link and says so; responses are closed.
 */
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useLocalization } from '@/providers/LocalizationProvider';
import { usePublicInvite } from '@/hooks/useInvites';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { InviteExperience } from './InviteExperience';
import { InviteCardFront } from './InviteCardFront';

function Shell({ children }) {
  return (
    <main className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto w-full max-w-md px-5 pb-12 pt-4">
        <div className="mb-5 flex items-center justify-between">
          <Link href="/home" aria-label="LocalGifts, Home" className="inline-flex"><BrandLogo width="112px" /></Link>
          <CustomerLanguageToggle />
        </div>
        {children}
      </div>
    </main>
  );
}

export function InviteGuestScreen() {
  const { token } = useParams();
  const { t, locale } = useLocalization();
  const { data, isLoading, isError, error, refetch } = usePublicInvite(token);

  if (isLoading) {
    return (
      <Shell>
        <div className="space-y-4" data-testid="invite-guest-loading"><Skeleton className="mx-auto h-6 w-2/3" /><Skeleton className="aspect-[10/11] w-full rounded-2xl" /></div>
      </Shell>
    );
  }
  if (isError || !data) {
    const notFound = error?.response?.status === 404;
    return (
      <Shell>
        <div className="mt-16 flex flex-col items-center gap-3 text-center" data-testid={notFound ? 'invite-guest-not-found' : 'invite-guest-error'}>
          <h1 className="text-xl font-extrabold">{notFound ? t('inv.guest.not_found', 'This invitation could not be found.') : t('inv.guest.error', 'The invitation could not be loaded. Check your connection.')}</h1>
          {notFound && <p className="text-sm text-muted-foreground">{t('inv.guest.not_found_text', 'Check the link you received, or ask the host to send it again.')}</p>}
          {notFound
            ? <Button className="mt-2 rounded-full" render={<Link href="/home" />} nativeButton={false}>{t('inv.guest.discover', 'Discover LocalGifts')}</Button>
            : <Button className="mt-2 rounded-full" onClick={() => refetch()} data-testid="invite-guest-retry">{t('inv.guest.retry', 'Try again')}</Button>}
        </div>
      </Shell>
    );
  }
  if (data.lifecycle === 'cancelled') {
    return (
      <Shell>
        <div className="flex flex-col items-center text-center" data-testid="invite-guest-cancelled">
          <div className="w-full opacity-50 grayscale"><InviteCardFront front={data.front} testId="invite-cancelled-front" /></div>
          <h1 className="mt-5 text-xl font-extrabold">{t('inv.guest.cancelled_title', 'This invitation has been cancelled')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{data.sender_name ? t('inv.guest.cancelled_text', '{name} has cancelled this invitation.').replace('{name}', data.sender_name) : t('inv.guest.cancelled_text_anon', 'The host has cancelled this invitation.')}</p>
          <p className="mt-1 text-sm font-semibold">{data.title}</p>
        </div>
      </Shell>
    );
  }
  return (
    <Shell>
      <InviteExperience view={data} locale={locale} t={t} token={token} />
      <p className="mt-8 text-center text-xs text-muted-foreground">{t('inv.guest.made_with', 'Made with LocalGifts. Free and without an account for guests.')}</p>
    </Shell>
  );
}
