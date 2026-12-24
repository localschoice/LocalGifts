'use client';

/**
 * Kids phase 2: "Open kids-wereld als {nickname}". The server issues an opaque child-session token (only its hash is stored there);
 * the token is kept on this device, the adult is signed out of Supabase LOCALLY (other devices stay signed in), every cached personal
 * response is dropped and the device opens /kids. From then on ChildModeGuard keeps it inside /kids/** until the parent gate.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { useLocalization } from '@/providers/LocalizationProvider';
import { supabase } from '@/lib/supabase/client';
import { kidsChildApi } from '@/services/kidsChildApi';
import { writeChildSession } from '@/lib/kids/childSession';
import { clearPersonalCaches } from '@/lib/kids/childModeCaches';
import { KIDS_HOME } from '@/lib/kids/world';
import { ChildAvatar } from './ChildAvatar';
import { familyErrorMessage, fill } from './useFamily';

export function EnterChildModeSheet({ open, onOpenChange, child }) {
  const { t } = useLocalization();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const nickname = child?.nickname ?? '';

  const enter = async () => {
    if (busy || !child) return;
    setBusy(true); setError(null);
    let session;
    try {
      session = (await kidsChildApi.startChildSession(child.id)).data;
      if (!session?.token) throw new Error('no_token');
    } catch (err) {
      setBusy(false);
      setError(err?.response ? familyErrorMessage(err, t) : t('kf.enter.error', 'The kids world could not be opened. Please try again.'));
      return;
    }
    writeChildSession({ token: session.token, expires_at: session.expires_at, child: session.child ?? { id: child.id, nickname: child.nickname, avatar_key: child.avatar_key, age_band: child.age_band } });
    // Local sign-out only: the adult's sessions on other devices are untouched; CustomerAuthProvider's listener drops its session state.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    clearPersonalCaches(queryClient);
    router.replace(KIDS_HOME);
  };

  return (
    <Sheet open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <SheetContent data-testid="enter-child-mode">
        <SheetHeader>
          <SheetTitle className="text-lg font-extrabold text-navy">{fill(t('kf.enter.title', 'Open the kids world for {nickname}?'), { nickname })}</SheetTitle>
          <button type="button" onClick={() => onOpenChange(false)} disabled={busy} aria-label={t('kids.common.close', 'Close')} className="flex size-11 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <X className="size-5" aria-hidden="true" />
          </button>
        </SheetHeader>
        <SheetBody className="flex flex-col gap-4 px-5 pb-6">
          <div className="flex items-center gap-3">
            <ChildAvatar avatarKey={child?.avatar_key} nickname={nickname} />
            <p className="text-sm text-foreground">{fill(t('kf.enter.body', 'You will be signed out on this device. {nickname} can explore safely. To leave the kids world, a parent signs in again.'), { nickname })}</p>
          </div>
          {error && <p role="alert" className="text-sm font-medium text-destructive" data-testid="enter-child-mode-error">{error}</p>}
          <button type="button" onClick={enter} disabled={busy} className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" data-testid="enter-child-mode-confirm">
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {t('kf.enter.confirm', 'Open kids world')}
          </button>
          <button type="button" onClick={() => onOpenChange(false)} disabled={busy} className="flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            {t('kids.common.cancel', 'Cancel')}
          </button>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
