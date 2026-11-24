'use client';

/**
 * gift.cancel (spec §3, screen 053, mock 053_K17_Cancel_Confirmation.png)
 * — TASK 28, Part E. Copy matches the mock's own exact wording ("The Gift
 * stays in Given and can be sent later. This does not issue a refund.") —
 * confirmed against the real backend behavior before writing it: `status`
 * genuinely never changes on cancel (services/lg.customer.service.js:
 * cancelScheduledGivenGift), so this copy is accurate, not just borrowed.
 *
 * Opens as a true overlay on top of Given Detail — see ResendSheet.jsx's
 * own header comment for the full intercepting-route pattern writeup
 * (`given/[instanceId]/@modal/(.)cancel/page.js`).
 */
import { useRouter, useParams } from 'next/navigation';
import { useGivenDetailQuery, useCancelScheduleMutation } from '@/hooks/useGiven';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocalization } from '@/providers/LocalizationProvider';

// Local, self-contained dictionary — same pattern as RevealScreen.jsx and
// OnboardingProgressTracker.jsx. Deliberately NOT added to the central
// lib/i18n dictionary (parallel work is touching those files right now).
const COPY = {
  en: {
    title: 'Cancel scheduled delivery?',
    wontReceive: (name) => `${name} won't receive this Gift automatically.`,
    stayInfo: 'The Gift stays in Given and can be sent later. This does not issue a refund.',
    cancelError: 'Could not cancel, please try again.',
    cancelling: 'Cancelling…',
    cancelDelivery: 'Cancel delivery',
    keepScheduled: 'Keep scheduled',
  },
  nl: {
    title: 'Geplande bezorging annuleren?',
    wontReceive: (name) => `${name} ontvangt dit cadeau niet automatisch.`,
    stayInfo: 'Dit cadeau blijft bij Gegeven staan en kan later alsnog worden verstuurd. Er is geen terugbetaling.',
    cancelError: 'Annuleren is mislukt, probeer het nogmaals.',
    cancelling: 'Annuleren…',
    cancelDelivery: 'Bezorging annuleren',
    keepScheduled: 'Gepland houden',
  },
};

export function CancelScheduleSheet() {
  const { instanceId } = useParams();
  const router = useRouter();
  const { locale } = useLocalization();
  const copy = COPY[locale] ?? COPY.en;
  const { data, isLoading } = useGivenDetailQuery(instanceId);
  const mutation = useCancelScheduleMutation(instanceId);

  function close() {
    router.back();
  }

  async function handleCancel() {
    await mutation.mutateAsync();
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
              <p className="text-sm">{copy.wontReceive(data.recipient_name)}</p>
              <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                {copy.stayInfo}
              </p>
              {mutation.isError && <p role="alert" className="text-xs text-destructive">{copy.cancelError}</p>}
            </>
          )}
        </SheetBody>

        <SheetFooter className="space-y-2">
          <Button variant="outline" className="w-full text-destructive" disabled={mutation.isPending || isLoading} onClick={handleCancel}>
            {mutation.isPending ? copy.cancelling : copy.cancelDelivery}
          </Button>
          <Button className="w-full" onClick={close}>{copy.keepScheduled}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
