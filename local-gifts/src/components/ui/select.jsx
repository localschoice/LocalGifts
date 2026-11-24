import { Select as SelectPrimitive } from '@base-ui/react/select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Custom Select built on @base-ui/react/select (already a project
 * dependency via components/ui/button.jsx) — replaces native `<select>`
 * everywhere in the app, per design feedback. Same composable-parts
 * pattern shadcn's own Base UI select recipe uses.
 *
 * Usage:
 *   <Select value={value} onValueChange={setValue}>
 *     <SelectTrigger><SelectValue placeholder="Choose…" /></SelectTrigger>
 *     <SelectContent>
 *       <SelectItem value="a">A</SelectItem>
 *     </SelectContent>
 *   </Select>
 */
export function Select(props) {
  return <SelectPrimitive.Root {...props} />;
}

export function SelectValue(props) {
  return <SelectPrimitive.Value {...props} />;
}

export function SelectTrigger({ className, children, ...props }) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        // Same focus/invalid contrast fix as Input.jsx — see that file's own comment.
        'flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-base md:text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 data-[popup-open]:border-ring',
        className
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon>
        <ChevronDown className="size-4 text-muted-foreground" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectContent({ className, children, ...props }) {
  return (
    <SelectPrimitive.Portal>
      {/* z-[1100], not z-50 — Leaflet's own panes/controls (used by
          AddressMapPicker.jsx) sit as high as z-index 1000, which was
          hiding this popup underneath the map whenever a Select was open
          on the same page as one (direct user report, 2026-09-07,
          screenshot showed exactly this). A global bump, not scoped to
          just the address-picker page, since a Select should always
          render above page content regardless of what else is on it. */}
      <SelectPrimitive.Positioner sideOffset={4} className="z-1100 outline-none">
        <SelectPrimitive.Popup
          className={cn(
            'max-h-64 min-w-[var(--anchor-width)] overflow-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md',
            className
          )}
          {...props}
        >
          {children}
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({ className, children, ...props }) {
  return (
    <SelectPrimitive.Item
      className={cn(
        'flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm outline-none data-[highlighted]:bg-muted',
        className
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator>
        <Check className="size-4 text-primary" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}
