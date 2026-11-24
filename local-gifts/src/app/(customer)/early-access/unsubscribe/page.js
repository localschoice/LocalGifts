'use client';

/**
 * Review #30 - the unsubscribe link of an Early Access sign-up. Opening it (it carries the person's private token)
 * removes them from launch updates; no login needed.
 */
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { Check, Loader2, X } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { useLocalization } from '@/providers/LocalizationProvider';

function Inner() {
  const token = useSearchParams().get('token');
  const { t } = useLocalization();
  const [state, setState] = useState('working'); // working | done | bad

  useEffect(() => {
    let live = true;
    if (!token) { queueMicrotask(() => live && setState('bad')); return undefined; }
    lgCustomerApi.earlyAccessUnsubscribe(token).then(() => live && setState('done')).catch(() => live && setState('bad'));
    return () => { live = false; };
  }, [token]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-accent/50 to-background px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl bg-background p-8 text-center shadow-lg ring-1 ring-black/5">
        <Link href="/home" aria-label="LocalGifts, Home" className="mx-auto block w-fit"><Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={189} height={58} priority className="mx-auto block mix-blend-multiply" /></Link>
        <div className="mx-auto mt-6 flex size-12 items-center justify-center rounded-full bg-accent">
          {state === 'working' ? <Loader2 className="size-6 animate-spin text-primary" /> : state === 'done' ? <Check className="size-6 text-primary" strokeWidth={3} /> : <X className="size-6 text-primary" strokeWidth={3} />}
        </div>
        {state === 'done' && (<><h1 className="mt-4 text-xl font-bold text-navy">{t('cs.unsub.title', "You've been unsubscribed")}</h1><p className="mt-1 text-sm text-muted-foreground">{t('cs.unsub.body', "We won't send you any more launch updates.")}</p></>)}
        {state === 'bad' && (<><h1 className="mt-4 text-xl font-bold text-navy">{t('cs.unsub.bad_title', 'This link is not valid')}</h1><p className="mt-1 text-sm text-muted-foreground">{t('cs.unsub.bad_body', 'The unsubscribe link may be incorrect or already used.')}</p></>)}
        <Link href="/coming-soon" className="mt-6 inline-block text-sm font-semibold text-primary underline underline-offset-2">{t('cs.unsub.home', 'Back to LocalGifts')}</Link>
      </div>
    </main>
  );
}

export default function EarlyAccessUnsubscribePage() {
  return <Suspense fallback={null}><Inner /></Suspense>;
}
