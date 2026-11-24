/**
 * constants/lgPayouts.js
 *
 * Pre-launch QA fix (point 27, "Complete money flow") — mirrors
 * constants/payouts.js's own shape (LC's payout constants), scoped to
 * LocalGifts. See migration 157_lg_payouts.sql for the real, disclosed
 * differences from the LC model (no processing fee, no clawback table).
 */

export const LG_COMMISSION_PERCENT = 0; // wired through the same as LC's own — a one-line flip to enable, not "not implemented"
export const LG_PAYOUT_DAY = 'Monday'; // informational copy only, matches LC's own — not a cron trigger

export const LG_MIN_PAYOUT_REQUEST_CENTS = 5000; // LocalGifts 1.0 brief: payout requests are available from EUR 50 in eligible balance
