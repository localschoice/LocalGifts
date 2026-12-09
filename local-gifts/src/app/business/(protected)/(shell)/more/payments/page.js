'use client';

/**
 * Meer › Betalingen (Mollie Connect, client decisions 8 Dec 2026). The business links its own Mollie account (or creates one) and Gift
 * payments go straight to it; LocalGifts only keeps the Gift service fee (and the video fee) the customer pays. From the switch-over date a
 * business without a ready connection cannot be paid. Status, connect / create, refresh and disconnect all come from
 * BACKEND/controllers/mollieConnect.controller.js; the server is the real owner-only check, the role here only hides the buttons.
 * Mollie sends the browser back here with ?mollie=connected or ?mollie=error&reason=<code>: shown once as a toast, then the query is removed.
 * Also reachable during onboarding (approved_awaiting_payment / paid_awaiting_activation, see lib/auth/onboardingRoute.js), where the back
 * arrow returns to the Activate step instead of the More menu.
 */
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { toast } from 'sonner';
import { AlertCircle, CheckCircle2, Clock, ExternalLink, Link2, RefreshCw, Unlink, X } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useSession } from '@/hooks/useSession';
import { useMollieStatus, useStartMollieConnect, useSyncMollie, useDisconnectMollie } from '@/hooks/useMollieConnect';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { mollieDisplayState } from '@/lib/mollieConnect';

const MOLLIE_DASHBOARD = 'https://my.mollie.com/dashboard';
const METHOD_LABEL = { ideal: 'iDEAL', applepay: 'Apple Pay' };
const CALLBACK_REASONS = ['access_denied', 'invalid_state', 'token_exchange_failed', 'missing_code', 'mollie_error', 'unknown'];

const STATE_ICON = {
  not_connected: { Icon: Link2, tone: 'text-muted-foreground bg-muted' },
  needs_data: { Icon: AlertCircle, tone: 'text-warning bg-warning/15' },
  in_review: { Icon: Clock, tone: 'text-navy bg-muted' },
  setup_incomplete: { Icon: AlertCircle, tone: 'text-warning bg-warning/15' },
  error: { Icon: AlertCircle, tone: 'text-destructive bg-destructive/10' },
  ready: { Icon: CheckCircle2, tone: 'text-success bg-success/15' },
};

function formatSwitchDate(iso, locale) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(locale === 'en' ? 'en-GB' : 'nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Amsterdam' });
}

function errorCode(err) {
  return err?.response?.data?.code ?? err?.response?.data?.error ?? null;
}

export default function BusinessPaymentsPage() {
  const { t, locale } = useBusinessLocalization();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const isOwner = session?.role === 'owner';
  const onboarding = !!session?.onboarding_status && session.onboarding_status !== 'live';
  const { data: status, isLoading, isError, refetch } = useMollieStatus();
  const start = useStartMollieConnect();
  const sync = useSyncMollie();
  const disconnect = useDisconnectMollie();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState(null); // { kind: 'success' | 'error', text }
  const [startingFlow, setStartingFlow] = useState(null);

  // The outcome Mollie sent back: shown once, then removed from the address bar (a reload must not repeat it).
  const handledCallback = useRef(false);
  useEffect(() => {
    if (handledCallback.current) return;
    const outcome = searchParams.get('mollie');
    if (!outcome) return;
    handledCallback.current = true;
    if (outcome === 'connected') {
      toast.success(t('mc.cb.connected', 'Your Mollie account is linked.'), { id: 'mollie-callback', duration: 8000 });
      refetch();
    } else if (outcome === 'error') {
      const raw = searchParams.get('reason');
      const reason = CALLBACK_REASONS.includes(raw) ? raw : 'unknown';
      toast.error(t('mc.cb.error', 'Linking with Mollie did not work.'), { id: 'mollie-callback', duration: 12000, description: t(`mc.cb.reason.${reason}`, 'Something went wrong. Please try again.') });
    }
    router.replace('/business/more/payments', { scroll: false });
  }, [searchParams, router, t, refetch]);

  async function openMollie(flow) {
    setNotice(null);
    setStartingFlow(flow);
    try {
      const { url } = await start.mutateAsync(flow);
      if (!url) throw new Error('no_url');
      window.location.assign(url);
    } catch (err) {
      setStartingFlow(null);
      const code = errorCode(err);
      const text = code === 'owner_only'
        ? t('mc.ownerOnly', 'Only the owner can link or disconnect the Mollie account.')
        : code === 'create_account_not_available'
          ? t('mc.createUnavailable', 'Creating a Mollie account through LocalGifts is not available right now.')
          : code === 'connect_not_configured' || code === 'connect_not_available'
            ? t('mc.notConfigured', 'Linking with Mollie is not available yet.')
            : t('mc.startError', 'Mollie could not be opened. Please try again.');
      setNotice({ kind: 'error', text });
    }
  }

  async function onRefresh() {
    try {
      await sync.mutateAsync();
      toast.success(t('mc.refreshed', 'Status updated.'));
    } catch {
      toast.error(t('mc.refreshError', 'Refreshing did not work. Please try again.'));
    }
  }

  async function onDisconnect() {
    try {
      await disconnect.mutateAsync();
      setConfirmOpen(false);
      toast.success(t('mc.disconnect.done', 'Mollie account disconnected.'));
    } catch (err) {
      setConfirmOpen(false);
      toast.error(errorCode(err) === 'owner_only' ? t('mc.ownerOnly', 'Only the owner can link or disconnect the Mollie account.') : t('mc.disconnect.error', 'Disconnecting did not work. Please try again.'));
    }
  }

  const state = status ? mollieDisplayState(status) : null;
  const icon = state ? STATE_ICON[state] : null;
  const switchDate = status?.switch_at ? formatSwitchDate(status.switch_at, locale) : '';
  const switchText = !status || status.ready
    ? (status?.switch_at && !status.switch_active ? t('mc.switch.upcoming', 'From {date}, all Gift payments go through your own Mollie account.').replace('{date}', switchDate) : null)
    : status.switch_active
      ? t('mc.switch.activeNotReady', 'Customers can’t buy your Gifts right now, until your Mollie account is ready.')
      : status.switch_at
        ? t('mc.switch.upcomingNotReady', 'From {date}, customers can only buy your Gifts once your Mollie account is ready.').replace('{date}', switchDate)
        : null;
  const stateBody = state === 'setup_incomplete' && status?.last_error === 'profile_missing'
    ? t('mc.state.setup_incomplete.profile', '')
    : t(`mc.state.${state}.body`, '');
  const methods = (status?.methods_enabled ?? []).filter((m) => METHOD_LABEL[m]);
  const busy = start.isPending || !!startingFlow;

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader
        title={t('mc.title', 'Payments')}
        backHref={onboarding ? '/business/onboarding/activate' : '/business/more'}
        actions={status?.testmode ? <Badge variant="warning" data-testid="mollie-testmode">{t('mc.testmode', 'Test mode')}</Badge> : null}
      />
      <div className="space-y-4 p-4 pb-8">
        <p className="text-sm text-muted-foreground" data-testid="mollie-intro">{t('mc.intro', '')}</p>

        {notice && (
          <div
            role={notice.kind === 'error' ? 'alert' : 'status'}
            data-testid={`mollie-notice-${notice.kind}`}
            className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm font-medium ${notice.kind === 'error' ? 'bg-destructive/10 text-destructive' : 'bg-success/15 text-success'}`}
          >
            {notice.kind === 'error' ? <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
            <span className="flex-1">{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label={t('mc.close', 'Close')} className="-m-1 flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-black/5">
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {isLoading && <FormSkeleton />}
        {isError && !status && (
          <div role="alert" className="space-y-2 rounded-2xl border border-border bg-card p-4" data-testid="mollie-load-error">
            <p className="text-sm text-destructive">{t('mc.loadError', 'Your Mollie status could not be loaded.')}</p>
            <Button variant="outline" onClick={() => refetch()}>{t('mc.retry', 'Try again')}</Button>
          </div>
        )}

        {status && (
          <section className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm" data-testid="mollie-status-card" data-state={state}>
            <div className="flex items-start gap-3">
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${icon.tone}`}>
                <icon.Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-bold leading-snug text-navy" data-testid="mollie-state-title">{t(`mc.state.${state}.title`, '')}</h2>
                {stateBody && <p className="mt-0.5 text-sm text-muted-foreground" data-testid="mollie-state-body">{stateBody}</p>}
              </div>
            </div>

            {status.connected && (
              <dl className="divide-y divide-border rounded-xl bg-muted/40 px-3 text-sm">
                {status.organization_name && (
                  <div className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-muted-foreground">{t('mc.account', 'Mollie account')}</dt>
                    <dd className="min-w-0 truncate text-right font-semibold text-navy" data-testid="mollie-org">{status.organization_name}</dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-muted-foreground">{t('mc.methodsOn', 'Payment methods on')}</dt>
                  <dd className="flex flex-wrap justify-end gap-1" data-testid="mollie-methods">
                    {methods.length
                      ? methods.map((m) => <Badge key={m} variant="success">{METHOD_LABEL[m]}</Badge>)
                      : <span className="text-navy">{t('mc.methodsNone', 'None yet')}</span>}
                  </dd>
                </div>
              </dl>
            )}

            {state === 'ready' && status.last_error === 'refresh_failed' && (
              <p className="rounded-xl bg-warning/15 px-3 py-2 text-xs text-navy" data-testid="mollie-sync-warning">{t('mc.state.ready.syncWarning', '')}</p>
            )}

            {switchText && (
              <p className={`rounded-xl px-3 py-2 text-sm ${status.ready ? 'bg-muted/50 text-navy' : 'bg-destructive/10 font-semibold text-destructive'}`} data-testid="mollie-switch">
                {switchText}
              </p>
            )}

            <div className="flex flex-col gap-2">
              {!status.configured && (
                <p className="text-sm text-muted-foreground" data-testid="mollie-not-configured">{t('mc.notConfigured', 'Linking with Mollie is not available yet.')}</p>
              )}

              {state === 'not_connected' && status.configured && isOwner && (
                <>
                  <Button className="h-12 w-full text-[15px] font-bold" loading={startingFlow === 'connect'} disabled={busy} onClick={() => openMollie('connect')} data-testid="mollie-connect">
                    <Link2 className="size-4" aria-hidden="true" />{t('mc.connect', 'Link your Mollie account')}
                  </Button>
                  {status.create_account_available && (
                    <Button variant="outline" className="h-12 w-full text-[15px] font-bold" loading={startingFlow === 'create'} disabled={busy} onClick={() => openMollie('create')} data-testid="mollie-create">
                      {t('mc.create', 'Create a Mollie account')}
                    </Button>
                  )}
                </>
              )}

              {state === 'error' && status.configured && isOwner && (
                <Button className="h-12 w-full text-[15px] font-bold" loading={startingFlow === 'connect'} disabled={busy} onClick={() => openMollie('connect')} data-testid="mollie-reconnect">
                  <Link2 className="size-4" aria-hidden="true" />{t('mc.reconnect', 'Link again')}
                </Button>
              )}

              {(state === 'needs_data' || state === 'setup_incomplete') && (
                <Button
                  variant={state === 'needs_data' ? 'default' : 'outline'}
                  className="h-12 w-full text-[15px] font-bold"
                  render={<a href={MOLLIE_DASHBOARD} target="_blank" rel="noopener noreferrer" />}
                  nativeButton={false}
                  data-testid="mollie-dashboard"
                >
                  <ExternalLink className="size-4" aria-hidden="true" />{t('mc.openDashboard', 'Open Mollie dashboard')}
                </Button>
              )}

              {status.connected && (
                <Button variant="outline" className="h-11 w-full" loading={sync.isPending} onClick={onRefresh} data-testid="mollie-refresh">
                  {!sync.isPending && <RefreshCw className="size-4" aria-hidden="true" />}{t('mc.refresh', 'Refresh')}
                </Button>
              )}

              {!isOwner && session && (state === 'not_connected' || state === 'error' || status.connected) && (
                <p className="text-xs text-muted-foreground" data-testid="mollie-owner-only">{t('mc.ownerOnly', 'Only the owner can link or disconnect the Mollie account.')}</p>
              )}
            </div>

            {status.connected && isOwner && (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold text-destructive hover:bg-destructive/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-destructive/30"
                data-testid="mollie-disconnect"
              >
                <Unlink className="size-4" aria-hidden="true" />{t('mc.disconnect', 'Disconnect')}
              </button>
            )}
          </section>
        )}

        {status && <p className="text-xs text-muted-foreground">{t('mc.methodsNote', 'Customers pay with iDEAL or Apple Pay.')}</p>}
      </div>

      <DialogPrimitive.Root open={confirmOpen} onOpenChange={(next) => { if (!disconnect.isPending) setConfirmOpen(next); }}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/50" />
          <DialogPrimitive.Popup
            data-testid="mollie-disconnect-dialog"
            className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-background p-5 shadow-xl focus-visible:outline-none"
          >
            <DialogPrimitive.Title className="text-lg font-bold text-navy">{t('mc.disconnect.title', 'Disconnect your Mollie account?')}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="mt-2 text-sm text-navy">{t('mc.disconnect.body', '')}</DialogPrimitive.Description>
            <div className="mt-5 flex flex-col gap-2">
              <Button variant="destructive" className="h-auto min-h-10 w-full whitespace-normal py-2" loading={disconnect.isPending} onClick={onDisconnect} data-testid="mollie-disconnect-confirm">
                {t('mc.disconnect.confirm', 'Yes, disconnect')}
              </Button>
              <DialogPrimitive.Close
                render={<Button variant="ghost" className="h-auto min-h-10 w-full whitespace-normal py-2" disabled={disconnect.isPending} data-testid="mollie-disconnect-cancel" />}
              >
                {t('mc.disconnect.cancel', 'Cancel')}
              </DialogPrimitive.Close>
            </div>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
