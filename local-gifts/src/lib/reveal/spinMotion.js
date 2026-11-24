/**
 * Gift Reveal V10, stage 3/4: the measurable motion contract (TYPE_AND_MOTION_SPEC_EN.md).
 *
 *   - exactly 21 completed 360° turns of the box about its own vertical axis: 7,560° in total, ending face-on;
 *   - angular speed rises monotonically: angle = 7560° × p^1.7 over the spin duration (the pack's suggested starting tune, ~5.2 s);
 *   - the ribbon lets go only near the end of the spin, the real voucher rises ~0.45 s after the spin stops, holds briefly,
 *     then a short clean transition (~0.3 s) lands on the still page 4.
 *
 * V16 (17 Nov 2026, D04) keeps the 21 turns and adds the approved false stop: the accelerating spin (same curve) runs through the first
 * 20 turns, the box then stands still for a deliberate moment, a final beat completes turn 21 (decelerating, ending face-on), and only
 * then does the lid lift clear and the voucher rise. Still 21 turns in total, no extra spins.
 * Pure functions only, so the count and the curve can be tested without a browser.
 */
export const SPIN_TURNS = 21;
export const SPIN_TOTAL_DEG = SPIN_TURNS * 360; // 7560
export const SPIN_EXPONENT = 1.7;

export const FALSE_STOP_TURNS = 20; // the box seems to stop after this many turns

export const TIMING = Object.freeze({
  spinMs: 4400, // the full p^1.7 curve; the spin follows it up to turn 20 (~4.3 s), then the false stop
  falseStopMs: 1000, // the box appears to stop
  finalBeatMs: 650, // turn 21, decelerating into face-on
  ribbonReleaseAt: 0.9, // V10 contract value; since V16 the ribbon and bow leave together with the lid after the final beat
  voucherDelayMs: 450, // after the spin stops
  voucherRiseMs: 650,
  voucherHoldMs: 550,
  exitMs: 300, // clean transition to page 4
});

/** Rotation in degrees at spin progress p (0..1). */
export function spinAngle(p) {
  const x = Math.min(1, Math.max(0, p));
  return SPIN_TOTAL_DEG * Math.pow(x, SPIN_EXPONENT);
}

/** Angular speed in degrees per second at progress p (derivative of spinAngle over the spin duration). */
export function spinSpeedDegPerSec(p, spinMs = TIMING.spinMs) {
  const x = Math.min(1, Math.max(0, p));
  return (SPIN_TOTAL_DEG * SPIN_EXPONENT * Math.pow(x, SPIN_EXPONENT - 1)) / (spinMs / 1000);
}

/** Completed full turns at a given angle. */
export function completedTurns(angleDeg) {
  return Math.floor((angleDeg + 1e-6) / 360);
}

/** Spin progress (0..1 of the p^1.7 curve) at which the false stop happens: exactly FALSE_STOP_TURNS turns. */
export function falseStopProgress() {
  return Math.pow((FALSE_STOP_TURNS * 360) / SPIN_TOTAL_DEG, 1 / SPIN_EXPONENT);
}

/** The final beat after the false stop: turn 21 from 20 × 360° to 7,560°, ease-out (q = 0..1 of finalBeatMs). */
export function finalBeatAngle(q) {
  const x = Math.min(1, Math.max(0, q));
  const eased = 1 - Math.pow(1 - x, 3);
  return FALSE_STOP_TURNS * 360 + (SPIN_TOTAL_DEG - FALSE_STOP_TURNS * 360) * eased;
}

/** Total length of stage 3 from the first frame to page 4, in ms. */
export function stageDurationMs(t = TIMING) {
  return Math.round(t.spinMs * falseStopProgress()) + t.falseStopMs + t.finalBeatMs + t.voucherDelayMs + t.voucherRiseMs + t.voucherHoldMs + t.exitMs;
}
