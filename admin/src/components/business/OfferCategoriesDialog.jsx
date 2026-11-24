"use client";

import { useState } from "react";
import { Plus, Trash2, Loader2 } from "lucide-react";
import {
  useOfferCategories,
  useCreateOfferCategory,
  useUpdateOfferCategory,
  useDeleteOfferCategory,
} from "@/hooks/useBusiness";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export default function OfferCategoriesDialog({ open, onOpenChange, locationId }) {
  const { data: categories = [], isLoading } = useOfferCategories(locationId);
  const createCategory = useCreateOfferCategory();
  const updateCategory = useUpdateOfferCategory();
  const deleteCategory = useDeleteOfferCategory();

  const [nameEn, setNameEn] = useState("");
  const [nameNl, setNameNl] = useState("");
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editValues, setEditValues] = useState({ name_en: "", name_nl: "" });
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const handleAdd = async () => {
    setError("");
    if (!nameEn.trim() || !nameNl.trim()) {
      setError("Both English and Dutch names are required.");
      return;
    }
    try {
      await createCategory.mutateAsync({ locationId, data: { name_en: nameEn.trim(), name_nl: nameNl.trim() } });
      setNameEn("");
      setNameNl("");
    } catch (err) {
      setError(err.data?.error ?? err.message ?? "Failed to add category.");
    }
  };

  const startEdit = (c) => {
    setEditingId(c.id);
    setEditValues({ name_en: c.name_en, name_nl: c.name_nl });
  };

  const saveEdit = async (id) => {
    await updateCategory.mutateAsync({ locationId, categoryId: id, data: editValues });
    setEditingId(null);
  };

  const handleDelete = async (id) => {
    await deleteCategory.mutateAsync({ locationId, categoryId: id });
    setConfirmDeleteId(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85dvh] flex-col gap-4 sm:max-w-md">
        <DialogTitle>Manage categories</DialogTitle>

        <div className="flex-1 space-y-2 overflow-y-auto">
          {isLoading ? (
            <div className="flex justify-center py-6">
              <Loader2 className="animate-spin text-muted-fg" size={20} />
            </div>
          ) : categories.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-fg">No categories yet.</p>
          ) : (
            categories.map((c) => (
              <div key={c.id} className="flex items-center gap-2 rounded-md border border-border bg-surface p-2">
                {editingId === c.id ? (
                  <>
                    <Input
                      className="flex-1"
                      value={editValues.name_en}
                      onChange={(e) => setEditValues((v) => ({ ...v, name_en: e.target.value }))}
                      placeholder="Name (EN)"
                    />
                    <Input
                      className="flex-1"
                      value={editValues.name_nl}
                      onChange={(e) => setEditValues((v) => ({ ...v, name_nl: e.target.value }))}
                      placeholder="Name (NL)"
                    />
                    <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={() => saveEdit(c.id)}>
                      Save
                    </Button>
                    <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => startEdit(c)}
                      className="flex-1 cursor-pointer text-left text-sm text-charcoal hover:text-gold"
                    >
                      {c.name_en} <span className="text-muted-fg">· {c.name_nl}</span>
                    </button>
                    {confirmDeleteId === c.id ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-xs text-muted-fg">Delete?</span>
                        <Button size="sm" variant="destructive" className="cursor-pointer" onClick={() => handleDelete(c.id)}>
                          Yes
                        </Button>
                        <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => setConfirmDeleteId(null)}>
                          No
                        </Button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(c.id)}
                        className="shrink-0 cursor-pointer rounded p-1.5 text-muted-fg hover:text-destructive"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </>
                )}
              </div>
            ))
          )}
        </div>

        <div className="space-y-2 border-t border-border pt-3">
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input placeholder="Name (EN)" value={nameEn} onChange={(e) => setNameEn(e.target.value)} />
            <Input placeholder="Name (NL)" value={nameNl} onChange={(e) => setNameNl(e.target.value)} />
            <Button
              type="button"
              className="cursor-pointer shrink-0 bg-gold text-black hover:bg-gold-hover"
              disabled={createCategory.isPending}
              onClick={handleAdd}
            >
              {createCategory.isPending ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
              Add
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
