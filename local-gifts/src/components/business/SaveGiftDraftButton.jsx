'use client';

/**
 * Task 1 (18 Nov 2026) "Concept opslaan" inside the existing Gift Maker (steps 1 and 2; step 3 keeps its own "Save as draft").
 *   - saves whatever is filled in so far, even with required fields still empty (the server stores status 'draft', never publishes);
 *   - the first save creates the Gift, every later save PATCHes that same Gift (its id is kept in the wizard store);
 *   - one request at a time (a double tap never creates two Gifts); success only after the server confirmed;
 *   - on failure the entered data stays in the form and the store, ready to retry;
 *   - after saving it lands on Gifts › Concepten, where "Verder bewerken" reopens this same Gift in the Gift Maker.
 * Not shown while onboarding is in progress (that flow has its own single-Gift save) or while editing a Gift that is not a draft
 * (a live Gift is never turned back into a draft; its edits keep going through the existing review route).
 */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useGiftWizardStore } from '@/stores/giftWizardStore';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { useCreateGift, useUpdateGift } from '@/hooks/useGifts';
import { buildDraftPayload } from '@/lib/giftPayload';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

/**
 * @param props.collect  () => ({ type, details?, rules? })  the current, unvalidated values of this step's form
 */
export function SaveGiftDraftButton({ collect, className = '' }) {
  const { t } = useBusinessLocalization();
  const router = useRouter();
  const { locationId } = useCurrentLocation();
  const { data: businessSession } = useBusinessSession();
  const editingGiftStatus = useGiftWizardStore((s) => s.editingGiftStatus);
  const createGift = useCreateGift(locationId);
  const updateGift = useUpdateGift(locationId);
  const inFlight = useRef(false);
  const saved = useRef(false);
  const [saving, setSaving] = useState(false);

  // Clear the wizard only once this step has really been left after a confirmed save, so the step's own "no type -> back to step 1"
  // guard can never pull the merchant back while the navigation to Concepten is under way.
  useEffect(() => () => { if (saved.current) useGiftWizardStore.getState().reset(); }, []);

  const onboardingInProgress = !!businessSession?.onboarding_status && businessSession.onboarding_status !== 'live';
  if (onboardingInProgress) return null;
  if (editingGiftStatus && editingGiftStatus !== 'draft') return null;

  async function save() {
    if (inFlight.current || !locationId) return;
    const current = collect();
    if (!current?.type) { toast.error(t('v2.draft.needType', 'Choose Value or Offer first.')); return; }
    inFlight.current = true;
    setSaving(true);
    const store = useGiftWizardStore.getState();
    if (store.type !== current.type) store.setType(current.type); // switching type starts the type-specific fields fresh
    if (current.details) useGiftWizardStore.getState().setDetails(current.details);
    if (current.rules) useGiftWizardStore.getState().setRules(current.rules);
    const { type, details, rules, editingGiftId, savedPayload } = useGiftWizardStore.getState();
    const payload = buildDraftPayload({ type, details, rules });
    try {
      const gift = editingGiftId
        ? await updateGift.mutateAsync({ giftId: editingGiftId, payload })
        : await createGift.mutateAsync(payload);
      // The Gift now exists: any further save of this wizard run updates it instead of creating another one.
      useGiftWizardStore.getState().markSaved(gift, savedPayload);
      saved.current = true;
      toast.success(t('v2.draft.saved', 'Draft saved. Find it under Gifts › Drafts.'));
      router.push('/business/gifts?tab=drafts');
    } catch (err) {
      inFlight.current = false;
      setSaving(false);
      const fieldErrors = err?.response?.data?.errors;
      const first = fieldErrors ? Object.values(fieldErrors)[0] : null;
      toast.error(first || err?.response?.data?.message || t('v2.draft.error', 'The draft could not be saved. Your input is kept: try again.'));
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      onClick={save}
      disabled={saving}
      aria-busy={saving}
      className={`h-12 gap-2 rounded-full font-bold ${className}`}
      data-testid="gift-save-draft"
    >
      {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
      {saving ? t('v2.draft.saving', 'Saving…') : t('v2.draft.save', 'Save draft')}
    </Button>
  );
}
