'use client';

/**
 * MenuItemForm — Sheet-based create/edit form for a single lg_menu_item.
 *
 * Fields:
 *   - Category (dropdown: the admin-managed subcategories for this
 *     location's own main category, via GET .../menu-categories — falls
 *     back to a hardcoded list when that location has no main category
 *     assigned, has no active subcategories yet, or the request fails)
 *   - Name NL / Name EN (required)
 *   - Description NL / Description EN (optional)
 *   - Price €  (required, ≥ 0)
 *   - Image upload (optional, preview)
 *   - Active toggle
 *
 * In edit mode, pre-fills all fields from `item`. In create mode starts blank.
 * On success, calls `onSuccess()` so the parent can close + invalidate.
 */

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { useQuery, useMutation } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { X, ImagePlus, Trash2, ImageOff, Loader2 } from 'lucide-react';
import { menuApi } from '@/services/api';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter, SheetTitle } from '@/components/ui/sheet';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// These fallback categories are only ever used when this location has no
// admin-managed subcategories to fall back to — the `label` here is the
// literal, stable value actually SAVED on the item's `category` column
// (menu/page.js's own grouping logic reads this same raw string back), so
// it intentionally is NOT translated; only the visible UI copy around the
// form is.
const FALLBACK_CATEGORIES = [
  { value: 'coffee',    label: 'Coffee' },
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch',     label: 'Lunch' },
  { value: 'drinks',    label: 'Drinks' },
  { value: 'sweets',    label: 'Sweets' },
  { value: 'other',     label: 'Other' },
];

const EMPTY_FORM = {
  category: '',
  name_nl: '',
  name_en: '',
  description_nl: '',
  description_en: '',
  price: '',
  active: true,
};

function inputCls(error) {
  return `w-full rounded-xl border bg-background px-3 py-2.5 text-sm text-navy outline-none transition-colors focus:ring-2 focus:ring-primary/30 ${
    error ? 'border-destructive focus:border-destructive' : 'border-border focus:border-primary'
  }`;
}

export function MenuItemForm({ open, onOpenChange, locationId, item, onSuccess }) {
  const { t } = useBusinessLocalization();
  const isEdit = !!item;
  const imageInputRef = useRef(null);

  // ─── Local state ──────────────────────────────────────────────────────────

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [imageFile, setImageFile] = useState(null);   // File selected for upload
  const [imagePreview, setImagePreview] = useState(null); // local blob URL

  // Subcategories of this location's own main category. Falls back to the
  // hardcoded list whenever the lookup comes back empty (no main category
  // assigned, no active subcategories yet) or the request itself fails —
  // both cases resolve to the same fallback array, so the UI never shows
  // an empty dropdown.
  const { data: categoryOptions = FALLBACK_CATEGORIES } = useQuery({
    queryKey: ['business', 'menu-categories', locationId],
    queryFn: () =>
      menuApi.categories(locationId).then((res) => {
        const labels = res.data?.categories ?? [];
        return labels.length
          ? labels.map((c) => ({ value: c.name, label: c.name }))
          : FALLBACK_CATEGORIES;
      }),
    enabled: open && !!locationId,
    staleTime: 5 * 60 * 1000,
  });

  // Once the options resolve, default a new (not-yet-touched) item to the
  // first one — editing an existing item never overrides its own value.
  useEffect(() => {
    if (open && !item) {
      setForm((f) => (f.category ? f : { ...f, category: categoryOptions[0]?.value ?? '' }));
    }
  }, [open, item, categoryOptions]);

  // Re-initialise when the sheet opens or the item changes
  useEffect(() => {
    if (open) {
      if (item) {
        setForm({
          category:       item.category     ?? 'other',
          name_nl:        item.name_nl      ?? '',
          name_en:        item.name_en      ?? '',
          description_nl: item.description_nl ?? '',
          description_en: item.description_en ?? '',
          price:          item.price != null ? String(item.price) : '',
          active:         item.active ?? true,
        });
        setImagePreview(item.image_url ?? null);
      } else {
        setForm(EMPTY_FORM);
        setImagePreview(null);
      }
      setImageFile(null);
      setErrors({});
    }
  }, [open, item]);

  // ─── Field helpers ────────────────────────────────────────────────────────

  function set(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }

  function handleImageChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  function clearImage() {
    setImageFile(null);
    setImagePreview(null);
    if (imageInputRef.current) imageInputRef.current.value = '';
  }

  // ─── Validate ─────────────────────────────────────────────────────────────

  function validate() {
    const errs = {};
    if (!form.name_nl.trim()) errs.name_nl = t('menu.form.error.name_nl_required', 'Dutch name is required');
    if (!form.name_en.trim()) errs.name_en = t('menu.form.error.name_en_required', 'English name is required');
    if (!form.price.trim()) {
      errs.price = t('menu.form.error.price_required', 'Price is required');
    } else {
      const p = Number(form.price);
      if (isNaN(p) || p < 0) errs.price = t('menu.form.error.price_invalid', 'Enter a valid price (≥ 0)');
    }
    return errs;
  }

  // ─── Mutations ────────────────────────────────────────────────────────────

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        category:       form.category,
        name_nl:        form.name_nl.trim(),
        name_en:        form.name_en.trim(),
        description_nl: form.description_nl.trim() || null,
        description_en: form.description_en.trim() || null,
        price:          Number(form.price),
        active:         form.active,
      };

      let saved;
      if (isEdit) {
        saved = await menuApi.update(locationId, item.id, payload).then((r) => r.data);
      } else {
        saved = await menuApi.create(locationId, payload).then((r) => r.data);
      }

      // Direct user report ("the menu modal do not close when i submit
      // making me create more then one item on same details") — root
      // cause: this used to `await menuApi.uploadImage(...)` INSIDE the
      // same try, so a failure here (a real, plausible one on a flaky
      // mobile connection or a slow serverless cold start — the image
      // upload is its own separate multipart request, after the item
      // already exists) rejected the WHOLE mutation. The item was already
      // saved by this point, but `onError` fired instead of `onSuccess`,
      // so the sheet stayed open with no obvious "it actually worked"
      // signal — reading as "my submit didn't go through," which is
      // exactly what led to clicking Add item again with the same details
      // still in the form, creating a genuine duplicate. The image is
      // explicitly optional (see its own label) — a failure attaching it
      // must never block or mask the fact that the item itself was
      // created successfully.
      let imageUploadFailed = false;
      if (imageFile) {
        try {
          await menuApi.uploadImage(locationId, saved.id, imageFile);
        } catch (imgErr) {
          console.error('[MenuItemForm] Image upload failed after item was saved:', imgErr);
          imageUploadFailed = true;
        }
      }

      return { saved, imageUploadFailed };
    },
    onSuccess: ({ imageUploadFailed }) => {
      if (imageUploadFailed) {
        toast.error(t('menu.form.toast.image_upload_failed', 'Item saved, but the image could not be uploaded. Edit the item to try the image again.'));
      }
      onSuccess?.();
    },
    onError: (err) => {
      const serverErrors = err?.response?.data?.errors;
      if (serverErrors) setErrors(serverErrors);
    },
  });

  // ─── Submit ───────────────────────────────────────────────────────────────

  function handleSubmit(e) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length) {
      setErrors(errs);
      return;
    }
    saveMutation.mutate();
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader className="border-b border-border/60">
          <SheetTitle className="text-lg font-bold">
            {isEdit ? t('menu.form.title.edit', 'Edit item') : t('menu.form.title.add', 'Add menu item')}
          </SheetTitle>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={t('menu.form.close_aria', 'Close')}
            className="ml-auto flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        </SheetHeader>

        <form id="menu-item-form" onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <SheetBody className="flex-1 overflow-y-auto p-4 space-y-4">

            {/* Category */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t('menu.form.category.label', 'Category')}
              </label>
              <Select
                value={form.category}
                onValueChange={(val) => set('category', val)}
              >
                <SelectTrigger id="menu-form-category" className="h-10 rounded-xl border-border bg-background px-3 text-sm text-navy focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30">
                  <SelectValue placeholder={t('menu.form.category.placeholder', 'Choose a category')} />
                </SelectTrigger>
                <SelectContent>
                  {categoryOptions.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Name NL */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t('menu.form.name_nl.label', 'Name (NL)')} <span className="text-destructive">*</span>
              </label>
              <input
                id="menu-form-name-nl"
                type="text"
                placeholder={t('menu.form.name_nl.placeholder', 'Bijv. Koffie')}
                value={form.name_nl}
                onChange={(e) => set('name_nl', e.target.value)}
                className={inputCls(errors.name_nl)}
              />
              <AnimatePresence>
                {errors.name_nl && (
                  <motion.p
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="text-xs text-destructive"
                  >
                    {errors.name_nl}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>

            {/* Name EN */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t('menu.form.name_en.label', 'Name (EN)')} <span className="text-destructive">*</span>
              </label>
              <input
                id="menu-form-name-en"
                type="text"
                placeholder={t('menu.form.name_en.placeholder', 'e.g. Coffee')}
                value={form.name_en}
                onChange={(e) => set('name_en', e.target.value)}
                className={inputCls(errors.name_en)}
              />
              <AnimatePresence>
                {errors.name_en && (
                  <motion.p
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="text-xs text-destructive"
                  >
                    {errors.name_en}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>

            {/* Description NL */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t('menu.form.description_nl.label', 'Description (NL)')} <span className="text-muted-foreground/50">{t('menu.form.optional', 'optional')}</span>
              </label>
              <textarea
                id="menu-form-desc-nl"
                rows={2}
                placeholder={t('menu.form.description_nl.placeholder', 'Korte beschrijving…')}
                value={form.description_nl}
                onChange={(e) => set('description_nl', e.target.value)}
                className={inputCls()}
              />
            </div>

            {/* Description EN */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t('menu.form.description_en.label', 'Description (EN)')} <span className="text-muted-foreground/50">{t('menu.form.optional', 'optional')}</span>
              </label>
              <textarea
                id="menu-form-desc-en"
                rows={2}
                placeholder={t('menu.form.description_en.placeholder', 'Short description…')}
                value={form.description_en}
                onChange={(e) => set('description_en', e.target.value)}
                className={inputCls()}
              />
            </div>

            {/* Price */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t('menu.form.price.label', 'Price (€)')} <span className="text-destructive">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground">€</span>
                <input
                  id="menu-form-price"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={form.price}
                  onChange={(e) => set('price', e.target.value)}
                  className={`${inputCls(errors.price)} pl-7`}
                />
              </div>
              <AnimatePresence>
                {errors.price && (
                  <motion.p
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="text-xs text-destructive"
                  >
                    {errors.price}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>

            {/* Image */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t('menu.form.image.label', 'Image')} <span className="text-muted-foreground/50">{t('menu.form.optional', 'optional')}</span>
              </label>
              <AnimatePresence mode="wait">
                {imagePreview ? (
                  <motion.div
                    key="preview"
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="relative overflow-hidden rounded-xl border border-border"
                  >
                    <div className="relative h-36 w-full">
                      <Image
                        src={imagePreview}
                        alt="Preview"
                        fill
                        className="object-cover"
                        unoptimized
                      />
                    </div>
                    <button
                      type="button"
                      onClick={clearImage}
                      aria-label={t('menu.form.image.remove_aria', 'Remove image')}
                      className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-black/60 text-white"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </motion.div>
                ) : (
                  <motion.button
                    key="upload"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border py-6 text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                  >
                    <ImagePlus className="size-6" />
                    <span className="text-xs font-medium">{t('menu.form.image.upload', 'Upload image')}</span>
                  </motion.button>
                )}
              </AnimatePresence>
              <input
                ref={imageInputRef}
                id="menu-form-image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleImageChange}
              />
            </div>

            {/* Active toggle */}
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border bg-card p-3">
              <span className="text-sm font-semibold text-navy">{t('menu.form.active.label', 'Active (visible to customers)')}</span>
              <input
                id="menu-form-active"
                type="checkbox"
                checked={form.active}
                onChange={(e) => set('active', e.target.checked)}
                className="sr-only"
              />
              <div
                aria-hidden
                className={`relative h-6 w-10 rounded-full transition-colors ${
                  form.active ? 'bg-primary' : 'bg-muted'
                }`}
              >
                <motion.div
                  animate={{ x: form.active ? 16 : 2 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                  className="absolute top-0.5 size-5 rounded-full bg-white shadow"
                />
              </div>
            </label>

            {/* Server error */}
            <AnimatePresence>
              {saveMutation.isError && !Object.keys(errors).length && (
                <motion.p
                  initial={{ opacity: 0, y: -6, height: 0 }}
                  animate={{ opacity: 1, y: 0, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="text-sm text-destructive"
                >
                  {t('menu.form.error.generic', 'Something went wrong. Please try again.')}
                </motion.p>
              )}
            </AnimatePresence>
          </SheetBody>

          <SheetFooter className="sticky bottom-0 z-10 border-t border-border bg-background p-4 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]">
            <motion.button
              id="menu-form-submit"
              type="submit"
              whileTap={{ scale: 0.98 }}
              disabled={saveMutation.isPending}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-3 text-sm font-bold text-white shadow-sm transition-transform hover:scale-[1.01] disabled:opacity-60"
            >
              {saveMutation.isPending && <Loader2 className="size-4 animate-spin" />}
              {saveMutation.isPending
                ? t('menu.form.saving', 'Saving…')
                : isEdit
                  ? t('menu.form.save_changes', 'Save changes')
                  : t('menu.form.add_item', 'Add item')}
            </motion.button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
