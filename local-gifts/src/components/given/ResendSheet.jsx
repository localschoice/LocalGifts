'use client';

/**
 * gift.resend (spec §3, screen 054, mock 054_K18_Resend_Confirmation.png)
 * — TASK 28, Part B. Plain confirmation on an already-Sent gift — same
 * recipient, no email field (that's the SEPARATE Correct flow, built
 * inline in GivenDetailScreen's delivery-failed state, not here).
 *
 * Opens as a true overlay on top of Given Detail — direct user feedback:
 * this used to be a full page navigation away (blank flash, lost scroll).
 * Fixed the same way Discover's Filters/Location sheets already work:
 * `given/[instanceId]/@modal/(.)resend/page.js` intercepts this route
 * client-side and renders this component on top of the already-mounted
 * Detail page; this file itself is also the non-intercepted fallback
 * (hard load / shared link), rendered directly by `resend/page.js`. See
 * FiltersSheet.jsx's own header comment for the full pattern writeup.
 */
import { useRouter, useParams } from 'next/navigation';
import { useGivenDetailQuery, useResendDeliveryMutation } from '@/hooks/useGiven';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { User } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

// Local, self-contained dictionary — same pattern as RevealScreen.jsx and
// OnboardingProgressTracker.jsx. Deliberately NOT added to the central
// lib/i18n dictionary (parallel work is touching those files right now).
const COPY = {
  en: {
    title: 'Resend this Gift?',
    willResendTo: "We'll resend it to:",
    resendInfo: 'This sends the same Gift link and code. No new Gift is created.',
    resendError: 'Could not resend, please try again.',
    sending: 'Sending…',
    resendGift: 'Resend Gift',
    cancel: 'Cancel',
  },
  nl: {
    title: 'Dit cadeau opnieuw versturen?',
    willResendTo: 'We versturen het opnieuw naar:',
    resendInfo: 'Dit verstuurt dezelfde cadeaulink en code. Er wordt geen nieuw cadeau aangemaakt.',
    resendError: 'Opnieuw versturen is mislukt, probeer het nogmaals.',
    sending: 'Versturen…',
    resendGift: 'Cadeau opnieuw versturen',
    cancel: 'Annuleren',
  },
};

export function ResendSheet() {
  const { instanceId } = useParams();
  const router = useRouter();
  const { locale } = useLocalization();
  const copy = COPY[locale] ?? COPY.en;
  const { data, isLoading } = useGivenDetailQuery(instanceId);
  const mutation = useResendDeliveryMutation(instanceId);

  // router.back() — not a push — un-intercepts and restores the
  // already-mounted Given Detail page underneath (or, on the
  // non-intercepted fallback route, returns wherever real browser history
  // came from). Same dismissal FiltersSheet.jsx's own header comment
  // documents in full.
  function close() {
    router.back();
  }

  async function handleResend() {
    await mutation.mutateAsync(null); // no email = plain resend, not a correction
    close();
  }

  return (
    <Sheet open onOpenChange={(open) => { if (!open) close(); }}>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader>
          <SheetTitle className="text-lg font-bold">{copy.title}</SheetTitle>
        </SheetHeader>

        <SheetBody className="space-y-4 p-4">
          {isLoading || !data ? (
            <Skeleton className="h-20 w-full rounded-lg" />
          ) : (
            <>
              <div>
                <p className="text-xs font-medium text-muted-foreground">{copy.willResendTo}</p>
                <p className="mt-1 flex items-center gap-2 text-sm font-medium"><User className="size-4" /> {data.recipient_name}</p>
                {data.recipient_email && <p className="pl-6 text-sm text-muted-foreground">{data.recipient_email}</p>}
              </div>
              <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                {copy.resendInfo}
              </p>
              {mutation.isError && <p role="alert" className="text-xs text-destructive">{copy.resendError}</p>}
            </>
          )}
        </SheetBody>

        <SheetFooter className="space-y-2">
          <Button className="w-full" disabled={mutation.isPending || isLoading} onClick={handleResend}>
            {mutation.isPending ? copy.sending : copy.resendGift}
          </Button>
          <Button variant="outline" className="w-full" onClick={close}>{copy.cancel}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
