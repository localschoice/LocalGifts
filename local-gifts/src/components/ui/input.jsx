import { cn } from '@/lib/utils';

export function Input({ className, ...props }) {
  return (
    <input
      className={cn(
        // Direct user bug fix — `--ring` is the same brand red as
        // `--destructive` here (both near #D30014), so a plain focused
        // field at the old `ring-3 ring-ring/50` read as a bold red error
        // glow, visually indistinguishable in severity from a genuinely
        // invalid field (which was actually the WEAKER-looking state at
        // `ring-3 ring-destructive/20`) — backwards. Thinned the normal
        // focus ring and lowered its opacity so it reads as "focused," not
        // "broken," while bumping the invalid state's opacity so it's
        // unambiguously the more serious one. Same fix mirrored in
        // Textarea/Select (shared visual language, same root cause).
        'flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1 text-base md:text-sm shadow-xs outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/30',
        className
      )}
      {...props}
    />
  );
}
