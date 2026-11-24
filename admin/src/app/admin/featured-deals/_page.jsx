"use client";

import { useState } from "react";
import { Plus, Pencil, Trash2, Loader2, GripVertical } from "lucide-react";
import {
  useFeaturedDeals,
  useCreateFeaturedDeal,
  useUpdateFeaturedDeal,
  useToggleFeaturedDeal,
  useDeleteFeaturedDeal,
} from "@/hooks/useFeaturedDeals";
import PageHeader from "@/components/admin/PageHeader";
import FormDialog from "@/components/ui/form-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const EMPTY_FORM = { ribbon: "", big: "", sub: "", cond: "", sort_order: 0, active: true };

function DealForm({ id, values, onChange }) {
  return (
    <form
      id={id}
      className="space-y-4"
      onSubmit={(e) => e.preventDefault()}
    >
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="ribbon">Ribbon label</Label>
          <Input
            id="ribbon"
            placeholder="e.g. Exclusive"
            value={values.ribbon}
            onChange={(e) => onChange("ribbon", e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="big">Big value</Label>
          <Input
            id="big"
            placeholder="e.g. 40%, €20, 2×1"
            value={values.big}
            onChange={(e) => onChange("big", e.target.value)}
            required
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="sub">Subtitle</Label>
        <Input
          id="sub"
          placeholder="e.g. Off on your bill"
          value={values.sub}
          onChange={(e) => onChange("sub", e.target.value)}
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="cond">Condition / description</Label>
        <Input
          id="cond"
          placeholder="e.g. Spend €25 or more · Valid today"
          value={values.cond}
          onChange={(e) => onChange("cond", e.target.value)}
          required
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="sort_order">Sort order</Label>
          <Input
            id="sort_order"
            type="number"
            min={0}
            value={values.sort_order}
            onChange={(e) => onChange("sort_order", Number(e.target.value))}
          />
        </div>
        <div className="flex items-end gap-3 pb-0.5">
          <Switch
            id="active"
            checked={values.active}
            onCheckedChange={(v) => onChange("active", v)}
          />
          <Label htmlFor="active" className="cursor-pointer">Active</Label>
        </div>
      </div>
    </form>
  );
}

function DealCard({ deal, onEdit, onDelete, isDeleting }) {
  const toggle = useToggleFeaturedDeal();

  return (
    <div className="flex items-start gap-4 rounded-lg border border-border bg-surface p-4">
      <GripVertical size={16} className="mt-0.5 shrink-0 text-muted-fg" />

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="inline-block rounded-full bg-gold/15 px-2 py-0.5 text-[11px] font-semibold text-gold">
            {deal.ribbon}
          </span>
          {!deal.active && (
            <span className="inline-block rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-fg">
              Inactive
            </span>
          )}
        </div>
        <p className="text-xl font-bold text-charcoal leading-none mb-0.5">{deal.big}</p>
        <p className="text-sm font-medium text-charcoal">{deal.sub}</p>
        <p className="text-xs text-muted-fg mt-0.5">{deal.cond}</p>
        <p className="text-[10px] text-muted-fg mt-1">Order: {deal.sort_order}</p>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Switch
          checked={deal.active}
          onCheckedChange={() => toggle.mutate(deal.id)}
          disabled={toggle.isPending}
        />
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 cursor-pointer text-muted-fg hover:text-charcoal"
          onClick={() => onEdit(deal)}
        >
          <Pencil size={13} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 cursor-pointer text-muted-fg hover:text-destructive hover:bg-destructive/10"
          onClick={() => onDelete(deal.id)}
          disabled={isDeleting}
        >
          {isDeleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
        </Button>
      </div>
    </div>
  );
}

export default function FeaturedDealsPage() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deletingId, setDeletingId] = useState(null);

  const { data: deals = [], isLoading } = useFeaturedDeals();
  const create = useCreateFeaturedDeal();
  const update = useUpdateFeaturedDeal();
  const remove = useDeleteFeaturedDeal();

  const isSubmitting = create.isPending || update.isPending;

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (deal) => {
    setEditing(deal);
    setForm({
      ribbon:     deal.ribbon,
      big:        deal.big,
      sub:        deal.sub,
      cond:       deal.cond,
      sort_order: deal.sort_order,
      active:     deal.active,
    });
    setDialogOpen(true);
  };

  const handleField = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.ribbon.trim() || !form.big.trim() || !form.sub.trim() || !form.cond.trim()) return;

    if (editing) {
      await update.mutateAsync({ id: editing.id, data: form });
    } else {
      await create.mutateAsync(form);
    }
    setDialogOpen(false);
  };

  const handleDelete = async (id) => {
    setDeletingId(id);
    try {
      await remove.mutateAsync(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Featured Deals"
        description="Manage the exclusive deal cards shown on the public Locations page."
      />

      <div className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-fg">
            {isLoading ? "Loading…" : `${deals.length} deal${deals.length !== 1 ? "s" : ""}`}
          </span>
          <Button
            size="sm"
            className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
            onClick={openCreate}
          >
            <Plus size={14} />
            Add deal
          </Button>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-lg bg-surface border border-border" />
            ))}
          </div>
        ) : deals.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-surface px-6 py-12 text-center text-sm text-muted-fg">
            No featured deals yet. Click "Add deal" to create the first one.
          </div>
        ) : (
          <div className="space-y-3">
            {deals.map((deal) => (
              <DealCard
                key={deal.id}
                deal={deal}
                onEdit={openEdit}
                onDelete={handleDelete}
                isDeleting={deletingId === deal.id}
              />
            ))}
          </div>
        )}
      </div>

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? "Edit featured deal" : "Add featured deal"}
        formId="featured-deal-form"
        isSubmitting={isSubmitting}
        submitLabel={editing ? "Save changes" : "Create deal"}
      >
        <form id="featured-deal-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="fd-ribbon">Ribbon label</Label>
              <Input
                id="fd-ribbon"
                placeholder="e.g. Exclusive"
                value={form.ribbon}
                onChange={(e) => handleField("ribbon", e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fd-big">Big value</Label>
              <Input
                id="fd-big"
                placeholder="e.g. 40%, €20, 2×1"
                value={form.big}
                onChange={(e) => handleField("big", e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fd-sub">Subtitle</Label>
            <Input
              id="fd-sub"
              placeholder="e.g. Off on your bill"
              value={form.sub}
              onChange={(e) => handleField("sub", e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fd-cond">Condition / description</Label>
            <Input
              id="fd-cond"
              placeholder="e.g. Spend €25 or more · Valid today"
              value={form.cond}
              onChange={(e) => handleField("cond", e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="fd-sort">Sort order</Label>
              <Input
                id="fd-sort"
                type="number"
                min={0}
                value={form.sort_order}
                onChange={(e) => handleField("sort_order", Number(e.target.value))}
              />
            </div>
            <div className="flex items-end gap-3 pb-0.5">
              <Switch
                id="fd-active"
                checked={form.active}
                onCheckedChange={(v) => handleField("active", v)}
              />
              <Label htmlFor="fd-active" className="cursor-pointer">Active</Label>
            </div>
          </div>
        </form>
      </FormDialog>
    </>
  );
}
