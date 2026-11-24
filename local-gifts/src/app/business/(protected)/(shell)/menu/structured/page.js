'use client';

/**
 * business.menu.structured (A4 screens 15 and 21, merchant side). A DRAFT is editable and saved with the explicit Save draft button. Once
 * submitted a version is frozen and shown read-only; further changes open a new draft from the newest version. Whatever is public stays
 * public until a new version is approved. All names, descriptions and prices are the merchant's own text and are never translated.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, ChevronRight, Lock, MessageSquareWarning, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useStructuredMenu } from '@/hooks/useStoreContent';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { PageHeader } from '@/components/shared/PageHeader';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, ConfirmButton, Crumb, FormError, PrimaryButton, SaveBar, SavedNote, StatusPill } from '@/components/business/store/StoreChrome';
import { centsToInput, formatMenuPrice, parseEuroToCents } from '@/lib/menuPrice';
import { countMenu } from '@/lib/structuredMenuDraft';
import { fill } from '@/lib/i18n/a4';

const newId = () => globalThis.crypto.randomUUID();

function moved(list, from, to) {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [entry] = next.splice(from, 1);
  next.splice(to, 0, entry);
  return next;
}

function ItemForm({ item, onSave, onCancel }) {
  const { t } = useBusinessLocalization();
  const [name, setName] = useState(item.name ?? '');
  const [description, setDescription] = useState(item.description ?? '');
  const [price, setPrice] = useState(centsToInput(item.price_cents));
  const [nameEn, setNameEn] = useState(item.name_en ?? '');
  const [descriptionEn, setDescriptionEn] = useState(item.description_en ?? '');
  const [errors, setErrors] = useState({});
  const hasEnglish = item.name_en !== undefined || item.description_en !== undefined;

  function save() {
    const cents = parseEuroToCents(price);
    const next = {};
    if (!name.trim()) next.name = t('A4.menu.structured.name_required', 'Enter a name.');
    if (Number.isNaN(cents)) next.price = t('A4.menu.structured.price_invalid', 'Enter a valid price, for example 12,50.');
    else if (cents === null) next.price = t('A4.menu.structured.price_required', 'Enter a price.');
    setErrors(next);
    if (Object.keys(next).length) return;
    const saved = { ...item, name: name.trim(), price_cents: cents };
    if (description.trim()) saved.description = description.trim(); else delete saved.description;
    if (hasEnglish) {
      if (nameEn.trim()) saved.name_en = nameEn.trim(); else delete saved.name_en;
      if (descriptionEn.trim()) saved.description_en = descriptionEn.trim(); else delete saved.description_en;
    }
    onSave(saved);
  }

  return (
    <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3" data-testid="menu-item-form">
      <label className="block text-xs font-semibold text-navy">
        {t('A4.menu.item_name', 'Item name')}
        <Input value={name} maxLength={120} aria-invalid={!!errors.name} onChange={(e) => setName(e.target.value)} className="mt-1 h-10 font-normal" />
        {errors.name && <span role="alert" className="mt-1 block font-medium text-destructive">{errors.name}</span>}
      </label>
      <label className="block text-xs font-semibold text-navy">
        {t('A4.menu.description', 'Description (optional)')}
        <Textarea value={description} maxLength={500} rows={2} onChange={(e) => setDescription(e.target.value)} className="mt-1 font-normal" />
      </label>
      {hasEnglish && (
        <>
          <label className="block text-xs font-semibold text-navy">
            {t('A4.menu.structured.name_en', 'Name (EN)')}
            <Input value={nameEn} maxLength={120} onChange={(e) => setNameEn(e.target.value)} className="mt-1 h-10 font-normal" />
          </label>
          <label className="block text-xs font-semibold text-navy">
            {t('A4.menu.structured.description_en', 'Description (EN)')}
            <Textarea value={descriptionEn} maxLength={500} rows={2} onChange={(e) => setDescriptionEn(e.target.value)} className="mt-1 font-normal" />
          </label>
        </>
      )}
      <label className="block text-xs font-semibold text-navy">
        {t('A4.menu.price', 'Price')}
        <span className="relative mt-1 block">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">€</span>
          <Input inputMode="decimal" value={price} placeholder="12,50" aria-invalid={!!errors.price} onChange={(e) => setPrice(e.target.value)} className="h-10 pl-7 font-normal" />
        </span>
        {errors.price && <span role="alert" className="mt-1 block font-medium text-destructive">{errors.price}</span>}
      </label>
      <div className="flex gap-2 pt-1">
        <button type="button" onClick={save} className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-bold text-white">{t('A4.common.save_changes', 'Save changes')}</button>
        <button type="button" onClick={onCancel} className="flex-1 rounded-xl border border-border py-2.5 text-sm font-bold text-navy">{t('A4.common.cancel', 'Cancel')}</button>
      </div>
    </div>
  );
}

function ReadOnlyMenu({ content }) {
  return (
    <div className="space-y-4">
      {(content?.categories ?? []).map((category) => (
        <div key={category.id}>
          <h3 className="mb-1 text-sm font-bold text-navy">{category.name}</h3>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {category.items.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-3 p-3">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-navy">{item.name}</span>
                  {item.description && <span className="block text-xs text-muted-foreground">{item.description}</span>}
                </span>
                <span className="shrink-0 text-sm font-bold text-navy">{item.price_cents == null ? '—' : formatMenuPrice(item.price_cents)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function FeedbackBanner({ revision }) {
  const { t } = useBusinessLocalization();
  return (
    <Card className="border-amber-300 bg-amber-50" data-testid="menu-feedback">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-bold text-navy"><MessageSquareWarning className="size-4 text-amber-700" aria-hidden="true" /> {t('A4.menu.structured.feedback_title', 'Feedback from LocalGifts')}</p>
        <StatusPill tone="warning">{t('A4.menu.changes', 'Changes Required')}</StatusPill>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-sm text-navy">{revision.feedback}</p>
      <p className="mt-2 text-xs text-muted-foreground">{fill(t('A4.menu.structured.version', 'Version {number}'), { number: revision.revision_number })}</p>
    </Card>
  );
}

function DraftEditor({ draft, saveDraft, state }) {
  const { t } = useBusinessLocalization();
  const router = useRouter();
  const [categories, setCategories] = useState(draft.content?.categories ?? []);
  const [updatedAt, setUpdatedAt] = useState(draft.updated_at);
  const [activeId, setActiveId] = useState(draft.content?.categories?.[0]?.id ?? null);
  const [editingItem, setEditingItem] = useState(null); // { categoryId, item, isNew }
  const [editingCategory, setEditingCategory] = useState(null);
  const [newCategory, setNewCategory] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  const active = categories.find((c) => c.id === activeId) ?? categories[0] ?? null;
  const counts = countMenu({ categories });
  const change = (next) => { setCategories(next); setDirty(true); setSaved(false); };
  const changeItems = (categoryId, fn) => change(categories.map((c) => (c.id === categoryId ? { ...c, items: fn(c.items) } : c)));

  async function persist() {
    setError(null);
    try {
      const result = await saveDraft.mutateAsync({ revisionId: draft.id, content: { categories }, expected_updated_at: updatedAt });
      setUpdatedAt(result.updated_at);
      setDirty(false);
      setSaved(true);
      return true;
    } catch (e) {
      const code = e?.response?.data?.error;
      setError(code === 'stale_draft' ? t('A4.menu.structured.stale', 'This draft was changed elsewhere. Reload the page.') : (e?.response?.data?.message ?? t('A4.common.error', 'Something went wrong. Please try again.')));
      return false;
    }
  }

  function addCategory() {
    const name = newCategory.trim();
    if (!name) return;
    const category = { id: newId(), name, items: [] };
    change([...categories, category]);
    setActiveId(category.id);
    setNewCategory('');
  }

  function saveItem(item) {
    // Optional chaining on purpose: the React Compiler reads these while `editingItem` is still null.
    const categoryId = editingItem?.categoryId;
    const isNew = editingItem?.isNew;
    changeItems(categoryId, (items) => (isNew ? [...items, item] : items.map((i) => (i.id === item.id ? item : i))));
    setEditingItem(null);
  }

  return (
    <>
      <div className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Crumb>{t('A4.menu.title', 'Menu & Prices')}</Crumb>
            <p className="mt-1 text-sm text-muted-foreground">{t('A4.menu.structured.subtitle', 'Build your complete menu. This version is not publicly visible yet.')}</p>
          </div>
          <StatusPill tone="warning">{t('A4.menu.draft', 'Draft')}</StatusPill>
        </div>

        {state.changes_required && <FeedbackBanner revision={state.changes_required} />}
        {state.published && <p className="rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-900">{t('A4.menu.structured.public_stays', 'Your published menu stays public until a new version is approved.')}</p>}

        {categories.length === 0 && <p className="rounded-xl bg-muted/40 p-3 text-sm text-muted-foreground">{t('A4.menu.structured.empty', 'Start with a category, for example Breakfast or Treatments.')}</p>}

        {categories.length > 0 && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist" aria-label={t('A4.menu.category', 'Category')}>
            {categories.map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={active?.id === c.id} onClick={() => { setActiveId(c.id); setEditingItem(null); setEditingCategory(null); }} className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold ${active?.id === c.id ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}>
                {c.name} ({c.items.length})
              </button>
            ))}
          </div>
        )}

        <div className="flex gap-2">
          <Input value={newCategory} maxLength={120} placeholder={t('A4.menu.structured.category_name', 'Category name')} aria-label={t('A4.menu.structured.category_name', 'Category name')} onChange={(e) => setNewCategory(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCategory(); } }} className="h-10" />
          <button type="button" onClick={addCategory} className="flex shrink-0 items-center gap-1 rounded-xl border border-border px-3 text-sm font-bold text-primary"><Plus className="size-4" aria-hidden="true" /> {t('A4.menu.structured.add_category', 'Add category')}</button>
        </div>

        {active && (
          <Card>
            <div className="mb-2 flex items-center justify-between gap-2">
              {editingCategory === active.id ? (
                <Input autoFocus value={active.name} maxLength={120} aria-label={t('A4.menu.structured.category_name', 'Category name')} onChange={(e) => change(categories.map((c) => (c.id === active.id ? { ...c, name: e.target.value } : c)))} onBlur={() => setEditingCategory(null)} className="h-9" />
              ) : (
                <h2 className="text-sm font-bold text-navy">{active.name}</h2>
              )}
              <div className="flex shrink-0 items-center gap-1">
                <button type="button" aria-label={t('A4.common.edit', 'Edit')} onClick={() => setEditingCategory(active.id)} className="flex size-8 items-center justify-center rounded-lg border border-border text-navy"><Pencil className="size-4" aria-hidden="true" /></button>
                <button type="button" aria-label={t('A4.common.move_up', 'Move up')} disabled={categories[0].id === active.id} onClick={() => change(moved(categories, categories.indexOf(active), categories.indexOf(active) - 1))} className="flex size-8 items-center justify-center rounded-lg border border-border text-navy disabled:opacity-30"><ArrowUp className="size-4" aria-hidden="true" /></button>
                <button type="button" aria-label={t('A4.common.move_down', 'Move down')} disabled={categories.at(-1).id === active.id} onClick={() => change(moved(categories, categories.indexOf(active), categories.indexOf(active) + 1))} className="flex size-8 items-center justify-center rounded-lg border border-border text-navy disabled:opacity-30"><ArrowDown className="size-4" aria-hidden="true" /></button>
                <ConfirmButton label={t('A4.menu.structured.remove_category', 'Remove category')} question={t('A4.menu.structured.confirm_remove_category', 'Remove this category and its items?')} onConfirm={() => { change(categories.filter((c) => c.id !== active.id)); setActiveId(null); }} className="flex size-8 items-center justify-center rounded-lg border border-border text-destructive">
                  <Trash2 className="size-4" aria-hidden="true" />
                </ConfirmButton>
              </div>
            </div>

            <ul className="divide-y divide-border">
              {active.items.map((item, index) => (
                <li key={item.id} className="py-2.5" data-testid="menu-item-row">
                  {editingItem?.item.id === item.id ? (
                    <ItemForm item={item} onSave={saveItem} onCancel={() => setEditingItem(null)} />
                  ) : (
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-navy">{item.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{item.description || `${active.name} · ${t('A4.menu.draft', 'Draft')}`}</p>
                      </div>
                      <span className="shrink-0 text-sm font-bold text-navy">{item.price_cents == null ? '—' : formatMenuPrice(item.price_cents)}</span>
                      <button type="button" aria-label={t('A4.common.move_up', 'Move up')} disabled={index === 0} onClick={() => changeItems(active.id, (items) => moved(items, index, index - 1))} className="flex size-7 items-center justify-center rounded-lg text-navy disabled:opacity-30"><ArrowUp className="size-3.5" aria-hidden="true" /></button>
                      <button type="button" aria-label={t('A4.common.move_down', 'Move down')} disabled={index === active.items.length - 1} onClick={() => changeItems(active.id, (items) => moved(items, index, index + 1))} className="flex size-7 items-center justify-center rounded-lg text-navy disabled:opacity-30"><ArrowDown className="size-3.5" aria-hidden="true" /></button>
                      <button type="button" aria-label={t('A4.common.edit', 'Edit')} onClick={() => setEditingItem({ categoryId: active.id, item })} className="flex size-7 items-center justify-center rounded-lg text-primary"><Pencil className="size-3.5" aria-hidden="true" /></button>
                      <button type="button" aria-label={t('A4.menu.structured.remove_item', 'Remove item')} onClick={() => changeItems(active.id, (items) => items.filter((i) => i.id !== item.id))} className="flex size-7 items-center justify-center rounded-lg text-destructive"><Trash2 className="size-3.5" aria-hidden="true" /></button>
                    </div>
                  )}
                </li>
              ))}
            </ul>

            {editingItem?.isNew && editingItem?.categoryId === active.id ? (
              <ItemForm item={editingItem.item} onSave={saveItem} onCancel={() => setEditingItem(null)} />
            ) : (
              <button type="button" onClick={() => setEditingItem({ categoryId: active.id, isNew: true, item: { id: newId(), name: '', price_cents: null } })} className="mt-2 flex w-full items-center justify-center gap-1 rounded-xl bg-primary/10 py-2.5 text-sm font-bold text-primary">
                <Plus className="size-4" aria-hidden="true" /> {t('A4.menu.add_item', 'Add item')}
              </button>
            )}
          </Card>
        )}

        <Card className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-navy">{t('A4.menu.structured.progress', 'Progress')}</p>
            <p className="text-xs text-muted-foreground">{fill(t('A4.menu.structured.counts', '{categories} categories · {items} items'), counts)}</p>
          </div>
          <StatusPill tone="warning">{t('A4.menu.structured.not_submitted', 'Not submitted')}</StatusPill>
        </Card>
      </div>

      <SaveBar>
        <FormError>{error}</FormError>
        <SavedNote show={saved} />
        <PrimaryButton busy={saveDraft.isPending} disabled={!dirty} onClick={persist}>{t('A4.menu.save_draft', 'Save draft')}</PrimaryButton>
        <button
          type="button"
          disabled={state.in_review || counts.items === 0}
          onClick={async () => { if (!dirty || await persist()) router.push('/business/menu/structured/review'); }}
          className="w-full rounded-xl border border-border py-3 text-sm font-bold text-navy disabled:opacity-40"
        >
          {t('A4.menu.request_review', 'Request menu review')}
        </button>
        {state.in_review && <p className="text-center text-xs text-muted-foreground">{t('A4.menu.review.already_open', 'Another version of this menu is already in review.')}</p>}
      </SaveBar>
    </>
  );
}

function FrozenView({ state, createDraft }) {
  const { t } = useBusinessLocalization();
  const revision = state.in_review ?? state.approved_waiting ?? state.changes_required ?? state.published;
  const pill = state.in_review
    ? { tone: 'warning', label: t('A4.menu.review', 'In Review') }
    : state.approved_waiting
      ? { tone: 'info', label: t('A4.menu.approved', 'Approved') }
      : state.changes_required
        ? { tone: 'warning', label: t('A4.menu.changes', 'Changes Required') }
        : { tone: 'success', label: t('A4.menu.published', 'Published') };

  return (
    <>
      <div className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Crumb>{t('A4.menu.title', 'Menu & Prices')}</Crumb>
            <p className="mt-1 text-sm font-bold text-navy">{fill(t('A4.menu.structured.version', 'Version {number}'), { number: revision.revision_number })}</p>
          </div>
          <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
        </div>

        {state.changes_required && <FeedbackBanner revision={state.changes_required} />}
        {state.in_review && <p className="flex items-start gap-2 rounded-xl bg-muted/50 p-3 text-xs text-navy"><Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> {t('A4.menu.structured.in_review_note', 'This version is frozen while LocalGifts reviews it. New edits go into a new version.')}</p>}
        {state.approved_waiting && !state.business_live && <p className="rounded-xl bg-sky-50 p-3 text-xs font-medium text-sky-900">{t('A4.menu.review.non_live', 'Approved — visible only once the business is LIVE')}</p>}
        {state.published && state.published.id !== revision.id && <p className="rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-900">{t('A4.menu.structured.public_stays', 'Your published menu stays public until a new version is approved.')}</p>}

        <Card><ReadOnlyMenu content={revision.content} /></Card>
      </div>
      <SaveBar>
        <FormError>{createDraft.isError ? t('A4.common.error', 'Something went wrong. Please try again.') : null}</FormError>
        <PrimaryButton busy={createDraft.isPending} onClick={() => createDraft.mutate()}>{t('A4.menu.structured.new_version', 'Create new version')}</PrimaryButton>
      </SaveBar>
    </>
  );
}

export default function StructuredMenuPage() {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { query, createDraft, saveDraft } = useStructuredMenu(locationId);
  const state = query.data;
  const hasAny = state && (state.draft || state.in_review || state.changes_required || state.approved_waiting || state.published);

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('A4.menu.structured', 'Structured menu')} backHref="/business/menu" />
      {query.isError && <div className="p-4"><FormError>{t('A4.common.error', 'Something went wrong. Please try again.')}</FormError></div>}
      {query.isLoading && <div className="space-y-3 p-4">{[1, 2].map((i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)}</div>}

      {state && !hasAny && (
        <div className="space-y-4 p-4">
          <Card className="flex flex-col items-center gap-2 py-8 text-center">
            <p className="text-sm font-bold text-navy">{t('A4.menu.list.empty', 'The menu list is not available yet')}</p>
            <p className="text-xs text-muted-foreground">{t('A4.menu.list.empty_help', 'Create a menu list and request Admin review.')}</p>
            <PrimaryButton busy={createDraft.isPending} onClick={() => createDraft.mutate()}>{t('A4.menu.list.create', 'Create menu list')} <ChevronRight className="size-4" aria-hidden="true" /></PrimaryButton>
          </Card>
        </div>
      )}
      {state?.draft && <DraftEditor key={state.draft.id} draft={state.draft} saveDraft={saveDraft} state={state} />}
      {state && !state.draft && hasAny && <FrozenView state={state} createDraft={createDraft} />}
    </div>
  );
}
