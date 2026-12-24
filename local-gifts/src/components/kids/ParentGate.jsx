'use client';

/**
 * LocalGifts for Kids phase 2, P17 Parent gate: one compact sheet for every protected action in child mode.
 *
 * Security model (contract, Kids phase 2):
 *   - In child mode the device holds no adult Supabase session (it was signed out locally on entering child mode), only the opaque
 *     child-session token. A PIN was rejected: it would not be a full authentication and there is no adult session left to unlock.
 *   - request({ action, objectId }) first asks the server for a short-lived return intent (POST /api/lg/kids/child/intents, child token).
 *   - The adult then signs in with email + password (the existing CustomerAuthProvider sign-in), and the intent is resolved with that new
 *     adult session (POST /api/lg/me/family/intents/:id/resolve). The server checks that the child belongs to this adult, that the intent
 *     is unused and not expired, revokes the child session and returns the path to open. The path always comes from the server, never
 *     from the client.
 *   - Cancel closes the sheet: the child stays where they were, nothing is lost (the unused intent simply expires).
 *   - If the child session already expired, an adult can still sign in here and is taken to /profile/family.
 *   - A refused intent (403 not_your_child, 404, 409 used, 410 expired) after a real adult sign-in: message + /profile/family.
 *     A network / server failure leaves the device in child mode and signs the adult out locally again, so a child session never runs
 *     next to an adult credential.
 *
 * Exports: ParentGateProvider (mounted in the customer layout), useParentGate() -> { request({ action, objectId }), open },
 * PARENT_GATE_ACTIONS.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Lock, X } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { supabase } from '@/lib/supabase/client';
import { kidsChildApi } from '@/services/kidsChildApi';
import { clearChildSession, hasChildSession } from '@/lib/kids/childSession';
import { clearPersonalCaches } from '@/lib/kids/childModeCaches';

export const PARENT_GATE_ACTIONS = ['exit', 'checkout_draft', 'use_gift', 'manage_wishes', 'switch_profile', 'external_link'];

const FAMILY_PATH = '/profile/family';

// Action-specific copy (P17: not one generic "great idea" for every sensitive action). Catalogue keys where they exist.
const COPY = {
  exit: { title: ['kf.gate.exit_title', 'Back to regular LocalGifts?'], body: ['kf.gate.exit_body', 'A parent or carer signs in to leave the kids world.'] },
  checkout_draft: { title: ['kf.gate.checkout_title', 'Let’s continue together!'], body: ['kids.parent.checkout', 'Review the gift and complete payment.'] },
  use_gift: { title: ['kf.gate.use_title', 'Use it together'], body: ['kids.parent.redeem', 'View the gift and use the redemption code.'] },
  manage_wishes: { title: ['kf.gate.wishes_title', 'Look together'], body: ['kf.gate.wishes_body', 'A parent or carer can look at and manage the wishes.'] },
  switch_profile: { title: ['kf.gate.switch_title', 'Switch profile'], body: ['kids.parent.switch', 'Choose the profile you want to open.'] },
  external_link: { title: ['kf.gate.external_title', 'This leaves the kids world'], body: ['kf.gate.external_body', 'Ask your parent or carer to have a look with you.'] },
};

const ParentGateContext = createContext(null);

const statusOf = (err) => err?.response?.status ?? err?.status ?? null;
const codeOf = (err) => err?.response?.data?.error ?? null;

export function ParentGateProvider({ children }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { signIn } = useCustomerAuth();
  const { t } = useLocalization();
  const [gate, setGate] = useState(null); // { action, objectId, step: 'intro' | 'signin' }
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const intentRef = useRef(null); // Promise<{ intentId } | { expired: true } | { error }>

  const createIntent = useCallback((action, objectId) => {
    if (!hasChildSession()) return Promise.resolve({ expired: true });
    return kidsChildApi.createIntent(action, objectId)
      .then((r) => ({ intentId: r.data?.intent_id }))
      .catch((err) => {
        const s = statusOf(err);
        if (s === 401 || s === 404) return { expired: true };
        if (s === 429) return { error: 'locked' };
        return { error: 'failed' };
      });
  }, []);

  const request = useCallback(({ action, objectId } = {}) => {
    const a = PARENT_GATE_ACTIONS.includes(action) ? action : 'exit';
    intentRef.current = createIntent(a, objectId);
    setEmail(''); setPassword(''); setError(null); setBusy(false);
    setGate({ action: a, objectId: objectId ?? null, step: 'intro' });
  }, [createIntent]);

  const close = useCallback(() => {
    if (busy) return;
    setGate(null); setPassword(''); setError(null);
  }, [busy]);

  const finish = useCallback((path) => {
    clearChildSession();
    clearPersonalCaches(queryClient);
    setGate(null); setPassword(''); setBusy(false);
    router.replace(path);
  }, [queryClient, router]);

  const signOutLocal = () => supabase.auth.signOut({ scope: 'local' }).catch(() => {});

  const submit = async (e) => {
    e.preventDefault();
    if (busy || !gate) return;
    if (!email.trim() || !password) { setError(t('kf.gate.missing', 'Enter an email address and password.')); return; }
    setBusy(true); setError(null);
    let intent = await intentRef.current;
    if (intent?.error === 'locked') { setBusy(false); setError(t('kids.parent.locked', 'Too many attempts. Try again later or use account recovery.')); return; }
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setBusy(false);
      setPassword('');
      setError(statusOf(err) === 429
        ? t('kids.parent.locked', 'Too many attempts. Try again later or use account recovery.')
        : t('kids.parent.failed', 'That didn’t work. Please try again.'));
      return;
    }
    // Adult signed in. Resolve the return intent: the server checks it and builds the path.
    try {
      if (intent?.error) intent = await createIntent(gate.action, gate.objectId);
      if (intent?.expired) { finish(FAMILY_PATH); return; }
      if (!intent?.intentId) throw new Error('no_intent');
      let path;
      try {
        path = (await kidsChildApi.resolveIntent(intent.intentId)).data?.path;
      } catch (err) {
        // 403 not_your_child, 404 unknown, 409 intent_used, 410 intent_expired: a real adult has signed in, so they continue in their own
        // My family with a clear message (the server did not revoke the child session; it simply expires there).
        const s = statusOf(err);
        if ([403, 404, 409, 410].includes(s)) {
          toast.error(s === 403 || codeOf(err) === 'not_your_child'
            ? t('kf.gate.not_parent', 'This account does not manage this child profile.')
            : t('kf.gate.intent_gone', 'This step has expired. You are now signed in to My family.'));
          finish(FAMILY_PATH);
          return;
        }
        throw err;
      }
      // Only a same-origin app path from the server is followed.
      finish(typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') ? path : FAMILY_PATH);
    } catch {
      // Network / server failure: the device stays in child mode, so the adult credential is dropped again.
      await signOutLocal();
      setBusy(false);
      setPassword('');
      setError(t('kids.parent.failed', 'That didn’t work. Please try again.'));
    }
  };

  const value = useMemo(() => ({ request, open: !!gate }), [request, gate]);
  const copy = gate ? COPY[gate.action] : null;

  return (
    <ParentGateContext.Provider value={value}>
      {children}
      <Sheet open={!!gate} onOpenChange={(o) => { if (!o) close(); }}>
        {/* Rendered in a portal: carries the Kids theme itself, the gate is shown in the child's world. */}
        <SheetContent className="theme-kids" data-testid="parent-gate" data-action={gate?.action}>
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2 text-lg font-extrabold text-foreground">
              <Lock className="size-5 shrink-0 text-primary" aria-hidden="true" />
              <span data-testid="parent-gate-title">{copy ? t(...copy.title) : ''}</span>
            </SheetTitle>
            <button
              type="button"
              onClick={close}
              disabled={busy}
              aria-label={t('kids.common.close', 'Close')}
              className="flex size-11 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              data-testid="parent-gate-close"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </SheetHeader>
          <SheetBody className="px-5 pb-6">
            {gate?.step === 'intro' && (
              <div className="flex flex-col gap-4">
                <p className="text-[15px] text-foreground" data-testid="parent-gate-body">{copy ? t(...copy.body) : ''}</p>
                <p className="text-sm text-muted-foreground">{t('kids.parent.body', 'Ask your parent or carer to help you.')}</p>
                <button
                  type="button"
                  onClick={() => setGate((g) => ({ ...g, step: 'signin' }))}
                  className="flex min-h-12 items-center justify-center rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  data-testid="parent-gate-continue"
                >
                  {t('kids.parent.continue', 'Continue with a grown-up')}
                </button>
                <button
                  type="button"
                  onClick={close}
                  className="flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  data-testid="parent-gate-cancel"
                >
                  {t('kids.parent.back', 'Back to my world')}
                </button>
              </div>
            )}
            {gate?.step === 'signin' && (
              <form onSubmit={submit} className="flex flex-col gap-3" noValidate data-testid="parent-gate-form">
                <p className="text-[15px] font-semibold text-foreground">{t('kids.parent.verify', 'Confirm you’re the parent or carer.')}</p>
                <p className="text-sm text-muted-foreground">{t('kf.gate.signin_hint', 'Sign in with the parent or carer’s LocalGifts account.')}</p>
                <label className="flex flex-col gap-1 text-sm font-medium">
                  {t('kf.gate.email', 'Email address')}
                  <Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" data-testid="parent-gate-email" />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium">
                  {t('kf.gate.password', 'Password')}
                  <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" data-testid="parent-gate-password" />
                </label>
                {error && <p role="alert" className="text-sm font-medium text-destructive" data-testid="parent-gate-error">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="mt-1 flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  data-testid="parent-gate-submit"
                >
                  {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  {t('kids.parent.confirm', 'Confirm')}
                </button>
                <button
                  type="button"
                  onClick={close}
                  disabled={busy}
                  className="flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  data-testid="parent-gate-cancel"
                >
                  {t('kids.parent.back', 'Back to my world')}
                </button>
              </form>
            )}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </ParentGateContext.Provider>
  );
}

/** request({ action, objectId }) opens the gate; `open` is true while it is shown. Safe outside the provider (no-op). */
export function useParentGate() {
  return useContext(ParentGateContext) ?? { request: () => {}, open: false };
}
