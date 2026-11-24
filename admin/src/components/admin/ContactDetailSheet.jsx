"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useMarkContactRead } from "@/hooks/useContact";
import { formatDate } from "@/utils";

function Row({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <span className="shrink-0 text-xs text-muted-fg">{label}</span>
      <span className="text-xs text-right font-medium text-charcoal break-words">{value ?? "—"}</span>
    </div>
  );
}

export default function ContactDetailSheet({ message, open, onOpenChange }) {
  const isDesktop = useMediaQuery("(min-width: 640px)");
  const markRead = useMarkContactRead();

  useEffect(() => {
    if (open && message && !message.read) {
      markRead.mutate(message.id);
    }
  }, [open, message?.id, message?.read]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isDesktop ? "right" : "bottom"}
        className={isDesktop
          ? "w-full sm:max-w-md flex flex-col overflow-hidden px-0 pt-0"
          : "flex flex-col overflow-hidden px-0 pt-0 max-h-[85dvh] rounded-t-xl"}
        showCloseButton={false}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-popover px-6 py-4">
          <SheetTitle>Contact message</SheetTitle>
          <button
            onClick={() => onOpenChange(false)}
            className="rounded-md p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 pb-8">
          {message ? (
            <div className="mt-4 space-y-6">
              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Sender</p>
                <Row label="Name"      value={message.name} />
                <Row label="Email"     value={message.email} />
                {message.phone && <Row label="Phone" value={message.phone} />}
                <Row label="Submitted" value={formatDate(message.created_at)} />
              </div>

              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-fg">Message</p>
                <p className="rounded-lg border border-border bg-surface-muted p-4 text-sm text-charcoal leading-relaxed whitespace-pre-wrap">
                  {message.message}
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-6 text-sm text-muted-fg">No message selected.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
