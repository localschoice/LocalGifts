'use client';

/**
 * A styled disclosure — replaces native <details>/<summary> (browser
 * default styling, no way to match the design system) wherever a
 * collapsible section is needed. Plain useState, not a portal/overlay —
 * this is just "show/hide inline content", no positioning logic needed.
 */
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Collapsible({ title, children, className, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className={cn('rounded-lg border', className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 p-3 text-left text-sm font-medium"
      >
        {title}
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="px-3 pb-3 text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}
