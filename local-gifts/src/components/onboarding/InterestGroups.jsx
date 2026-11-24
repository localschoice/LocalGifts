'use client';

/**
 * Review #19 - the expandable category groups used by onboarding (steps 2 and
 * 3) and by Profile -> Preferences, so the same control edits the same data.
 *
 * Everything is read from the backend: the groups are the app's real
 * categories (`GET /api/categories`, each with its own image) and the chips
 * are each category's own active subcategories. A group can be ticked as a
 * whole, or narrowed to specific chips; ticking a chip also ticks its group,
 * and unticking a group clears its chips.
 */
import { useState } from 'react';
import Image from 'next/image';
import { Check, ChevronDown, Utensils, Ticket, ShoppingBag, Sparkles } from 'lucide-react';
import { resolveCategoryName } from '@/lib/constants/categoryTaxonomy';
import { useLocalization } from '@/providers/LocalizationProvider';

const FALLBACK_ICONS = { shops: ShoppingBag, eat_drink: Utensils, experiences: Ticket, services_care: Sparkles };

/**
 * @param {{ categories: Array, slugs: string[], subIds: string[], onChange: (next: {slugs: string[], subIds: string[]}) => void, disabled?: boolean }} props
 */
export function InterestGroups({ categories, slugs, subIds, onChange, disabled = false }) {
  const { locale } = useLocalization();
  const [openKey, setOpenKey] = useState(null);

  function toggleGroup(cat, subs) {
    const on = slugs.includes(cat.giftCategory);
    if (on) {
      const own = new Set(subs.map((s) => s.id));
      onChange({ slugs: slugs.filter((s) => s !== cat.giftCategory), subIds: subIds.filter((id) => !own.has(id)) });
    } else {
      onChange({ slugs: [...slugs, cat.giftCategory], subIds });
    }
  }

  function toggleChip(cat, subId) {
    const has = subIds.includes(subId);
    onChange({
      slugs: slugs.includes(cat.giftCategory) ? slugs : [...slugs, cat.giftCategory],
      subIds: has ? subIds.filter((id) => id !== subId) : [...subIds, subId],
    });
  }

  return (
    <ul className="space-y-2.5">
      {categories.map((cat) => {
        const subs = (cat.subcategories ?? []).filter((s) => s.is_active).map((s) => ({ ...s, name: resolveCategoryName(s, locale) }));
        const selected = slugs.includes(cat.giftCategory);
        const open = openKey === cat.giftCategory;
        const Icon = FALLBACK_ICONS[cat.giftCategory] ?? Sparkles;
        const chosenCount = subs.filter((s) => subIds.includes(s.id)).length;
        return (
          <li key={cat.id} className={`overflow-hidden rounded-2xl border transition-colors ${selected ? 'border-primary/30 bg-muted/60' : 'border-border/70 bg-background'}`}>
            <div className="flex items-center gap-3 p-2.5">
              <span className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-accent">
                {cat.image_url ? (
                  <Image src={cat.image_url} alt="" fill sizes="56px" className="object-cover" unoptimized />
                ) : (
                  <Icon className="size-6 text-primary" aria-hidden="true" />
                )}
              </span>
              <button
                type="button"
                onClick={() => setOpenKey(open ? null : cat.giftCategory)}
                aria-expanded={open}
                aria-controls={`interest-${cat.id}`}
                className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="block text-[15px] font-bold text-navy">{cat.name}</span>
                <span className="line-clamp-2 block text-xs text-muted-foreground">
                  {chosenCount > 0 ? subs.filter((s) => subIds.includes(s.id)).map((s) => s.name).join(', ') : subs.slice(0, 3).map((s) => s.name).join(', ')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => toggleGroup(cat, subs)}
                disabled={disabled}
                role="checkbox"
                aria-checked={selected}
                aria-label={cat.name}
                className={`flex size-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background'}`}
              >
                {selected && <Check className="size-4" strokeWidth={3} aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={() => setOpenKey(open ? null : cat.giftCategory)}
                aria-label={open ? 'Collapse' : 'Expand'}
                tabIndex={-1}
                className="flex size-7 shrink-0 items-center justify-center text-muted-foreground"
              >
                <ChevronDown className={`size-5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            </div>
            {open && subs.length > 0 && (
              <div id={`interest-${cat.id}`} className="flex flex-wrap gap-2 px-3 pb-3.5">
                {subs.map((s) => {
                  const on = subIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleChip(cat, s.id)}
                      disabled={disabled}
                      aria-pressed={on}
                      className={`flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:border-primary/40'}`}
                    >
                      {s.name}
                    </button>
                  );
                })}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
