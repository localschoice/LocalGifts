"use client";

import { cn } from "@/lib/utils";
import SelectAllToggle from "@/components/admin/SelectAllToggle";
import { wishLabel } from "./storyUi";

/** Multi-select chips of Give taxonomy wishes (goal_wish items). */
export default function WishPicker({ wishes, value, onChange }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  if (!wishes.length) return <p className="text-sm text-muted-fg">Loading Wishes...</p>;
  return (
    <div className="space-y-1.5">
      <SelectAllToggle
        allSelected={wishes.every((w) => value.includes(w.id))}
        onChange={(on) => onChange(on ? wishes.map((w) => w.id) : [])}
      />
      <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto" data-testid="wish-picker">
        {wishes.map((w) => {
          const on = value.includes(w.id);
          return (
            <button
              key={w.id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(w.id)}
              className={cn(
                "cursor-pointer rounded-full border px-2.5 py-1 text-xs transition-colors",
                on ? "border-gold bg-gold/20 font-medium text-charcoal" : "border-border bg-surface text-muted-fg hover:bg-surface-muted",
              )}
            >
              {wishLabel(w)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
