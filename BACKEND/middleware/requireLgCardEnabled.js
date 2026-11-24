/**
 * middleware/requireLgCardEnabled.js
 *
 * Review #8 (LG Card offline) - LG Card is switched off for consumers for now. All of its code and
 * data are kept; this one switch (env LG_CARD_ENABLED=true) turns the customer-facing endpoints back
 * on. While off, they answer exactly like a route that doesn't exist (404), so there is no
 * "coming soon" and nothing to discover. Deliberately NOT applied to the payment webhook (a payment
 * already in flight must still be processed) or to the business-side scan/redeem of cards that were
 * already issued.
 */
export function isLgCardEnabled() {
  return process.env.LG_CARD_ENABLED === 'true';
}

export function requireLgCardEnabled(req, res, next) {
  if (!isLgCardEnabled()) return res.status(404).json({ error: 'Not found' });
  next();
}
