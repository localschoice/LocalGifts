'use client';

/**
 * GiveFrame — shared layout shell for the Give concierge flow.
 * Phone: one column (`left`) with clearance for the sticky CTA. Desktop
 * (`lg`+): main interactive column + sticky Gift Concierge sidebar (`right`,
 * hidden on phone — the mocks have no sidebar there).
 */
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

export function GiveFrame({ left, right, children, className, ref }) {
  // If children is provided, render single fluid container
  if (children) {
    return (
      <div
        ref={ref}
        className={cn(
          'mx-auto w-full max-w-5xl px-6 pt-4 pb-40 md:py-6 lg:px-8 lg:pb-24',
          className
        )}
      >
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
        >
          {children}
        </motion.div>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className={cn(
        'mx-auto w-full max-w-5xl px-6 pt-4 pb-44 md:max-w-2xl md:py-6 lg:max-w-6xl lg:px-8 lg:py-8 lg:pb-16 xl:max-w-7xl',
        'lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10 lg:items-start',
        className
      )}
    >
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className="flex min-w-0 flex-col gap-6 lg:gap-6"
      >
        {left}
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut', delay: 0.05 }}
        className="hidden min-w-0 flex-col gap-6 lg:sticky lg:top-24 lg:flex"
      >
        {right}
      </motion.div>
    </div>
  );
}
