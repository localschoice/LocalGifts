"use client";

import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

const WIDTH_CLASSES = {
  md: "sm:max-w-2xl",
  lg: "sm:max-w-4xl",
};

export default function FormDialog({
  open,
  onOpenChange,
  title,
  formId,
  isSubmitting,
  submitLabel = "Save",
  size = "md",
  children,
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className={`flex flex-col gap-0 p-0 ${WIDTH_CLASSES[size] ?? WIDTH_CLASSES.md} max-h-[90dvh] overflow-hidden`}
      >
        {/* Sticky header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 shrink-0">
          <DialogTitle>{title}</DialogTitle>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {children}
        </div>

        {/* Sticky footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-4 shrink-0">
          <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => onOpenChange(false)} type="button">
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={isSubmitting}
            className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
            size="sm"
          >
            {isSubmitting
              ? <><Loader2 size={13} className="animate-spin" /> Saving…</>
              : submitLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
