'use client';

/**
 * Meer › Kenmerken (client answer 10, 19 Nov 2026; approved list in the 20 Nov handoff, section 03). Renamed from "Zaakvoorkeuren" by
 * Gebruik & Contact V2.6 (18 Dec 2026): that name now belongs to the usage defaults page (more/usage-preferences). Groups, counts,
 * saved data and Uitvoering are unchanged. Opened with #fulfilment (link from Zaakvoorkeuren / the Gift Maker) the Uitvoering group
 * starts open.
 * Five groups, collapsed by default, several choices per group, "selected/total" per group and one central Save button.
 * Business-wide: these never switch on pickup / delivery / on-site for individual Gifts (existing settings stay authoritative).
 */
import { useEffect, useState } from 'react';
import { ChevronDown, Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useBusinessPreferences, useSaveBusinessPreferences } from '@/hooks/useBusinessPreferences';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { cn } from '@/lib/utils';

export default function BusinessPreferencesPage() {
  const { t, locale } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data: raw, isLoading, isError: failed } = useBusinessPreferences(locationId);
  // Anything but the expected shape (e.g. a backend without this endpoint yet) shows the load error, never a crash.
  const data = raw && Array.isArray(raw.groups) ? raw : null;
  const isError = failed || (!isLoading && raw !== undefined && !data);
  const save = useSaveBusinessPreferences(locationId);
  const [open, setOpen] = useState({});
  // #<group key> (e.g. #fulfilment from Zaakvoorkeuren) opens that group once.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) queueMicrotask(() => setOpen((s) => ({ ...s, [id]: true })));
  }, []);
  const [draft, setDraft] = useState(null); // null = untouched (shows the saved choice)
  const label = (o) => (locale === 'en' ? o.label_en || o.label_nl : o.label_nl || o.label_en);

  const saved = new Set((data?.groups ?? []).flatMap((g) => g.options.filter((o) => o.selected).map((o) => o.key)));
  const chosen = draft ?? saved;
  const dirty = draft != null && (draft.size !== saved.size || [...draft].some((k) => !saved.has(k)));
  const toggle = (k) => setDraft(() => { const next = new Set(chosen); if (next.has(k)) next.delete(k); else next.add(k); return next; });

  async function onSave() {
    try {
      await save.mutateAsync([...chosen]);
      setDraft(null);
      toast.success(t('v2.prefs.saved', 'Business preferences saved.'));
    } catch (err) {
      toast.error(err?.response?.data?.message || t('v2.prefs.error', 'Could not save. Your choices are kept: try again.'));
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('us.features.title', 'Features')} backHref="/business/more" />
      <div className="flex-1 space-y-3 p-4 pb-28">
        <p className="text-sm text-muted-foreground">{t('us.features.intro', 'Show customers what your business offers. Set what we fill in for new Gifts under Business preferences.')}</p>
        {isLoading && <FormSkeleton />}
        {isError && <p role="alert" className="text-sm text-destructive">{t('v2.prefs.loadError', 'Could not load your preferences.')}</p>}
        {data && !data.available && <p className="rounded-xl bg-warning/10 px-3 py-2 text-sm text-navy">{t('v2.prefs.unavailable', 'Business preferences are not available yet.')}</p>}
        {data?.groups.map((g) => {
          const count = g.options.filter((o) => chosen.has(o.key)).length;
          const isOpen = !!open[g.key];
          return (
            <section key={g.key} id={g.key} className="scroll-mt-20 overflow-hidden rounded-2xl border border-border bg-card" data-testid={`prefs-group-${g.key}`}>
              <button
                type="button"
                onClick={() => setOpen((s) => ({ ...s, [g.key]: !s[g.key] }))}
                aria-expanded={isOpen}
                aria-controls={`prefs-${g.key}`}
                className="flex min-h-14 w-full items-center gap-3 px-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                data-testid={`prefs-toggle-${g.key}`}
              >
                <span className="flex-1 text-[15px] font-bold text-navy">{locale === 'en' ? g.label_en : g.label_nl}</span>
                <span className="text-sm font-semibold text-muted-foreground" data-testid={`prefs-count-${g.key}`}>{count}/{g.total}</span>
                <ChevronDown className={cn('size-5 text-muted-foreground transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
              </button>
              {isOpen && (
                <ul id={`prefs-${g.key}`} className="divide-y divide-border border-t border-border">
                  {g.options.map((o) => {
                    const on = chosen.has(o.key);
                    return (
                      <li key={o.key}>
                        <label className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2.5 text-sm text-navy">
                          <input type="checkbox" checked={on} onChange={() => toggle(o.key)} disabled={!data.available} className="peer sr-only" data-testid={`pref-${o.key}`} />
                          <span aria-hidden="true" className={cn('flex size-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary', on ? 'border-primary bg-primary text-white' : 'border-muted-foreground/40 bg-background')}>
                            {on && <Check className="size-3.5" strokeWidth={3} />}
                          </span>
                          <span>{label(o)}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      {data?.available && (
        <div className="sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-30 border-t border-border bg-background/95 px-4 pb-3 pt-3 backdrop-blur">
          <button
            type="button"
            onClick={onSave}
            disabled={!dirty || save.isPending}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-bold text-primary-foreground disabled:opacity-50"
            data-testid="prefs-save"
          >
            {save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {t('v2.prefs.save', 'Save')}
          </button>
        </div>
      )}
    </div>
  );
}
