'use client';

/**
 * Give 2.0 journey (/give/wish, /give/personalise, /give/review) - ONE shared motion language.
 * Quick (0.15-0.4s), ease-out / gentle springs, small distances (y 10-14px, scale 0.96-1.02), capped staggers.
 * Only transform / opacity are animated (plus motion's auto-height for collapsibles).
 * Every screen is wrapped in <MotionConfig reducedMotion="user">; the hooks below additionally return NO animation props
 * when the user prefers reduced motion, so content is simply there (no transform, no fade, no height tween).
 */
import { useCallback, useMemo } from 'react';
import { useReducedMotion } from 'motion/react';

export const EASE = [0.22, 1, 0.36, 1];
export const DURATION = { fast: 0.15, base: 0.25, slow: 0.4 };
export const SPRING = { type: 'spring', stiffness: 420, damping: 30 };
export const SPRING_POP = { type: 'spring', stiffness: 500, damping: 26 };

export const TAP = { scale: 0.97 };
export const TAP_SMALL = { scale: 0.92 };
export const HOVER_LIFT = { y: -2 };
export const HOVER_LIFT_CARD = { y: -4 };

/** Stagger item for children of a `useGive3Stagger` container (no delay in the transition: the parent orchestrates it). */
export const ITEM = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};
/** Same, smaller (chips). */
export const ITEM_SMALL = {
  hidden: { opacity: 0, y: 8, scale: 0.96 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: DURATION.base, ease: EASE } },
};

/** Pop in/out (check badges, count chips, "Best match"). Use inside <AnimatePresence initial={false}>. */
export const POP = {
  initial: { scale: 0.4, opacity: 0 },
  animate: { scale: 1, opacity: 1 },
  exit: { scale: 0.4, opacity: 0 },
  transition: { scale: SPRING_POP, opacity: { duration: DURATION.fast } },
};

/** Gentle fade used for elements that appear/disappear (hints, alerts). */
export const FADE = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: DURATION.base, ease: EASE },
};

/** Stagger container variants. Total stagger never exceeds `max` seconds, however long the list. */
export function staggerVariants(count, step = 0.05, max = 0.5, delay = 0) {
  const each = count > 1 ? Math.min(step, max / (count - 1)) : 0;
  return { hidden: {}, show: { transition: { staggerChildren: each, delayChildren: delay } } };
}

/** `{...enter(delay)}` on a motion element: fade up on mount. Empty (static, visible) for reduced motion. */
export function useGive3Enter() {
  const reduce = useReducedMotion();
  return useCallback(
    (delay = 0) => (reduce ? {} : { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: DURATION.slow, ease: EASE, delay } }),
    [reduce]
  );
}

/** `{...stagger}` on a motion container; children use `variants={ITEM}`. Empty (children static, visible) for reduced motion. */
export function useGive3Stagger(count, { step = 0.05, max = 0.5, delay = 0.04 } = {}) {
  const reduce = useReducedMotion();
  return useMemo(() => (reduce ? {} : { variants: staggerVariants(count, step, max, delay), initial: 'hidden', animate: 'show' }), [reduce, count, step, max, delay]);
}

/**
 * Animated-height open/close. Spread on a motion element inside <AnimatePresence>; content is clipped only while moving.
 * `gap` (px) = the parent's grid/flex gap above the element: it is cancelled with a negative margin while collapsed so the gap does not pop.
 */
export function useGive3Collapse(gap = 0) {
  const reduce = useReducedMotion();
  return useMemo(() => {
    const closed = { height: 0, opacity: 0, overflow: 'hidden', ...(gap ? { marginTop: -gap } : {}) };
    return {
      initial: closed,
      animate: { height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' }, ...(gap ? { marginTop: 0 } : {}) },
      exit: { ...closed, transition: { duration: reduce ? 0 : DURATION.fast, ease: EASE } },
      transition: { duration: reduce ? 0 : DURATION.base, ease: EASE },
    };
  }, [reduce, gap]);
}

/** Section/card that appears and disappears (fade + small slide, no height). */
export function useGive3Appear() {
  const reduce = useReducedMotion();
  return useMemo(
    () =>
      reduce
        ? {}
        : {
            initial: { opacity: 0, y: 10 },
            animate: { opacity: 1, y: 0 },
            exit: { opacity: 0, y: -6, transition: { duration: DURATION.fast } },
            transition: { duration: DURATION.base, ease: EASE },
          },
    [reduce]
  );
}
