'use client';

/**
 * Gift Wrapped (Master V2) - the Wrapped part of the Personalise step, in this order on one screen:
 *  1. the Wish (reused from Give when already chosen, otherwise picked here from the Give taxonomy - no separate page),
 *  2. the Vibe (only vibes that have an approved active story for this Wish + language - one scrolling row of cards),
 *  3. "Another Story" (only when at least two eligible stories exist for the Wish + vibe),
 *  4. Together (only for a Gift LocalGifts has verified for Together),
 *  5. the preview overview card.
 * Everything here is a CHOICE: the server picks the story and decides what is valid when the choices are saved.
 * The recipient name, message and video use the fields the Personalise step already has. No story number is ever shown.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Eye, Loader2, RefreshCw, Users } from 'lucide-react';
import Image from 'next/image';
import { Input } from '@/components/ui/input';

const card = (on) =>
  `relative flex min-h-[84px] w-[9.5rem] shrink-0 snap-start flex-col items-start gap-0.5 rounded-2xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? 'border-primary bg-accent text-primary' : 'border-transparent bg-muted text-navy hover:bg-muted/70'}`;

const chip = (on) =>
  `inline-flex min-h-11 items-center rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? 'bg-primary text-primary-foreground' : 'bg-muted text-navy hover:bg-muted/70'}`;

export function WrappedPersonalise({
  value, onChange, goals = [], vibes, vibesLoading = false, options, locale, t, vibeError, previewError, onPreview, previewing, nameMax = 50,
  hideSenderName = false, recipientName = '', hasMessage = false, hasVideo = false,
  canAnother = false, onAnother, anotherBusy = false, anotherNotice = null, togetherError = null,
}) {
  const nl = locale === 'nl';
  const wishes = goals.flatMap((g) => g.wishes ?? []);
  const wishLabel = (key) => {
    const w = wishes.find((x) => x.system_key === key);
    return w ? (nl ? w.label_nl : w.label_en) : key;
  };
  const [pickerOpen, setPickerOpen] = useState(false);
  const [openGoal, setOpenGoal] = useState(null);
  const wishOpen = pickerOpen || !value.wishKey;
  const offered = vibes?.vibes ?? [];
  const label = (v) => (nl ? v.label_nl : v.label_en);
  const desc = (key) => t(`wrapped.vibe_desc.${key}`, '');
  const selected = value.vibeKey ?? null;
  const selectedVibe = offered.find((v) => v.key === selected);
  const termsText = nl ? options?.together_terms_nl || options?.together_terms_en : options?.together_terms_en || options?.together_terms_nl;

  function pickWish(key) {
    setPickerOpen(false);
    if (key !== value.wishKey) onChange({ wishKey: key, vibeKey: null });
  }

  const rowRef = useRef(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const updateEdges = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);
  useEffect(() => {
    const el = rowRef.current;
    if (!el) return undefined;
    updateEdges();
    const ro = new ResizeObserver(updateEdges);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateEdges, offered.length]);
  const slide = (dir) => rowRef.current?.scrollBy({ left: dir * rowRef.current.clientWidth * 0.7, behavior: 'smooth' });

  const recipientLine = [
    recipientName || t('wrapped.preview_no_name', 'No name'),
    hasMessage || hasVideo
      ? [hasMessage && t('wrapped.preview_message', 'message'), hasVideo && t('wrapped.preview_video', 'video')].filter(Boolean).join(' + ')
      : t('wrapped.preview_no_msg', 'no message or video'),
  ].join(' · ');

  return (
    <section className="space-y-6" data-testid="wrapped-personalise" aria-label={t('wrapped.section_title', 'Your Wrapped gift')}>
      <p className="text-xs text-muted-foreground">{t('wrapped.section_hint', 'A short story they open before they see the gift. Choose the occasion and a vibe, and we pick the story.')}</p>

      {/* sender name (normally rendered beside the recipient name by the Personalise screen) */}
      {!hideSenderName && (
        <div className="space-y-1.5">
          <label htmlFor="wrappedSenderName" className="text-[13px] text-muted-foreground">
            {t('wrapped.sender_name', 'Your name')} {t('checkout.personalise.optional', '(optional)')}
          </label>
          <Input
            id="wrappedSenderName"
            value={value.senderName}
            maxLength={nameMax}
            onChange={(e) => onChange({ senderName: e.target.value })}
            placeholder={t('wrapped.sender_placeholder', 'Shown as "From …"')}
            className="h-12 rounded-2xl bg-background px-4 text-base"
          />
        </div>
      )}

      {/* wish: reused from Give when already chosen, otherwise picked right here */}
      <div className="space-y-3" data-testid="wrapped-wish">
        <h3 className="text-xl font-extrabold text-navy">{t('wrapped.wish_title', 'What is the occasion?')}</h3>
        {value.wishKey && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary bg-accent px-4 py-1 text-primary">
            <span className="flex min-w-0 items-center gap-2">
              <Check className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate text-[15px] font-bold" data-testid="wrapped-wish-selected">{wishLabel(value.wishKey)}</span>
            </span>
            <button type="button" onClick={() => setPickerOpen((o) => !o)} aria-expanded={wishOpen} data-testid="wrapped-wish-change" className="min-h-11 shrink-0 px-1 text-sm font-bold underline-offset-2 hover:underline">
              {t('wrapped.wish_change', 'Change')}
            </button>
          </div>
        )}
        {wishOpen && (
          <div className="space-y-3 rounded-2xl bg-muted/50 p-3" data-testid="wrapped-wish-picker">
            {goals.map((g) => {
              const open = openGoal === g.system_key;
              return (
                <div key={g.system_key} className="rounded-xl bg-background">
                  <button type="button" onClick={() => setOpenGoal(open ? null : g.system_key)} aria-expanded={open} data-testid={`wrapped-goal-${g.system_key}`} className="flex min-h-11 w-full items-center justify-between gap-2 px-3.5 text-left text-sm font-bold text-navy">
                    {nl ? g.label_nl : g.label_en}
                    <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                  {open && (
                    <div className="flex flex-wrap gap-2 px-3 pb-3" role="radiogroup" aria-label={nl ? g.label_nl : g.label_en}>
                      {(g.wishes ?? []).map((w) => (
                        <button key={w.system_key} type="button" role="radio" aria-checked={value.wishKey === w.system_key} onClick={() => pickWish(w.system_key)} className={chip(value.wishKey === w.system_key)} data-testid={`wrapped-wish-${w.system_key}`}>
                          {nl ? w.label_nl : w.label_en}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {goals.length === 0 && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> {t('wrapped.loading', 'Loading…')}</p>}
          </div>
        )}
      </div>

      {/* vibe: only the vibes that have an approved active story for this Wish + language */}
      <div className="space-y-3" data-testid="wrapped-vibes">
        <h3 className="text-xl font-extrabold text-navy">{t('wrapped.vibe_title', 'Choose a vibe')}</h3>
        {!value.wishKey ? (
          <p className="text-xs text-muted-foreground" data-testid="wrapped-vibes-need-wish">{t('wrapped.vibe_pick_wish', 'Choose an occasion first to see the vibes.')}</p>
        ) : vibesLoading || !vibes ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> {t('wrapped.loading', 'Loading…')}</p>
        ) : offered.length === 0 ? (
          <p role="status" className="rounded-2xl bg-muted p-4 text-sm text-navy" data-testid="wrapped-no-vibes">
            {t('wrapped.vibe_none', 'No Wrapped story is available for this occasion yet. Choose another occasion, or send a Classic card.')}
          </p>
        ) : (
          <>
            <div className="relative -mx-1">
              <div ref={rowRef} onScroll={updateEdges} className="no-scrollbar flex snap-x gap-2.5 overflow-x-auto scroll-smooth px-1 py-1" role="radiogroup" aria-label={t('wrapped.vibe_title', 'Choose a vibe')}>
                {offered.map((v) => (
                  <button key={v.key} type="button" role="radio" aria-checked={selected === v.key} onClick={() => onChange({ vibeKey: v.key })} className={card(selected === v.key)} data-testid={`wrapped-vibe-${v.key}`}>
                    <span className="pr-5 text-[15px] font-bold leading-tight">{label(v)}</span>
                    {desc(v.key) && <span className={`text-xs leading-snug ${selected === v.key ? 'text-primary/80' : 'text-muted-foreground'}`}>{desc(v.key)}</span>}
                    {selected === v.key && <Check className="absolute right-2.5 top-3 size-4" aria-hidden="true" />}
                  </button>
                ))}
              </div>
              {edges.left && (
                <button type="button" onClick={() => slide(-1)} aria-label={t('wrapped.vibes_prev', 'Previous vibes')} data-testid="wrapped-vibes-prev" className="absolute left-0 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-background shadow-md ring-1 ring-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
              )}
              {edges.right && (
                <button type="button" onClick={() => slide(1)} aria-label={t('wrapped.vibes_next', 'More vibes')} data-testid="wrapped-vibes-next" className="absolute right-0 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-background shadow-md ring-1 ring-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <ChevronRight className="size-4" aria-hidden="true" />
                </button>
              )}
            </div>
            {canAnother && selected && (
              <div className="space-y-1">
                <button type="button" onClick={onAnother} disabled={anotherBusy} data-testid="wrapped-another-story" className="inline-flex min-h-11 items-center gap-2 rounded-full px-1 text-sm font-bold text-primary underline-offset-2 hover:underline disabled:opacity-60">
                  {anotherBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-4" aria-hidden="true" />}
                  {t('wrapped.another_story', 'Show me another story')}
                </button>
                {anotherNotice && <p role="status" className="text-xs text-muted-foreground" data-testid="wrapped-another-notice">{anotherNotice}</p>}
              </div>
            )}
          </>
        )}
        {vibeError && <p role="alert" className="text-xs font-medium text-destructive" data-testid="wrapped-vibe-error">{vibeError}</p>}
      </div>

      {/* Together */}
      {options?.together_available && (
        <div className="space-y-2 rounded-2xl bg-muted p-4" data-testid="wrapped-together">
          <label className="flex cursor-pointer items-start gap-3">
            <Users className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-bold leading-tight text-navy">{t('wrapped.together_short', 'Experience together')}</span>
              <span className="block text-sm font-medium text-navy">{t('wrapped.together_title', 'Together: I am coming with you')}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{t('wrapped.together_hint', 'The story ends with a twist: you will enjoy it together. Nothing extra is added or booked.')}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={value.together}
              onChange={(e) => onChange({ together: e.target.checked, togetherTermsAccepted: e.target.checked ? value.togetherTermsAccepted : false })}
              className="relative mt-1 h-8 w-14 shrink-0 cursor-pointer appearance-none rounded-full bg-muted-foreground/25 transition-colors before:absolute before:left-1 before:top-1 before:size-6 before:rounded-full before:bg-white before:shadow before:transition-transform before:content-[''] checked:bg-primary checked:before:translate-x-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              data-testid="wrapped-together-toggle"
            />
          </label>
          {togetherError && <p role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900" data-testid="wrapped-together-error">{togetherError}</p>}
          {value.together && termsText && (
            <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-background p-3 text-xs text-navy">
              <input type="checkbox" checked={value.togetherTermsAccepted} onChange={(e) => onChange({ togetherTermsAccepted: e.target.checked })} className="mt-0.5 size-4 shrink-0 accent-primary" data-testid="wrapped-together-terms" />
              <span><span className="font-semibold">{t('wrapped.together_terms', 'I agree to these terms:')}</span> {termsText}</span>
            </label>
          )}
        </div>
      )}

      {/* preview: the "Jouw Wrapped-preview" overview card - cover, a play bar and summary rows. */}
      <div className="space-y-3">
        <h3 className="text-xl font-extrabold text-navy">{t('wrapped.preview_title', 'Your Wrapped preview')}</h3>
        <div className="overflow-hidden rounded-2xl bg-muted">
          <div className="relative h-44 bg-accent">
            <Image src="/unwrap.jpg" alt="" fill sizes="(min-width:1024px) 400px, 100vw" className="object-cover object-center" />
          </div>
          <button
            type="button"
            onClick={onPreview}
            disabled={previewing || !value.wishKey || !selected}
            data-testid="wrapped-preview-button"
            className="flex h-14 w-full items-center gap-3 bg-primary px-4 text-base font-bold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {previewing ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
            {t('wrapped.preview', 'Preview your Wrapped gift')}
          </button>
          <dl className="divide-y divide-border bg-background px-4 text-sm">
            <div className="py-3"><dt className="font-bold text-navy">{t('wrapped.preview_row_recipient', 'Recipient and message')}</dt><dd className="text-muted-foreground">{recipientLine}</dd></div>
            <div className="py-3">
              <dt className="font-bold text-navy">{t('wrapped.preview_row_vibe', 'Vibe')}</dt>
              <dd className="text-muted-foreground">{selectedVibe && value.wishKey ? `${wishLabel(value.wishKey)} · ${label(selectedVibe)}` : '—'}</dd>
            </div>
            {options?.together_available && (
              <div className="py-3"><dt className="font-bold text-navy">{t('wrapped.together_short', 'Experience together')}</dt><dd className="text-muted-foreground">{value.together ? t('wrapped.preview_on', 'On') : t('wrapped.preview_off', 'Off')}</dd></div>
            )}
          </dl>
        </div>
        {previewError && <p role="alert" className="text-xs font-medium text-destructive" data-testid="wrapped-preview-error">{previewError}</p>}
      </div>
    </section>
  );
}
