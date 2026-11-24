'use client';

/**
 * Where a Google sign-in lands (the backend's redirect hop sends the browser here with the Supabase session in the
 * URL hash). Steps: take the session, let the backend create/recognise the account, then either send a NEW Google
 * account to the "Almost there" screen (language + Terms) or carry on exactly like a normal sign-in.
 */
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { supabase as customerSupabase } from '@/lib/supabase/client';
import { API_URL, readGoogleSignInState, clearGoogleSignInState } from '@/lib/auth/googleAuth';
import { checkBusinessAccount } from '@/lib/auth/businessAccountCheck';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useLocalization } from '@/providers/LocalizationProvider';

// One run per page load (Strict Mode runs effects twice in dev; the session in the URL is only valid to hand over once).
let handoff = null;

async function finishGoogleSignIn() {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(window.location.search);
  if (query.get('error') || hash.get('error')) return { ok: false };

  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');
  if (!accessToken || !refreshToken) return { ok: false };

  const { error: sessionError } = await customerSupabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  if (sessionError) return { ok: false };
  window.history.replaceState(null, '', window.location.pathname); // keep the tokens out of the address bar

  const saved = readGoogleSignInState();
  const res = await fetch(`${API_URL}/api/auth/google/session`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ access_token: accessToken, refresh_token: refreshToken, locale: saved.locale }),
  });
  if (!res.ok) return { ok: false };
  const body = await res.json();
  return { ok: true, needsTerms: !!body.needs_terms, next: saved.next ?? null };
}

function GoogleCallbackContent() {
  const router = useRouter();
  const { t } = useLocalization();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    handoff ??= finishGoogleSignIn();
    handoff.then(async (result) => {
      if (!result.ok) { handoff = null; setFailed(true); return; }
      if (result.needsTerms) { router.replace('/auth/almost-there'); return; }

      clearGoogleSignInState();
      const account = await checkBusinessAccount();
      if (account.status === 'business') { router.replace('/business'); return; }
      useDiscoverStore.getState().reset();
      router.replace(result.next && !result.next.startsWith('/business') ? result.next : '/discover');
    }).catch(() => { handoff = null; setFailed(true); });
  }, [router]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 text-center">
      <div className="w-full max-w-sm space-y-4">
        <Link href="/home" aria-label="LocalGifts, Home" className="mx-auto block w-fit">
          <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={216} height={66} priority className="block mix-blend-multiply" />
        </Link>
        {failed ? (
          <>
            <p data-testid="google-failed" className="text-sm font-medium">{t('auth.google.failed', 'We could not sign you in with Google.')}</p>
            <Link href="/sign-in" className="text-sm font-semibold text-primary underline underline-offset-2">{t('auth.google.back', 'Back to sign in')}</Link>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t('auth.google.signing_in', 'Signing you in…')}</p>
        )}
      </div>
    </div>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense>
      <GoogleCallbackContent />
    </Suspense>
  );
}
