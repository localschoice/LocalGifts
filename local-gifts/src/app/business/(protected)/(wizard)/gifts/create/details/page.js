'use client';

/**
 * gifts.create.details (spec §3/§6.2/§6.3, step 1 of 3).
 *
 * Type-branching decision (Value vs Offer — the task brief's own open
 * question): the mockup's own "Create Value Gift"/"Create Offer Gift"
 * Details screens show the Value/Offer toggle as the FIRST control on
 * this exact step ("What do they get?" — Value | Offer buttons), not a
 * separate step before it. Followed directly, since it's the strongest
 * available evidence (an actual visual artifact, not just the spec's
 * text table) — not a separate 0th route.
 *
 * Layout: header and the Continue footer are both `shrink-0` inside a
 * fixed-height flex column; only the middle field area scrolls
 * (`overflow-y-auto`) — design feedback fix, header/footer no longer
 * scroll away on a long form.
 */
import { GiftTogetherField } from '@/components/business/GiftTogetherField';
import { GiftDeliveryField } from '@/components/business/GiftDeliveryField';
import { SaveGiftDraftButton } from '@/components/business/SaveGiftDraftButton';
import { ValueVoucherVisual, VoucherFill, isVoucherGift } from '@/components/shared/ValueVoucherVisual';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { motion, Reorder, useDragControls } from 'motion/react';
import { useForm, useWatch, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Check, Wallet, Tag, AlignLeft, ListChecks, Lock, Plus, X, ImagePlus, Star, ArrowUp, ArrowDown, ArrowLeft, Trash2, Gift as GiftIcon, Euro, Info, UtensilsCrossed, GripVertical, Loader2, Link2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Textarea } from '@/components/ui/textarea';
import { storeContentApi, lgGiftsApi } from '@/services/api';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { PageHeader } from '@/components/shared/PageHeader';
import { GiftMakerLeaveGuard } from '@/components/business/GiftMakerLeaveGuard';
import { GiftVideoInput } from '@/components/business/GiftVideoInput';

// Gift video (#9) stays hidden until it moves to Cloudflare (owner decision 1 Dec 2026).
const GIFT_VIDEO_ENABLED = process.env.NEXT_PUBLIC_GIFT_VIDEO_ENABLED === 'true';
import { ImageInput } from '@/components/shared/ImageInput';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useGiftWizardStore } from '@/stores/giftWizardStore';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { getValueDetailsSchema, getOfferDetailsSchema } from '@/lib/validations/gift';
import { GIFT_TYPE } from '@/lib/constants/gifts';
import { cn } from '@/lib/utils';
import { fill } from '@/lib/i18n/w05';

// Review 16 Oct #45: hide the Flexible Voucher option for new Gifts (the card and its markup step). Existing flexible Gifts keep working.
const SHOW_FLEXIBLE_VOUCHER = false;

const STEPS_TOTAL = 3;

// Direct user request: a Value gift's amount is no longer free-text — it's
// locked to these standard denominations, picked by tapping the matching
// card (Voucher Strategy 1.0 added EUR 75), so the value is always one of
// them by construction, not just by convention.
const VOUCHER_TIERS = [
  { amount: 10, cents: 1000 },
  { amount: 25, cents: 2500 },
  { amount: 50, cents: 5000 },
  { amount: 75, cents: 7500 },
  { amount: 100, cents: 10000 },
];

// motion.dev, direct user request (2026-09-22) — each segment now fills
// with a real animated bar (scaleX 0→1, left-origin) instead of an instant
// className color swap.
function WizardProgress({ step }) {
  return (
    <div className="flex shrink-0 gap-1 px-4 pt-2">
      {Array.from({ length: STEPS_TOTAL }, (_, i) => (
        <div key={i} className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
          <motion.div
            className="absolute inset-0 origin-left rounded-full bg-primary"
            initial={false}
            animate={{ scaleX: i < step ? 1 : 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          />
        </div>
      ))}
    </div>
  );
}

// UXUI pack §5 — additional photos beyond the one required `imageUrl`
// (migration 172's `gifts.images` gallery). Reuses `ImageInput`'s own
// upload-or-URL logic per slot — not a second upload mechanism — just
// repeated for N slots with add/remove.
function ExtraImagesInput({ value, onChange, locationId, max = 5, onMakeMain }) {
  const { t } = useBusinessLocalization();
  function updateAt(i, url) {
    const next = [...value];
    if (url) next[i] = url;
    else next.splice(i, 1);
    onChange(next);
  }
  // Developer Addendum 16 Nov (point 3): reorder or remove a photo, or make it the main/cover photo (the first image customers see).
  // Changed imagery still goes through the existing Gift review rules on save.
  function move(i, d) {
    const next = [...value];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  }
  const tool = 'flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-navy hover:bg-background disabled:opacity-30';

  return (
    <div className="space-y-2.5">
      {value.map((url, i) => (
        <div key={i} className="space-y-1" data-testid="maker-extra-photo">
          <ImageInput value={url} onChange={(u) => updateAt(i, u)} locationId={locationId} />
          {url && (
            <div className="flex flex-wrap items-center gap-1">
              {onMakeMain && <button type="button" onClick={() => onMakeMain(i)} className={tool} data-testid="maker-photo-main"><Star className="size-3.5" aria-hidden="true" />{t('w05.maker.make_main', 'Make main photo')}</button>}
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('w05.maker.move_up', 'Move up')} className={tool} data-testid="maker-photo-up"><ArrowUp className="size-3.5" aria-hidden="true" /></button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === value.length - 1} aria-label={t('w05.maker.move_down', 'Move down')} className={tool} data-testid="maker-photo-down"><ArrowDown className="size-3.5" aria-hidden="true" /></button>
              <button type="button" onClick={() => updateAt(i, '')} className={tool} data-testid="maker-photo-remove"><Trash2 className="size-3.5" aria-hidden="true" />{t('w05.maker.remove_photo', 'Remove')}</button>
            </div>
          )}
        </div>
      ))}
      {value.length < max && (
        <button
          type="button"
          onClick={() => onChange([...value, ''])}
          className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-input text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/60"
        >
          <ImagePlus className="size-4" /> {t('w05.maker.add_photo', 'Add a photo')}
        </button>
      )}
    </div>
  );
}

/**
 * Surprise Maker V2 (#33): the ordered "Inbegrepen items" list, as in the mockup: a drag handle, the text and a bin per row, "+ Item
 * toevoegen" below. Dragging the handle reorders (touch and mouse); the hidden "Omhoog / Omlaag" buttons appear on keyboard focus. The order
 * is the order the Gift page shows them in.
 */
const rowKey = (i) => `inc-${i}-${Date.now().toString(36)}`;

function IncludedRow({ id, item, index, count, onText, onMove, onRemove, t }) {
  const controls = useDragControls();
  const hiddenMove = 'sr-only flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground focus:not-sr-only focus:static';
  return (
    <Reorder.Item as="li" value={id} dragListener={false} dragControls={controls} className="flex items-center gap-1 rounded-xl bg-background pr-1 ring-1 ring-border" data-testid="included-item">
      <span
        onPointerDown={(e) => { e.preventDefault(); controls.start(e); }}
        className="flex h-10 w-8 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground active:cursor-grabbing"
        title={t('maker.included_drag', 'Drag to change the order')}
        aria-hidden="true"
        data-testid="included-drag"
      >
        <GripVertical className="size-4" />
      </span>
      <Input
        value={item}
        maxLength={120}
        onChange={(e) => onText(e.target.value)}
        placeholder={t('maker.included_placeholder', 'e.g. Welcome drink')}
        aria-label={`${t('maker.included_title', 'Included items')} ${index + 1}`}
        className="h-10 min-w-0 flex-1 rounded-none border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
      />
      <button type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label={t('maker.included_up', 'Move up')} className={hiddenMove}><ArrowUp className="size-4" aria-hidden="true" /></button>
      <button type="button" onClick={() => onMove(1)} disabled={index === count - 1} aria-label={t('maker.included_down', 'Move down')} className={hiddenMove}><ArrowDown className="size-4" aria-hidden="true" /></button>
      <button type="button" onClick={onRemove} aria-label={t('maker.included_remove', 'Remove item')} className="flex size-9 shrink-0 items-center justify-center rounded-lg text-primary hover:bg-primary/5" data-testid="included-remove"><Trash2 className="size-4" aria-hidden="true" /></button>
    </Reorder.Item>
  );
}

function IncludedItemsInput({ value, onChange, t }) {
  const rows = value ?? [];
  // Rows are plain strings (and can repeat or be empty), so each row gets its own key for the drag animation.
  const [keys, setKeys] = useState(() => rows.map((_, i) => rowKey(i)));
  const ids = keys.length === rows.length ? keys : rows.map((_, i) => keys[i] ?? `inc-${i}`);
  const set = (nextRows, nextIds) => { setKeys(nextIds); onChange(nextRows); };
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const r = [...rows]; const k = [...ids];
    [r[i], r[j]] = [r[j], r[i]]; [k[i], k[j]] = [k[j], k[i]];
    set(r, k);
  };
  return (
    <div className="space-y-2">
      <Reorder.Group as="ul" axis="y" values={ids} onReorder={(order) => set(order.map((id) => rows[ids.indexOf(id)]), order)} className="space-y-2" data-testid="included-items">
        {rows.map((item, i) => (
          <IncludedRow
            key={ids[i]}
            id={ids[i]}
            item={item}
            index={i}
            count={rows.length}
            t={t}
            onText={(text) => set(rows.map((r, j) => (j === i ? text : r)), ids)}
            onMove={(d) => move(i, d)}
            onRemove={() => set(rows.filter((_, j) => j !== i), ids.filter((_, j) => j !== i))}
          />
        ))}
      </Reorder.Group>
      <button type="button" onClick={() => set([...rows, ''], [...ids, rowKey(rows.length)])} disabled={rows.length >= 12} className="flex items-center gap-1.5 text-sm font-semibold text-primary disabled:opacity-50" data-testid="included-add">
        <Plus className="size-4" aria-hidden="true" /> {t('maker.included_add', 'Add item')}
      </button>
    </div>
  );
}

/**
 * Surprise Maker V2 (#33): the Gift's photos as one thumbnail row, as in the mockup: the first is the main photo ("★ Hoofdfoto"), a "+"
 * tile uploads more, drag to reorder (max. 5). The first photo is stored as `imageUrl`, the rest as `extraImages` (same fields as before).
 * The hidden "Naar links / Naar rechts" buttons appear on keyboard focus; a pasted image link still works.
 */
function GiftPhotoRow({ main, extras, onChange, locationId, t, max = 5 }) {
  const photos = [...new Set([main, ...(extras ?? [])].filter(Boolean))];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState('');
  const fileRef = useRef(null);
  const commit = (list) => onChange(list[0] ?? '', list.slice(1));
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= photos.length) return;
    const next = [...photos]; [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };
  async function upload(fileList) {
    const files = [...(fileList ?? [])].slice(0, Math.max(0, max - photos.length));
    if (!files.length) return;
    setBusy(true); setError(null);
    let next = [...photos];
    for (const file of files) {
      try {
        const res = await lgGiftsApi.uploadImage(locationId, file);
        if (res.data?.url && !next.includes(res.data.url)) { next = [...next, res.data.url]; commit(next); }
      } catch (err) {
        setError(err.response?.data?.error || t('maker.photo_upload_error', 'The photo could not be uploaded. Please try again.'));
      }
    }
    setBusy(false);
  }
  function addLink() {
    const url = link.trim();
    if (!url || photos.length >= max || photos.includes(url)) return;
    commit([...photos, url]); setLink(''); setLinkOpen(false);
  }
  const hiddenMove = 'sr-only absolute bottom-1 flex size-7 items-center justify-center rounded-full bg-background text-navy shadow-sm focus:not-sr-only';

  return (
    <div className="space-y-2">
      <motion.div layoutScroll className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 pt-1.5">
        <Reorder.Group as="ul" axis="x" values={photos} onReorder={commit} className="flex shrink-0 gap-2" data-testid="maker-photo-row">
          {photos.map((url, i) => (
            <Reorder.Item key={url} value={url} as="li" className={cn('relative h-20 shrink-0 cursor-grab touch-pan-y active:cursor-grabbing', i === 0 ? 'w-28' : 'w-20')} data-testid="maker-photo">
              <div className="size-full overflow-hidden rounded-xl bg-muted ring-1 ring-black/5">
                {/* eslint-disable-next-line @next/next/no-img-element -- merchant-supplied/uploaded image, not a static asset */}
                <img src={url} alt="" draggable={false} className="pointer-events-none size-full select-none object-cover" />
              </div>
              {i === 0 && (
                <span className="pointer-events-none absolute inset-x-1.5 bottom-1.5 flex items-center justify-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-bold text-white" data-testid="maker-photo-main-label">
                  <Star className="size-3 fill-current" aria-hidden="true" /> {t('maker.main_photo', 'Main photo')}
                </span>
              )}
              <button type="button" onClick={() => commit(photos.filter((p) => p !== url))} aria-label={t('maker.photo_remove', 'Remove photo')} className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full bg-background text-navy shadow-sm ring-1 ring-border" data-testid="maker-photo-remove">
                <X className="size-3.5" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('maker.photo_left', 'Move left')} className={cn(hiddenMove, 'left-1')} data-testid="maker-photo-left"><ArrowLeft className="size-3.5" aria-hidden="true" /></button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === photos.length - 1} aria-label={t('maker.photo_right', 'Move right')} className={cn(hiddenMove, 'right-1')} data-testid="maker-photo-right"><ArrowRight className="size-3.5" aria-hidden="true" /></button>
            </Reorder.Item>
          ))}
        </Reorder.Group>
        {photos.length < max && (
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} aria-label={t('maker.photo_add', 'Add a photo')} className="flex size-20 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-input bg-background text-navy transition-colors hover:bg-muted/60 disabled:opacity-60" data-testid="maker-photo-add">
            {busy ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <Plus className="size-6" aria-hidden="true" />}
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="maker-photo-input" onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
      </motion.div>
      <p className="text-xs text-muted-foreground">{t('maker.photos_drag_hint', 'Drag to change the order. Max. 5 photos.')}</p>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {photos.length < max && (linkOpen ? (
        <div className="flex gap-2">
          <Input value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } }} placeholder="https://…" aria-label={t('maker.photo_link', 'Or paste an image link')} className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-background" data-testid="maker-photo-link" />
          <Button type="button" variant="outline" onClick={addLink} className="h-10 rounded-xl" data-testid="maker-photo-link-add">{t('maker.photo_link_add', 'Add')}</Button>
        </div>
      ) : (
        <button type="button" onClick={() => setLinkOpen(true)} className="flex items-center gap-1 text-xs font-semibold text-muted-foreground underline-offset-2 hover:underline" data-testid="maker-photo-link-open">
          <Link2 className="size-3.5" aria-hidden="true" /> {t('maker.photo_link', 'Or paste an image link')}
        </button>
      ))}
    </div>
  );
}

/**
 * Gift Page V2 (25 Nov 2026): an optional reference to ONE of the business's existing Store Page menu photos ("Geen voorkeur" = none).
 * Only shown when the business has menu photos; informational, it does not define what is included.
 */
function MenuReferenceField({ value, onChange, locationId, t }) {
  const { data } = useQuery({
    queryKey: ['menu-photos', locationId],
    enabled: !!locationId,
    queryFn: () => storeContentApi.getMenuPhotos(locationId).then((r) => r.data?.photos ?? []),
    staleTime: 60_000,
  });
  const photos = data ?? [];
  if (!photos.length) return null;
  const choices = [{ id: null, label: t('maker.menu_ref_none', 'No preference') }, ...photos.map((p, i) => ({ id: p.id, label: p.category || `${i + 1}`, url: p.url ?? p.signed_url ?? null }))];
  return (
    <div className="space-y-2 rounded-2xl bg-muted/70 p-4" data-testid="menu-reference">
      <label className="flex items-center gap-2 text-sm font-semibold"><UtensilsCrossed className="size-4 text-muted-foreground" aria-hidden="true" />{t('maker.menu_ref', 'Menu reference')} <span className="font-normal text-muted-foreground">{t('gifts.create.rules.optional', '(optional)')}</span></label>
      <p className="text-xs text-muted-foreground">{t('maker.menu_ref_help', 'Which part of your menu fits this Gift? It is shown first on the Gift page.')}</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('maker.menu_ref', 'Menu reference')}>
        {choices.map((c) => {
          const on = (value ?? null) === c.id;
          return (
            <button key={c.id ?? 'none'} type="button" role="radio" aria-checked={on} onClick={() => onChange(c.id)} data-testid={`menu-ref-${c.id ?? 'none'}`}
              className={cn('flex min-h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold transition-colors', on ? 'bg-primary/10 text-primary ring-2 ring-primary' : 'bg-background text-navy ring-1 ring-border hover:bg-muted/40')}>
              {/* eslint-disable-next-line @next/next/no-img-element -- the business's own menu photo */}
              {c.url && <img src={c.url} alt="" className="size-7 rounded-md object-cover" />}
              {c.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function GiftDetailsStep() {
  const router = useRouter();
  const { t, locale } = useBusinessLocalization();
  const { locationId, currentLocation } = useCurrentLocation();
  const { type, details, editingGiftId, editingGiftStatus, setType, setDetails } = useGiftWizardStore();
  // #33: during onboarding the onboarding header (logo + 6-step tracker) is the page header; no second "Cadeau maken" bar under it.
  const { data: businessSession } = useBusinessSession();
  const onboarding = !!businessSession?.onboarding_status && businessSession.onboarding_status !== 'live';
  const [localType, setLocalType] = useState(type ?? GIFT_TYPE.VALUE);

  const schema = localType === GIFT_TYPE.VALUE ? getValueDetailsSchema(t) : getOfferDetailsSchema(t, { legacyOffer: !!editingGiftId && editingGiftStatus !== 'draft' && details.referenceValue == null });
  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), defaultValues: details, values: details });
  // useWatch (not the destructured watch()) — React Compiler-friendly:
  // watch() returns a function that can't be safely memoized, which the
  // compiler flags; useWatch is the hook form of the same subscription and
  // doesn't have that problem.
  const watchedGiftAmount = useWatch({ control, name: 'giftAmount' });
  const watchedImageUrl = useWatch({ control, name: 'imageUrl' });
  const watchedExtraImages = useWatch({ control, name: 'extraImages' });
  // UXUI pack §5/§6 — the voucher-tile picker stays active even when
  // "Let customers choose the amount" is checked (it still sets the
  // catalog "From €X" display price — see ExtraImagesInput/the checkbox's
  // own comment below), so its label needs to say what it actually means
  // in that mode, not just always imply a single fixed/charged amount.
  const watchedIsFlexible = useWatch({ control, name: 'isFlexibleValue' });
  const watchedFlexibleMarkup = useWatch({ control, name: 'flexibleMarkup' });

  // Direct user bug fix — a flexible Value gift's auto-generated name/
  // description used to always say "€25 Gift Voucher", the SAME wording
  // as a fixed one, even though the customer can end up paying a
  // different tile entirely. Real, confirmed gap, not just cosmetic — the
  // title is customer-facing copy (Discover cards, email receipts), so
  // claiming one exact amount there is actively misleading once the
  // amount is no longer fixed.
  const watchedEnabledAmounts = useWatch({ control, name: 'enabledAmounts' });
  // 11 Nov: a multi-amount Gift is named after its range ("€25 – €75 Gift Voucher"), so no title claims one fixed amount.
  const amountRange = () => {
    const list = [...(watchedEnabledAmounts ?? [])].sort((a, b) => a - b).map((c) => c / 100 + (Number(watchedFlexibleMarkup) || 0));
    return list.length > 1 ? `€${list[0]} – €${list[list.length - 1]}` : null;
  };
  function autoGiftName(amount, flexible, markup = 0) {
    const range = flexible ? amountRange() : null;
    if (range) return `${range} Gift Voucher`;
    return flexible ? `From €${amount + (Number(markup) || 0)} Gift Voucher` : `€${amount} Gift Voucher`;
  }
  function autoGiftDescription(amount, flexible, markup = 0) {
    const range = flexible ? amountRange() : null;
    if (range) return `Choose an amount (${range}) to spend at this business`;
    return flexible
      ? `Choose your own amount, from €${amount + (Number(markup) || 0)}, to spend at this business`
      : `€${amount} to spend at this business`;
  }

  // Client decision 11 Nov 2026: the business ticks every amount it offers. One amount = a normal fixed Gift (own selling price);
  // two or more = ONE multi-amount Gift Credit (isFlexibleValue, priced amount + markup). giftAmount/sellingPrice follow the lowest.
  function toggleAmount(cents) {
    const current = watchedEnabledAmounts ?? [];
    const next = (current.includes(cents) ? current.filter((c) => c !== cents) : [...current, cents]).sort((a, b) => a - b);
    setValue('enabledAmounts', next, { shouldDirty: true });
    const multi = next.length > 1;
    setValue('isFlexibleValue', multi, { shouldDirty: true });
    if (!multi) setValue('flexibleMarkup', 0, { shouldDirty: true });
    const lowest = next.length ? next[0] / 100 : '';
    setValue('giftAmount', lowest, { shouldValidate: true, shouldDirty: true });
    setValue('sellingPrice', lowest, { shouldValidate: true, shouldDirty: true });
  }

  // Direct user request: for a Value gift, "Gift name"/"Short description"
  // are no longer merchant-entered — they're generated from the voucher
  // value and shown read-only (see the auto-filled block below). Still
  // real schema fields (valueDetailsSchema), so this keeps them in sync
  // with `giftAmount`/`isFlexibleValue` whenever either changes, including
  // on first load/edit.
  useEffect(() => {
    if (localType !== GIFT_TYPE.VALUE || !watchedGiftAmount) return;
    setValue('name', autoGiftName(watchedGiftAmount, watchedIsFlexible, watchedFlexibleMarkup), { shouldValidate: true });
    setValue('shortDescription', autoGiftDescription(watchedGiftAmount, watchedIsFlexible, watchedFlexibleMarkup), { shouldValidate: true });
  }, [localType, watchedGiftAmount, watchedIsFlexible, watchedFlexibleMarkup, watchedEnabledAmounts, setValue]);

  function pickType(next) {
    if (next !== localType) {
      setLocalType(next);
      setType(next);
    }
  }

  function onSubmit(values) {
    if (localType !== type) setType(localType);
    setDetails(values);
    router.push('/business/gifts/create/rules');
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <GiftMakerLeaveGuard collect={() => ({ type: localType, details: getValues() })} />
      <div className="shrink-0">
        {!onboarding && <PageHeader title={editingGiftId ? t('gifts.create.details.titleEdit', 'Edit Gift') : t('w05.maker.page_title', 'Create a Gift')} backHref="/business/gifts" />}
        <WizardProgress step={1} />
        <p className="px-4 pt-3 text-xs font-medium text-muted-foreground">{fill(t('w05.maker.progress', 'Step {step} of 3'), { step: 1 })}</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="flex-1 space-y-3 overflow-y-auto p-4"
        >
          <div className="pb-1">
            {/* Surprise Maker V2 (#33): "Jouw Verrassing" with its gift icon */}
            <h2 className="flex items-center gap-2 text-xl font-extrabold leading-tight text-navy" data-testid="details-title">
              {localType === GIFT_TYPE.OFFER && <GiftIcon className="size-5 shrink-0 text-primary" aria-hidden="true" />}
              {localType === GIFT_TYPE.OFFER ? t('maker.offer_title', 'Your Surprise') : t('w05.maker.basic_title', 'Gift details')}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{localType === GIFT_TYPE.OFFER ? t('maker.offer_intro', 'Tell us what your Gift includes and set the price.') : t('w05.maker.basic_intro', 'Choose what customers receive and set your price.')}</p>
          </div>

          <div className="rounded-2xl bg-muted/70 p-4">
            <p className="mb-2 text-sm font-semibold text-navy">{t('w05.maker.type_label', 'What would you like to offer?')}</p>
            {/* Direct user request ("UI changes") — same premium tile
                treatment already used for the customer app's own Give
                budget tiles: a real icon chip, a shadow instead of a flat
                border for the selected state, and a non-color checkmark
                signal — not a new pattern, no structural/copy change from
                the mockup. */}
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { value: GIFT_TYPE.VALUE, label: t('w05.maker.value_title', 'Value'), subtitle: t('w05.maker.value_subtitle', 'Flexible spending'), icon: Wallet },
                { value: GIFT_TYPE.OFFER, label: t('w05.maker.offer_title', 'Offer'), subtitle: t('w05.maker.offer_subtitle', 'Specific offer'), icon: GiftIcon },
              ].map((opt) => {
                const selected = localType === opt.value;
                const Icon = opt.icon;
                return (
                  <motion.button
                    key={opt.value}
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={() => pickType(opt.value)}
                    aria-pressed={selected}
                    className={`relative flex flex-col items-center gap-1.5 rounded-2xl py-3.5 text-sm font-semibold transition-all ${
                      selected ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-background text-navy ring-1 ring-border hover:bg-background/70'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        initial={{ scale: 0, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                        className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-background text-primary shadow-sm"
                      >
                        <Check className="size-3" aria-hidden="true" />
                      </motion.span>
                    )}
                    <Icon className="size-5" aria-hidden="true" />
                    {opt.label}
                    <span className={`text-xs font-normal ${selected ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>{opt.subtitle}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {localType === GIFT_TYPE.VALUE ? (
            <>
              {/* Direct user request: a Value gift's image AND value are
                  chosen together, as one 2×2 grid of the 4 standard voucher
                  designs — tapping a tile both picks the artwork and locks
                  `giftAmount` to that exact amount, so a Value gift can
                  never end up at a non-standard value. Every tile pick also
                  resets the selling price below to match it (e.g. picking
                  €100 sets the price to €100) — the merchant can then
                  freely raise or lower it from there; it just starts at
                  the new voucher's own value rather than the old tile's. */}
              <div className="space-y-1.5 rounded-2xl bg-muted/70 p-4">
                <label className="text-sm font-semibold">{t('w05.maker.amount_label', '1. Choose a Gift value')}</label>
                <p className="text-xs text-muted-foreground">
                  {t('gifts.create.details.amountsHint', 'Tick every amount you offer. With two or more, customers choose the amount.')}
                </p>
                {/* Direct project-owner redesign — a 5th real card, not a
                    separate checkbox: the business picks EITHER one of the
                    4 fixed tiles OR the Flexible card, single-select. Fixed
                    tiles lock `giftAmount`/`isFlexibleValue:false`; the
                    Flexible card sets `isFlexibleValue:true` and
                    `giftAmount` to the LOWEST tier (still a real, required
                    schema value — used as the "From €X" display base, see
                    the markup section below), same as the old checkbox's
                    behavior, just reached by picking a card instead of
                    ticking a box next to one. */}
                <div className="grid grid-cols-2 gap-2.5">
                  {VOUCHER_TIERS.map((tier) => {
                    const selected = (watchedEnabledAmounts ?? []).includes(tier.cents);
                    return (
                      <motion.button
                        key={tier.amount}
                        whileTap={{ scale: 0.96 }}
                        type="button"
                        onClick={() => toggleAmount(tier.cents)}
                        aria-pressed={selected}
                        className={cn(
                          'relative overflow-hidden rounded-xl border-2 transition-all',
                          selected ? 'border-primary shadow-sm' : 'border-transparent'
                        )}
                      >
                        {/* The real card front in this tier's colour, with this business's name written live. */}
                        <div className="relative aspect-3/2 w-full overflow-hidden">
                          <VoucherFill gift={{ type: GIFT_TYPE.VALUE, value_cents: tier.cents, image_url: watchedImageUrl, city: currentLocation?.city }} businessName={currentLocation?.name} locale={locale} />
                        </div>
                        {selected && (
                          <motion.span
                            initial={{ scale: 0, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                            className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm"
                          >
                            <Check className="size-3" aria-hidden="true" />
                          </motion.span>
                        )}
                      </motion.button>
                    );
                  })}
                  {/* Review 16 Oct #45: the Flexible Voucher option is completely hidden. Flip this flag to bring the card back. */}
                  {SHOW_FLEXIBLE_VOUCHER && (
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={() => {
                        setValue('isFlexibleValue', true, { shouldDirty: true });
                        // Lowest tier as the real, required base value — see
                        // comment above. `sellingPrice` is ALWAYS locked to
                        // the same lowest tier here (not merchant-editable
                        // in flexible mode — the markup input below is the
                        // only price control) — giftPayload.js stores it
                        // as-is in `price_cents`, and the frontend Gift
                        // Detail page adds the markup live on top of it for
                        // display, so this must stay the pure face value,
                        // never pre-combined with markup.
                        setValue('giftAmount', VOUCHER_TIERS[0].amount, { shouldValidate: true, shouldDirty: true });
                        setValue('sellingPrice', VOUCHER_TIERS[0].amount, { shouldValidate: true, shouldDirty: true });
                      }}
                      aria-pressed={watchedIsFlexible}
                      className={cn(
                        'relative overflow-hidden rounded-xl border-2 transition-all',
                        watchedIsFlexible ? 'border-primary shadow-sm' : 'border-transparent'
                      )}
                    >
                      {/* Direct user bug fix (2 screenshots, Preview step) —
                          this square image doesn't survive an `object-cover`
                          crop into the OTHER tiles' `aspect-3/2` box the way
                          the 4 simple numeral voucher images do, and
                          `object-contain` just pillarboxes it into a tiny
                          island instead. Square container (this tile only —
                          it's alone in its own grid row, so a different
                          height from its siblings doesn't break alignment)
                          + `object-cover` back = full bleed, nothing to crop. */}
                      <ValueVoucherVisual valueCents={VOUCHER_TIERS[0].cents} flexible businessName={currentLocation?.name} locale={locale} />
                      {watchedIsFlexible && (
                        <motion.span
                          initial={{ scale: 0, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                          className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm"
                        >
                          <Check className="size-3" aria-hidden="true" />
                        </motion.span>
                      )}
                    </motion.button>
                  )}
                </div>
                {errors.giftAmount && <p className="text-xs text-destructive">{errors.giftAmount.message}</p>}
              </div>

              {/* Direct user request: the voucher's face value stays fixed
                  (above), but the business can sell it for any price of
                  their own choosing — e.g. a €50 voucher sold for €45. */}
              <div className="space-y-1.5 rounded-2xl bg-muted/70 p-4">
                {watchedIsFlexible ? (
                  <>
                    <label className="text-sm font-semibold">{t('gifts.create.details.flexibleMarkupLabel', '2. Add your markup')}</label>
                    <p className="text-xs text-muted-foreground">
                      {t(
                        'gifts.create.details.flexibleMarkupHint',
                        'Added on top of every amount a customer picks — e.g. 5 means a €25 pick is sold for €30. Leave at 0 to charge the exact amount.'
                      )}
                    </p>
                    <div className="relative">
                      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm font-semibold text-muted-foreground">€</span>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        className="h-11 rounded-xl border border-border bg-background pl-8"
                        {...register('flexibleMarkup')}
                      />
                    </div>
                    {errors.flexibleMarkup && <p className="text-xs text-destructive">{errors.flexibleMarkup.message}</p>}

                    {/* Direct project-owner request — a live plot right
                        below the input, updating as the merchant types,
                        so they see the real effect on every tier before
                        saving, not just the one number they typed. */}
                    <div className="mt-1 divide-y divide-border/40 overflow-hidden rounded-xl border border-border/60">
                      {VOUCHER_TIERS.filter((tier) => (watchedEnabledAmounts ?? []).includes(tier.cents)).map((tier) => (
                        <div key={tier.amount} className="flex items-center justify-between px-3.5 py-2 text-sm">
                          <span className="text-muted-foreground">€{tier.amount} {t('gifts.create.details.voucherLabel', 'voucher')}</span>
                          <span className="font-semibold text-navy">
                            {t('gifts.create.details.soldFor', 'sold for')} €{(tier.amount + (Number(watchedFlexibleMarkup) || 0)).toFixed(2).replace(/\.00$/, '')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <label className="text-sm font-semibold">{t('w05.maker.price_label', '2. Set your selling price')}</label>
                    <p className="text-xs text-muted-foreground">{t('w05.maker.price_help', 'This is the price the customer pays for the credit.')}</p>
                    <div className="relative">
                      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm font-semibold text-muted-foreground">€</span>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        className="h-11 rounded-xl border border-border bg-background pl-8"
                        {...register('sellingPrice')}
                      />
                    </div>
                    {errors.sellingPrice && <p className="text-xs text-destructive">{errors.sellingPrice.message}</p>}
                  </>
                )}
              </div>

              {/* Direct user request: for a Value gift, name/description are
                  no longer merchant-entered — always derived from the
                  voucher value (kept in sync by the useEffect above) and
                  shown read-only, so they can never drift from it. */}
              <div className="space-y-1.5 rounded-2xl bg-muted/70 p-4">
                <div>
                  <p className="text-sm font-semibold">{t('gifts.create.details.autoFilledTitle', 'Gift details (auto-filled)')}</p>
                  <p className="text-xs text-muted-foreground">{t('gifts.create.details.autoFilledHint', 'The title and description are generated automatically based on the selected voucher value.')}</p>
                </div>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-muted-foreground">{t('w05.maker.name_label', 'Gift name')}</label>
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-background px-3.5 py-2.5">
                      <span className="flex min-w-0 items-center gap-2 text-sm text-navy">
                        <Tag className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        {/* The auto-generated Gift name/description text itself (below) is
                            real, persisted product content shown to customers — not this
                            dashboard's own UI chrome — so it's deliberately left untranslated,
                            same posture as the wizard's other merchant-entered fields. */}
                        <span className="truncate">{watchedGiftAmount ? autoGiftName(watchedGiftAmount, watchedIsFlexible, watchedFlexibleMarkup) : '—'}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                        <Lock className="size-3" aria-hidden="true" /> {t('gifts.create.details.readOnly', 'Read only')}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-muted-foreground">{t('w05.maker.description_label', 'Short description')}</label>
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-background px-3.5 py-2.5">
                      <span className="flex min-w-0 items-center gap-2 text-sm text-navy">
                        <AlignLeft className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="truncate">{watchedGiftAmount ? autoGiftDescription(watchedGiftAmount, watchedIsFlexible, watchedFlexibleMarkup) : '—'}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                        <Lock className="size-3" aria-hidden="true" /> {t('gifts.create.details.readOnly', 'Read only')}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* UXUI pack §5 — additional photos for the gallery, on top
                  of the auto-picked voucher artwork above. */}
              <div className="space-y-1.5 rounded-2xl bg-muted/70 p-4">
                <label className="text-sm font-semibold">{t('w05.maker.images_label', 'Images (optional)')}</label>
                <Controller
                  name="extraImages"
                  control={control}
                  render={({ field }) => (
                    <ExtraImagesInput value={field.value ?? []} onChange={field.onChange} locationId={locationId} />
                  )}
                />
              </div>

              {/* #9 (1 Dec 2026): one optional short video next to the photos (MP4, max. 15 s, 20 MB). Hidden until Gift video moves to
                  Cloudflare (NEXT_PUBLIC_GIFT_VIDEO_ENABLED=true + backend GIFT_VIDEO_ENABLED=true switch it on). */}
              {GIFT_VIDEO_ENABLED && <div className="space-y-2 rounded-2xl bg-muted/70 p-4" data-testid="details-video">
                <label className="text-sm font-semibold">{t('maker.video_title', 'Video')} <span className="font-normal text-muted-foreground">{t('maker.video_optional', '(optional)')}</span></label>
                <Controller
                  name="video"
                  control={control}
                  render={({ field }) => (
                    <GiftVideoInput value={field.value ?? null} onChange={(v) => field.onChange(v)} locationId={locationId} t={t} isLive={!!editingGiftId && ['published', 'paused'].includes(editingGiftStatus)} />
                  )}
                />
              </div>}
            </>
          ) : (
            <>
              {/* #33: name first, then what the recipient gets, the included items, photos and price + value, in the mockup's order */}
              <div className="space-y-1.5 rounded-2xl bg-muted/70 p-4">
                <label className="text-sm font-semibold">{t('maker.gift_name', 'Name of the gift')} <span className="text-primary">*</span></label>
                <div className="relative">
                  <Tag className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input placeholder={t('gifts.create.details.giftNamePlaceholder', 'e.g. €50 Gift')} className="h-11 rounded-xl border border-border bg-background pl-10" {...register('name')} />
                </div>
                {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
              </div>

              <div className="space-y-1.5 rounded-2xl bg-muted/70 p-4">
                <label htmlFor="details-description" className="text-sm font-semibold">{t('maker.recipient_gets', 'What does the recipient get?')} <span className="text-primary">*</span></label>
                <Textarea id="details-description" rows={3} maxLength={180} placeholder={t('gifts.create.details.shortDescriptionPlaceholder', 'e.g. Spend freely at Restaurant ML')} className="rounded-xl border border-border bg-background" {...register('shortDescription')} />
                {errors.shortDescription && <p className="text-xs text-destructive">{errors.shortDescription.message}</p>}
              </div>

              <div className="space-y-1.5 rounded-2xl bg-muted/70 p-4">
                <label className="flex items-center gap-2 text-sm font-semibold"><ListChecks className="size-4 text-muted-foreground" aria-hidden="true" />{t('maker.included_title', 'Included items')} <span className="font-normal text-muted-foreground">{t('gifts.create.rules.optional', '(optional)')}</span></label>
                <Controller name="inclusions" control={control} render={({ field }) => <IncludedItemsInput value={field.value ?? []} onChange={field.onChange} t={t} />} />
              </div>

              <div className="space-y-2 rounded-2xl bg-muted/70 p-4" data-testid="details-photos">
                <label className="text-sm font-semibold">{t('maker.photos_title', 'Photos of your Gift')} <span className="text-primary">*</span></label>
                <GiftPhotoRow
                  main={watchedImageUrl}
                  extras={watchedExtraImages}
                  locationId={locationId}
                  t={t}
                  onChange={(mainUrl, rest) => {
                    setValue('imageUrl', mainUrl, { shouldDirty: true, shouldValidate: true });
                    setValue('extraImages', rest, { shouldDirty: true });
                  }}
                />
                {errors.imageUrl && <p className="text-xs text-destructive">{errors.imageUrl.message}</p>}
              </div>

              {/* #9 (1 Dec 2026): one optional short video next to the photos (MP4, max. 15 s, 20 MB). Hidden until Gift video moves to
                  Cloudflare (NEXT_PUBLIC_GIFT_VIDEO_ENABLED=true + backend GIFT_VIDEO_ENABLED=true switch it on). */}
              {GIFT_VIDEO_ENABLED && <div className="space-y-2 rounded-2xl bg-muted/70 p-4" data-testid="details-video">
                <label className="text-sm font-semibold">{t('maker.video_title', 'Video')} <span className="font-normal text-muted-foreground">{t('maker.video_optional', '(optional)')}</span></label>
                <Controller
                  name="video"
                  control={control}
                  render={({ field }) => (
                    <GiftVideoInput value={field.value ?? null} onChange={(v) => field.onChange(v)} locationId={locationId} t={t} isLive={!!editingGiftId && ['published', 'paused'].includes(editingGiftStatus)} />
                  )}
                />
              </div>}
            </>
          )}

          {/* Offer's own `sellingPrice` input — Value's equivalent lives
              inside its own branch above (step "2. Set your selling
              price"), right below its fixed voucher-value tile grid. */}
          {localType === GIFT_TYPE.OFFER && (
            <div className="space-y-2 rounded-2xl bg-muted/70 p-4" data-testid="details-price-value">
              <p className="flex items-center gap-2 text-sm font-semibold"><Euro className="size-4 text-muted-foreground" aria-hidden="true" />{t('maker.price_value', 'Price and value')} <span className="text-primary">*</span></p>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="selling-price" className="text-xs font-semibold text-muted-foreground">{t('maker.selling_price', 'Selling price (€)')}</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-semibold text-muted-foreground">€</span>
                    <Input id="selling-price" type="number" step="0.01" placeholder="0.00" className="h-11 rounded-xl border border-border bg-background pl-7" {...register('sellingPrice')} />
                  </div>
                </div>
                <div className="space-y-1">
                  {/* Voucher Strategy 1.0: the t.w.v. is a separate number from the selling price. Admin verifies it during review; it sets the card colour. */}
                  <label htmlFor="reference-value" className="text-xs font-semibold text-muted-foreground">{t('maker.regular_value', 'Regular value (€)')}</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-semibold text-muted-foreground">€</span>
                    <Input id="reference-value" type="number" step="0.01" placeholder="0.00" aria-describedby="reference-value-hint" className="h-11 rounded-xl border border-border bg-background pl-7" {...register('referenceValue')} />
                  </div>
                </div>
              </div>
              {errors.sellingPrice && <p className="text-xs text-destructive">{errors.sellingPrice.message}</p>}
              {errors.referenceValue && <p className="text-xs text-destructive">{errors.referenceValue.message}</p>}
              <p id="reference-value-hint" className="flex items-start gap-1.5 text-xs text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{t('maker.value_note', 'The regular value is the actual retail value of this Gift.')} {t('w05.offer.reference_hint', 'The real regular value of this offer. LocalGifts checks it during review, and it decides the colour of the Gift card.')}</p>
              {/* 26 Nov 2026: optional, unchecked by default. The value is printed for the purchaser only, never for the recipient (server-side). */}
              <label className="flex items-start gap-2.5 rounded-xl border border-border bg-background p-3" data-testid="details-show-value">
                <input type="checkbox" className="mt-0.5 size-4 shrink-0 rounded border-border accent-primary" aria-describedby="show-value-hint" data-testid="details-show-value-input" {...register('showValueOnVoucher')} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-navy">{t('maker.show_value', 'Show value on voucher')}</span>
                  <span id="show-value-hint" className="block text-xs text-muted-foreground">{t('maker.show_value_help', 'Only the buyer sees the value. The recipient never sees it, not in the Gift Reveal either.')}</span>
                </span>
              </label>
            </div>
          )}

          {/* Gift Page V2: optional menu reference (only when the business has Store Page menu photos) */}
          {localType === GIFT_TYPE.OFFER && (
            <Controller name="menuPhotoId" control={control} render={({ field }) => <MenuReferenceField value={field.value ?? null} onChange={field.onChange} locationId={locationId} t={t} />} />
          )}

          {/* Gift Wrapped "Together". (Classification - categories, interests, moments - is done by Admin during review, not here.) */}
          <GiftTogetherField control={control} />

          {/* Home Delivery (16 Nov 2026 master pack): Offer only. */}
          {localType === GIFT_TYPE.OFFER && <GiftDeliveryField control={control} />}

        </motion.div>

        <div className="shrink-0 bg-background p-4 pb-[max(16px,env(safe-area-inset-bottom))] shadow-[0_-8px_16px_-12px_rgba(0,0,0,0.12)]">
          <div className="flex gap-2">
            {/* Task 1: save what is filled in so far, even before every required field is complete. */}
            <SaveGiftDraftButton collect={() => ({ type: localType, details: getValues() })} className="px-4" />
            <Button type="submit" size="lg" className="h-12 flex-1 gap-2 rounded-full font-bold">
              {t('w05.maker.next', 'Next step')} <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
