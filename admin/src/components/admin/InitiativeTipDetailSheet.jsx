"use client";

import { useState } from "react";
import { X, Trash2, ExternalLink } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useUpdateInitiativeTipStatus, useDeleteInitiativeTip } from "@/hooks/useInitiativeTips";
import { formatDate } from "@/utils";

const STATUS_OPTIONS = ["new", "reviewed", "maybe", "selected", "rejected"];

const STATUS_STYLE = {
  new:      "bg-blue-50   text-blue-700   border-blue-200",
  reviewed: "bg-muted     text-muted-fg   border-border",
  maybe:    "bg-yellow-50 text-yellow-700 border-yellow-200",
  selected: "bg-green-50  text-green-700  border-green-200",
  rejected: "bg-red-50    text-red-600    border-red-200",
};

function Row({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="shrink-0 text-xs text-muted-fg">{label}</span>
      <span className="text-xs text-right font-medium text-charcoal wrap-break-word">{value ?? "—"}</span>
    </div>
  );
}

function resolveLink(value) {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("@")) return `https://instagram.com/${trimmed.slice(1)}`;
  return `https://${trimmed}`;
}

export default function InitiativeTipDetailSheet({ tip, open, onOpenChange }) {
  const isDesktop = useMediaQuery("(min-width: 640px)");
  const updateStatus = useUpdateInitiativeTipStatus();
  const deleteTip = useDeleteInitiativeTip();

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const handleStatusChange = (status) => {
    if (!tip) return;
    updateStatus.mutate({ id: tip.id, status });
  };

  const handleDelete = async () => {
    if (!tip) return;
    await deleteTip.mutateAsync(tip.id);
    setDeleteConfirmOpen(false);
    onOpenChange(false);
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side={isDesktop ? "right" : "bottom"}
          className={isDesktop
            ? "w-full sm:max-w-md flex flex-col overflow-hidden px-0 pt-0"
            : "flex flex-col overflow-hidden px-0 pt-0 max-h-[85dvh] rounded-t-xl"}
          showCloseButton={false}
        >
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-popover px-6 py-4">
            <SheetTitle>Initiative Tip</SheetTitle>
            <button
              onClick={() => onOpenChange(false)}
              className="rounded-md p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 pb-8">
            {tip ? (
              <div className="mt-4 space-y-6">
                <span className={`inline-flex w-fit items-center rounded-full border px-2.5 py-1 text-xs font-medium capitalize ${STATUS_STYLE[tip.status] ?? "bg-muted text-muted-fg border-border"}`}>
                  {tip.status}
                </span>

                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Initiative</p>
                  <Row label="Name"      value={tip.initiative_name} />
                  <Row label="City/Area" value={tip.city_area} />
                  <Row label="Type"      value={tip.initiative_type} />
                  <Row
                    label="Website/Instagram"
                    value={tip.website_or_instagram ? (
                      <a
                        href={resolveLink(tip.website_or_instagram)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-charcoal hover:text-primary underline-offset-2 hover:underline"
                      >
                        {tip.website_or_instagram}
                        <ExternalLink size={11} />
                      </a>
                    ) : null}
                  />
                  <Row label="Submitted" value={formatDate(tip.created_at)} />
                </div>

                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Tipper</p>
                  <Row label="Name"  value={tip.tipper_name} />
                  <Row label="Email" value={tip.tipper_email} />
                </div>

                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Why it deserves attention</p>
                  <p className="rounded-lg border border-border bg-surface-muted p-4 text-sm text-charcoal leading-relaxed whitespace-pre-wrap">
                    {tip.reason}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <Select value={tip.status} onValueChange={handleStatusChange}>
                    <SelectTrigger className="flex-1 cursor-pointer">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_OPTIONS.map((s) => (
                        <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    variant="outline"
                    size="icon"
                    className="cursor-pointer text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setDeleteConfirmOpen(true)}
                    title="Delete tip"
                  >
                    <Trash2 size={15} />
                  </Button>
                </div>
              </div>
            ) : (
              <p className="mt-6 text-sm text-muted-fg">No tip selected.</p>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={deleteConfirmOpen} onOpenChange={(v) => { if (!deleteTip.isPending) setDeleteConfirmOpen(v); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete initiative tip?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-fg">
            Delete the tip for <span className="font-medium text-charcoal">{tip?.initiative_name}</span>? This cannot be undone.
          </p>
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteConfirmOpen(false)} disabled={deleteTip.isPending} className="cursor-pointer">
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={handleDelete}
              disabled={deleteTip.isPending}
              className="cursor-pointer"
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
