'use client';

/**
 * "Suggest a Local Favourite" (client brief 06, 30 Nov 2026): the redesigned recommendation form + confirmation screen, after the mobile
 * mock-up. Used by the page /suggest-a-local-favourite and by the Coming Soon dialog (LocalTipDialog), so there is still one form.
 *
 * Two ways to add the business:
 *   - "Search with Google": the existing public business/address search (GET /api/geocode/search?kind=business, Google Places on the
 *     server; the key never reaches the browser). Picking a result fills name, city and category (GET /api/geocode/place/:id). When the
 *     server has no Google key it answers with address rows without a place id: the form then says search is unavailable and offers
 *     manual entry.
 *   - "Enter Manually": business name + city (required) and category (optional). Always available.
 * The personal recommendation stays optional, no account is needed, and every tip goes to the existing POST /api/lg/local-tips (Admin:
 * Early access -> Recommendations). A repeat tip for the same name + city is counted there, not stored twice.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, Heart, Loader2, MapPin, Pencil, Plus, Search, Send, Store, X } from 'lucide-react';
import { lgCustomerApi } from '@/services/customerApi';
import { geocodeApi } from '@/services/api';
import { useLocalization } from '@/providers/LocalizationProvider';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { MiniStore, RibbonWaves, SkylineLine, StorefrontArt, ThankYouArt } from './SuggestArt';

const REASON_MAX = 250;
const FIELD = 'h-12 w-full rounded-2xl border border-border bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition focus:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30';
const EMPTY = { name: '', city: '', category: '' };

/** A Google autocomplete session token (one per type-then-pick). */
function newSession() {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function GoogleG({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1-3.22 0-5.85-2.67-5.85-5.96S8.78 6.26 12 6.26c1.83 0 3.06.78 3.76 1.45l2.57-2.47C16.68 3.7 14.55 2.75 12 2.75 6.9 2.75 2.75 6.9 2.75 12S6.9 21.25 12 21.25c5.34 0 8.88-3.75 8.88-9.04 0-.6-.07-1.06-.15-1.51z" />
    </svg>
  );
}

function OptionalPill({ label }) {
  return <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">{label}</span>;
}

function ErrorText({ id, children }) {
  if (!children) return null;
  return <p id={id} role="alert" className="mt-1.5 text-xs font-medium text-destructive">{children}</p>;
}

export function SuggestFavourite({ onClose, onExplore, headingLevel = 'h1' }) {
  const { t, locale } = useLocalization();
  const uid = useId();
  const Heading = headingLevel;
  const [mode, setMode] = useState('google'); // google | manual
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [search, setSearch] = useState('idle'); // idle | loading | done | unavailable
  const [resolving, setResolving] = useState(false);
  const [selected, setSelected] = useState(null); // { name, city, category, address, place_id }
  const [v, setV] = useState(EMPTY);
  const [reason, setReason] = useState('');
  const [trap, setTrap] = useState('');
  const [errors, setErrors] = useState({});
  const [state, setState] = useState('idle'); // idle | sending | done
  const debounceRef = useRef(null);
  const sessionRef = useRef(null);
  const reqRef = useRef(0);
  const rootRef = useRef(null);
  const doneTitleRef = useRef(null);
  const formTitleRef = useRef(null);
  const focusFormTitle = useRef(false);

  useEffect(() => () => clearTimeout(debounceRef.current), []);

  // The confirmation takes focus (screen readers announce it); "Suggest Another Business" brings focus back to the form title.
  useEffect(() => {
    if (state === 'done') doneTitleRef.current?.focus();
    else if (focusFormTitle.current) { focusFormTitle.current = false; formTitleRef.current?.focus(); }
  }, [state]);

  const set = (k) => (e) => setV((p) => ({ ...p, [k]: e.target.value }));

  function switchMode(next) {
    if (next === mode) return;
    setMode(next);
    setErrors({});
    // A Google pick carries over to the manual fields, so switching never loses what was found.
    if (next === 'manual' && selected) setV({ name: selected.name ?? '', city: selected.city ?? '', category: selected.category ?? '' });
  }

  function onQuery(next) {
    setQuery(next);
    setErrors((e) => ({ ...e, pick: undefined }));
    clearTimeout(debounceRef.current);
    const q = next.trim();
    if (q.length < 3) { setResults([]); setSearch('idle'); return; }
    setSearch('loading');
    debounceRef.current = setTimeout(async () => {
      const req = ++reqRef.current;
      try {
        if (!sessionRef.current) sessionRef.current = newSession();
        const res = await geocodeApi.search(q, sessionRef.current, { kind: 'business', lang: locale === 'en' ? 'en' : 'nl' });
        if (req !== reqRef.current) return;
        const rows = Array.isArray(res.data) ? res.data : [];
        // Rows without a Google place id = the server has no Google key (address search only): not a business search.
        if (rows.length && rows.some((r) => !r.place_id)) { setResults([]); setSearch('unavailable'); return; }
        setResults(rows.slice(0, 5));
        setSearch('done');
      } catch {
        if (req !== reqRef.current) return;
        setResults([]);
        setSearch('unavailable');
      }
    }, 350);
  }

  async function pick(r) {
    const session = sessionRef.current;
    sessionRef.current = null;
    setResults([]);
    setSearch('idle');
    setResolving(true);
    const fallbackName = String(r.label ?? '').split(',')[0].trim();
    try {
      const { data: p } = await geocodeApi.place(r.place_id, session);
      const found = { name: p?.name || fallbackName, city: p?.city || '', category: p?.category || '', address: p?.label || r.label, place_id: p?.place_id || r.place_id };
      if (!found.city) {
        // Google did not give a city: finish it by hand, with what was found already filled in.
        setV({ name: found.name, city: '', category: found.category });
        setMode('manual');
        setErrors({ city: t('sg.err_city') });
      } else {
        setSelected(found);
        setQuery('');
      }
    } catch {
      setV({ name: fallbackName, city: '', category: '' });
      setMode('manual');
    } finally {
      setResolving(false);
    }
  }

  function clearSelection() {
    setSelected(null);
    setQuery('');
  }

  async function submit(e) {
    e.preventDefault();
    const next = {};
    let body;
    if (mode === 'google') {
      if (!selected) next.pick = t('sg.err_pick');
      else body = { business_name: selected.name, city: selected.city, category: selected.category, google_place_id: selected.place_id, address: selected.address };
    } else {
      if (!v.name.trim()) next.name = t('sg.err_name');
      if (!v.city.trim()) next.city = t('sg.err_city');
      body = { business_name: v.name, city: v.city, category: v.category };
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    setState('sending');
    try {
      await lgCustomerApi.localTip({ ...body, reason, locale, website: trap });
      setState('done');
      rootRef.current?.scrollIntoView?.({ block: 'start' });
    } catch {
      setErrors({ form: t('sg.err_generic') });
      setState('idle');
    }
  }

  function another() {
    clearTimeout(debounceRef.current);
    setMode('google'); setQuery(''); setResults([]); setSearch('idle'); setSelected(null);
    setV(EMPTY); setReason(''); setTrap(''); setErrors({});
    focusFormTitle.current = true;
    setState('idle');
    rootRef.current?.scrollIntoView?.({ block: 'start' });
  }

  const header = (
    <div className="flex items-center justify-between px-5 pt-4 sm:px-7 sm:pt-6">
      <BrandLogo width="min(40vw, 156px)" testId="suggest-logo" />
      <button type="button" onClick={onClose} aria-label={t('sg.close')} data-testid="suggest-close" className="-mr-2 flex size-11 items-center justify-center rounded-full text-foreground/70 transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <X className="size-6" strokeWidth={1.8} aria-hidden="true" />
      </button>
    </div>
  );

  if (state === 'done') {
    return (
      <div ref={rootRef} data-testid="tip-dialog" data-state="done" className="relative flex min-h-full flex-1 flex-col overflow-hidden">
        {header}
        <div role="status" data-testid="tip-success" className="relative z-10 flex flex-1 flex-col items-center px-6 pb-40 pt-4 text-center sm:px-10">
          <ThankYouArt className="h-auto w-full max-w-[300px]" />
          <Heading ref={doneTitleRef} tabIndex={-1} className="mt-4 text-[30px] font-extrabold leading-[1.1] tracking-tight text-navy outline-none sm:text-[34px]" data-testid="suggest-done-title">
            {t('sg.done.title')}
          </Heading>
          <p className="mx-auto mt-4 max-w-[19rem] text-[16px] leading-relaxed text-muted-foreground">{t('sg.done.body')}</p>
          <div className="mt-8 flex w-full max-w-sm flex-col gap-3">
            <button type="button" onClick={onExplore} data-testid="suggest-explore" className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#E8111F] to-primary text-[16px] font-bold text-primary-foreground shadow-[0_8px_18px_-8px_rgba(211,0,20,0.6)] transition hover:opacity-95 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
              {t('sg.done.explore')} <ArrowRight className="size-5" aria-hidden="true" />
            </button>
            <button type="button" onClick={another} data-testid="suggest-another" className="flex h-14 w-full items-center justify-center gap-2 rounded-full border border-border bg-muted text-[15px] font-bold text-foreground transition hover:bg-muted/70 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <Plus className="size-5" aria-hidden="true" /> {t('sg.done.another')}
            </button>
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0">
          <SkylineLine className="relative z-10 mx-auto -mb-8 h-auto w-[78%] max-w-[340px]" />
          <RibbonWaves className="h-24 w-full" />
        </div>
      </div>
    );
  }

  const nameId = `${uid}-name`; const cityId = `${uid}-city`; const catId = `${uid}-cat`; const reasonId = `${uid}-reason`; const searchId = `${uid}-search`;

  return (
    <div ref={rootRef} data-testid="tip-dialog" data-state="form" className="relative flex min-h-full flex-1 flex-col overflow-hidden">
      {header}
      <form onSubmit={submit} noValidate className="relative z-10 flex flex-1 flex-col px-5 pb-28 sm:px-7" aria-labelledby={`${uid}-title`}>
        <StorefrontArt className="mx-auto mt-1 h-auto w-full max-w-[400px]" />
        <Heading id={`${uid}-title`} ref={formTitleRef} tabIndex={-1} className="mt-3 text-center text-[28px] font-extrabold leading-tight tracking-tight text-navy outline-none sm:text-[30px]" data-testid="suggest-title">
          {t('sg.title')}
        </Heading>
        <p className="mx-auto mt-2 max-w-[20rem] text-center text-[16px] leading-snug text-muted-foreground">{t('sg.sub')}</p>

        {/* Search with Google | Enter Manually */}
        <div role="group" aria-label={t('sg.mode_label')} className="mt-6 grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
          {[['google', t('sg.mode.google')], ['manual', t('sg.mode.manual')]].map(([key, label]) => {
            const on = mode === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                data-testid={`sg-mode-${key}`}
                onClick={() => switchMode(key)}
                className={`flex h-12 min-w-0 items-center justify-center gap-2 rounded-full px-2 text-[14px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-[15px] ${on ? 'bg-gradient-to-b from-[#E8111F] to-primary text-primary-foreground shadow-md' : 'text-foreground hover:bg-card/60'}`}
              >
                {key === 'google' ? <GoogleG className="size-5 shrink-0" /> : <Pencil className="size-[18px] shrink-0" aria-hidden="true" />}
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {mode === 'google' ? (
          <div className="mt-4" data-testid="sg-google">
            {!selected && (
              <>
                <label htmlFor={searchId} className="sr-only">{t('sg.search_label')}</label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <input
                    id={searchId}
                    type="search"
                    value={query}
                    onChange={(e) => onQuery(e.target.value)}
                    placeholder={t('sg.search_ph')}
                    autoComplete="off"
                    aria-invalid={!!errors.pick}
                    aria-describedby={errors.pick ? `${uid}-pick-err` : undefined}
                    data-testid="sg-search"
                    className={`${FIELD} h-[52px] rounded-full pl-12 text-[14px] sm:text-[15px]`}
                  />
                  {(search === 'loading' || resolving) && <Loader2 className="absolute right-4 top-1/2 size-5 -translate-y-1/2 animate-spin text-muted-foreground" aria-label={t('sg.searching')} />}
                </div>
                {results.length > 0 && (
                  <ul className="mt-2 overflow-hidden rounded-2xl border border-border bg-card shadow-lg" data-testid="sg-results">
                    {results.map((r) => (
                      <li key={r.place_id} className="border-b border-border last:border-0">
                        <button type="button" onClick={() => pick(r)} data-testid="sg-result" className="flex w-full items-start gap-3 px-4 py-3 text-left text-[14px] text-foreground transition hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
                          <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                          <span>{r.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {search === 'done' && results.length === 0 && (
                  <p className="mt-2 px-1 text-[13px] text-muted-foreground" data-testid="sg-no-results">{t('sg.no_results')}</p>
                )}
                {search === 'unavailable' && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[13px] text-muted-foreground" data-testid="sg-unavailable">
                    <span>{t('sg.search_unavailable')}</span>
                    <button type="button" onClick={() => switchMode('manual')} className="font-semibold text-primary underline-offset-2 hover:underline">{t('sg.mode.manual')}</button>
                  </div>
                )}
                <ErrorText id={`${uid}-pick-err`}>{errors.pick}</ErrorText>
              </>
            )}
            {selected && (
              <div data-testid="sg-selected">
                <p className="flex items-center gap-2 text-[16px] font-bold text-foreground"><Store className="size-5" aria-hidden="true" /> {t('sg.selected')}</p>
                <div className="mt-2 flex items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.12)]">
                  <span className="flex h-16 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-accent/60">
                    <MiniStore className="h-12 w-16" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[16px] font-bold text-foreground" data-testid="sg-selected-name">{selected.name}</p>
                    <p className="truncate text-[14px] text-muted-foreground" data-testid="sg-selected-meta">{[selected.city, selected.category].filter(Boolean).join(' · ')}</p>
                  </div>
                  <button type="button" onClick={clearSelection} aria-label={t('sg.clear')} data-testid="sg-clear" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-foreground transition hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    <X className="size-5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-3.5" data-testid="sg-manual">
            <div>
              <label htmlFor={nameId} className="mb-1.5 block text-[15px] font-bold text-foreground">{t('sg.name')}</label>
              <input id={nameId} className={FIELD} placeholder={t('sg.name_ph')} value={v.name} onChange={set('name')} maxLength={200} aria-invalid={!!errors.name} aria-describedby={errors.name ? `${nameId}-err` : undefined} autoComplete="off" />
              <ErrorText id={`${nameId}-err`}>{errors.name}</ErrorText>
            </div>
            <div>
              <label htmlFor={cityId} className="mb-1.5 block text-[15px] font-bold text-foreground">{t('sg.city')}</label>
              <input id={cityId} className={FIELD} placeholder={t('sg.city_ph')} value={v.city} onChange={set('city')} maxLength={120} aria-invalid={!!errors.city} aria-describedby={errors.city ? `${cityId}-err` : undefined} autoComplete="address-level2" />
              <ErrorText id={`${cityId}-err`}>{errors.city}</ErrorText>
            </div>
            <div>
              <label htmlFor={catId} className="mb-1.5 flex items-center gap-2 text-[15px] font-bold text-foreground">{t('sg.category')} <OptionalPill label={t('sg.optional')} /></label>
              <input id={catId} className={FIELD} placeholder={t('sg.category_ph')} value={v.category} onChange={set('category')} maxLength={80} autoComplete="off" />
            </div>
          </div>
        )}

        {/* personal recommendation (optional) */}
        <label htmlFor={reasonId} className="mt-5 flex items-center gap-2.5 text-[16px] font-bold text-foreground">
          <Heart className="size-6 shrink-0" strokeWidth={2} aria-hidden="true" /> {t('sg.special')}
        </label>
        <div className="mt-2 rounded-2xl border border-border bg-card px-4 pb-3 pt-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/30">
          <textarea
            id={reasonId}
            rows={3}
            maxLength={REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t('sg.special_ph')}
            aria-describedby={`${reasonId}-count`}
            data-testid="sg-reason"
            className="block w-full resize-none bg-transparent text-[15px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none"
          />
          <div className="mt-1 flex items-center justify-between">
            <OptionalPill label={t('sg.optional')} />
            <span id={`${reasonId}-count`} className="text-[13px] tabular-nums text-muted-foreground" data-testid="sg-count">{reason.length}/{REASON_MAX}</span>
          </div>
        </div>

        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Website <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label></div>
        {errors.form && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{errors.form}</p>}

        <button type="submit" disabled={state === 'sending' || resolving} data-testid="sg-submit" className="mt-5 flex h-14 w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-b from-[#E8111F] to-primary text-[17px] font-bold text-primary-foreground shadow-[0_8px_18px_-8px_rgba(211,0,20,0.6)] transition hover:opacity-95 active:scale-[0.99] disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
          {state === 'sending'
            ? (<><Loader2 className="size-5 animate-spin" aria-hidden="true" /> {t('sg.sending')}</>)
            : (<><Send className="size-5 -rotate-12" fill="currentColor" aria-hidden="true" /> {t('sg.submit')}</>)}
        </button>
        <p className="mt-4 flex items-center justify-center gap-2 text-center text-[14px] text-foreground/80">
          <Heart className="size-5 shrink-0 text-primary" strokeWidth={2} aria-hidden="true" /> {t('sg.footer')}
        </p>
      </form>
      <RibbonWaves className="pointer-events-none absolute inset-x-0 bottom-0 h-24 w-full" />
    </div>
  );
}
