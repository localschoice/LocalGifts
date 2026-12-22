'use client';

/**
 * Gebruik & Contact V2.6 page 4: "Repeat material conditions before checkout." A compact, read-only list of how this Gift can be
 * used and what each way needs (advance contact, booking / ordering, delivery fees and area to check with the business). Uses the same
 * rules as "Zo gebruik je jouw Gift" (lib/usage/rules.js). No selection: checkout needs none, and the buyer never sets the recipient's choice.
 */
import { resolveGuide, DIRECT_METHODS } from '@/lib/usage/rules';
import { usageCopy } from '@/lib/i18n/usage';

export function UsageConditionsSummary({ gift, locale = 'nl', className = '' }) {
  if (!gift) return null;
  const t = usageCopy(locale);
  const g = resolveGuide(gift.usage_guide, gift);
  const rows = g.methods.map((m) => {
    const rule = DIRECT_METHODS.includes(m) ? null : (g.rules?.[m] ?? 'none');
    const note = DIRECT_METHODS.includes(m) ? t('us.body.beforeDirect')
      : rule === 'required' ? t(`us.head.required.${m}`)
        : rule === 'recommended' ? t('us.head.recommended')
          : t('us.sum.noContact');
    return { m, note };
  });
  return (
    <section className={`rounded-2xl border border-border/80 bg-card p-4 ${className}`} data-testid="usage-conditions" aria-labelledby="usage-conditions-title">
      <h3 id="usage-conditions-title" className="text-sm font-bold text-foreground">{t('us.title')}</h3>
      <ul className="mt-2 space-y-1.5">
        {rows.map(({ m, note }) => (
          <li key={m} className="text-[13px] leading-snug" data-testid={`usage-conditions-${m}`}>
            <span className="font-semibold text-foreground">{t(`us.method.${m}`)}</span>
            <span className="text-muted-foreground"> · {note}</span>
          </li>
        ))}
      </ul>
      {g.methods.length > 1 && <p className="mt-2 text-xs text-muted-foreground">{t('us.sum.recipientChooses')}</p>}
    </section>
  );
}

export default UsageConditionsSummary;
