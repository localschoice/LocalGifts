// Universal Purchase Flow (client brief 23 Nov 2026). Display values only: the server computes and validates every price
// (BACKEND/constants/localgifts.js LG_GIFT_SERVICE_FEE_CENTS / LG_VIDEO_FEE_CENTS, lg.checkout.service.js resolveCheckoutFees).
export const GIFT_SERVICE_FEE_CENTS = 199;
export const GIFT_SERVICE_VIDEO_FEE_CENTS = 99;
// The choice made in the purchase popup: guided / editor (both open the same two-tab editor since 24 Nov), none = without Gift Reveal.
export const PERSONALISATION_FLOWS = ['guided', 'editor', 'none'];
export const isFlow = (v) => PERSONALISATION_FLOWS.includes(v);

/**
 * The checkout steps of one purchase journey. Checkout V7 (client 24 Nov 2026): three steps, NL/EN labels Ontvanger / Recipient,
 * Personaliseren / Personalisation, Afronden / Checkout. Only the steps of this journey are shown (23 Nov brief section 4): Self Receive has
 * no Recipient step, a purchase without Gift Reveal no Personalisation step. Keys match PersonaliseScreen's sub-steps; 'review' = payment.
 * A journey started before the 23 Nov release (no flow) shows all three.
 */
export function journeySteps({ isGift, flow, t }) {
  const recipient = { key: 'recipient', label: t('pf.step.recipient', 'Recipient') };
  const personalise = { key: 'personalise', label: t('pf.step.personalise', 'Personalisation') };
  const checkout = { key: 'review', label: t('pf.step.checkout', 'Checkout') };
  if (!isFlow(flow)) return [recipient, personalise, checkout];
  return [...(isGift ? [recipient] : []), ...(flow === 'guided' || flow === 'editor' ? [personalise] : []), checkout];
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
