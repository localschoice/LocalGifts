import { cn } from '@/lib/utils';

/**
 * Accessible Checkbox component adhering to local-gifts lightweight UI conventions.
 * Supports both controlled boolean `checked` and `onCheckedChange` (radix-compatible).
 */
export function Checkbox({ checked, onCheckedChange, onChange, disabled, className, id, ...props }) {
  return (
    <input
      type="checkbox"
      id={id}
      checked={Boolean(checked)}
      disabled={disabled}
      onChange={(e) => {
        onChange?.(e);
        onCheckedChange?.(e.target.checked);
      }}
      className={cn(
        'size-4.5 shrink-0 rounded border-input text-primary accent-primary focus:ring-primary/40 focus:ring-2 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer mt-0.5',
        className
      )}
      {...props}
    />
  );
}
