'use client';

/**
 * Haarlem pilot Q04: the two no-login pages behind the links in the verification email. Both need an explicit tap (a mail scanner
 * opening the link must not confirm or unsubscribe anybody). Confirm: pending -> active. Unsubscribe: only this one business.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { Check, Loader2, Mail, X } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useLocalization } from '@/providers/LocalizationProvider';
import { consentCopy } from '@/lib/i18n/consent';

function Frame({ icon, children }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-accent/50 to-background px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl bg-background p-8 text-center shadow-lg ring-1 ring-black/5">
        <Link href="/home" aria-label="LocalGifts, Home" className="mx-auto block w-fit"><Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={189} height={58} priority className="mx-auto block mix-blend-multiply" /></Link>
        <div className="mx-auto mt-6 flex size-12 items-center justify-center rounded-full bg-accent">{icon}</div>
        {children}
      </div>
    </main>
  );
}

const BUTTON = 'mt-6 flex h-12 w-full items-center justify-center rounded-xl bg-primary px-4 text-base font-bold text-primary-foreground shadow-sm disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

function HomeLink({ t }) {
  return <Link href="/home" className="mt-6 inline-block text-sm font-semibold text-primary underline underline-offset-2">{t('cc.link.home')}</Link>;
}

function Bad({ t, expired }) {
  return (
    <Frame icon={<X className="size-6 text-primary" strokeWidth={3} />}>
      <h1 className="mt-4 text-xl font-bold text-navy" data-testid="consent-link-bad">{t(expired ? 'cc.confirm.expiredTitle' : 'cc.link.invalidTitle')}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t(expired ? 'cc.confirm.expiredBody' : 'cc.link.invalidBody')}</p>
      <HomeLink t={t} />
    </Frame>
  );
}

export function ConfirmConsentScreen() {
  const token = useSearchParams().get('token');
  const { locale } = useLocalization();
  const t = consentCopy(locale);
  const [state, setState] = useState(token ? 'ready' : 'bad'); // ready | working | done | bad | expired
  const [business, setBusiness] = useState('');

  async function confirm() {
    setState('working');
    try {
      const { data } = await lgCustomerApi.confirmContactConsent(token);
      setBusiness(data.business_name ?? '');
      setState('done');
    } catch (err) {
      setState(err?.response?.data?.error === 'expired' ? 'expired' : 'bad');
    }
  }

  if (state === 'bad' || state === 'expired') return <Bad t={t} expired={state === 'expired'} />;
  if (state === 'done') {
    return (
      <Frame icon={<Check className="size-6 text-primary" strokeWidth={3} />}>
        <h1 className="mt-4 text-xl font-bold text-navy" data-testid="consent-confirmed">{t('cc.q04.activeTitle', { business })}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('cc.confirm.doneBody')}</p>
        <HomeLink t={t} />
      </Frame>
    );
  }
  return (
    <Frame icon={<Mail className="size-6 text-primary" />}>
      <h1 className="mt-4 text-xl font-bold text-navy">{t('cc.confirm.title')}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t('cc.confirm.body')}</p>
      <button type="button" onClick={confirm} disabled={state === 'working'} className={BUTTON} data-testid="consent-confirm">
        {state === 'working' ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : t('cc.confirm.button')}
      </button>
    </Frame>
  );
}

export function UnsubscribeConsentScreen() {
  const token = useSearchParams().get('token');
  const { locale } = useLocalization();
  const t = consentCopy(locale);
  const [state, setState] = useState(token ? 'loading' : 'bad'); // loading | ready | working | done | bad
  const [business, setBusiness] = useState('');

  useEffect(() => {
    if (!token) return undefined;
    let live = true;
    lgCustomerApi.contactUnsubscribeInfo(token)
      .then(({ data }) => { if (!live) return; setBusiness(data.business_name ?? ''); setState(['withdrawn', 'expired'].includes(data.status) ? 'done' : 'ready'); })
      .catch(() => live && setState('bad'));
    return () => { live = false; };
  }, [token]);

  async function unsubscribe() {
    setState('working');
    try {
      await lgCustomerApi.contactUnsubscribe(token);
      setState('done');
    } catch {
      setState('bad');
    }
  }

  if (state === 'bad') return <Bad t={t} />;
  if (state === 'loading') return <Frame icon={<Loader2 className="size-6 animate-spin text-primary" />}><span className="sr-only">…</span></Frame>;
  if (state === 'done') {
    return (
      <Frame icon={<Check className="size-6 text-primary" strokeWidth={3} />}>
        <h1 className="mt-4 text-xl font-bold text-navy" data-testid="consent-unsubscribed">{t('cc.unsub.doneTitle')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('cc.unsub.doneBody', { business })}</p>
        <HomeLink t={t} />
      </Frame>
    );
  }
  return (
    <Frame icon={<Mail className="size-6 text-primary" />}>
      <h1 className="mt-4 text-xl font-bold text-navy">{t('cc.unsub.title', { business })}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t('cc.unsub.body', { business })}</p>
      <button type="button" onClick={unsubscribe} disabled={state === 'working'} className={BUTTON} data-testid="consent-unsubscribe">
        {state === 'working' ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : t('cc.unsub.button')}
      </button>
    </Frame>
  );
}
