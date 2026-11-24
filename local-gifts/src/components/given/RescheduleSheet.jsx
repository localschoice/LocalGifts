'use client';

/**
 * gift.reschedule (spec §3, screen 055, mock 055_K19_Reschedule_Confirmation.png)
 * — TASK 28, Part D. Same date/time <input> pattern PersonaliseScreen.jsx
 * already established for "Send later" (native type="date"/"time",
 * combined to one ISO string) — reused, not reinvented. Future-time
 * validation client-side mirrors the server's own check (which is the
 * real backstop — see rescheduleGivenGift's doc comment); this is a UX
 * head-start, not the source of truth.
 *
 * Opens as a true overlay on top of Given Detail — see ResendSheet.jsx's
 * own header comment for the full intercepting-route pattern writeup
 * (`given/[instanceId]/@modal/(.)reschedule/page.js`).
 */
import { DeliveryBatchNote } from '@/components/shared/DeliveryBatchNote';
import { useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useGivenDetailQuery, useRescheduleMutation } from '@/hooks/useGiven';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { amsterdamLocalToUtcIso } from '@/lib/formatCustomer';
import { maxScheduleDate } from '@/lib/scheduleLimits';
import { useLocalization } from '@/providers/LocalizationProvider';

// Local, self-contained dictionary — same pattern as RevealScreen.jsx and
// OnboardingProgressTracker.jsx. Deliberately NOT added to the central
// lib/i18n dictionary (parallel work is touching those files right now).
const COPY = {
  en: {
    title: 'Reschedule Gift',
    dateLabel: 'Date',
    timeLabel: 'Time',
    timezoneNote: 'Europe/Amsterdam time',
    pastTimeError: 'That time has already passed, please pick a future time',
    tooFarError: 'You can schedule a delivery up to 3 months ahead',
    rescheduleError: 'Could not reschedule, please try again.',
    saving: 'Saving…',
    saveNewTime: 'Save new delivery time',
    cancel: 'Cancel',
  },
  nl: {
    title: 'Cadeau verzetten',
    dateLabel: 'Datum',
    timeLabel: 'Tijd',
    timezoneNote: 'Tijd in Europa/Amsterdam',
    pastTimeError: 'Dat tijdstip is al voorbij, kies een tijdstip in de toekomst',
    tooFarError: 'Je kunt een bezorging tot 3 maanden vooruit plannen',
    rescheduleError: 'Verzetten is mislukt, probeer het nogmaals.',
    saving: 'Opslaan…',
    saveNewTime: 'Nieuw bezorgtijdstip opslaan',
    cancel: 'Annuleren',
  },
};

/**
 * TASK 34, TIME-01 fix — was `new Date(\`${date}T${time}:00\`)`, browser-
 * local not Europe/Amsterdam; see `amsterdamLocalToUtcIso`'s own doc
 * comment in `formatCustomer.js` for the real bug this fixes (same class
 * of bug PersonaliseScreen.jsx's own "Send later" picker had).
 */
function combineScheduledAt(date, time) {
  return amsterdamLocalToUtcIso(date, time);
}

export function RescheduleSheet() {
  const { instanceId } = useParams();
  const router = useRouter();
  const { locale } = useLocalization();
  const copy = COPY[locale] ?? COPY.en;
  const { data, isLoading } = useGivenDetailQuery(instanceId);
  const mutation = useRescheduleMutation(instanceId);

  const initial = data?.scheduled_at ? new Date(data.scheduled_at) : null;
  const [date, setDate] = useState(() => (initial ? initial.toISOString().slice(0, 10) : ''));
  const [time, setTime] = useState(() => (initial ? initial.toISOString().slice(11, 16) : ''));

  function close() {
    router.back();
  }

  const iso = combineScheduledAt(date, time);
  const isPast = iso ? new Date(iso) < new Date() : false;
  const isTooFar = !!date && date > maxScheduleDate();

  async function handleSave() {
    if (!iso || isPast || isTooFar) return;
    await mutation.mutateAsync(iso);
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
            <Skeleton className="h-32 w-full rounded-lg" />
          ) : (
            <>
              <div className="space-y-1.5">
                <label htmlFor="rescheduleDate" className="text-sm font-medium">{copy.dateLabel}</label>
                <Input id="rescheduleDate" type="date" min={new Date().toISOString().slice(0, 10)} max={maxScheduleDate()} value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="rescheduleTime" className="text-sm font-medium">{copy.timeLabel}</label>
                <Input id="rescheduleTime" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </div>
              <p className="text-xs text-muted-foreground">{copy.timezoneNote}</p>
              <DeliveryBatchNote scheduledAt={iso} />
              {isPast && <p className="text-xs text-destructive">{copy.pastTimeError}</p>}
              {isTooFar && <p className="text-xs text-destructive">{copy.tooFarError}</p>}
              {mutation.isError && <p role="alert" className="text-xs text-destructive">{copy.rescheduleError}</p>}
            </>
          )}
        </SheetBody>

        <SheetFooter className="space-y-2">
          <Button className="w-full" disabled={!iso || isPast || isTooFar || mutation.isPending || isLoading} onClick={handleSave}>
            {mutation.isPending ? copy.saving : copy.saveNewTime}
          </Button>
          <Button variant="outline" className="w-full" onClick={close}>{copy.cancel}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
