'use client';

/**
 * Review #20 — a Gift's (or a Store's) attributes, grouped.
 *
 * One component for Gift Detail (that Gift's active attributes) and the Store
 * Overview (every unique active attribute of all the business's LIVE Gifts,
 * already de-duplicated by the API). Always grouped, never a flat wall of
 * pills: each group is a labelled row (a real description list, so screen
 * readers announce "group: item, item") and empty groups never render.
 * Labels come from the Admin-managed taxonomy in the visitor's language.
 */
import { useLocalization } from '@/providers/LocalizationProvider';
import { GiveTaxonomyIcon } from '@/lib/giveIcons';

export function GiftAttributeGroups({ groups, heading, className = '' }) {
  const { locale } = useLocalization();
  const visible = (groups ?? []).filter((g) => g.attributes?.length);
  if (!visible.length) return null;
  const label = (item) => (locale === 'nl' ? item.label_nl : item.label_en);

  return (
    <section aria-label={heading} className={className}>
      {heading && <h2 className="mb-2 text-lg font-bold text-navy">{heading}</h2>}
      <dl className="divide-y divide-border rounded-2xl border border-border">
        {visible.map((group) => (
          <div key={group.id} className="flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-start sm:gap-4">
            <dt className="flex shrink-0 items-center gap-2 text-[13px] font-semibold text-navy sm:w-36">
              <GiveTaxonomyIcon iconKey={group.icon_key} className="size-4 text-primary" aria-hidden="true" />
              {label(group)}
            </dt>
            <dd>
              <ul className="flex flex-wrap gap-1.5">
                {group.attributes.map((a) => (
                  <li key={a.id} className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground">{label(a)}</li>
                ))}
              </ul>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
