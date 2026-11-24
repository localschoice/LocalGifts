import { cn } from '@/lib/utils';

/** Same visual language as Input — TASK 13's refund reason field is the first multi-line field in this app. */
export function Textarea({ className, ...props }) {
  return (
    <textarea
      className={cn(
        // Same focus/invalid contrast fix as Input.jsx — see that file's own comment.
        'flex min-h-20 w-full rounded-lg border border-input bg-background px-3 py-2 text-base md:text-sm shadow-xs outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/30',
        className
      )}
      {...props}
    />
  );
}
