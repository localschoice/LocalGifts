"use client";

import { useEffect, useRef, useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { Plus, Pencil, Trash2, Loader2, GripVertical, Image as ImageIcon, Upload, X } from "lucide-react";
import {
  useMainCategories,
  useCreateMainCategory,
  useUpdateMainCategory,
  useToggleMainCategory,
  useDeleteMainCategory,
  useReorderMainCategories,
} from "@/hooks/useMainCategories";
import {
  useCategoryLabels,
  useCreateCategoryLabel,
  useUpdateCategoryLabel,
  useToggleCategoryLabel,
  useDeleteCategoryLabel,
  useReorderCategoryLabels,
} from "@/hooks/useCategoryLabels";
import { mainCategoryService } from "@/services/mainCategoryService";
import { mainCategorySchema, categoryLabelSchema } from "@/lib/validations/category";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function ImageUploadField({ label = "Image (optional)", value, onChange, onUpload, disabled }) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef(null);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError("");
    try {
      const res = await onUpload(file);
      if (res?.url) {
        onChange(res.url);
      }
    } catch (err) {
      setUploadError(err.data?.error || err.message || "Failed to upload image");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex items-center gap-3">
        {value ? (
          <div className="relative size-16 shrink-0 rounded-lg border border-border overflow-hidden bg-surface-muted group">
            <img src={value} alt="Preview" className="size-full object-cover" />
            <button
              type="button"
              onClick={() => onChange("")}
              disabled={disabled || uploading}
              className="absolute inset-0 flex items-center justify-center bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
              title="Remove image"
            >
              <X size={16} />
            </button>
          </div>
        ) : (
          <div className="size-16 shrink-0 rounded-lg border border-dashed border-border flex items-center justify-center bg-surface-muted text-muted-fg">
            <ImageIcon size={20} />
          </div>
        )}
        <div className="flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              disabled={disabled || uploading}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || uploading}
              className="cursor-pointer text-xs"
            >
              {uploading ? (
                <>
                  <Loader2 size={13} className="animate-spin mr-1" /> Uploading…
                </>
              ) : (
                <>
                  <Upload size={13} className="mr-1" /> Choose file…
                </>
              )}
            </Button>
            {value && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange("")}
                disabled={disabled || uploading}
                className="cursor-pointer text-xs text-muted-fg hover:text-destructive"
              >
                Remove
              </Button>
            )}
          </div>
          <Input
            placeholder="Or enter image URL (https://...)"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled || uploading}
            className="text-xs h-8"
          />
        </div>
      </div>
      {uploadError && <p className="text-xs text-destructive">{uploadError}</p>}
    </div>
  );
}

function MainCategoryForm({ initial, onSave, onCancel, saving, error }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [nameNl, setNameNl] = useState(initial?.name_nl ?? "");
  const [descEn, setDescEn] = useState(initial?.description_en ?? "");
  const [descNl, setDescNl] = useState(initial?.description_nl ?? "");
  const [imageUrl, setImageUrl] = useState(initial?.image_url ?? "");
  const [validationError, setValidationError] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    const parsed = mainCategorySchema.safeParse({ name, name_nl: nameNl, description_en: descEn, description_nl: descNl, image_url: imageUrl || null });
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0].message);
      return;
    }
    setValidationError("");
    onSave(parsed.data);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label>Main category name (English)</Label>
        <Input
          placeholder="Food & Drink"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </div>
      <div className="space-y-1.5">
        <Label>Main category name (Dutch)</Label>
        <Input
          placeholder="Eten & Drinken"
          value={nameNl}
          onChange={(e) => setNameNl(e.target.value)}
        />
        <p className="text-xs text-muted-fg">Optional — defaults to the English name if left blank.</p>
      </div>
      <div className="space-y-1.5">
        <Label>Short description (English)</Label>
        <Input placeholder="Great flavours, close to home." value={descEn} maxLength={120} onChange={(e) => setDescEn(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label>Short description (Dutch)</Label>
        <Input placeholder="Lekker & dichtbij." value={descNl} maxLength={120} onChange={(e) => setDescNl(e.target.value)} />
        <p className="text-xs text-muted-fg">Shown under the category on the customer Home page.</p>
      </div>
      <ImageUploadField
        value={imageUrl}
        onChange={setImageUrl}
        onUpload={mainCategoryService.uploadImage}
        disabled={saving}
      />
      {(validationError || error) && (
        <p className="text-sm text-destructive">{validationError || error}</p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} className="cursor-pointer">
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={!name.trim() || saving}
          className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
        >
          {saving && <Loader2 size={13} className="animate-spin" />}
          {initial ? "Save changes" : "Create main category"}
        </Button>
      </div>
    </form>
  );
}

function LabelForm({ initial, mainCategories, onSave, onCancel, saving, error }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [nameNl, setNameNl] = useState(initial?.name_nl ?? "");
  const [mainCategoryId, setMainCategoryId] = useState(initial?.main_category_id ?? "");
  const [imageUrl, setImageUrl] = useState(initial?.image_url ?? "");
  const [validationError, setValidationError] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    const parsed = categoryLabelSchema.safeParse({ name, name_nl: nameNl, main_category_id: mainCategoryId, image_url: imageUrl || null });
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0].message);
      return;
    }
    setValidationError("");
    onSave(parsed.data);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label>Subcategory name (English)</Label>
        <Input
          placeholder="Bar & Café"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </div>
      <div className="space-y-1.5">
        <Label>Subcategory name (Dutch)</Label>
        <Input
          placeholder="Bar & Café"
          value={nameNl}
          onChange={(e) => setNameNl(e.target.value)}
        />
        <p className="text-xs text-muted-fg">Optional — defaults to the English name if left blank.</p>
      </div>
      <div className="space-y-1.5">
        <Label>Main category</Label>
        <Select value={mainCategoryId} onValueChange={setMainCategoryId}>
          <SelectTrigger className="cursor-pointer">
            <SelectValue placeholder="Select a main category…" />
          </SelectTrigger>
          <SelectContent>
            {mainCategories.map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <ImageUploadField
        value={imageUrl}
        onChange={setImageUrl}
        onUpload={mainCategoryService.uploadImage}
        disabled={saving}
      />
      {(validationError || error) && (
        <p className="text-sm text-destructive">{validationError || error}</p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} className="cursor-pointer">
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={!name.trim() || !mainCategoryId || saving}
          className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
        >
          {saving && <Loader2 size={13} className="animate-spin" />}
          {initial ? "Save changes" : "Create subcategory"}
        </Button>
      </div>
    </form>
  );
}

function SortableRow({ item, onDragEnd, children }) {
  const controls = useDragControls();

  return (
    <Reorder.Item
      as="li"
      value={item}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      className="relative flex items-center gap-3 bg-surface px-4 py-3"
    >
      <button
        type="button"
        onPointerDown={(e) => { e.preventDefault(); controls.start(e); }}
        className="-ml-1 shrink-0 cursor-grab touch-none rounded-md p-1 text-muted-fg hover:text-charcoal active:cursor-grabbing"
        title="Drag to reorder"
        aria-label="Drag to reorder"
      >
        <GripVertical size={15} />
      </button>
      {children}
    </Reorder.Item>
  );
}

// Extracted so the same row markup renders both inside a category's own
// draggable Reorder.Group (onDragEnd provided) and inside the plain,
// non-draggable "Unassigned" fallback group below (onDragEnd omitted —
// there's no sensible category-scoped group to drag those within).
function SubcategoryRow({ label, toggleLabel, onToggle, onDragEnd, onEdit, onDelete }) {
  const content = (
    <>
      <div className="flex min-w-0 items-center gap-3">
        {label.image_url ? (
          <img
            src={label.image_url}
            alt=""
            className="size-7 rounded-md object-cover border border-border shrink-0 bg-surface-muted"
          />
        ) : (
          <div className="size-7 rounded-md border border-dashed border-border flex items-center justify-center shrink-0 bg-surface-muted text-muted-fg">
            <ImageIcon size={12} />
          </div>
        )}
        <span className="text-sm font-medium text-charcoal">{label.name}</span>
        {!label.is_active && (
          <span className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[11px] text-muted-fg">
            Inactive
          </span>
        )}
      </div>
      <div className="ml-auto flex items-center gap-1 shrink-0">
        {toggleLabel.isPending && toggleLabel.variables === label.id && (
          <Loader2 size={13} className="animate-spin text-muted-fg" />
        )}
        <Switch
          checked={label.is_active}
          onCheckedChange={() => onToggle(label.id)}
          disabled={toggleLabel.isPending && toggleLabel.variables === label.id}
          className="cursor-pointer"
        />
        <button
          onClick={onEdit}
          className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors"
          title="Edit"
        >
          <Pencil size={13} />
        </button>
        <button
          onClick={onDelete}
          className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-destructive/10 hover:text-destructive transition-colors"
          title="Delete"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </>
  );

  if (!onDragEnd) {
    return <li className="flex items-center gap-3 bg-surface px-4 py-3">{content}</li>;
  }

  return (
    <SortableRow item={label} onDragEnd={onDragEnd}>
      {content}
    </SortableRow>
  );
}

export default function CategoriesPage() {
  const [createCategoryOpen, setCreateCategoryOpen] = useState(false);
  const [editCategoryTarget, setEditCategoryTarget] = useState(null);
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState(null);
  const [categoryFormError, setCategoryFormError] = useState("");
  const [categoryDeleteError, setCategoryDeleteError] = useState("");

  const [createLabelOpen, setCreateLabelOpen] = useState(false);
  const [editLabelTarget, setEditLabelTarget] = useState(null);
  const [deleteLabelTarget, setDeleteLabelTarget] = useState(null);
  const [labelFormError, setLabelFormError] = useState("");

  const { data: mainCategories = [], isLoading: categoriesLoading } = useMainCategories();
  const createCategory = useCreateMainCategory();
  const updateCategory = useUpdateMainCategory();
  const toggleCategory = useToggleMainCategory();
  const deleteCategory = useDeleteMainCategory();
  const reorderCategories = useReorderMainCategories();

  const { data: labels = [], isLoading: labelsLoading } = useCategoryLabels();
  const createLabel = useCreateCategoryLabel();
  const updateLabel = useUpdateCategoryLabel();
  const toggleLabel = useToggleCategoryLabel();
  const deleteLabel = useDeleteCategoryLabel();
  const reorderLabels = useReorderCategoryLabels();

  // Local copies drive the drag interaction; the server order is committed on drop.
  const [orderedCategories, setOrderedCategories] = useState([]);
  const orderedCategoriesRef = useRef([]);
  const [orderedLabels, setOrderedLabels] = useState([]);
  const orderedLabelsRef = useRef([]);

  useEffect(() => {
    setOrderedCategories(mainCategories);
    orderedCategoriesRef.current = mainCategories;
  }, [mainCategories]);

  useEffect(() => {
    setOrderedLabels(labels);
    orderedLabelsRef.current = labels;
  }, [labels]);

  const handleCategoriesReorder = (next) => {
    setOrderedCategories(next);
    orderedCategoriesRef.current = next;
  };

  // Direct user request — subcategories are now grouped visually under
  // their own main category heading, so drag-reorder is scoped to one
  // category's own group at a time (dragging "Bar & Café" only ever
  // reorders it among the other Food & Drink subcategories) rather than
  // one flat cross-category list — which category a label reorders past
  // was never really meaningful, since which category it belongs to is
  // set via the Edit dialog, not by drop position. `next` is just that
  // one group's own new order; the rest of orderedLabels (every other
  // category's group) is left untouched, and everything is reassembled
  // in `orderedCategories`' own order so the persisted global sort_order
  // stays grouped by category too.
  const handleLabelGroupReorder = (categoryId, next) => {
    setOrderedLabels((prev) => {
      const rest = prev.filter((l) => l.main_category_id !== categoryId);
      const merged = orderedCategoriesRef.current.flatMap((cat) =>
        cat.id === categoryId ? next : rest.filter((l) => l.main_category_id === cat.id)
      );
      orderedLabelsRef.current = merged;
      return merged;
    });
  };

  const handleCategoryDragEnd = () => {
    const ids = orderedCategoriesRef.current.map((c) => c.id);
    if (ids.join(",") === mainCategories.map((c) => c.id).join(",")) return;
    reorderCategories.mutate(ids);
  };

  const handleLabelDragEnd = () => {
    const ids = orderedLabelsRef.current.map((l) => l.id);
    if (ids.join(",") === labels.map((l) => l.id).join(",")) return;
    reorderLabels.mutate(ids);
  };

  // Labels not yet assigned to any main category (shouldn't normally
  // happen — main_category_id is required on create/update — but a
  // group-by-category view needs somewhere to put one if it ever does,
  // rather than silently dropping it from the list).
  const unassignedLabels = orderedLabels.filter(
    (l) => !orderedCategories.some((c) => c.id === l.main_category_id)
  );

  const handleCreateCategory = async (values) => {
    setCategoryFormError("");
    try {
      await createCategory.mutateAsync(values);
      setCreateCategoryOpen(false);
    } catch (err) {
      setCategoryFormError(err.data?.error ?? err.message ?? "Failed to create main category.");
    }
  };

  const handleUpdateCategory = async (values) => {
    setCategoryFormError("");
    try {
      await updateCategory.mutateAsync({ id: editCategoryTarget.id, data: values });
      setEditCategoryTarget(null);
    } catch (err) {
      setCategoryFormError(err.data?.error ?? err.message ?? "Failed to update main category.");
    }
  };

  const handleDeleteCategory = async () => {
    setCategoryDeleteError("");
    try {
      await deleteCategory.mutateAsync(deleteCategoryTarget.id);
      setDeleteCategoryTarget(null);
    } catch (err) {
      setCategoryDeleteError(err.data?.error ?? err.message ?? "Failed to delete main category.");
    }
  };

  const handleCreateLabel = async (values) => {
    setLabelFormError("");
    try {
      await createLabel.mutateAsync(values);
      setCreateLabelOpen(false);
    } catch (err) {
      setLabelFormError(err.data?.error ?? err.message ?? "Failed to create subcategory.");
    }
  };

  const handleUpdateLabel = async (values) => {
    setLabelFormError("");
    try {
      await updateLabel.mutateAsync({ id: editLabelTarget.id, data: values });
      setEditLabelTarget(null);
    } catch (err) {
      setLabelFormError(err.data?.error ?? err.message ?? "Failed to update subcategory.");
    }
  };

  const handleDeleteLabel = async () => {
    try {
      await deleteLabel.mutateAsync(deleteLabelTarget.id);
      setDeleteLabelTarget(null);
    } catch {
      // ignore — label may be in use; could show toast
    }
  };

  // Patches the local drag-order copy directly on success, on top of the
  // query-cache write in useToggleMainCategory/useToggleCategoryLabel —
  // orderedCategories/orderedLabels only re-sync from the query result via
  // the effects above, so this guarantees the switch reflects the server's
  // confirmed value the moment the request resolves, with no dependency on
  // that effect's timing (direct user bug report: without this, the
  // toggle only visibly updated after a manual page refresh).
  const handleToggleCategory = (id) => {
    toggleCategory.mutate(id, {
      onSuccess: (updated) => {
        setOrderedCategories((prev) => prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
      },
    });
  };

  const handleToggleLabel = (id) => {
    toggleLabel.mutate(id, {
      onSuccess: (updated) => {
        setOrderedLabels((prev) => prev.map((l) => (l.id === updated.id ? { ...l, ...updated } : l)));
      },
    });
  };

  return (
    <>
      <PageHeader
        title="Categories"
        description="Manage main categories and the subcategories linked to them."
      />

      <div className="p-6 space-y-8">
        {/* Main categories */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Main categories</h2>
            <Button
              size="sm"
              className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
              onClick={() => { setCategoryFormError(""); setCreateCategoryOpen(true); }}
            >
              <Plus size={15} />
              Add main category
            </Button>
          </div>

          <div className="rounded-lg border border-border bg-surface overflow-hidden">
            {categoriesLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 size={20} className="animate-spin text-muted-fg" />
              </div>
            ) : mainCategories.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-fg">No main categories yet.</p>
            ) : (
              <Reorder.Group
                as="ul"
                axis="y"
                values={orderedCategories}
                onReorder={handleCategoriesReorder}
                className="divide-y divide-border"
              >
                {orderedCategories.map((category) => (
                  <SortableRow key={category.id} item={category} onDragEnd={handleCategoryDragEnd}>
                    <div className="flex min-w-0 items-center gap-3">
                      {category.image_url ? (
                        <img
                          src={category.image_url}
                          alt=""
                          className="size-8 rounded-md object-cover border border-border shrink-0 bg-surface-muted"
                        />
                      ) : (
                        <div className="size-8 rounded-md border border-dashed border-border flex items-center justify-center shrink-0 bg-surface-muted text-muted-fg">
                          <ImageIcon size={14} />
                        </div>
                      )}
                      <span className="text-sm font-medium text-charcoal">{category.name}</span>
                      {!category.is_active && (
                        <span className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[11px] text-muted-fg">
                          Inactive
                        </span>
                      )}
                    </div>
                    <div className="ml-auto flex items-center gap-1 shrink-0">
                      {toggleCategory.isPending && toggleCategory.variables === category.id && (
                        <Loader2 size={13} className="animate-spin text-muted-fg" />
                      )}
                      <Switch
                        checked={category.is_active}
                        onCheckedChange={() => handleToggleCategory(category.id)}
                        disabled={toggleCategory.isPending && toggleCategory.variables === category.id}
                        className="cursor-pointer"
                      />
                      <button
                        onClick={() => { setCategoryFormError(""); setEditCategoryTarget(category); }}
                        className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors"
                        title="Edit"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        onClick={() => { setCategoryDeleteError(""); setDeleteCategoryTarget(category); }}
                        className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-destructive/10 hover:text-destructive transition-colors"
                        title="Delete"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </SortableRow>
                ))}
              </Reorder.Group>
            )}
          </div>
        </div>

        {/* Subcategories */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Subcategories</h2>
            <Button
              size="sm"
              className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
              onClick={() => { setLabelFormError(""); setCreateLabelOpen(true); }}
              disabled={mainCategories.length === 0}
            >
              <Plus size={15} />
              Add subcategory
            </Button>
          </div>

          <div className="rounded-lg border border-border bg-surface overflow-hidden">
            {labelsLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 size={20} className="animate-spin text-muted-fg" />
              </div>
            ) : labels.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-fg">No subcategories yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {/* Direct user request — grouped under each main category's
                    own name (instead of a small repeated "belongs to X"
                    pill on every row) so it's immediately clear what
                    belongs to what. Same main-category order as the list
                    above; a category with zero subcategories is skipped
                    rather than shown as an empty group. */}
                {orderedCategories.map((category) => {
                  const groupLabels = orderedLabels.filter((l) => l.main_category_id === category.id);
                  if (groupLabels.length === 0) return null;
                  return (
                    <div key={category.id}>
                      <div className="bg-surface-muted/60 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-fg">
                        {category.name}
                      </div>
                      <Reorder.Group
                        as="ul"
                        axis="y"
                        values={groupLabels}
                        onReorder={(next) => handleLabelGroupReorder(category.id, next)}
                        className="divide-y divide-border"
                      >
                        {groupLabels.map((label) => (
                          <SubcategoryRow
                            key={label.id}
                            label={label}
                            toggleLabel={toggleLabel}
                            onToggle={handleToggleLabel}
                            onDragEnd={handleLabelDragEnd}
                            onEdit={() => { setLabelFormError(""); setEditLabelTarget(label); }}
                            onDelete={() => setDeleteLabelTarget(label)}
                          />
                        ))}
                      </Reorder.Group>
                    </div>
                  );
                })}

                {unassignedLabels.length > 0 && (
                  <div>
                    <div className="bg-surface-muted/60 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-fg">
                      Unassigned
                    </div>
                    <ul className="divide-y divide-border">
                      {unassignedLabels.map((label) => (
                        <SubcategoryRow
                          key={label.id}
                          label={label}
                          toggleLabel={toggleLabel}
                          onToggle={handleToggleLabel}
                          onEdit={() => { setLabelFormError(""); setEditLabelTarget(label); }}
                          onDelete={() => setDeleteLabelTarget(label)}
                        />
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main category dialogs */}
      <Dialog open={createCategoryOpen} onOpenChange={setCreateCategoryOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add main category</DialogTitle></DialogHeader>
          <MainCategoryForm
            onSave={handleCreateCategory}
            onCancel={() => setCreateCategoryOpen(false)}
            saving={createCategory.isPending}
            error={categoryFormError}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={!!editCategoryTarget} onOpenChange={(open) => { if (!open) setEditCategoryTarget(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit main category</DialogTitle></DialogHeader>
          {editCategoryTarget && (
            <MainCategoryForm
              initial={editCategoryTarget}
              onSave={handleUpdateCategory}
              onCancel={() => setEditCategoryTarget(null)}
              saving={updateCategory.isPending}
              error={categoryFormError}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteCategoryTarget} onOpenChange={(open) => { if (!open) setDeleteCategoryTarget(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete main category</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">
            Delete <span className="font-medium text-charcoal">"{deleteCategoryTarget?.name}"</span>?
            This fails if any subcategories are still linked to it.
          </p>
          {categoryDeleteError && <p className="text-sm text-destructive">{categoryDeleteError}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteCategoryTarget(null)} className="cursor-pointer">
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={handleDeleteCategory}
              disabled={deleteCategory.isPending}
              className="cursor-pointer"
            >
              {deleteCategory.isPending && <Loader2 size={13} className="animate-spin" />}
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Subcategory dialogs */}
      <Dialog open={createLabelOpen} onOpenChange={setCreateLabelOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add subcategory</DialogTitle></DialogHeader>
          <LabelForm
            mainCategories={mainCategories}
            onSave={handleCreateLabel}
            onCancel={() => setCreateLabelOpen(false)}
            saving={createLabel.isPending}
            error={labelFormError}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={!!editLabelTarget} onOpenChange={(open) => { if (!open) setEditLabelTarget(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit subcategory</DialogTitle></DialogHeader>
          {editLabelTarget && (
            <LabelForm
              initial={editLabelTarget}
              mainCategories={mainCategories}
              onSave={handleUpdateLabel}
              onCancel={() => setEditLabelTarget(null)}
              saving={updateLabel.isPending}
              error={labelFormError}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteLabelTarget} onOpenChange={(open) => { if (!open) setDeleteLabelTarget(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete subcategory</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">
            Delete <span className="font-medium text-charcoal">"{deleteLabelTarget?.name}"</span>? Locations using this as their primary subcategory will lose it.
          </p>
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteLabelTarget(null)} className="cursor-pointer">
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={handleDeleteLabel}
              disabled={deleteLabel.isPending}
              className="cursor-pointer"
            >
              {deleteLabel.isPending && <Loader2 size={13} className="animate-spin" />}
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
