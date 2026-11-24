'use client';

/**
 * Sheet — a responsive overlay built on @base-ui/react/dialog (same
 * primitive package select.jsx already wraps): a bottom sheet on mobile
 * (slides up to 80dvh max height) and a centered modal on desktop
 * (sm: breakpoint up), with a sticky header and footer around a scrolling
 * body — direct user instruction, built to replace Filters/Location
 * rendering as bare full-page routes that looked narrow/broken next to a
 * full-width Discover page on large screens.
 *
 * Used by ROUTE pages (discover/filters, discover/location) that are
 * always "open" — there's no separate trigger, the route itself is the
 * open state. `onOpenChange(false)` (Escape, backdrop click, or the X
 * button) is wired by the caller to navigate back, so the browser's own
 * back button and this sheet's own dismiss affordances stay consistent.
 */
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { cn } from '@/lib/utils';

export function Sheet(props) {
  return <DialogPrimitive.Root modal {...props} />;
}

export function SheetContent({ className, children, ...props }) {
  return (
    <DialogPrimitive.Portal>
      {/* Direct user bug fix — "premium look" pass on Filters/Location:
          a soft blur behind the sheet (instead of a flat dark tint alone)
          reads as a real elevated overlay, matching the depth language the
          rest of Discover's redesign already uses (card shadows/rings). */}
      <DialogPrimitive.Backdrop
        className={cn(
          'fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] transition-opacity duration-200',
          'data-[starting-style]:opacity-0 data-[ending-style]:opacity-0'
        )}
      />
      <DialogPrimitive.Popup
        className={cn(
          // Mobile: bottom sheet, up to 80% of the viewport height.
          'fixed inset-x-0 bottom-0 z-50 flex max-h-[80dvh] flex-col overflow-hidden rounded-t-3xl bg-background shadow-2xl ring-1 ring-black/5 outline-none',
          'transition-all duration-200',
          'data-[starting-style]:translate-y-full data-[ending-style]:translate-y-full',
          // Desktop (sm+): centered modal, sticky header/footer still apply (see SheetHeader/SheetFooter).
          'sm:inset-0 sm:m-auto sm:h-fit sm:max-h-[85dvh] sm:w-full sm:max-w-lg sm:translate-y-0 sm:rounded-3xl',
          'sm:data-[starting-style]:translate-y-0 sm:data-[starting-style]:scale-95 sm:data-[starting-style]:opacity-0',
          'sm:data-[ending-style]:translate-y-0 sm:data-[ending-style]:scale-95 sm:data-[ending-style]:opacity-0',
          className
        )}
        {...props}
      >
        {/* Drag-handle affordance — mobile bottom-sheet only (hidden once
            the sm: breakpoint switches this to a centered desktop modal,
            where it has no meaning). A cheap, real signal that this is a
            swipeable sheet, not a static block. */}
        <div aria-hidden="true" className="mx-auto mt-2.5 h-1.25 w-10 shrink-0 rounded-full bg-border sm:hidden" />
        {children}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

export function SheetHeader({ className, ...props }) {
  return <div className={cn('sticky top-0 z-10 flex shrink-0 items-center justify-between gap-3 bg-background px-5 py-4', className)} {...props} />;
}

export function SheetBody({ className, ...props }) {
  return <div className={cn('flex-1 overflow-y-auto', className)} {...props} />;
}

export function SheetFooter({ className, ...props }) {
  return <div className={cn('sticky bottom-0 z-10 shrink-0 bg-background p-4 shadow-[0_-8px_16px_-12px_rgba(0,0,0,0.12)]', className)} {...props} />;
}

export function SheetTitle(props) {
  return <DialogPrimitive.Title {...props} />;
}
