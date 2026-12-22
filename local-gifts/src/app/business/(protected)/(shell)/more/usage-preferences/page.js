'use client';

/**
 * Meer › Zaakvoorkeuren (Gebruik & Contact V2.6, 18 Dec 2026; client answers 22 Dec 2026). The usual methods and contact rules that are
 * copied once into every NEW Gift (each Gift owns its own editable copy; changing these never touches existing drafts, published Gifts
 * or purchased terms). The four usage boxes are limited to Kenmerken → Uitvoering (client answer 1); "Is vooraf contact nodig?" is asked
 * once for In de zaak / Afhalen; the customer preview updates live from the unsaved choices. Owners and managers save; others read.
 * `?from=suggestion` (Home card "Aanpassen") prefills the form from the first Gift's choices.
 */
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ChevronDown, Loader2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useUsageDefaults, useSaveUsageDefaults, usageSaveError } from '@/hooks/useUsageDefaults';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { usageCopy } from '@/lib/i18n/usage';
import { normalizeMethods, contactFor, contactComplete } from '@/lib/usage/rules';
import { UsageMethodBoxes, ContactRuleQuestion, CustomerPreview, UitvoeringNote, shareRules, initialPerMethod } from '@/components/business/usage/UsageFields';
import { cn } from '@/lib/utils';

const MAX_INSTRUCTIONS = 500;
const isHttps = (v) => { try { return new URL(v).protocol === 'https:'; } catch { return false; } };

function Collapsible({ title, open, onToggle, children, testId }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card" data-testid={testId}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-12 w-full items-center gap-3 px-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary" data-testid={`${testId}-toggle`}>
        <span className="flex-1 text-sm font-bold text-navy">{title}</span>
        <ChevronDown className={cn('size-5 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && <div className="space-y-3 border-t border-border p-4">{children}</div>}
    </section>
  );
}

function PreferencesForm({ data, initial, locationId, u, locale }) {
  const save = useSaveUsageDefaults(locationId);
  const readOnly = !data.can_edit;
  const allowed = data.allowed_methods ?? [];
  const [methods, setMethods] = useState(() => normalizeMethods(initial?.methods));
  const [rules, setRules] = useState(() => ({ ...(initial?.contact ?? {}) }));
  const [perMethod, setPerMethod] = useState(() => initialPerMethod(initial?.methods ?? [], initial?.contact));
  const [instr, setInstr] = useState(() => ({ nl: initial?.instructions_nl ?? '', en: initial?.instructions_en ?? '' }));
  const [instrOpen, setInstrOpen] = useState(() => !!(initial?.instructions_nl || initial?.instructions_en));
  const [links, setLinks] = useState(() => ({ book: data.links?.book ?? '', order: data.links?.order ?? '' }));
  const [linksOpen, setLinksOpen] = useState(false);
  const [declared, setDeclared] = useState(false);
  const pub = data.contact ?? {};
  const channels = ['phone', 'email'].filter((c) => !!pub[c]);
  const [channel, setChannel] = useState(() => (channels.includes(pub.channel) ? pub.channel : pub.preferred ?? channels[0] ?? null));
  const [errors, setErrors] = useState({});

  const toggle = (m) => {
    const next = methods.includes(m) ? methods.filter((x) => x !== m) : normalizeMethods([...methods, m]);
    setMethods(next);
    setRules((r) => shareRules(next, r, perMethod));
    setErrors((e) => ({ ...e, methods: false }));
  };
  const onRules = (r) => { setRules(r); setErrors((e) => ({ ...e, contact: false })); };
  const onPerMethod = (on) => { setPerMethod(on); if (!on) setRules((r) => shareRules(methods, r, false)); };

  const contactInfo = channels.length ? { phone: pub.phone, email: pub.email, preferred: channel } : null;
  const linkError = (v) => !!v.trim() && !isHttps(v.trim());

  async function onSave() {
    const errs = { methods: !methods.length, contact: !!methods.length && !contactComplete(methods, rules), book: linkError(links.book), order: linkError(links.order) };
    setErrors(errs);
    if (errs.methods || errs.contact) { toast.error(errs.methods ? u('us.pickOne') : u('us.answerContact')); return; }
    if (errs.book || errs.order) { setLinksOpen(true); toast.error(u('us.linkHttps')); return; }
    const body = {
      methods,
      contact: contactFor(methods, rules),
      instructions_nl: instr.nl.trim() || null,
      instructions_en: instr.en.trim() || null,
      ...(channel && channels.includes(channel) ? { channel } : {}),
      book_link: links.book.trim() || null,
      order_link: links.order.trim() || null,
      ...(declared ? { links_declared: true } : {}),
      expected_updated_at: data.updated_at ?? null,
    };
    try {
      await save.mutateAsync(body);
      toast.success(u('us.saved'));
    } catch (err) {
      // The form keeps every choice; a stale write asks for a reload.
      toast.error(usageSaveError(err, u));
    }
  }

  return (
    <>
      <div className="flex-1 space-y-3 p-4 pb-6" data-testid="usage-prefs-form" data-readonly={readOnly ? 'true' : 'false'}>
        {readOnly && <p className="rounded-xl bg-muted px-3 py-2 text-sm text-navy" data-testid="usage-prefs-readonly">{u('us.readOnly')}</p>}

        <section className="space-y-3 rounded-2xl border border-border bg-card p-4" id="usage-methods">
          <h2 className="text-[15px] font-bold text-navy">{u('us.prefs.methodsQ')} <span className="text-primary">*</span></h2>
          <UsageMethodBoxes u={u} value={methods} allowed={allowed} onToggle={toggle} disabled={readOnly} label={u('us.prefs.methodsQ')} testPrefix="prefs-usage" />
          {errors.methods && <p role="alert" className="text-xs font-medium text-destructive" data-testid="prefs-usage-error">{u('us.pickOne')}</p>}
          <UitvoeringNote u={u} />
          <ContactRuleQuestion u={u} methods={methods} rules={rules} perMethod={perMethod} onRules={onRules} onPerMethod={onPerMethod} disabled={readOnly} error={errors.contact} idPrefix="prefs" />
        </section>

        <section className="space-y-2 rounded-2xl border border-border bg-card p-4" data-testid="prefs-channel">
          <h2 className="text-sm font-bold text-navy">{u('us.channel')}</h2>
          {channels.length ? (
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={u('us.channel')}>
              {channels.map((c) => (
                <label key={c} className={cn('flex min-h-12 flex-col justify-center rounded-xl px-3 py-2 text-sm', channel === c ? 'bg-primary/10 text-primary ring-2 ring-primary' : 'bg-background text-navy ring-1 ring-border', readOnly ? 'cursor-not-allowed opacity-70' : 'cursor-pointer')}>
                  <input type="radio" name="prefs-channel" className="sr-only" checked={channel === c} disabled={readOnly} onChange={() => setChannel(c)} data-testid={`prefs-channel-${c}`} />
                  <span className="font-semibold">{u(`us.channel.${c}`)}</span>
                  <span className="truncate text-xs text-muted-foreground">{pub[c]}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="flex gap-2 rounded-xl bg-warning/10 px-3 py-2.5 text-xs text-navy" data-testid="prefs-missing-contact">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              <span>{u('us.missingContact')} <Link href="/business/more/profile" className="font-semibold text-primary underline">{u('us.missingContactLink')}</Link></span>
            </p>
          )}
        </section>

        <Collapsible title={u('us.instructions')} open={instrOpen} onToggle={() => setInstrOpen((v) => !v)} testId="prefs-instructions">
          {['nl', 'en'].map((l) => (
            <div key={l} className="space-y-1">
              <label htmlFor={`prefs-instr-${l}`} className="text-xs font-semibold text-navy">{u(l === 'nl' ? 'us.instructionsNl' : 'us.instructionsEn')}</label>
              <Textarea id={`prefs-instr-${l}`} value={instr[l]} maxLength={MAX_INSTRUCTIONS} disabled={readOnly} placeholder={u('us.instructionsPh')} onChange={(e) => setInstr((s) => ({ ...s, [l]: e.target.value }))} data-testid={`prefs-instr-${l}`} />
              <p className="text-right text-[11px] text-muted-foreground">{instr[l].length}/{MAX_INSTRUCTIONS}</p>
            </div>
          ))}
        </Collapsible>

        <Collapsible title={u('us.links')} open={linksOpen} onToggle={() => setLinksOpen((v) => !v)} testId="prefs-links">
          {[['book', 'us.bookLink'], ['order', 'us.orderLink']].map(([k, key]) => (
            <div key={k} className="space-y-1">
              <label htmlFor={`prefs-link-${k}`} className="text-xs font-semibold text-navy">{u(key)}</label>
              <Input id={`prefs-link-${k}`} type="url" inputMode="url" value={links[k]} disabled={readOnly} placeholder="https://" onChange={(e) => { setLinks((s) => ({ ...s, [k]: e.target.value })); setDeclared(false); }} className="h-11 rounded-xl" data-testid={`prefs-link-${k}`} />
              {(errors[k] || linkError(links[k])) && <p className="text-xs text-destructive" data-testid={`prefs-link-${k}-error`}>{u('us.linkHttps')}</p>}
            </div>
          ))}
          {(links.book.trim() || links.order.trim()) && (
            <label className="flex gap-2.5 text-xs text-navy">
              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={declared} disabled={readOnly} onChange={(e) => setDeclared(e.target.checked)} data-testid="prefs-declaration" />
              <span>{u('us.declaration')}</span>
            </label>
          )}
        </Collapsible>

        <CustomerPreview u={u} locale={locale} methods={methods} rules={rules} contact={contactInfo} instructions_nl={instr.nl || null} instructions_en={instr.en || null} testId="prefs-preview" />
      </div>
      {!readOnly && (
        // Above the fixed bottom navigation and the safe area (V2.6 page 2).
        <div className="sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-30 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
          <button type="button" onClick={onSave} disabled={save.isPending} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-bold text-primary-foreground disabled:opacity-50" data-testid="prefs-save-usage">
            {save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {u('us.save')}
          </button>
        </div>
      )}
    </>
  );
}

function UsagePreferences() {
  const { locale } = useBusinessLocalization();
  const u = usageCopy(locale);
  const { locationId } = useCurrentLocation();
  const params = useSearchParams();
  const fromSuggestion = params.get('from') === 'suggestion';
  const { data, isLoading, isError } = useUsageDefaults(locationId);
  const ready = data && typeof data === 'object' && Array.isArray(data.allowed_methods);
  // Saved defaults win; "Aanpassen" on the Home card (no defaults yet) starts from the first Gift's choices.
  const initial = ready ? (fromSuggestion && data.status !== 'confirmed' && data.suggestion ? data.suggestion : data.defaults) : null;
  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={u('us.prefs.title')} backHref="/business/more" />
      {isLoading && <div className="p-4"><FormSkeleton /></div>}
      {(isError || (!isLoading && data !== undefined && !ready)) && <p role="alert" className="p-4 text-sm text-destructive" data-testid="prefs-load-error">{u('us.loadFailed')}</p>}
      {ready && <PreferencesForm key={`${data.updated_at ?? 'new'}-${fromSuggestion ? 's' : 'd'}`} data={data} initial={initial} locationId={locationId} u={u} locale={locale} />}
    </div>
  );
}

export default function UsagePreferencesPage() {
  return (
    <Suspense fallback={<div className="p-4"><FormSkeleton /></div>}>
      <UsagePreferences />
    </Suspense>
  );
}
