"use client";

/**
 * Give Admin (track 02) — TASK 6: audit trail, from "logged" to "visible".
 * Spec §9 requires each audit record to expose "actor, action, target,
 * previous value, new value, timestamp and optional reason/correlation
 * ID." TASK 1-5 all correctly WRITE that (real before/after metadata, real
 * actor_id) to `audit_events`/`give_admin_audit_events` — TASK 4's
 * Overview only ever showed the SUMMARY line (label + action + timestamp),
 * the full detail was never actually visible anywhere. This is that.
 *
 * Reuses the SAME `Sheet` pattern `LgInstanceDetailSheet.jsx` already
 * established elsewhere in this admin app — no new detail-view pattern,
 * no new endpoint (the overview response already carries the full
 * `metadata`/`reason`/`actor_email` inline as of this task, see
 * `adminGive.overview.service.js`'s own comment).
 *
 * System keys / reason codes / raw ids inside `metadata` are shown
 * verbatim in monospace — spec §10: "Keep system keys and reason codes
 * untranslated in developer/debug contexts" — never prettified into
 * human copy here, this IS the debug context.
 */
import { X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { formatDate } from "@/utils";

export default function GiveAuditDetailSheet({ event, onOpenChange }) {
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
          <button onClick={() => onOpenChange(false)} className="rounded-md p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors cursor-pointer">
            <X size={16} />
          </button>
        </div>

        {event && (
          <div className="flex-1 overflow-y-auto p-6 space-y-4 text-sm">
            <div className="grid grid-cols-[100px_1fr] gap-y-2">
              <span className="text-xs font-medium text-muted-fg">Action</span>
              <span className="font-mono text-xs">{event.action}</span>

              <span className="text-xs font-medium text-muted-fg">Target</span>
              <span>
                {event.entity_label ?? <span className="font-mono text-xs">{event.entity_id}</span>}
                {event.entity_label_nl && event.entity_label_nl !== event.entity_label && <span className="block text-xs text-muted-fg">NL: {event.entity_label_nl}</span>}
                {" "}<span className="font-mono text-[10px] text-muted-fg">({event.entity_type})</span>
              </span>

              <span className="text-xs font-medium text-muted-fg">Actor</span>
              <span>{event.actor_email ?? <span className="font-mono text-xs">{event.actor_id ?? "system"}</span>}</span>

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
