import { cn } from '@/lib/utils';

/**
 * A minimal on/off toggle — this app's first (Notification Preferences,
 * TASK 15). Plain button + `aria-pressed`, not a full Base UI primitive
 * wrapper (matching this project's existing "small local set, not a full
 * shadcn install" posture — see GUIDE.md's Tech Stack section).
 */
export function Switch({ checked, onCheckedChange, disabled, className, ...props }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange?.(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-transparent transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-muted',
        className
      )}
      {...props}
    >
      <span
        className={cn(
          'inline-block size-4.5 transform rounded-full bg-background shadow transition-transform',
          checked ? 'translate-x-5.5' : 'translate-x-0.5'
        )}
      />
    </button>
  );
}
