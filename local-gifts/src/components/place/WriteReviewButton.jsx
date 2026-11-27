'use client';

/**
 * Store Page "Schrijf een review" (client 27 Nov 2026, item 3), always shown on the Reviews tab. LocalGifts reviews stay verified:
 * signed out -> sign in and come back here; signed in -> the review form of a Gift used at this business
 * (GET /api/lg/locations/:id/review-access), or a short note when there is nothing to review (yet).
 */
import { useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { PenLine, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { lgCustomerApi } from '@/services/customerApi';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';

export function WriteReviewButton({ placeId, placeName }) {
  const { t } = useLocalization();
  const { session } = useCustomerAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  async function start() {
    setNote(null);
    const back = `${pathname}?tab=reviews`;
    if (!session) { router.push(`/sign-in?next=${encodeURIComponent(back)}`); return; }
    setBusy(true);
    try {
      const { data } = await lgCustomerApi.placeReviewAccess(placeId);
      if (data?.state === 'can_review' && data.review_token) { router.push(`/gifts/review/${data.review_token}`); return; }
      if (data?.state === 'sign_in') { router.push(`/sign-in?next=${encodeURIComponent(back)}`); return; }
      setNote(data?.state === 'reviewed'
        ? t('sp.reviews.already', 'You have already reviewed your Gift here. Thank you!')
        : t('sp.reviews.need_gift', 'You can write a review after using a LocalGifts Gift at {name}.').replace('{name}', placeName ?? ''));
    } catch {
      setNote(t('sp.reviews.error', 'This is not possible right now. Please try again later.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2" data-testid="place-write-review">
      <Button type="button" variant="outline" onClick={start} disabled={busy} className="w-full gap-1.5 rounded-full sm:w-auto" data-testid="place-write-review-button">
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <PenLine className="size-4" aria-hidden="true" />}
        {t('sp.reviews.write', 'Write a review')}
      </Button>
      {note && <p role="status" className="text-xs text-muted-foreground" data-testid="place-write-review-note">{note}</p>}
    </div>
  );
}
