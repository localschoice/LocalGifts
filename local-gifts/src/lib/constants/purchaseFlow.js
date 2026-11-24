// Universal Purchase Flow (client brief 23 Nov 2026). Display values only: the server computes and validates every price
// (BACKEND/constants/localgifts.js LG_GIFT_SERVICE_FEE_CENTS / LG_VIDEO_FEE_CENTS, lg.checkout.service.js resolveCheckoutFees).
export const GIFT_SERVICE_FEE_CENTS = 199;
export const GIFT_SERVICE_VIDEO_FEE_CENTS = 99;
// The choice made in the purchase popup: guided = 2A occasion -> 2B card, editor = the existing Gift Editor, none = without Gift Reveal.
export const PERSONALISATION_FLOWS = ['guided', 'editor', 'none'];
export const isFlow = (v) => PERSONALISATION_FLOWS.includes(v);

/**
 * The checkout steps of one purchase journey (brief section 4: "only display steps relevant to the selected journey; skipped steps must
 * not appear as incomplete requirements"). Keys match PersonaliseScreen's sub-steps; 'review' is the payment page.
 *   Send as a gift: Delivery & recipient -> (2A occasion -> 2B card | Gift Reveal editor | nothing) -> Checkout
 *   Self Receive:                           (2A occasion -> 2B card | Gift Reveal editor | nothing) -> Checkout
 * A journey started before this release (no flow) keeps the existing three stages.
 */
export function journeySteps({ isGift, flow, t }) {
  if (!isFlow(flow)) {
    return [
      { key: 'recipient', label: t('giftflow.stepper.recipient', 'How & for whom') },
      { key: 'personalise', label: t('giftflow.stepper.card', 'Occasion & card') },
      { key: 'review', label: t('giftflow.stepper.review', 'Review & pay') },
    ];
  }
  const steps = [];
  if (isGift) steps.push({ key: 'recipient', label: t('pf.step.delivery', 'Delivery & recipient') });
  // #24 (24 Nov 2026): both reveal routes open the same two-screen editor
  if (flow === 'guided' || flow === 'editor') steps.push({ key: 'personalise', label: t('pf.step.editor', 'Gift Reveal') });
  steps.push({ key: 'review', label: t('pf.step.checkout', 'Checkout') });
  return steps;
}

/**
 * #24 (24 Nov 2026 personalization handoff): the purchase popup is shown ONLY for Zelf ontvangen + Surprise + suitable for multiple people.
 * "Suitable for multiple people" reuses existing Gift data, no classification: the Surprise Maker's own "Voor (personen)" value (2 or more,
 * stored as the "For N people." line of the conditions) or the Gift's Together eligibility set to yes.
 */
export function peopleCountOf(conditions) {
  const m = String(conditions ?? '').match(/^\s*(?:For|Voor)\s+(\d+)\b/i);
  return m ? Number(m[1]) : null;
}
export function isMultiPersonSurprise(gift) {
  if (!gift || gift.type !== 'offer') return false;
  const people = peopleCountOf(gift.offer_conditions_nl) ?? peopleCountOf(gift.offer_conditions_en);
  return (people != null && people >= 2) || gift.together_eligible === 'yes';
}
