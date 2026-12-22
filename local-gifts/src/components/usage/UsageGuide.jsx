'use client';

/**
 * "Zo gebruik je jouw Gift" (Gebruik & Contact V2.6 page 4 + Usage Selection Addendum, 18 Dec 2026): ONE block on Gift details, the Reveal
 * and Mijn Gifts. Only the Gift's saved methods; the selector ("Hoe wil je jouw Gift gebruiken?") only with more than one. The chosen method
 * is local screen state: it is never stored or sent, and switching never notifies, orders, books or redeems anything. Each method shows its
 * heading, lines, the business's own instructions, ONE primary action and up to two secondary links, plus the online booking / ordering
 * card with the pay-again warning and direct contact together. Bezorgen / Aan huis never show shop directions. The Gift code / QR stays
 * where it is on each screen. All rules live in lib/usage/rules.js (shared with the business previews).
 *
 * @param props.guide          the API's `usage_guide` (null / absent = legacy: lib/usage/rules.js resolveGuide falls back)
 * @param props.gift           the Gift (legacy fallback: usage_options, business_usage_options, saved reservation terms)
 * @param props.methods        optional method list that overrides the guide's (Gift page: the modes it already shows)
 * @param props.locale         'nl' | 'en' (the Reveal passes the purchase locale)
 * @param props.location       the location payload (directions: coordinates / address)
 * @param props.before         before purchase (Gift page): the "check fees / area before buying" line for Bezorgen / Aan huis
 * @param props.method         controlled selected method (the Gift page's mode tiles are its selector) + props.onMethodChange
 * @param props.hideSelector   the caller draws the selector itself
 * @param props.hideTitle      the caller draws the title (e.g. inside an accordion header)
 */
import { useMemo, useState } from 'react';
import { ExternalLink, Mail, MapPin, Navigation, Phone, AlertTriangle } from 'lucide-react';
import { resolveGuide, methodView, normalizeMethods, usageLocation } from '@/lib/usage/rules';
import { usageCopy } from '@/lib/i18n/usage';

const ACTION_ICON = { directions: Navigation, contact: Phone };

function actionIcon(a) {
  if (a.kind === 'contact' && String(a.href).startsWith('mailto:')) return Mail;
  return ACTION_ICON[a.kind] ?? MapPin;
}

const linkProps = (href) => (/^https?:/i.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {});

export function UsageGuide({
  guide, gift = null, methods: methodsOverride = null, locale = 'nl', location = null, before = false,
  method: controlled, onMethodChange, hideSelector = false, hideTitle = false, className = '', testId = 'usage-guide',
}) {
  const loc = locale === 'en' ? 'en' : 'nl';
  const t = useMemo(() => usageCopy(loc), [loc]);
  const g = useMemo(() => {
    const override = normalizeMethods(methodsOverride);
    return resolveGuide(override.length ? { ...(guide ?? {}), methods: override } : guide, gift);
  }, [guide, gift, methodsOverride]);
  const [own, setOwn] = useState(null);
  const picked = controlled ?? own;
  const selected = g.methods.includes(picked) ? picked : g.methods[0];
  const select = (m) => { if (onMethodChange) onMethodChange(m); else setOwn(m); };
  const target = useMemo(() => usageLocation(location), [location]);
  const view = methodView(g, selected, { t, locale: loc, location: target, before });
  const many = g.methods.length > 1;

  return (
    <section id={testId} className={`scroll-mt-24 space-y-3 ${className}`} data-testid={testId} data-method={selected} aria-labelledby={hideTitle ? undefined : `${testId}-title`}>
      {!hideTitle && <h2 id={`${testId}-title`} className="text-lg font-bold text-navy">{t('us.title')}</h2>}

      {many && !hideSelector && (
        <div>
          <p className="mb-2 text-[13px] font-semibold text-navy/80" id={`${testId}-q`}>{t('us.chooseQ')}</p>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby={`${testId}-q`} data-testid="usage-methods">
            {g.methods.map((m) => {
              const on = m === selected;
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={on}
                  onClick={() => select(m)}
                  className={`min-h-10 rounded-full border px-4 text-[13px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-navy hover:bg-muted'}`}
                  data-testid="usage-method"
                  data-method={m}
                >
                  {t(`us.method.${m}`)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-2 rounded-2xl bg-muted/60 px-4 py-3.5" data-testid="usage-body" data-rule={view.rule ?? 'direct'} aria-live="polite">
        {view.heading && <p className="text-[15px] font-bold leading-snug text-navy" data-testid="usage-heading">{view.heading}</p>}
        {view.lines.map((line) => (
          <p key={line} className="text-[13px] leading-snug text-navy/80" data-testid="usage-line">{line}</p>
        ))}
        {view.instructions && (
          <p className="whitespace-pre-line rounded-lg bg-background px-3 py-2 text-[13px] leading-snug text-navy" data-testid="usage-instructions">{view.instructions}</p>
        )}
        {view.primary && (
          <a
            href={view.primary.href}
            {...linkProps(view.primary.href)}
            className="mt-1 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-[15px] font-bold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            data-testid="usage-primary"
            data-kind={view.primary.kind}
          >
            {(() => { const Icon = actionIcon(view.primary); return <Icon className="size-4" aria-hidden="true" />; })()}
            {view.primary.label}
          </a>
        )}
        {view.secondary.length > 0 && (
          <div className="flex flex-wrap gap-x-5 gap-y-1 pt-0.5">
            {view.secondary.map((a) => {
              const Icon = actionIcon(a);
              return (
                <a key={a.href} href={a.href} {...linkProps(a.href)} className="inline-flex min-h-10 items-center gap-1.5 rounded-sm text-[14px] font-bold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="usage-secondary" data-kind={a.kind}>
                  <Icon className="size-4" aria-hidden="true" />{a.label}
                </a>
              );
            })}
          </div>
        )}
      </div>

      {view.external && (
        <div className="space-y-2 rounded-2xl border border-border bg-background px-4 py-3.5" data-testid="usage-external">
          <p className="text-[15px] font-bold leading-snug text-navy">{view.external.title}</p>
          <p className="flex items-start gap-2 text-[13px] font-semibold leading-snug text-navy" data-testid="usage-external-warning">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />{view.external.warning}
          </p>
          <div className="grid gap-2 pt-1 sm:grid-cols-2">
            <a href={view.external.href} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-3 text-[14px] font-bold text-navy hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="usage-external-link">
              <ExternalLink className="size-4" aria-hidden="true" />{view.external.label}
            </a>
            {view.external.contact && (
              <a href={view.external.contact.href} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-3 text-[14px] font-bold text-navy hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="usage-external-contact">
                {(() => { const Icon = actionIcon({ kind: 'contact', href: view.external.contact.href }); return <Icon className="size-4" aria-hidden="true" />; })()}
                {view.external.contact.label}
              </a>
            )}
          </div>
        </div>
      )}

      {many && !before && <p className="text-[12px] leading-snug text-muted-foreground" data-testid="usage-choice-note">{t('us.choiceNote')}</p>}
    </section>
  );
}

export default UsageGuide;
