/**
 * A3 Store Page preview: the route, the real-status labels and the return keys. The route constant itself lives in onboardingRoute.js,
 * next to every other onboarding route.
 */
import { resolveGiftStepTarget, STORE_PREVIEW_ROUTE } from '@/lib/auth/onboardingRoute';

const STATUS_KEY = {
  draft: ['a3.status.draft', 'Draft'],
  in_review: ['a3.status.inReview', 'In review'],
  changes_required: ['a3.status.changesRequired', 'Changes required'],
  rejected: ['a3.status.rejected', 'Not approved'],
  approved_awaiting_payment: ['a3.status.approved', 'Approved'],
  paid_awaiting_activation: ['a3.status.awaitingActivation', 'Awaiting activation'],
};

/** The label for a stored status. Anything unrecognised stays "loading", never a guessed Draft or Live. */
export function storePreviewStatusLabel(status, t) {
  const [key, fallback] = STATUS_KEY[status] ?? ['a3.preview.statusUnknown', 'Loading status…'];
  return t(key, fallback);
}

// `?from=` carries only one of these keys, never a path or anything personal, so it cannot become an open redirect.
const RETURN_PATHS = {
  'gift-preview': '/business/gifts/create/preview',
  review: '/business/onboarding/review',
  activate: '/business/onboarding/activate',
};

export const RETURN_FOCUS_KEY = 'lg-store-preview-return-focus';

/** Fallback when the previous step is unknown: AuthGuard forwards this route to the business's real current step, whatever its status. */
export const ONBOARDING_ENTRY_ROUTE = '/business/onboarding/review';

export function storePreviewHref(pathname) {
  const from = Object.keys(RETURN_PATHS).find((key) => RETURN_PATHS[key] === pathname);
  return from ? `${STORE_PREVIEW_ROUTE}?from=${from}` : STORE_PREVIEW_ROUTE;
}

/** Where Back goes, or null when `from` is missing or unknown. The Gift maker's step 3 needs its wizard data, kept in sessionStorage. */
export function resolveStorePreviewReturn(from, { hasWizardDraft, readiness }) {
  const path = RETURN_PATHS[from];
  if (!path) return null;
  if (from === 'gift-preview' && !hasWizardDraft) return resolveGiftStepTarget(readiness);
  return path;
}
