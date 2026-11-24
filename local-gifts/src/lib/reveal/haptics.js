/**
 * Gift Reveal V16 (D05): small tactile cues, only where the browser supports the Vibration API (mostly Android Chrome; iOS Safari has none
 * and simply gets the visual animation). One short pulse per moment, never a pattern or a loop, never awaited: a cue can never block or
 * delay the UI. Reduced-motion users get no vibration either.
 */
export const HAPTIC = Object.freeze({
  flap: 10, // envelope flap opens: very light
  flip: 10, // card turns: very light
  falseStop: 20, // the box seems to stop: small cue
  open: 35, // lid lifts / Gift rises: one modest reveal cue
});

export function haptic(ms) {
  try {
    if (typeof window === 'undefined' || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    return navigator.vibrate(ms) === true;
  } catch {
    return false; // some browsers throw without a user gesture or inside a cross-origin frame; the animation carries on regardless
  }
}
