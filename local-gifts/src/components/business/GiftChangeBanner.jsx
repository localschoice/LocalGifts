'use client';

/**
 * Pre-launch QA fix (point 7, "Material changes after approval") — the
 * Gift-side counterpart of ProfileChangeBanner.jsx. Once a Gift is LIVE and
 * PUBLISHED, a change to a material field (price/value/category/terms/
 * validity) must be approved by an admin before it actually takes effect.
 * The business is NEVER blocked — the Gift keeps selling under its OLD
 * approved terms (the real `gifts` row is untouched until an admin
 * approves) while this banner keeps them informed of exactly where that
 * change stands, same 4-state shape as ProfileChangeBanner.jsx:
 *
 *   pending            — "Your Gift changes are pending review."
 *   changes_requested  — admin asked for something specific first.
 *   rejected           — shown once, dismissible.
 *   approved           — shown once, dismissible.
 *
 * Rendered alongside ProfileChangeBanner.jsx in AuthGuard.jsx (a genuinely
 * separate lifecycle — a business can have a pending profile change AND a
 * pending Gift change at the same time, on different fields entirely).
 */
import { motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Clock, X } from 'lucide-react';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useGiftChangeRequest, useDismissGiftChangeRequest } from '@/hooks/useGifts';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// Same "only show a human-readable value for the simple fields" posture as
// ProfileChangeBanner.jsx's own READABLE_FIELD_LABELS. Keys here are i18n
// dictionary keys/fallbacks (resolved via t() inside the component), not
// plain display strings — see describeProposedFields below.
const READABLE_FIELD_KEYS = {
  price_cents: ['gifts.changeBanner.fieldPrice', 'Price'],
  value_cents: ['gifts.changeBanner.fieldValue', 'Value'],
  validity_days: ['gifts.changeBanner.fieldValidityDays', 'Validity (days)'],
  end_date: ['gifts.changeBanner.fieldEndDate', 'End date'],
};

// Named without a value: long text, lists and photos do not fit a banner line. Several columns can be one line.
const FIELD_GROUP_KEYS = {
  title_nl: ['gifts.changeBanner.fieldTitle', 'Name'],
  title_en: ['gifts.changeBanner.fieldTitle', 'Name'],
  description_nl: ['gifts.changeBanner.fieldDescription', 'Description'],
  description_en: ['gifts.changeBanner.fieldDescription', 'Description'],
  images: ['gifts.changeBanner.fieldPhotos', 'Photos'],
  image_url: ['gifts.changeBanner.fieldPhotos', 'Photos'],
  inclusions: ['gifts.changeBanner.fieldInclusions', "What's included"],
  type: ['gifts.changeBanner.fieldType', 'Gift type'],
  is_flexible_value: ['gifts.changeBanner.fieldFlexible', 'Flexible value'],
  flexible_markup_cents: ['gifts.changeBanner.fieldFlexible', 'Flexible value'],
  reference_value_cents: ['gifts.changeBanner.fieldReference', 'Reference value'],
};

function formatFieldValue(key, value) {
  if (value == null) return '—';
  if (key === 'price_cents' || key === 'value_cents') return `€${(value / 100).toFixed(2)}`;
  return String(value);
}

export function describeProposedFields(proposed, t) {
  if (!proposed) return [];
  const lines = [];
  for (const [key, value] of Object.entries(proposed)) {
    const readable = READABLE_FIELD_KEYS[key];
    if (readable) lines.push(`${t(readable[0], readable[1])}: ${formatFieldValue(key, value)}`);
  }
  const groups = Object.keys(proposed).filter((k) => !READABLE_FIELD_KEYS[k]).map((k) => FIELD_GROUP_KEYS[k] ?? ['gifts.changeBanner.fieldOther', 'Category or terms']);
  return [...lines, ...new Set(groups.map(([key, fallback]) => t(key, fallback)))];
}

export function GiftChangeBanner() {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data: request } = useGiftChangeRequest(locationId);
  const dismiss = useDismissGiftChangeRequest(locationId);

  if (!request) return null;

  const fieldLines = describeProposedFields(request.proposed_fields, t);
  const isTerminal = request.status === 'approved' || request.status === 'rejected';
  const giftName = request.gift?.title_en || request.gift?.title_nl;

  return (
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
              {request.status === 'pending' && t('gifts.changeBanner.pendingTitle', 'Your Gift changes are pending review')}
              {request.status === 'changes_requested' && t('gifts.changeBanner.changesRequestedTitle', 'Changes requested')}
              {request.status === 'approved' && t('gifts.changeBanner.approvedTitle', 'Your Gift changes are now live')}
              {request.status === 'rejected' && t('gifts.changeBanner.rejectedTitle', 'Your Gift changes were rejected')}
            </p>
            <p className="text-xs font-medium text-muted-foreground/80">
              {giftName ? `${giftName} — ` : ''}
              {(request.status === 'pending' || request.status === 'changes_requested') &&
                t('gifts.changeBanner.pendingBody', 'stays on sale under its current terms until this is resolved.')}
              {request.status === 'approved' && t('gifts.changeBanner.approvedBody', 'The new terms you submitted are now what customers see and pay.')}
              {request.status === 'rejected' && t('gifts.changeBanner.rejectedBody', 'Keeps its current terms — nothing changed.')}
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
            aria-label={t('gifts.changeBanner.dismiss', 'Dismiss')}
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
