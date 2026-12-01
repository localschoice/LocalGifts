/**
 * Redeem area constants (Phase 4, TASK 14) — spec §8.5's negative-states
 * table is prescriptive (exact copy given), not a suggestion; the literal
 * strings live here, one place, rather than inlined per-page.
 *
 * `REDEMPTION_REJECT_REASON` mirrors `BACKEND/constants/localgifts.js`
 * exactly. Only three of its five values map directly onto a §8.5 table
 * row (`expired`, `already_redeemed`, `over_balance` — the last one is
 * pre-empted client-side by disabling confirmation, per the table's own
 * "Disable confirmation until valid" action, so it should rarely reach
 * the server at all); `wrong_location`/`invalid_status` aren't named in
 * §8.5's table at all — given reasonable fallback copy below, flagged as
 * not spec-literal.
 */
export const REDEMPTION_REJECT_REASON = {
  EXPIRED: 'expired',
  ALREADY_REDEEMED: 'already_redeemed',
  WRONG_LOCATION: 'wrong_location',
  OVER_BALANCE: 'over_balance',
  INVALID_STATUS: 'invalid_status',
  REFUND_LOCKED: 'refund_locked',
};

/** §8.5's table, verbatim. `action` is a UI hint, not literal spec copy. */
export const NEGATIVE_STATE = {
  // Voucher Strategy 1.0: a refund has locked this Gift. Deliberately no retry action: only LocalGifts can lift the lock.
  refund_locked: { title: 'This Gift is blocked because of a refund', primaryAction: 'Scan another Gift', secondaryAction: null },
  not_found: { title: 'Gift not found', primaryAction: 'Try again', secondaryAction: 'Enter another code' },
  expired: { title: 'This Gift has expired', primaryAction: 'Show expiry', secondaryAction: 'Scan another Gift' },
  already_redeemed: { title: 'Already redeemed', primaryAction: 'Show receipt', secondaryAction: 'Scan another Gift' },
  over_balance: { title: 'Amount cannot exceed {balance}', action: 'Disable confirmation until valid' },
  camera_denied: { title: 'Allow camera access', primaryAction: 'Open Settings', secondaryAction: 'Enter code instead' },
  offline: { title: "You're offline", primaryAction: 'Try again', secondaryAction: 'confirm nothing was changed' },
  // Not in §8.5's table — reasonable fallback copy for real backend states
  // the table doesn't name.
  wrong_location: { title: 'This Gift belongs to a different location', primaryAction: 'Try again', secondaryAction: 'Scan another Gift' },
  // Review-doc item 6 ("LG Card") — direct user report: this used to fall
  // through to wrong_location above, which is actively wrong for a card
  // (it belongs nowhere specific — the real reason is this location's own
  // "Accept LG Card" setting is off). primaryAction here navigates to the
  // real settings page (RedeemVerifiedPage wires it to a router.push, not
  // a Link, since NegativeState's actions are plain callbacks).
  not_accepted: { title: 'This business doesn’t accept the LocalGifts Card', primaryAction: 'Enable LG Card', secondaryAction: 'Scan another Gift' },
  invalid_status: { title: "This Gift can't be redeemed right now", primaryAction: 'Try again', secondaryAction: 'Scan another Gift' },
  // Pre-launch 50-point check #16 fix — a scheduled gift not yet delivered
  // to its recipient used to be silently treated as redeemable by both the
  // backend (fixed, lg.scan.service.js:computeLiveEligibility) and this
  // page (no branch handled it, so it fell through to the real confirm
  // UI). No mockup copy exists for this real state (not in §8.5's table).
  not_yet_delivered: { title: 'This Gift has not been delivered to its recipient yet', primaryAction: 'Try again', secondaryAction: 'Scan another Gift' },  // Ledger reasons shown on the Recent activity list (BACKEND REDEMPTION_REJECT_REASON).
  not_redeemable: { title: "This Gift can't be redeemed right now", primaryAction: 'Scan another Gift', secondaryAction: null },
  balance_changed: { title: 'This redemption has already been processed', primaryAction: 'Scan another Gift', secondaryAction: null },
};

// English action labels above -> their i18n key (redeem.negative.action.*).
const ACTION_KEYS = {
  'Scan another Gift': 'scanAnother',
  'Try again': 'tryAgain',
  'Enter another code': 'enterAnother',
  'Show expiry': 'showExpiry',
  'Show receipt': 'showReceipt',
  'Enable LG Card': 'enableLgCard',
  'Open Settings': 'openSettings',
  'Enter code instead': 'enterCode',
  'confirm nothing was changed': 'nothingChanged',
};

/**
 * NEGATIVE_STATE in the staff's language: titles from `redeem.negative.<key>.title`, actions from `redeem.negative.action.*`
 * (lib/i18n/business/redeem.js). The English entries above stay the fallback. `t` = useBusinessLocalization().t.
 */
export function negativeCopy(t, key) {
  const base = NEGATIVE_STATE[key];
  if (!base) return { title: t('redeem.negative.rejected', 'Rejected'), primaryAction: null, secondaryAction: null };
  const action = (label) => (label && ACTION_KEYS[label] ? t(`redeem.negative.action.${ACTION_KEYS[label]}`, label) : label ?? null);
  return { ...base, title: t(`redeem.negative.${key}.title`, base.title), primaryAction: action(base.primaryAction), secondaryAction: action(base.secondaryAction) };
}

export function money(cents) {
  return `€${((cents ?? 0) / 100).toFixed(2)}`;
}
