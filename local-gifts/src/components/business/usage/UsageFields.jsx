'use client';

/**
 * Gebruik & Contact V2.6 (18 Dec 2026): the shared business-side controls for "how can this Gift / these Gifts be used" and
 * "Is vooraf contact nodig?", and the "Zo ziet de klant het" preview. Used by Meer › Zaakvoorkeuren, the Home card and Gift Maker
 * step 2, so the three always ask and preview the same way. The preview uses the same rules as the customer screens
 * (src/lib/usage/rules.js previewFromChoices / methodView) and its actions are inactive.
 */
import Link from 'next/link';
import { Check, Info, Eye } from 'lucide-react';
import { USAGE_METHODS, CONTACT_RULES, contactMethodsOf, normalizeMethods, previewFromChoices } from '@/lib/usage/rules';
import { cn } from '@/lib/utils';

/** One answer for both In de zaak and Afhalen unless "Aanpassen per gebruiksvorm" is on: apply the shared answer to every method. */
export function shareRules(methods, rules, perMethod) {
  const ms = contactMethodsOf(normalizeMethods(methods));
  const out = { ...(rules ?? {}) };
  if (perMethod || ms.length < 2) return out;
  const v = ms.map((m) => out[m]).find((x) => CONTACT_RULES.includes(x));
  if (v) for (const m of ms) out[m] = v;
  return out;
}

/** Start with "per method" open only when both methods already have different answers. */
export function initialPerMethod(methods, rules) {
  const ms = contactMethodsOf(normalizeMethods(methods));
  return ms.length === 2 && !!rules?.[ms[0]] && !!rules?.[ms[1]] && rules[ms[0]] !== rules[ms[1]];
}

/** The four usage boxes; a method not switched on under Kenmerken → Uitvoering is disabled (unless it is already ticked). */
export function UsageMethodBoxes({ u, value, allowed = USAGE_METHODS, onToggle, locked = [], disabled = false, label, testPrefix = 'usage' }) {
  return (
    <div className="grid grid-cols-2 gap-2" role="group" aria-label={label}>
      {USAGE_METHODS.map((m) => {
        const on = value.includes(m);
        const off = disabled || locked.includes(m) || (!on && !allowed.includes(m));
        return (
          <label
            key={m}
            className={cn(
              'flex min-h-12 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition-colors',
              on ? 'bg-primary/10 text-primary ring-2 ring-primary' : 'bg-background text-navy ring-1 ring-border',
              off ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-muted/40',
            )}
          >
            <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={on} disabled={off} onChange={() => onToggle(m)} data-testid={`${testPrefix}-${m}`} />
            <span>{u(`us.method.${m}`)}</span>
          </label>
        );
      })}
    </div>
  );
}

function RuleRadios({ u, name, value, onChange, disabled, testId }) {
  return (
    <div role="radiogroup" aria-label={u('us.contactQ')} className="space-y-1.5" data-testid={testId}>
      {CONTACT_RULES.map((r) => {
        const on = value === r;
        return (
          <label key={r} className={cn('flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors', on ? 'bg-primary/10 font-semibold text-primary ring-2 ring-primary' : 'bg-background text-navy ring-1 ring-border', disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:bg-muted/40')}>
            <input type="radio" name={name} className="sr-only" checked={on} disabled={disabled} onChange={() => onChange(r)} data-testid={`${testId}-${r}`} />
            <span aria-hidden="true" className={cn('flex size-4 shrink-0 items-center justify-center rounded-full border-2', on ? 'border-primary bg-primary text-white' : 'border-muted-foreground/40')}>
              {on && <Check className="size-2.5" strokeWidth={4} />}
            </span>
            <span>{u(`us.contact.${r}`)}</span>
          </label>
        );
      })}
    </div>
  );
}

/**
 * "Is vooraf contact nodig?" — asked once for In de zaak / Afhalen (shared answer), per method only after "Aanpassen per gebruiksvorm"
 * (shown only when both are selected). Skipped with a note when only Bezorgen / Aan huis apply.
 */
export function ContactRuleQuestion({ u, methods, rules, perMethod, onRules, onPerMethod, disabled = false, error = false, idPrefix = 'usage' }) {
  const ms = normalizeMethods(methods);
  const cms = contactMethodsOf(ms);
  const hasDirect = ms.some((m) => !cms.includes(m));
  if (!ms.length) return null;
  if (!cms.length) {
    return <p className="flex gap-2 rounded-xl bg-muted/60 px-3 py-2.5 text-xs text-muted-foreground" data-testid={`${idPrefix}-direct-note`}><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{u('us.directNote')}</p>;
  }
  const set = (m, r) => onRules({ ...(rules ?? {}), [m]: r });
  const setAll = (r) => onRules({ ...(rules ?? {}), ...Object.fromEntries(cms.map((m) => [m, r])) });
  const shared = cms.map((m) => rules?.[m]).find(Boolean) ?? null;
  const split = perMethod && cms.length === 2;
  return (
    <div className="space-y-2.5" data-testid={`${idPrefix}-contact`}>
      <p className="text-sm font-bold text-navy">{u('us.contactQ')} <span className="text-primary">*</span></p>
      {split ? (
        cms.map((m) => (
          <div key={m} className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">{u(`us.method.${m}`)}</p>
            <RuleRadios u={u} name={`${idPrefix}-rule-${m}`} value={rules?.[m] ?? null} onChange={(r) => set(m, r)} disabled={disabled} testId={`${idPrefix}-rule-${m}`} />
          </div>
        ))
      ) : (
        <RuleRadios u={u} name={`${idPrefix}-rule`} value={shared} onChange={setAll} disabled={disabled} testId={`${idPrefix}-rule`} />
      )}
      {cms.length === 2 && (
        <label className={cn('flex min-h-11 items-center gap-2.5 text-sm font-semibold text-navy', disabled ? 'opacity-70' : 'cursor-pointer')}>
          <input type="checkbox" className="size-4 accent-primary" checked={split} disabled={disabled} onChange={(e) => onPerMethod(e.target.checked)} data-testid={`${idPrefix}-per-method`} />
          {u('us.perMethod')}
        </label>
      )}
      {hasDirect && <p className="text-xs text-muted-foreground" data-testid={`${idPrefix}-direct-note`}>{u('us.directNote')}</p>}
      {error && <p role="alert" className="text-xs font-medium text-destructive" data-testid={`${idPrefix}-contact-error`}>{u('us.answerContact')}</p>}
    </div>
  );
}

/** Kenmerken → Uitvoering decides which methods are on offer (client answer 1). */
export function UitvoeringNote({ u, className }) {
  return (
    <p className={cn('text-xs text-muted-foreground', className)} data-testid="usage-uitvoering-note">
      {u('us.uitvoeringNote')}{' '}
      <Link href="/business/more/business-preferences#fulfilment" className="font-semibold text-primary underline" data-testid="usage-uitvoering-link">{u('us.uitvoeringLink')}</Link>
    </p>
  );
}

/**
 * "Zo ziet de klant het": the method line, the customer heading / guidance and the action label, live from unsaved choices. Methods
 * that read the same are shown once. Actions are inactive (spans styled as buttons).
 */
export function CustomerPreview({ u, locale, methods, rules, contact = null, instructions_nl = null, instructions_en = null, links = null, compact = false, testId = 'usage-preview' }) {
  const ms = normalizeMethods(methods);
  if (!ms.length) return null;
  const { label, views } = previewFromChoices({ methods: ms, rules, contact, instructions_nl, instructions_en, links }, { t: u, locale });
  const seen = new Map();
  for (const v of views) {
    const key = `${v.heading ?? ''}|${v.lines[0] ?? ''}|${v.primary?.label ?? ''}`;
    if (!seen.has(key)) seen.set(key, { ...v, methods: [v.method] });
    else seen.get(key).methods.push(v.method);
  }
  const groups = [...seen.values()];
  return (
    <section className={cn('rounded-2xl border border-border bg-card', compact ? 'p-3' : 'p-4')} aria-label={u('us.preview')} data-testid={testId}>
      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground"><Eye className="size-3.5" aria-hidden="true" />{u('us.preview')}</p>
      <p className="mt-1.5 text-sm font-bold text-navy" data-testid={`${testId}-methods`}>{label}</p>
      <div className="mt-2 space-y-2.5">
        {groups.map((g) => (
          <div key={g.methods.join('-')} className="flex flex-wrap items-center justify-between gap-2" data-testid={`${testId}-row`}>
            <div className="min-w-0 flex-1">
              {groups.length > 1 && <p className="text-xs font-semibold text-muted-foreground">{g.methods.map((m) => u(`us.method.${m}`)).join(' · ')}</p>}
              <p className="text-sm font-semibold text-navy" data-testid={`${testId}-heading`}>{g.heading ?? g.lines[0]}</p>
              {g.heading && !compact && g.lines[0] && <p className="text-xs text-muted-foreground">{g.lines[0]}</p>}
            </div>
            {g.primary && (
              <span aria-disabled="true" className="inline-flex min-h-9 shrink-0 cursor-default items-center rounded-full bg-primary/90 px-3 text-xs font-bold text-primary-foreground opacity-90" data-testid={`${testId}-action`}>
                {g.primary.label}
              </span>
            )}
          </div>
        ))}
      </div>
      {groups[0]?.instructions && <p className="mt-2 whitespace-pre-line rounded-lg bg-muted/60 px-2.5 py-2 text-xs text-navy" data-testid={`${testId}-instructions`}>{groups[0].instructions}</p>}
      <p className="mt-2 text-[11px] text-muted-foreground">{u('us.previewInactive')}</p>
    </section>
  );
}
