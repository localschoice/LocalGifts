'use client';

/**
 * Rendered by src/app/redeem/layout.js when neither a full Supabase
 * session nor a valid Redeem PIN session exists — see that file's own doc
 * comment for the full architecture reasoning. Offers the two real entry
 * paths: sign in normally, or enter a Redeem PIN (only possible on a
 * device that has a `locationId` already remembered from a prior full
 * session — see below).
 *
 * Visual design adapted from the unified /sign-in page (direct user
 * request) — same gradient backdrop, elevated card and rounded-full CTA,
 * not a separately-invented look for this one screen.
 */
import { useState } from 'react';
import Link from 'next/link';
import { KeyRound, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Logo } from '@/components/shared/Logo';
import { useVerifyRedeemPin } from '@/hooks/useRedeem';
import { useRedeemPinStore } from '@/stores/redeemPinStore';
import { useLocationStore } from '@/stores/locationStore';

export function RedeemEntryGate() {
  const rememberedLocationId = useLocationStore((s) => s.locationId);
  const setPinSession = useRedeemPinStore((s) => s.setSession);
  const verifyPin = useVerifyRedeemPin();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(null);

  async function submitPin(e) {
    e.preventDefault();
    setError(null);
    try {
      const { token } = await verifyPin.mutateAsync({ locationId: rememberedLocationId, pin: pin.trim() });
      setPinSession(token, rememberedLocationId);
      // No navigation needed — the layout re-evaluates useRedeemAuth() on
      // this store update and switches to 'pin' mode content itself.
    } catch (err) {
      const code = err?.response?.data?.error;
      if (code === 'rate_limited') {
        setError(err.response.data.message || 'Too many attempts. Please wait before trying again.');
      } else if (code === 'invalid_pin') {
        setError('Invalid PIN.');
      } else {
        setError('Could not verify PIN. Please try again.');
      }
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-accent/50 to-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <Link href="/business/home" aria-label="LocalGifts Business, Home" className="mx-auto block w-fit" data-testid="business-logo-link">
            <Logo variant="business" />
          </Link>
          <h1 className="mt-4 text-2xl font-bold text-navy">Redeem</h1>
          <p className="mt-1 text-sm text-muted-foreground">Sign in to redeem Localgifts at this location.</p>
        </div>

        <div className="space-y-4 rounded-3xl bg-background p-6 shadow-lg ring-1 ring-black/5">
          {/* TASK 24: /business/sign-in is retired (redirects here anyway) — points
              straight at the real unified sign-in, with `next` so a real business
              account lands back in /business rather than the customer app. */}
          <Button render={<Link href="/sign-in?next=/business" />} nativeButton={false} size="lg" className="w-full rounded-full">
            <LogIn className="size-4" />
            Sign in normally
          </Button>

          <div className="flex items-center gap-3 text-xs font-medium text-muted-foreground">
            <span className="h-px flex-1 bg-border" /> {'or'} <span className="h-px flex-1 bg-border" />
          </div>

          {rememberedLocationId ? (
            <form onSubmit={submitPin} className="space-y-2">
              <label htmlFor="pin" className="flex items-center justify-center gap-1.5 text-sm font-semibold">
                <KeyRound className="size-3.5" /> Enter Redeem PIN
              </label>
              <Input
                id="pin"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                placeholder="6-digit PIN"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                className="h-11 rounded-xl border-transparent bg-muted text-center tracking-[0.3em] focus-visible:bg-background"
              />
              {error && (
                <p role="alert" className="text-center text-xs text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" variant="outline" disabled={verifyPin.isPending || pin.length < 4} size="lg" className="w-full rounded-full">
                {verifyPin.isPending ? 'Verifying…' : 'Unlock Redeem'}
              </Button>
            </form>
          ) : (
            <p className="text-center text-xs text-muted-foreground">
              This device hasn&apos;t been set up for PIN redemption yet. Sign in normally once to enable it here.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
