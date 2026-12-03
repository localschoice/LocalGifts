'use client';

/**
 * Gift Flow V4.4 stage 2/3 "Gelegenheid & kaart" - the sender's card editor (client pack 18 Nov 2026), on the existing checkout screen.
 *
 *   1/2 Opening  the card front (2A from the V16 copy library, or the existing occasion copy). Bewerk tekst / Andere tekst / RED Volgende.
 *   2/2 Kaart    the card back: name on the card, card label, personal message (the 2B suggestion shows as a light placeholder until the
 *                buyer writes their own), signature, emoji (tap the heart), the existing video upload, "Bekijk volledig".
 *   Editing      inline fields on the original text positions; Annuleren (restore the pre-edit snapshot) and RED Opslaan replace the
 *                normal actions - one red primary action at a time.
 *   Both tabs    a subtle underlined "Doorgaan zonder persoonlijke kaart" under the red CTA: card off, draft kept, straight to 3/3.
 *
 * "Andere tekst" only offers approved texts for the selected occasion and never silently overwrites text the buyer wrote: it asks first.
 *
 * layout="stacked" (Universal Purchase Flow 23 Nov 2026, guided step 2B, mock 04): the same card, texts and editing, shown as front and back
 * one above the other, each with its own Bewerk tekst / Andere tekst, the video below. No tabs, no Volgende / skip: the page owns Preview
 * and Doorgaan. The front keeps its original presentation (red uppercase kicker, navy + red headline, grey closing; no frame).
 */
import { Fragment, useEffect, useRef, useState } from 'react';
import { Pencil, RefreshCw, Check, X, Play, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { EMOJI_OPTIONS, SKIN_TONES, DEFAULT_EMOJI, emojiValue, frontOf, sameFront, supportingOf, OCCASION_SET } from '@/lib/reveal/cardCopy';
import { PostcardFrame, PostcardHeading, PostageStamp, PostageStampSpace } from '@/components/reveal/Postcard';
import { VideoPlayerModal } from '@/components/reveal/VideoPlayerModal';

const fill = (s, vars) => Object.entries(vars).reduce((acc, [k, v]) => acc.replace(`{${k}}`, v), s);
const EDIT_INPUT = 'w-full rounded-md border border-dashed border-primary/50 bg-white/80 px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

function ConsentDialog({ t, onReplace, onKeep }) {
  const first = useRef(null);
  useEffect(() => { first.current?.focus(); }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6" data-testid="card-consent">
      <div role="alertdialog" aria-modal="true" aria-labelledby="card-consent-title" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
        <h2 id="card-consent-title" className="text-lg font-extrabold text-navy">{t('giftflow.consent_title', 'Replace your own text?')}</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">{t('giftflow.consent_body', '')}</p>
        <div className="mt-4 flex gap-2">
          <Button ref={first} variant="outline" className="h-11 flex-1 rounded-xl" onClick={onKeep} data-testid="card-consent-keep">{t('giftflow.consent_keep', 'Keep my text')}</Button>
          <Button className="h-11 flex-1 rounded-xl" onClick={onReplace} data-testid="card-consent-replace">{t('giftflow.consent_replace', 'Replace')}</Button>
        </div>
      </div>
    </div>
  );
}

function OtherTextSheet({ title, options, onPick, onClose, t, emptyText }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose} data-testid="card-other-sheet">
      <div role="dialog" aria-modal="true" aria-label={title} className="max-h-[80dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-navy">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('giftflow.cancel', 'Cancel')} className="flex size-9 items-center justify-center rounded-full bg-muted"><X className="size-4" aria-hidden="true" /></button>
        </div>
        {options.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{emptyText}</p>}
        <ul className="mt-3 space-y-2">
          {options.map((o) => (
            <li key={o.key}>
              <button
                type="button"
                onClick={() => onPick(o)}
                aria-pressed={!!o.current}
                className={cn('w-full rounded-2xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', o.current ? 'border-primary bg-accent' : 'border-border hover:bg-muted/40')}
                data-testid="card-other-option"
                data-set={o.setId ?? ''}
              >
                {o.current && <span className="mb-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-primary"><Check className="size-3" aria-hidden="true" />{t('giftflow.other_current', 'Current')}</span>}
                {o.render}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * #24 (24 Nov 2026): the card front in one hierarchy, everywhere (editor tabs, guided 2B, "Andere tekst" sheet, the Reveal itself):
 * Title (small red capitals) / Main message (two lines, navy + red) / Supporting text (grey) / Sender. Each part is edited on its own.
 */
function FrontText({ front, sender = null, t = null, size = 'md', onEditPart = null }) {
  const big = size === 'lg';
  const supporting = supportingOf(front);
  // 24 Nov 2026 (#24): tapping any text opens its inline editor at that spot (Edit text stays as a second entry point)
  const tap = (field) => (onEditPart ? {
    role: 'button', tabIndex: 0, onClick: () => onEditPart(field),
    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEditPart(field); } },
    className: 'cursor-text rounded-sm hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
  } : { className: '' });
  const tp = (field, cls) => { const p = tap(field); return { ...p, className: cn(cls, p.className) }; };
  return (
    <div className={big ? 'px-2 text-center' : ''}>
      {front.kicker && <p {...tp('kicker', cn('font-bold uppercase text-primary', big ? 'text-[12px] tracking-[0.32em]' : 'text-[11px] tracking-[0.2em]'))} data-testid="card-front-kicker">{front.kicker}</p>}
      <p className={cn('font-extrabold tracking-tight', big ? 'mt-1.5 text-[26px] leading-[1.12]' : 'mt-2 text-[24px] leading-[1.15]')} data-testid="card-front-headline">
        <span {...tp('line1', 'block text-navy')} data-testid="card-front-line1">{front.headline?.[0]}</span>
        {front.headline?.[1] && <span {...tp('line2', 'block italic text-primary')} data-testid="card-front-line2">{front.headline[1]}</span>}
      </p>
      {supporting && <p {...tp('closing', cn('lgr-hand text-navy/85', big ? 'mt-2.5 text-[17px] leading-snug' : 'mt-2.5 text-[17px] leading-snug'))} data-testid="card-front-closing">{supporting}</p>}
      {sender && t && <p {...tp('front-sender', cn('italic text-muted-foreground', big ? 'mt-3 text-sm' : 'mt-3 text-sm'))} data-testid="card-front-from">{fill(t('giftflow.from', 'From {name}'), { name: sender })}</p>}
    </div>
  );
}

/** The heart (default) / chosen emoji on the card; tap = 2 x 5 picker, long press on fist / folded hands = skin tones. */
function EmojiButton({ value, onChange, t }) {
  const [open, setOpen] = useState(false);
  const [tonesFor, setTonesFor] = useState(null);
  const timer = useRef(null);
  const longPressed = useRef(false);
  const shown = value || DEFAULT_EMOJI;
  const start = (opt) => {
    longPressed.current = false;
    if (!opt.tones) return;
    timer.current = setTimeout(() => { longPressed.current = true; setTonesFor(opt.key); }, 500);
  };
  const end = () => clearTimeout(timer.current);
  const pick = (opt) => {
    if (longPressed.current) return; // the long press opened the tones; the release is not a choice
    onChange(emojiValue(opt));
    setOpen(false); setTonesFor(null);
  };
  const toneOpt = EMOJI_OPTIONS.find((o) => o.key === tonesFor);
  return (
    <div className="absolute bottom-2 right-5 z-[2]">
      <button
        type="button"
        onClick={() => { setOpen((v) => !v); setTonesFor(null); }}
        aria-label={t('giftflow.emoji_button', 'Change the emoji on the card')}
        aria-expanded={open}
        className="flex size-9 items-center justify-center rounded-full bg-[#fbeeee] text-lg leading-none text-[#7a1424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        data-testid="card-emoji-button"
        data-value={shown}
      >
        {shown}
      </button>
      {open && (
        <div role="dialog" aria-label={t('giftflow.emoji_title', 'Choose an emoji')} className="absolute bottom-11 right-0 z-30 w-[244px] rounded-2xl border border-border bg-white p-2.5 shadow-xl" data-testid="card-emoji-picker">
          <div className="grid grid-cols-5 gap-1.5">
            {EMOJI_OPTIONS.map((opt) => {
              const v = emojiValue(opt);
              const selected = opt.tones ? (value ?? '').startsWith(opt.base) : (value || DEFAULT_EMOJI) === v;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onPointerDown={() => start(opt)}
                  onPointerUp={end}
                  onPointerLeave={end}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() => pick(opt)}
                  aria-pressed={selected}
                  className={cn('flex size-10 select-none items-center justify-center rounded-xl text-xl leading-none [-webkit-touch-callout:none]', selected ? 'bg-accent ring-2 ring-primary' : 'hover:bg-muted')}
                  data-testid={`card-emoji-${opt.key}`}
                >
                  {opt.key === 'heart' ? <span className="text-[#7a1424]">{opt.base}</span> : v}
                </button>
              );
            })}
          </div>
          {toneOpt ? (
            <div className="mt-2 border-t border-border pt-2" data-testid="card-emoji-tones">
              <p className="mb-1 text-[11px] font-semibold text-muted-foreground">{t('giftflow.emoji_tones', 'Skin tone')}</p>
              <div className="flex gap-1.5">
                {SKIN_TONES.map((tone, i) => (
                  <button key={tone} type="button" onClick={() => { onChange(emojiValue(toneOpt, tone)); setOpen(false); setTonesFor(null); }} className="flex size-10 items-center justify-center rounded-xl text-xl hover:bg-muted" data-testid={`card-emoji-tone-${i + 1}`}>
                    {emojiValue(toneOpt, tone)}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="mt-2 text-[11px] text-muted-foreground">{t('giftflow.emoji_hint', '')}</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * @param props.form / update     checkout form + updateForm(patch, opts)
 * @param props.state             resolveCardState(form, occasionRow, locale)
 * @param props.tab / setTab      'opening' | 'card'
 * @param props.editing / setEditing   null | 'front' | 'back'
 * @param props.senderFallback    the buyer's account name, when no signature was typed
 * @param props.videoSlot         the existing VideoMessageUpload (Kaart tab)
 * @param props.onPreview         "Bekijk volledig" (the four-slide Reveal preview)
 * @param props.onNext            Kaart -> 3/3
 * @param props.onSkip            "Doorgaan zonder persoonlijke kaart"
 * @param props.nextLabel         V9 (3 Dec 2026): "Afronden" / "Continue to Step 3" when the card types are offered
 */
export function CardEditor({ form, update, state, locale, t, tab, setTab, editing, setEditing, senderFallback, videoSlot, onPreview, onNext, onSkip, nextLoading, openingTop = null, openingBelow = null, nextLabel = null }) {
  'use no memo'; // the editing snapshot (draft) is null outside editing; compiler-memoized dependency reads would dereference it
  const [draft, setDraft] = useState(null);
  const [playing, setPlaying] = useState(null); // the video stamp on the postcard plays the uploaded video
  const videoUrl = form.videoMessageUrl || null;
  const [sheet, setSheet] = useState(null); // 'front' | 'back'
  const [consent, setConsent] = useState(null); // () => void, applied on "Vervangen"
  const front = state.front ?? { kicker: '', headline: ['', ''], accent: '', closing: '' };
  const cardName = form.cardName?.trim() || form.recipientName?.trim() || '';
  const sender = form.senderName?.trim() || senderFallback || '';
  const label = form.cardLabel?.trim() || t('giftflow.card_label_default', 'A personal card');
  const typed = form.personalMessage ?? '';

  const makeDraft = (which) => (which === 'front'
    ? { side: 'front', kicker: front.kicker ?? '', l1: front.headline?.[0] ?? '', l2: front.headline?.[1] ?? '', closing: supportingOf(front), sender: form.senderName ?? '' }
    : { side: 'back', cardName: form.cardName ?? '', cardLabel: form.cardLabel ?? '', message: typed, sender: form.senderName ?? '' });
  // the field to focus when the editor opens (tapped text); null = the first field
  const [focusField, setFocusField] = useState(null);
  const rootRef = useRef(null);
  function startEdit(which, field = null) {
    setDraft(makeDraft(which));
    setFocusField(field);
    setEditing(which);
  }
  useEffect(() => {
    if (!editing || !rootRef.current) return;
    const el = rootRef.current.querySelector(focusField ? `[data-testid="card-edit-${focusField}"]` : `[data-testid="card-${editing}-edit"] input, [data-testid="card-${editing}-edit"] textarea`);
    el?.focus?.({ preventScroll: false });
  }, [editing, focusField]);
  // An edit requested from outside (the Reveal preview's "Edit message") gets its pre-edit snapshot here (adjusted during render).
  if (editing && (!draft || draft.side !== editing)) setDraft(makeDraft(editing));
  if (!editing && draft) setDraft(null);

  function cancelEdit() { setDraft(null); setEditing(null); }
  function saveEdit() {
    if (editing === 'front') {
      const next = { kicker: draft.kicker.trim(), headline: [draft.l1.trim(), draft.l2.trim()], accent: '', closing: draft.closing.trim() };
      const base = state.baseFront ? { kicker: state.baseFront.kicker ?? '', headline: [state.baseFront.headline?.[0] ?? '', state.baseFront.headline?.[1] ?? ''], accent: '', closing: supportingOf(state.baseFront) } : null;
      const unchanged = base && sameFront(next, base);
      // the sender is the fourth part of the front (#24); it is the same signature the back shows
      update({ cardFront: unchanged ? null : next, frontEdited: !unchanged, frontStale: false, senderName: draft.sender.trim(), senderTouched: true }, { immediate: true });
    } else {
      update({ cardName: draft.cardName.trim(), cardLabel: draft.cardLabel.trim(), personalMessage: draft.message, senderName: draft.sender.trim(), senderTouched: true }, { immediate: true });
    }
    setDraft(null); setEditing(null);
  }
  const ask = (apply, needed) => (needed ? setConsent(() => apply) : apply());

  const frontOptions = state.alternatives.map((c) => {
    const f = c.set === OCCASION_SET ? state.occasionFront : frontOf(c.set, locale);
    return {
      key: c.set, setId: c.set, current: !form.frontEdited && (state.setId ?? OCCASION_SET) === c.set,
      render: f ? <FrontText front={f} /> : null,
    };
  }).filter((o) => o.render);
  const backOptions = state.backOptions.map((o) => ({
    key: o.variant ?? 'main', variant: o.variant, current: !typed.trim() && (form.backVariant ?? null) === o.variant,
    render: <p className="lgr-hand whitespace-pre-line text-[15px] leading-snug text-[#22262c]">{o.text}</p>,
  }));

  const pickFront = (o) => ask(() => {
    update({ cardSetId: o.setId, cardFront: null, frontEdited: false, frontStale: false, backVariant: null }, { immediate: true });
    setSheet(null);
  }, form.frontEdited);
  const pickBack = (o) => ask(() => {
    update({ backVariant: o.variant, personalMessage: '' }, { immediate: true });
    setSheet(null);
  }, !!typed.trim());

  const secondary = 'inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-sm font-semibold text-navy hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

  const fieldLabel = 'block text-[11px] font-semibold text-muted-foreground';
  const frontEditFields = () => (
    <div className="space-y-2.5 text-left" data-testid="card-front-edit">
      <label className={fieldLabel}>{t('pf.front.title', 'Title')}
        <input value={draft.kicker} maxLength={40} onChange={(e) => setDraft({ ...draft, kicker: e.target.value })} className={cn(EDIT_INPUT, 'mt-0.5 text-[12px] font-bold uppercase tracking-[0.18em] text-primary')} data-testid="card-edit-kicker" />
      </label>
      <div className={fieldLabel}>{t('pf.front.main', 'Main message')}
        <input aria-label={t('giftflow.field.line1', 'Headline, line 1')} value={draft.l1} maxLength={60} onChange={(e) => setDraft({ ...draft, l1: e.target.value })} className={cn(EDIT_INPUT, 'mt-0.5 text-lg font-extrabold text-navy')} data-testid="card-edit-line1" />
        <input aria-label={t('giftflow.field.line2', 'Headline, line 2')} value={draft.l2} maxLength={60} onChange={(e) => setDraft({ ...draft, l2: e.target.value })} className={cn(EDIT_INPUT, 'mt-1.5 text-lg font-extrabold text-primary')} data-testid="card-edit-line2" />
      </div>
      <label className={fieldLabel}>{t('pf.front.supporting', 'Supporting text')}
        <textarea value={draft.closing} maxLength={140} rows={2} onChange={(e) => setDraft({ ...draft, closing: e.target.value })} className={cn(EDIT_INPUT, 'mt-0.5 resize-none text-sm text-navy/80')} data-testid="card-edit-closing" />
      </label>
      <label className={fieldLabel}>{t('pf.front.sender', 'Sender')}
        <input value={draft.sender} maxLength={50} placeholder={senderFallback || ''} onChange={(e) => setDraft({ ...draft, sender: e.target.value })} className={cn(EDIT_INPUT, 'mt-0.5 text-sm')} data-testid="card-edit-front-sender" />
      </label>
    </div>
  );
  const backEditFields = () => (
    <div className="space-y-2" data-testid="card-back-edit">
      <label className="block text-[11px] font-semibold text-muted-foreground">{t('giftflow.field.card_name', 'Name on the card')}
        <input value={draft.cardName} maxLength={40} placeholder={form.recipientName || ''} onChange={(e) => setDraft({ ...draft, cardName: e.target.value })} className={cn(EDIT_INPUT, 'mt-0.5 text-base font-semibold text-navy')} data-testid="card-edit-name" />
        <span className="mt-0.5 block font-normal">{t('giftflow.field.card_name_hint', '')}</span>
      </label>
      <label className="block text-[11px] font-semibold text-muted-foreground">{t('giftflow.field.card_label', 'Card label')}
        <input value={draft.cardLabel} maxLength={40} placeholder={t('giftflow.card_label_default', 'A personal card')} onChange={(e) => setDraft({ ...draft, cardLabel: e.target.value })} className={cn(EDIT_INPUT, 'mt-0.5 text-[10px] font-bold uppercase tracking-[0.16em]')} data-testid="card-edit-label" />
      </label>
      <label htmlFor="personalMessage" className="block text-[11px] font-semibold text-muted-foreground">
        <span className="flex items-center justify-between">{t('giftflow.field.message', 'Personal message (optional)')}<span aria-live="polite" data-testid="card-message-count">{draft.message.length}/500</span></span>
      </label>
      <textarea
        id="personalMessage"
        value={draft.message}
        maxLength={500}
        rows={5}
        placeholder={state.suggestion ?? ''}
        onChange={(e) => setDraft({ ...draft, message: e.target.value })}
        onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'center', behavior: 'smooth' })}
        className={cn(EDIT_INPUT, 'lgr-hand resize-none text-[16px] leading-snug text-[#22262c] placeholder:text-[#22262c]/40')}
        data-testid="card-edit-message"
      />
      {state.suggestion && <p className="text-[11px] text-muted-foreground" data-testid="card-message-helper">{t('giftflow.message_helper', '')}</p>}
      <label className="block text-[11px] font-semibold text-muted-foreground">{t('giftflow.field.sender', 'Signed by')}
        <input value={draft.sender} maxLength={50} placeholder={senderFallback || ''} onChange={(e) => setDraft({ ...draft, sender: e.target.value })} className={cn(EDIT_INPUT, 'mt-0.5 text-sm')} data-testid="card-edit-sender" />
      </label>
    </div>
  );
  const backTap = (field) => ({
    role: 'button', tabIndex: 0, onClick: () => startEdit('back', field),
    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startEdit('back', field); } },
  });
  const tapCls = 'cursor-text rounded-sm hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50';
  const backView = () => (
    <>
      {videoUrl && <PostageStampSpace />}
      <PostcardHeading {...backTap('label')} labelClassName={tapCls} data-testid="card-back-label">{label}</PostcardHeading>
      {typed.trim() ? (
        <p {...backTap('message')} className={cn('lgr-hand mt-3 whitespace-pre-line break-words text-[19px] leading-snug text-[#1f2b4d]', tapCls)} data-testid="card-back-message" data-source="typed">{typed}</p>
      ) : state.suggestion ? (
        <div {...backTap('message')} className={cn('mt-3', tapCls)}>
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{t('giftflow.suggestion_badge', 'Suggestion')}</span>
          <p className="lgr-hand whitespace-pre-line break-words text-[19px] leading-snug text-[#1f2b4d]/50" data-testid="card-back-message" data-source="suggestion">{state.suggestion}</p>
        </div>
      ) : (
        <p {...backTap('message')} className={cn('lgr-hand mt-3 text-[19px] leading-snug text-[#1f2b4d]/45', tapCls)} data-testid="card-back-message" data-source="empty">{t('checkout.personalise.message_placeholder', 'Write a message to make your gift extra special…')}</p>
      )}
      {/* 30 Nov 2026: the sender signs by hand under the message; the name on the card stays as a small address line */}
      <p {...backTap('sender')} className={cn('lgr-hand clear-right mt-3 text-[19px] leading-snug', sender ? 'text-[#1f2b4d]' : 'text-[#1f2b4d]/45', tapCls)} data-testid="card-back-sender">{sender ? fill(t('giftflow.from', 'From {name}'), { name: sender }) : t('pf.card.add_sender', 'Add your name')}</p>
      <p className="mt-2 pr-12 text-[12px]">
        <span {...backTap('name')} className={cn('text-muted-foreground', tapCls)} data-testid="card-back-name">
          {cardName ? <>{t('pf.card.for', 'For')} <strong className="font-semibold text-navy">{cardName}</strong></> : t('giftflow.for_you', 'For you')}
        </span>
      </p>
      <EmojiButton value={form.cardEmoji} onChange={(v) => update({ cardEmoji: v === DEFAULT_EMOJI ? null : v }, { immediate: true })} t={t} />
    </>
  );
  const sheets = (
    <>
      {sheet === 'front' && <OtherTextSheet title={t('giftflow.other_title_front', 'Other text for the opening')} options={frontOptions} onPick={pickFront} onClose={() => setSheet(null)} t={t} emptyText={t('giftflow.no_alternatives', '')} />}
      {sheet === 'back' && <OtherTextSheet title={t('giftflow.other_title_back', 'Other suggested message')} options={backOptions} onPick={pickBack} onClose={() => setSheet(null)} t={t} emptyText={t('giftflow.no_alternatives', '')} />}
      {consent && <ConsentDialog t={t} onKeep={() => setConsent(null)} onReplace={() => { const apply = consent; setConsent(null); apply(); }} />}
      {playing && <VideoPlayerModal videoUrl={playing} senderName={t('checkout.personalise.video_modal_title', 'Video preview')} onClose={() => setPlaying(null)} />}
    </>
  );

  const editActions = (
    <div className="flex gap-2">
      <Button variant="outline" className="h-12 flex-1 rounded-xl text-base font-semibold" onClick={cancelEdit} data-testid="card-edit-cancel">{t('giftflow.cancel', 'Cancel')}</Button>
      <Button className="h-12 flex-[2] rounded-xl text-base font-semibold" onClick={saveEdit} data-testid="card-edit-save">{t('giftflow.save', 'Save')}</Button>
    </div>
  );
  const textActions = (
    <div className="flex items-center justify-between gap-2 px-1">
      <button type="button" className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-navy hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={() => startEdit(tab === 'opening' ? 'front' : 'back')} data-testid="card-edit"><Pencil className="size-4" aria-hidden="true" />{t('giftflow.edit', 'Edit text')}</button>
      <button type="button" className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-navy hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={() => setSheet(tab === 'opening' ? 'front' : 'back')} data-testid="card-other"><RefreshCw className="size-4" aria-hidden="true" />{t('giftflow.other', 'Other text')}</button>
    </div>
  );
  const skipLink = (
    <button type="button" onClick={onSkip} className="mx-auto block min-h-11 text-[14px] text-navy/70 underline underline-offset-2 hover:text-navy" data-testid="card-skip">
      {t('pf.co30.skip', 'Skip personalisation')}
    </button>
  );

  /*
   * 24 Nov 2026 personalization handoff (#24): ONE editor in two screens. 1/2 Opening = occasion (rendered by the page above this
   * component, via `openingTop`) + the card front; 2/2 Kaart = the ivory card (message, recipient, sender) + the optional video. Tapping a
   * text opens its inline editor in place; Opening: Volgende; Kaart: Preview + Doorgaan side by side; both: "Gift Reveal overslaan".
   */
  return (
    <section ref={rootRef} className="space-y-4" data-testid="card-editor" data-tab={tab} data-editing={editing ?? ''}>
      {/* V9 (3 Dec 2026, Step 2 mock-up): underlined internal tabs under the card-type selector (the selector itself is the pill row) */}
      <div role="tablist" aria-label={t('pf.editor.title', 'Personalise your Gift Reveal')} className="flex items-center border-b border-border">
        {[['opening', t('pf.editor.tab_opening', 'Occasion')], ['card', t('pf.editor.tab_card', 'Message')]].map(([key, name]) => (
          <Fragment key={key}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === key}
              disabled={!!editing}
              onClick={() => setTab(key)}
              className={cn('-mb-px flex h-11 min-w-0 flex-1 items-center justify-center gap-1 border-b-2 px-2 text-[13.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60', tab === key ? 'border-primary font-bold text-navy' : 'border-transparent text-navy/60 hover:text-navy')}
              data-testid={`card-tab-${key}`}
            >
              <span className="truncate">{name}</span>
            </button>
          </Fragment>
        ))}
      </div>

      {tab === 'opening' && openingTop}

      {form.frontStale && tab === 'opening' && !editing && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="card-front-stale">
          <span>{t('giftflow.stale_front', '')}</span>
          <button type="button" className="shrink-0 font-semibold underline" onClick={() => update({ cardFront: null, frontEdited: false, frontStale: false, cardSetId: null }, { immediate: true })} data-testid="card-front-use-suggestion">{t('giftflow.stale_front_use', 'Use suggestion')}</button>
        </div>
      )}

      {tab === 'opening' ? (
        <div className="space-y-2">
          {/* 30 Nov 2026 (brief 02, 4.1): the card front sits straight under the occasions; the heading stays for screen readers */}
          <h3 className="sr-only">{t('pf.editor.front_title', 'Front of the card')}</h3>
          <PostcardFrame side="front" className="px-6 pb-6 pt-5" data-testid="card-front">
            {editing !== 'front' && (
              <button
                type="button"
                onClick={() => startEdit('front')}
                aria-label={t('pf.co30.edit_card', 'Edit the card text')}
                className="absolute right-2.5 top-2.5 z-[3] flex size-9 items-center justify-center rounded-full bg-white text-navy shadow-md hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                data-testid="card-front-pencil"
              >
                <Pencil className="size-4" aria-hidden="true" />
              </button>
            )}
            <div className="relative z-[1] pr-8">
              {editing === 'front' && draft ? frontEditFields() : <FrontText front={front} sender={sender} t={t} onEditPart={(field) => startEdit('front', field)} />}
            </div>
          </PostcardFrame>
        </div>
      ) : (
        <div className="space-y-2">
          {/* Checkout V7: the Message tab is the card back only */}
          <h3 className="text-[17px] font-extrabold text-navy" data-testid="card-back-title">{t('pf.editor.back_title', 'Back of your card')}</h3>
          <PostcardFrame side="back" className="min-h-[220px] pb-12 pl-6 pr-7 pt-5" data-testid="card-back">
            {videoUrl && editing !== 'back' && <PostageStamp url={videoUrl} label={t('pf.co30.play_video', 'Play your video message')} onPlay={setPlaying} testId="card-video-stamp" />}
            {editing === 'back' && draft ? backEditFields() : backView()}
          </PostcardFrame>
        </div>
      )}

      {editing ? editActions : (
        <div className="space-y-3">
          {textActions}
          {tab === 'opening' && openingBelow}
          {tab === 'card' && videoSlot}
          {tab === 'opening' ? (
            <Button className="h-14 w-full gap-2 rounded-2xl text-base font-bold shadow-md" onClick={() => { setTab('card'); window.scrollTo?.({ top: 0, behavior: 'smooth' }); }} data-testid="card-next">
              {t('pf.co30.to_message', 'Continue to message')} <ArrowRight className="size-5" aria-hidden="true" />
            </Button>
          ) : (
            /* a long next label (EN "Continue to Step 3") wraps inside its half instead of pushing the row past a 320 px screen */
            <div className="flex gap-2.5">
              <Button variant="outline" className="h-14 min-w-0 flex-1 gap-2 rounded-2xl text-base font-bold" onClick={onPreview} data-testid="card-view-full">
                <Play className="size-4" aria-hidden="true" />{t('pf.guided.b.preview', 'Preview')}
              </Button>
              <Button className="h-14 min-w-0 flex-1 gap-2 whitespace-normal rounded-2xl text-center text-base font-bold leading-tight shadow-md" loading={nextLoading} onClick={onNext} data-testid="checkout-continue">
                {nextLabel ?? t('pf.guided.b.continue', 'Continue')} {!nextLoading && <ArrowRight className="size-5" aria-hidden="true" />}
              </Button>
            </div>
          )}
          {skipLink}
        </div>
      )}

      {sheets}
    </section>
  );
}
