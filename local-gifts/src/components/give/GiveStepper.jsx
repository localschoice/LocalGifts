'use client';

import { useEffect, useState } from 'react';
import { useWorldRouter } from '@/hooks/useWorldRouter';
import { Check } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useLocalization } from '@/providers/LocalizationProvider';

const CIRCLE = 'size-6'; // 24px: the connector lines are sized to touch it exactly

// The step the stepper last showed in this browser tab. Every wizard step is its own page (so the stepper remounts on each
// Next), and this is what lets the animation CONTINUE from where it was instead of replaying from step 1. A page refresh
// resets it, so a refresh starts from the beginning.
// (kept per stepper family so the old 6-step wizard and the new 3-step journey never influence each other)
const lastShownByFamily = {};

/**
 * Give wizard progress (desktop). A compact row of numbered circles joined by lines that touch every circle. On load the
 * line fills green from one step to the next (up to the current step) and each reached step turns green with a small pop.
 * Completed steps are links back to that step; the label sits under its circle so the row stays slim.
 */
export function GiveStepper({ current, steps: stepsProp, family = 'give', completeLast = false }) {
  const router = useWorldRouter();
  const { t } = useLocalization();
  const reduceMotion = useReducedMotion();

  const steps = stepsProp ?? [
    { key: 'recipient', number: 1, label: t('give.stepper.recipient', 'For who'), path: '/give/recipient' },
    { key: 'goal', number: 2, label: t('give.stepper.goal', 'Goal'), path: '/give/goal' },
    { key: 'wishes', number: 3, label: t('give.stepper.outcomes', 'Outcomes'), path: '/give/what-you-know' },
    { key: 'refine', number: 4, label: t('give.stepper.refine', 'Refine'), path: '/give/refine' },
    { key: 'budget', number: 5, label: t('give.stepper.budget', 'Budget'), path: '/give/budget' },
    { key: 'results', number: 6, label: t('give.stepper.matches', 'Matches'), path: '/give/results' },
  ];

  const currentIndex = steps.findIndex((s) => s.key === current);
  const stagger = 0.3; // seconds between one step and the next
  // Steps up to `from` are drawn already complete (no animation); only what comes after animates. Going back, or a fresh
  // load (-1), starts from the right place too.
  const [prev] = useState(() => lastShownByFamily[family] ?? -1);
  const goingBack = prev > currentIndex;
  // Going back plays the same journey in reverse: the lines draw back from where you were to where you are now.
  const from = goingBack ? currentIndex : Math.min(prev, currentIndex);
  useEffect(() => {
    lastShownByFamily[family] = currentIndex;
  }, [currentIndex, family]);

  return (
    <nav aria-label="Give flow progress" className="w-full">
      <ol className="mx-auto flex max-w-xl items-start pb-5">
        {steps.map((step, i) => {
          // `completeLast`: the final screen IS the finished journey, so its circle turns green too (still the current page, not a link)
          const finishedHere = completeLast && i === currentIndex;
          const isCompleted = i < currentIndex || finishedHere;
          const isActive = i === currentIndex && !finishedHere;
          const reached = i <= currentIndex;
          const alreadyShown = i <= from; // was already reached before this page, so it is drawn as it was
          const wasActive = !goingBack && i === from && from < currentIndex; // was the red current step on the previous page: now turns green
          // Going back: every step from here to where you were looks like it did on the previous page, then fades to its new look
          // right after the line has retracted past it.
          const backFade = goingBack && i >= currentIndex && i <= prev ? { red: i === prev, delay: 0.1 + (prev - i) * stagger } : null;
          // each newly reached step lights up just after the line has arrived at it
          const delay = reduceMotion ? 0 : 0.1 + (i - from) * stagger;

          return (
            <li key={step.key} className={`flex items-start ${i === 0 ? '' : 'flex-1'}`}>
              {i > 0 && (
                <div className="relative mt-[11px] h-0.5 flex-1 bg-border" aria-hidden="true">
                  <motion.div
                    className="absolute inset-0 origin-left bg-emerald-600"
                    initial={reduceMotion ? false : { scaleX: goingBack ? (i <= prev ? 1 : 0) : alreadyShown ? 1 : 0 }}
                    animate={{ scaleX: reached ? 1 : 0 }}
                    transition={{ duration: stagger, ease: 'linear', delay: reduceMotion ? 0 : goingBack ? 0.1 + (prev - i) * stagger : 0.1 + (i - 1 - from) * stagger }}
                  />
                </div>
              )}

              <div className="relative shrink-0">
                <button
                  type="button"
                  disabled={!isCompleted || i === currentIndex}
                  onClick={() => router.push(step.path)}
                  aria-current={i === currentIndex ? 'step' : undefined}
                  aria-label={`${step.number}. ${step.label}`}
                  className={`relative block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isCompleted && i !== currentIndex ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  {isActive && !reduceMotion && (
                    <motion.span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-primary/40"
                      initial={{ scale: 1, opacity: 0 }}
                      animate={{ scale: 1.8, opacity: [0, 0.6, 0] }}
                      transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut', delay: (goingBack ? 0.1 + (prev - currentIndex) * stagger : delay) + 0.4 }}
                    />
                  )}
                  <motion.span
                                        initial={reduceMotion ? false : { scale: reached && !alreadyShown ? 0.4 : 1 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 16, delay: reached && !alreadyShown ? delay : 0 }}
                    className={`relative flex ${CIRCLE} items-center justify-center rounded-full text-[11px] font-bold ${
                      isCompleted ? 'bg-emerald-600 text-white' : isActive ? 'bg-primary text-primary-foreground shadow-xs' : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {isCompleted ? <Check className="size-3.5 stroke-3" aria-hidden="true" /> : step.number}
                    {backFade && !reduceMotion && (
                      <motion.span
                        aria-hidden="true"
                        className={`absolute inset-0 flex items-center justify-center rounded-full text-[11px] font-bold ${backFade.red ? 'bg-primary text-primary-foreground' : 'bg-emerald-600 text-white'}`}
                        initial={{ opacity: 1 }}
                        animate={{ opacity: 0 }}
                        transition={{ duration: 0.3, delay: backFade.delay }}
                      >
                        {backFade.red ? step.number : <Check className="size-3.5 stroke-3" />}
                      </motion.span>
                    )}
                    {wasActive && !reduceMotion && (
                      <motion.span
                        aria-hidden="true"
                        className="absolute inset-0 flex items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground"
                        initial={{ opacity: 1 }}
                        animate={{ opacity: 0 }}
                        transition={{ duration: 0.3, delay: 0.1 }}
                      >
                        {step.number}
                      </motion.span>
                    )}
                  </motion.span>
                </button>
                <span
                  className={`absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap text-[11px] leading-none ${
                    isActive ? 'font-semibold text-primary' : isCompleted ? 'font-medium text-foreground' : 'text-muted-foreground/80'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
