'use client';

/**
 * Invite V1 editor (pages 6-9), as amended by V2 #1 and #4: two steps, "1/2 Voorkant" and "2/2 Uitnodiging".
 *   1/2  the card front. Design options: LG backgrounds (visible, dimmed, "Binnenkort", not selectable), Eigen foto (upload) and Eigen
 *        achtergrondkleur (default). Up to six text lines, each with font, size and colour; add, remove and reorder. Tap the card (or a
 *        line on it) to edit. No separate Style tab. Changing the background or photo keeps all text.
 *   2/2  the fixed ivory invitation card: message + sender, date, time and location (each row opens its field), one emoji out of ten,
 *        video (Binnenkort: pricing still open), and the optional RSVP and Wishlist switches (both off by default).
 * The draft is plain state owned by the caller (one source of truth for editor, preview and the saved invitation).
 */
import { useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, Camera, ChevronLeft, ChevronRight, GripVertical, ImageIcon, Palette, Pencil, Plus, Sparkles, Trash2, Users, Gift, Video } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { inviteApi } from '@/lib/invite/api';
import { OWN_WISHLIST_HREF } from '@/lib/invite/wishlistSeam';
import { BG_COLORS, EMOJIS, FONTS, isHex, lineId, MAX_LINES, SIZES, viewOf } from '@/lib/invite/model';
import { InviteCardFront } from './InviteCardFront';
import { InviteCardBack } from './InviteCardBack';
import { InviteLocationSheet } from './InviteLocationSheet';

const MAX_UPLOAD = 5 * 1024 * 1024;

/** Downscale on the device (max 1600 px, JPEG) so a phone photo stays far below the upload limit; the server checks the bytes again. */
async function prepareImage(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('type');
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (blob) return new File([blob], 'invite.jpg', { type: 'image/jpeg' });
  } catch { /* fall back to the original file */ }
  if (file.size > MAX_UPLOAD) throw new Error('size');
  return file;
}

function Tabs({ step, setStep, t }) {
  const tab = (key, n, label) => (
    <button
      type="button"
      role="tab"
      aria-selected={step === key}
      onClick={() => setStep(key)}
      className={`h-10 flex-1 rounded-full text-sm font-semibold transition-colors ${step === key ? 'bg-accent text-primary' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
      data-testid={`invite-tab-${key}`}
    >
      {n}/2 {label}
    </button>
  );
  return (
    <div className="flex gap-2" role="tablist">
      {tab('front', 1, t('inv.tab.front', 'Front'))}
      {tab('details', 2, t('inv.tab.invite', 'Invitation'))}
    </div>
  );
}

function DesignOption({ icon: Icon, label, selected, disabled, badge, onClick, testId }) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={disabled ? undefined : selected}
      aria-disabled={disabled || undefined}
      onClick={onClick}
      className={`relative flex min-h-[84px] flex-col items-center justify-center gap-1 rounded-2xl border px-1.5 py-2 text-center text-xs font-semibold transition-colors ${disabled ? 'cursor-not-allowed border-border opacity-55' : selected ? 'border-primary bg-accent text-foreground' : 'border-border hover:bg-muted'}`}
      data-testid={testId}
    >
      <Icon className={`size-5 ${selected && !disabled ? 'text-primary' : 'text-muted-foreground'}`} aria-hidden="true" />
      <span className="leading-tight">{label}</span>
      {badge && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground" data-testid={`${testId}-badge`}>{badge}</span>}
    </button>
  );
}

function ColorRow({ colors, value, onChange, label, otherLabel, testId }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={label} data-testid={testId}>
      {colors.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={value?.toUpperCase() === c} aria-label={c} onClick={() => onChange(c)}
          className={`theme-light size-9 rounded-full border shadow-sm ${value?.toUpperCase() === c ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : 'border-black/10'}`}
          style={{ backgroundColor: c }} />
      ))}
      <label className="relative flex size-9 cursor-pointer items-center justify-center rounded-full border border-dashed border-muted-foreground/50" title={otherLabel}>
        <Palette className="size-4 text-muted-foreground" aria-hidden="true" />
        <input type="color" value={isHex(value) ? value : '#F7F1E8'} onChange={(e) => onChange(e.target.value.toUpperCase())} className="absolute inset-0 cursor-pointer opacity-0" aria-label={otherLabel} data-testid={`${testId}-custom`} />
      </label>
    </div>
  );
}

function LineRow({ line, index, count, t, onChange, onMove, onRemove, inputRef }) {
  return (
    <li className="rounded-xl border border-border p-2" data-testid="invite-line-row">
      <div className="flex items-center gap-1.5">
        <GripVertical className="size-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />
        <Input ref={inputRef} value={line.text} maxLength={60} placeholder={t('inv.lines.placeholder', 'Your text')} onChange={(e) => onChange({ text: e.target.value })} aria-label={`${t('inv.lines.placeholder', 'Your text')} ${index + 1}`} className="h-10 min-w-0 flex-1" data-testid="invite-line-text" />
        <button type="button" onClick={() => onRemove()} aria-label={t('inv.lines.remove', 'Remove line')} className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive" data-testid="invite-line-remove"><Trash2 className="size-4" aria-hidden="true" /></button>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-5">
        <select value={line.font} onChange={(e) => onChange({ font: e.target.value })} aria-label={t('inv.lines.font', 'Font')} className="h-9 rounded-md border border-input bg-background px-2 text-xs" data-testid="invite-line-font">
          {FONTS.map((f) => <option key={f.key} value={f.key}>{t(`inv.font.${f.key}`, f.key)}</option>)}
        </select>
        <select value={line.size} onChange={(e) => onChange({ size: Number(e.target.value) })} aria-label={t('inv.lines.size', 'Size')} className="h-9 rounded-md border border-input bg-background px-2 text-xs" data-testid="invite-line-size">
          {[...new Set([...SIZES, Number(line.size)])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <label className="theme-light relative size-9 shrink-0 cursor-pointer rounded-md border border-black/15" style={{ backgroundColor: line.color }} title={t('inv.lines.color', 'Colour')}>
          <input type="color" value={line.color} onChange={(e) => onChange({ color: e.target.value.toUpperCase() })} className="absolute inset-0 cursor-pointer opacity-0" aria-label={t('inv.lines.color', 'Colour')} data-testid="invite-line-color" />
        </label>
        <div className="ml-auto flex">
          <button type="button" disabled={index === 0} onClick={() => onMove(-1)} aria-label={t('inv.lines.up', 'Move line up')} className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-30" data-testid="invite-line-up"><ArrowUp className="size-4" aria-hidden="true" /></button>
          <button type="button" disabled={index === count - 1} onClick={() => onMove(1)} aria-label={t('inv.lines.down', 'Move line down')} className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-30" data-testid="invite-line-down"><ArrowDown className="size-4" aria-hidden="true" /></button>
        </div>
      </div>
    </li>
  );
}

function FieldSheet({ open, title, onClose, onSave, children, testId, saveLabel }) {
  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      {open && (
        <SheetContent data-testid={testId}>
          <SheetHeader><SheetTitle className="text-lg font-bold">{title}</SheetTitle></SheetHeader>
          <SheetBody className="space-y-4 px-5 pb-4">{children}</SheetBody>
          <SheetFooter><Button className="h-12 w-full rounded-xl text-base font-semibold" onClick={onSave} data-testid={`${testId}-save`}>{saveLabel}</Button></SheetFooter>
        </SheetContent>
      )}
    </Sheet>
  );
}

function ToggleRow({ icon: Icon, title, text, checked, onChange, disabled, badge, testId }) {
  return (
    <div className={`flex items-center gap-3 py-3 ${disabled ? 'opacity-55' : ''}`} data-testid={testId}>
      <Icon className="size-5 shrink-0 text-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}{badge && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{badge}</span>}</p>
        {text && <p className="text-xs text-muted-foreground">{text}</p>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={title} data-testid={`${testId}-switch`} />
    </div>
  );
}

/**
 * V9 (3 Dec 2026, Gift checkout Step 2): `hideTabs` (the checkout shows its own Moment / Voorkant / Uitnodiging tabs), `hideWishlist` (no
 * Wishlist on a Gift-linked invitation) and `footer(step)` (replaces the sticky Next / Preview actions with the checkout's own).
 */
export function InviteEditor({ draft, setDraft, step, setStep, t, locale, onPreview, wishlistState, errorKey, hideTabs = false, hideWishlist = false, footer }) {
  const [activeLine, setActiveLine] = useState(-1);
  const [sheet, setSheet] = useState(null); // 'message' | 'date' | 'time' | 'location'
  const [tmp, setTmp] = useState({});
  const [upload, setUpload] = useState({ busy: false, error: null });
  const inputRefs = useRef({});
  const linesRef = useRef(null);
  const fileRef = useRef(null);
  const front = draft.front;
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setFront = (patch) => setDraft((d) => ({ ...d, front: { ...d.front, ...patch } }));
  const setLine = (i, patch) => setDraft((d) => ({ ...d, front: { ...d.front, lines: d.front.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) } }));

  function focusLine(i) {
    setActiveLine(i);
    const el = inputRefs.current[front.lines[i]?.id];
    if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.focus({ preventScroll: true }); }
  }
  function addLine() {
    if (front.lines.length >= MAX_LINES) return;
    const last = front.lines[front.lines.length - 1];
    const line = { id: lineId(), text: '', font: last?.font ?? 'sans', size: 24, color: last?.color ?? '#3A1F1D' };
    setFront({ lines: [...front.lines, line] });
    setActiveLine(front.lines.length);
    setTimeout(() => inputRefs.current[line.id]?.focus(), 30);
  }
  function moveLine(i, dir) {
    const j = i + dir;
    if (j < 0 || j >= front.lines.length) return;
    const lines = [...front.lines];
    [lines[i], lines[j]] = [lines[j], lines[i]];
    setFront({ lines });
    setActiveLine(j);
  }
  async function pickPhoto(file) {
    if (!file) return;
    setUpload({ busy: true, error: null });
    try {
      const prepared = await prepareImage(file);
      const res = await inviteApi.uploadPhoto(prepared);
      setFront({ mode: 'photo', photo_url: res.data.url });
      setUpload({ busy: false, error: null });
    } catch (err) {
      const tooLarge = err?.message === 'size' || err?.response?.data?.error === 'image_too_large';
      setUpload({ busy: false, error: tooLarge ? t('inv.photo.too_large', 'This photo is too large (max. 5 MB).') : t('inv.photo.failed', 'The photo could not be uploaded. Use a JPG, PNG or WebP of at most 5 MB.') });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }
  function openSheet(field) {
    setTmp({ message: draft.message, sender_name: draft.sender_name, event_date: draft.event_date, start_time: draft.start_time, end_time: draft.end_time });
    setSheet(field);
  }
  const saveSheet = (keys) => { set(Object.fromEntries(keys.map((k) => [k, tmp[k] ?? '']))); setSheet(null); };

  const view = viewOf(draft);

  return (
    <div className="flex flex-1 flex-col" data-testid="invite-editor" data-step={step}>
      {!hideTabs && <Tabs step={step} setStep={setStep} t={t} />}

      {step === 'front' ? (
        <div className="mt-4 flex flex-1 flex-col" role="tabpanel">
          <div className="relative">
            <InviteCardFront front={front} activeIndex={activeLine} onLineClick={focusLine} onCardClick={() => (front.lines.length ? focusLine(Math.max(0, activeLine)) : addLine())} testId="invite-editor-front" />
            <button type="button" onClick={() => (front.lines.length ? focusLine(Math.max(0, activeLine)) : addLine())} className="theme-light absolute bottom-3 right-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-bold text-[#1f2b4d] shadow-md" data-testid="invite-front-edit">
              <Pencil className="size-3.5" aria-hidden="true" />{t('inv.edit', 'Edit')}
            </button>
          </div>
          <p className="mt-1.5 text-center text-xs text-muted-foreground">{t('inv.card.tap_hint', 'Tap the card to edit the text')}</p>

          <h3 className="mt-4 text-sm font-bold">{t('inv.design.title', 'Choose a design')}</h3>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <DesignOption icon={Sparkles} label={t('inv.design.lg', 'LG backgrounds')} disabled badge={t('inv.design.soon', 'Coming soon')} testId="invite-design-lg" />
            <DesignOption icon={ImageIcon} label={t('inv.design.photo', 'Your photo')} selected={front.mode === 'photo'} onClick={() => (front.photo_url ? setFront({ mode: 'photo' }) : fileRef.current?.click())} testId="invite-design-photo" />
            <DesignOption icon={Palette} label={t('inv.design.color', 'Custom background colour')} selected={front.mode === 'color'} onClick={() => setFront({ mode: 'color' })} testId="invite-design-color" />
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} onChange={(e) => pickPhoto(e.target.files?.[0])} data-testid="invite-photo-input" />

          {front.mode === 'color' ? (
            <div className="mt-3">
              <p className="mb-2 text-xs font-semibold text-muted-foreground">{t('inv.design.pick_color', 'Background colour')}</p>
              <ColorRow colors={BG_COLORS} value={front.bg_color} onChange={(c) => setFront({ bg_color: c })} label={t('inv.design.pick_color', 'Background colour')} otherLabel={t('inv.design.other_color', 'Other colour')} testId="invite-bg-colors" />
            </div>
          ) : (
            <div className="mt-3">
              <Button variant="outline" className="h-11 rounded-xl" disabled={upload.busy} onClick={() => fileRef.current?.click()} data-testid="invite-photo-replace">
                <Camera className="size-4" aria-hidden="true" />{upload.busy ? t('inv.photo.uploading', 'Uploading…') : t('inv.photo.replace', 'Choose another photo')}
              </Button>
            </div>
          )}
          {upload.busy && front.mode === 'color' && <p className="mt-2 text-xs text-muted-foreground" role="status">{t('inv.photo.uploading', 'Uploading…')}</p>}
          {upload.error && <p className="mt-2 text-sm font-semibold text-destructive" role="alert" data-testid="invite-photo-error">{upload.error}</p>}

          <div ref={linesRef} className="mt-5 flex items-center justify-between">
            <h3 className="text-sm font-bold">{t('inv.lines.title', 'Text lines (max. 6)')}</h3>
            <button type="button" onClick={addLine} disabled={front.lines.length >= MAX_LINES} className="inline-flex h-9 items-center gap-1 rounded-full px-2 text-sm font-semibold text-primary disabled:opacity-40" data-testid="invite-line-add">
              <Plus className="size-4" aria-hidden="true" />{t('inv.lines.add', 'Add line')}
            </button>
          </div>
          {front.lines.length >= MAX_LINES && <p className="text-xs text-muted-foreground" data-testid="invite-lines-max">{t('inv.lines.max', 'You can use up to six text lines.')}</p>}
          <ul className="mt-2 space-y-2" data-testid="invite-lines">
            {front.lines.map((line, i) => (
              <LineRow key={line.id} line={line} index={i} count={front.lines.length} t={t}
                inputRef={(el) => { inputRefs.current[line.id] = el; }}
                onChange={(patch) => setLine(i, patch)} onMove={(dir) => moveLine(i, dir)}
                onRemove={() => { setFront({ lines: front.lines.filter((_, j) => j !== i) }); setActiveLine(-1); }} />
            ))}
          </ul>

          {footer ? footer('front') : (
          <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 mt-auto bg-background pb-3 pt-4 lg:bottom-0">
            {errorKey && <p className="mb-2 text-sm font-semibold text-destructive" role="alert" data-testid="invite-editor-error">{t(errorKey, errorKey)}</p>}
            <Button className="h-12 w-full rounded-xl text-base font-semibold" onClick={() => setStep('details')} data-testid="invite-front-next">
              {t('inv.next', 'Next')}<ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
          )}
        </div>
      ) : (
        <div className="mt-4 flex flex-1 flex-col" role="tabpanel">
          <label className="block text-sm font-semibold">
            {t('inv.field.title', 'Title of your invitation')}
            <Input className="mt-1 h-11" maxLength={120} value={draft.title} onChange={(e) => set({ title: e.target.value })} data-testid="invite-title" />
            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{t('inv.field.title_hint', 'Shown on the envelope and in the link preview.')}</span>
          </label>

          <div className="mt-4">
            <InviteCardBack view={view} locale={locale} t={t} onEdit={(f) => (f === 'location' ? setSheet('location') : openSheet(f))} showRoute={false} testId="invite-editor-back" />
          </div>

          <div className="mt-4">
            <p className="text-sm font-bold">{t('inv.field.emoji', 'Emoji (choose 1 of 10)')}</p>
            <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('inv.field.emoji', 'Emoji (choose 1 of 10)')} data-testid="invite-emoji-picker">
              <button type="button" role="radio" aria-checked={!draft.emoji} onClick={() => set({ emoji: null })}
                className={`flex h-10 items-center justify-center rounded-xl border px-3 text-xs font-semibold ${!draft.emoji ? 'border-primary bg-accent' : 'border-border text-muted-foreground hover:bg-muted'}`} data-testid="invite-emoji-none">
                {t('inv.field.emoji_none', 'No emoji')}
              </button>
              {EMOJIS.map((e) => (
                <button key={e} type="button" role="radio" aria-checked={draft.emoji === e} onClick={() => set({ emoji: draft.emoji === e ? null : e })}
                  className={`flex size-10 items-center justify-center rounded-xl border text-xl ${draft.emoji === e ? 'border-primary bg-accent' : 'border-border hover:bg-muted'}`} data-testid="invite-emoji">
                  {e}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 divide-y divide-border rounded-2xl border border-border px-4">
            {/* Video: pricing is still open (V2 page 4), so it stays visible but switched off. */}
            <ToggleRow icon={Video} title={`${t('inv.video.add', 'Add video')} ${t('inv.optional', '(optional)')}`} badge={t('inv.video.soon', 'Coming soon')} checked={false} disabled testId="invite-video" />
            <ToggleRow icon={Users} title={t('inv.rsvp.request', 'Request a response')} text={t('inv.rsvp.request_text', 'Let guests confirm whether they can attend.')} checked={draft.rsvp_enabled} onChange={(v) => set({ rsvp_enabled: v })} testId="invite-rsvp-toggle" />
            {draft.rsvp_enabled && (
              <div className="space-y-3 py-3" data-testid="invite-rsvp-settings">
                <label className="block text-sm font-semibold">
                  {t('inv.rsvp.deadline_opt', 'Respond by (optional)')}
                  <Input type="date" className="mt-1 h-11" value={draft.rsvp_deadline} max={draft.event_date || undefined} onChange={(e) => set({ rsvp_deadline: e.target.value })} data-testid="invite-rsvp-deadline-input" />
                </label>
                <label className="flex items-start gap-3 text-sm">
                  <Checkbox checked={draft.rsvp_allow_guests} onCheckedChange={(v) => set({ rsvp_allow_guests: !!v })} className="mt-0.5" data-testid="invite-rsvp-guests-toggle" />
                  <span><span className="block font-semibold">{t('inv.rsvp.allow_guests', 'Allow additional guests')}</span><span className="text-xs text-muted-foreground">{t('inv.rsvp.allow_guests_text', 'Guests can say how many people are coming, including themselves.')}</span></span>
                </label>
                <p className="text-xs text-muted-foreground" data-testid="invite-rsvp-retention-host">{t('inv.rsvp.retention_host', 'Responses are deleted 30 days after the event, or after at most 12 months when there is no date. If you cancel, they are deleted after 30 days.')}</p>
              </div>
            )}
            {!hideWishlist && <ToggleRow icon={Gift} title={t('inv.wl.add', 'Add my Wishlist')} text={t('inv.wl.add_text', 'Let guests discover what you would love to receive.')} checked={draft.wishlist_on} onChange={(v) => set({ wishlist_on: v, wishlist_consent: v ? draft.wishlist_consent : false })} testId="invite-wishlist-toggle" />}
            {!hideWishlist && draft.wishlist_on && (
              <div className="space-y-2 py-3" data-testid="invite-wishlist-consent">
                {wishlistState?.enabled && !wishlistState?.active && <p className="rounded-xl bg-muted p-3 text-xs" data-testid="invite-wishlist-inactive">{t('inv.wl.inactive', 'Your Wishlist sharing was switched off, so guests no longer see it. Switch it on again to share it with this invitation.')}</p>}
                <label className="flex items-start gap-3 text-sm">
                  <Checkbox checked={draft.wishlist_consent} onCheckedChange={(v) => set({ wishlist_consent: !!v })} className="mt-0.5" data-testid="invite-wishlist-consent-box" />
                  <span><span className="block font-semibold">{t('inv.wl.consent', 'I agree to share my Wishlist with this invitation.')}</span><span className="text-xs text-muted-foreground">{t('inv.wl.consent_text', 'Anyone with the link can view your Wishlist. Your Favorites stay private.')}</span></span>
                </label>
                <Link href={OWN_WISHLIST_HREF} className="inline-flex h-9 items-center text-xs font-semibold text-primary underline underline-offset-2">{t('inv.wl.manage', 'Manage my Wishlist')}</Link>
              </div>
            )}
          </div>

          {footer ? footer('details') : (
          <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 mt-auto bg-background pb-3 pt-4 lg:bottom-0">
            {errorKey && <p className="mb-2 text-sm font-semibold text-destructive" role="alert" data-testid="invite-editor-error">{t(errorKey, errorKey)}</p>}
            <div className="flex gap-2">
              <Button variant="outline" className="h-12 rounded-xl px-4" onClick={() => setStep('front')} data-testid="invite-details-back"><ChevronLeft className="size-4" aria-hidden="true" />{t('inv.back', 'Back')}</Button>
              <Button className="h-12 flex-1 rounded-xl text-base font-semibold" onClick={onPreview} data-testid="invite-preview-open">{t('inv.preview', 'Preview invitation')}</Button>
            </div>
          </div>
          )}
        </div>
      )}

      <FieldSheet open={sheet === 'message'} title={t('inv.field.message', 'Personal message')} onClose={() => setSheet(null)} onSave={() => saveSheet(['message', 'sender_name'])} testId="invite-sheet-message" saveLabel={t('inv.loc.save', 'Save')}>
        <textarea className="min-h-32 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" maxLength={600} value={tmp.message ?? ''} placeholder={t('inv.field.message_ph', 'Write your message…')} onChange={(e) => setTmp((x) => ({ ...x, message: e.target.value }))} aria-label={t('inv.field.message', 'Personal message')} data-testid="invite-message-input" />
        <label className="block text-sm font-semibold">{t('inv.field.sender', 'From')}
          <Input className="mt-1 h-11" maxLength={60} value={tmp.sender_name ?? ''} placeholder={t('inv.field.sender_ph', 'Your name')} onChange={(e) => setTmp((x) => ({ ...x, sender_name: e.target.value }))} data-testid="invite-sender-input" />
        </label>
      </FieldSheet>
      <FieldSheet open={sheet === 'date'} title={t('inv.field.date', 'Date')} onClose={() => setSheet(null)} onSave={() => saveSheet(['event_date'])} testId="invite-sheet-date" saveLabel={t('inv.loc.save', 'Save')}>
        <Input type="date" className="h-11" value={tmp.event_date ?? ''} onChange={(e) => setTmp((x) => ({ ...x, event_date: e.target.value }))} aria-label={t('inv.field.date', 'Date')} data-testid="invite-date-input" />
      </FieldSheet>
      <FieldSheet open={sheet === 'time'} title={t('inv.field.time', 'Time')} onClose={() => setSheet(null)} onSave={() => saveSheet(['start_time', 'end_time'])} testId="invite-sheet-time" saveLabel={t('inv.loc.save', 'Save')}>
        <label className="block text-sm font-semibold">{t('inv.field.start', 'Start time')}
          <Input type="time" className="mt-1 h-11" value={tmp.start_time ?? ''} onChange={(e) => setTmp((x) => ({ ...x, start_time: e.target.value }))} data-testid="invite-start-input" />
        </label>
        <label className="block text-sm font-semibold">{t('inv.field.end', 'End time (optional)')}
          <Input type="time" className="mt-1 h-11" value={tmp.end_time ?? ''} onChange={(e) => setTmp((x) => ({ ...x, end_time: e.target.value }))} data-testid="invite-end-input" />
        </label>
      </FieldSheet>
      <InviteLocationSheet open={sheet === 'location'} draft={draft} t={t} onClose={() => setSheet(null)} onSave={(loc) => { set(loc); setSheet(null); }} />
    </div>
  );
}
