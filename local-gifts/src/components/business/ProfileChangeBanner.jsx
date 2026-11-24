'use client';

/**
 * Direct client request (2026-09-16) — once a business is LIVE, a change
 * to an "important" detail (name/category/address/map location) must be
 * approved by an admin before it actually takes effect. The business is
 * NEVER blocked — it keeps operating fully live under its OLD identity
 * (the real `locations` row is untouched until an admin approves) while
 * this banner keeps them informed of exactly where that change stands:
 *
 *   pending            — "Your changes are pending review."
 *   changes_requested  — admin asked for something specific before they'll
 *                         approve it — shown verbatim, same as
 *                         OnboardingBanner.jsx's own `changes_requested_note`.
 *   rejected           — shown once, dismissible — after dismissing, the
 *                         banner disappears entirely and the business
 *                         continues under its old identity with no residue.
 *   approved           — shown once, dismissible — confirms the new
 *                         identity is now live.
 *
 * Same slim persistent-banner shape as OnboardingBanner.jsx (not a full-
 * screen block — a live business is never prevented from using the rest
 * of the app while this is pending), rendered alongside it in AuthGuard.jsx
 * rather than folded into it — this is a genuinely separate lifecycle
 * (ongoing, post-live) from the one-time pre-live onboarding review that
 * component covers.
 */
import { motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Clock, X } from 'lucide-react';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useProfileChangeRequest, useDismissProfileChangeRequest } from '@/hooks/useProfile';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// Only the fields worth showing a human-readable value for — the others
// (main_category_id, city_id, coordinates) are real columns but not
// something a merchant benefits from seeing as a raw id/lat-lng pair; they
// still count toward "what's under review", just summarized generically.
// Relocated to the real dictionary (`onboarding.profileChange.*`) — this
// file had no prior locale-branching at all (100% hardcoded English), so
// the Dutch side of each key below is newly written, not relocated.
const READABLE_FIELD_LABEL_KEYS = {
  name: ['onboarding.profileChange.fieldLabelName', 'Name'],
  category: ['onboarding.profileChange.fieldLabelCategory', 'Category'],
  address: ['onboarding.profileChange.fieldLabelAddress', 'Address'],
};

// Everything else on the review route, named by what the merchant recognises. Several columns can be one line (both descriptions, say).
const FIELD_GROUP_KEYS = {
  kvk_number: ['onboarding.profileChange.fieldLabelKvk', 'KVK number'],
  description_nl: ['onboarding.profileChange.fieldLabelDescription', 'Description'],
  description_en: ['onboarding.profileChange.fieldLabelDescription', 'Description'],
  why_selected_intro_nl: ['onboarding.profileChange.fieldLabelDescription', 'Description'],
  why_selected_intro_en: ['onboarding.profileChange.fieldLabelDescription', 'Description'],
  website: ['onboarding.profileChange.fieldLabelWebsite', 'Website'],
  contact: ['onboarding.profileChange.fieldLabelContact', 'Contact details'],
  social_links: ['onboarding.profileChange.fieldLabelContact', 'Contact details'],
  opening_hours: ['onboarding.profileChange.fieldLabelHours', 'Opening hours'],
  weekly_hours: ['onboarding.profileChange.fieldLabelHours', 'Opening hours'],
  images: ['onboarding.profileChange.fieldLabelPhotos', 'Photos'],
  image_meta: ['onboarding.profileChange.fieldLabelPhotos', 'Photos'],
  coordinates: ['onboarding.profileChange.otherFieldLabel', 'Map location details'],
  city_id: ['onboarding.profileChange.otherFieldLabel', 'Map location details'],
  main_category_id: ['onboarding.profileChange.otherFieldLabel', 'Map location details'],
};

function describeProposedFields(proposed, t) {
  if (!proposed) return [];
  const lines = [];
  for (const [key, value] of Object.entries(proposed)) {
    if (READABLE_FIELD_LABEL_KEYS[key]) lines.push(`${t(...READABLE_FIELD_LABEL_KEYS[key])}: "${value}"`);
  }
  const groups = Object.keys(proposed).filter((k) => !READABLE_FIELD_LABEL_KEYS[k]).map((k) => FIELD_GROUP_KEYS[k] ?? ['onboarding.profileChange.fieldLabelTags', 'Business characteristics']);
  return [...lines, ...new Set(groups.map(([key, fallback]) => t(key, fallback)))];
}

export function ProfileChangeBanner() {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data: request } = useProfileChangeRequest(locationId);
  const dismiss = useDismissProfileChangeRequest(locationId);

  if (!request) return null;

  const fieldLines = describeProposedFields(request.proposed_fields, t);
  const isTerminal = request.status === 'approved' || request.status === 'rejected';

  return (
    // motion.dev, direct user request (2026-09-22) — a real entrance
    // instead of appearing cold when a change request first exists.
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className="mx-4 mt-4 mb-2 sm:mx-auto sm:max-w-[calc(28rem-2rem)] rounded-2xl border border-border/50 bg-gradient-to-b from-primary/10 to-primary/5 px-4 py-3 shadow-sm backdrop-blur-md">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="hidden sm:flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary shadow-inner">
            {request.status === 'approved' ? <CheckCircle2 className="size-4" /> : request.status === 'rejected' ? <AlertCircle className="size-4" /> : <Clock className="size-4" />}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-navy">
              {request.status === 'pending' && t('onboarding.profileChange.pendingTitle', 'Your profile changes are pending review')}
              {request.status === 'changes_requested' && t('onboarding.profileChange.changesRequestedTitle', 'Changes requested')}
              {request.status === 'approved' && t('onboarding.profileChange.approvedTitle', 'Your profile changes are now live')}
              {request.status === 'rejected' && t('onboarding.profileChange.rejectedTitle', 'Your profile changes were rejected')}
            </p>
            <p className="text-xs font-medium text-muted-foreground/80">
              {/* Business always keeps its old identity live while pending/under review — said plainly so it never reads as "something is broken". */}
              {(request.status === 'pending' || request.status === 'changes_requested') &&
                t('onboarding.profileChange.pendingBody', 'Your business stays live with its current details until this is resolved.')}
              {request.status === 'approved' && t('onboarding.profileChange.approvedBody', 'The new details you submitted are now visible to customers.')}
              {request.status === 'rejected' && t('onboarding.profileChange.rejectedBody', 'Your business keeps its current details — nothing changed.')}
            </p>
            {fieldLines.length > 0 && (request.status === 'pending' || request.status === 'changes_requested') && (
              <ul className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
                {fieldLines.map((line) => <li key={line}>• {line}</li>)}
              </ul>
            )}
          </div>
        </div>
        {isTerminal && (
          <motion.button
            whileTap={{ scale: 0.9 }}
            type="button"
            onClick={() => dismiss.mutate(request.id)}
            disabled={dismiss.isPending}
            aria-label={t('onboarding.profileChange.dismiss', 'Dismiss')}
            className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted"
          >
            <X className="size-3.5" />
          </motion.button>
        )}
      </div>

      {request.status === 'changes_requested' && request.decision_note && (
        <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs font-medium text-destructive shadow-inner">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p className="leading-relaxed">{request.decision_note}</p>
        </div>
      )}
      {request.status === 'rejected' && request.decision_note && (
        <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs font-medium text-destructive shadow-inner">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p className="leading-relaxed">{request.decision_note}</p>
        </div>
      )}
    </motion.div>
  );
}
