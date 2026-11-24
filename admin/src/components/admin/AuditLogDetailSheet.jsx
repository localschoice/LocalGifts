"use client";

/**
 * One audit record in full (LocalGifts 1.0 LG Admin "Audit logs"): who did what to which thing, when, why, and the before / after values.
 * Same Sheet pattern as GiveAuditDetailSheet. System keys and ids stay verbatim in monospace: this is the debug / compliance context.
 */
import { X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { formatDate } from "@/utils";

export default function AuditLogDetailSheet({ event, onOpenChange }) {
  const isDesktop = useMediaQuery("(min-width: 640px)");
  return (
    <Sheet open={!!event} onOpenChange={onOpenChange}>
      <SheetContent
        side={isDesktop ? "right" : "bottom"}
        className={isDesktop ? "w-full sm:max-w-md flex flex-col overflow-hidden px-0 pt-0" : "flex flex-col overflow-hidden px-0 pt-0 max-h-[85dvh] rounded-t-xl"}
        showCloseButton={false}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-popover px-6 py-4">
          <SheetTitle>Audit record</SheetTitle>
          <button onClick={() => onOpenChange(false)} aria-label="Close" className="rounded-md p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors cursor-pointer">
            <X size={16} />
          </button>
        </div>
        {event && (
          <div className="flex-1 overflow-y-auto p-6 space-y-4 text-sm" data-testid="audit-detail">
            <div className="grid grid-cols-[100px_1fr] gap-y-2">
              <span className="text-xs font-medium text-muted-fg">Action</span>
              <span className="font-mono text-xs" data-testid="audit-detail-action">{event.action}</span>

              <span className="text-xs font-medium text-muted-fg">Business</span>
              <span>{event.partner_name ?? <span className="text-muted-fg">Platform-wide</span>}</span>

              <span className="text-xs font-medium text-muted-fg">Target</span>
              <span><span className="font-mono text-[11px]">{event.entity_type}</span> <span className="block break-all font-mono text-[10px] text-muted-fg">{event.entity_id}</span></span>

              <span className="text-xs font-medium text-muted-fg">Actor</span>
              <span>{event.actor_label ?? <span className="font-mono text-xs">{event.actor_id ?? "unknown"}</span>}<span className="ml-1 font-mono text-[10px] text-muted-fg">({event.actor_type})</span></span>

              <span className="text-xs font-medium text-muted-fg">Timestamp</span>
              <span>{formatDate(event.created_at)}</span>

              <span className="text-xs font-medium text-muted-fg">Source table</span>
              <span className="font-mono text-xs">{event.source === "platform" ? "give_admin_audit_events" : "audit_events"}</span>

              {event.reason && (
                <>
                  <span className="text-xs font-medium text-muted-fg">Reason</span>
                  <span>{event.reason}</span>
                </>
              )}
            </div>
            <div className="border-t border-border pt-4">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-fg">Previous / new value</p>
              <pre className="overflow-x-auto rounded-lg bg-surface-muted p-3 font-mono text-[11px] leading-relaxed text-charcoal">
                {JSON.stringify(event.metadata ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
