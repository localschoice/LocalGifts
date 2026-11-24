import { cn } from '@/lib/utils';

/**
 * Status pill — "Active"/"Paid" (success), "Pending" (warning),
 * "Draft"/"Ended"/"Paused" (muted), "Refunded"/rejected (destructive).
 * Matches the colored pills on every list/detail card in the mockup
 * (Gifts list's Active/Draft badges, Sales list's Paid/Pending badges,
 * Gift detail's Offer/Active tags). One component, one place to restyle.
 */
const VARIANTS = {
  // "Soft" pills — a tinted background at the token's own color, full-
  // strength text in that same color. Matches the mockup's Active/Paid
  // (success) and Pending (warning) badges.
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/25 text-warning',
  muted: 'bg-muted text-muted-foreground',
  destructive: 'bg-destructive/10 text-destructive',
  outline: 'border border-border text-foreground',
};

export function Badge({ variant = 'muted', className, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
        VARIANTS[variant] ?? VARIANTS.muted,
        className
      )}
      {...props}
    />
  );
}
