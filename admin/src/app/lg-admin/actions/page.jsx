"use client";

/**
 * Action Center (client review 2023-10-26, Admin 1.0 section 3): ONE work queue of everything an admin can
 * act on right now, across modules - business applications, Go Live confirmations, Gift reviews, change
 * requests, payouts and delivery problems. One task per source record, urgent first, then the longest
 * waiting. "Handle" opens the record where the decision is made; once it is handled the task is gone.
 */
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronRight, Loader2, RefreshCw } from "lucide-react";
import { useActionQueue } from "@/hooks/useActions";
import { useUrlParam } from "@/hooks/useUrlParam";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "urgent", label: "Urgent" },
  { value: "reviews", label: "Reviews" },
  { value: "activations", label: "Activations" },
  { value: "payouts", label: "Payouts" },
  { value: "issues", label: "Issues" },
];

const CATEGORY_LABEL = { reviews: "Review", activations: "Activation", payouts: "Payout", issues: "Issue" };

function ageLabel(days) {
  if (days == null) return "";
  if (days === 0) return "Waiting since today";
  return `Waiting ${days} day${days === 1 ? "" : "s"}`;
}

export default function ActionCenterPage() {
  const { data, isLoading, isError, refetch, isFetching } = useActionQueue();
  const [filter, setFilter] = useUrlParam("filter", "all");

  const tasks = data?.tasks ?? [];
  const counts = data?.counts;
  const visible = tasks.filter((t) => (filter === "all" ? true : filter === "urgent" ? t.priority === "urgent" : t.category === filter));
  const countFor = (value) => (value === "all" ? counts?.total : counts?.[value]);

  return (
    <>
      <PageHeader
        title="Action Center"
        description="Everything that is waiting for you, most urgent first."
        actions={
          <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw size={13} className={isFetching ? "animate-spin" : ""} /> Refresh
          </Button>
        }
      />

      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter actions">
          {FILTERS.map((f) => {
            const active = filter === f.value;
            const n = countFor(f.value);
            return (
              <button
                key={f.value}
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.value)}
                data-testid={`action-filter-${f.value}`}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  active ? "border-gold bg-gold/15 text-charcoal" : "border-border text-muted-fg hover:text-charcoal"
                )}
              >
                {f.label}{n != null ? ` · ${n}` : ""}
              </button>
            );
          })}
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center p-16"><Loader2 className="animate-spin text-muted-fg" size={24} /></div>
        ) : isError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center text-sm text-destructive">
            <p>The action list could not be loaded.</p>
            <Button variant="outline" size="sm" className="mt-3 cursor-pointer" onClick={() => refetch()}>Try again</Button>
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface p-12 text-center text-sm text-muted-fg" data-testid="action-empty">
            <CheckCircle2 className="mx-auto mb-2 text-success" size={22} />
            {tasks.length === 0
              ? "There are no actions requiring immediate attention."
              : "Nothing in this filter. You're up to date here."}
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface" data-testid="action-list">
            {visible.map((t) => (
              <li key={t.id} data-testid="action-row">
                <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {t.priority === "urgent" ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-destructive/25 bg-destructive/5 px-2 py-0.5 text-[11px] font-medium text-destructive">
                          <AlertTriangle size={11} aria-hidden="true" /> Urgent
                        </span>
                      ) : (
                        <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-fg">Normal</span>
                      )}
                      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-fg">{CATEGORY_LABEL[t.category]}</span>
                      <span className="text-[11px] text-muted-fg">{ageLabel(t.age_days)}</span>
                    </div>
                    <p className="text-sm font-medium text-charcoal">{t.title}</p>
                    <p className="truncate text-xs text-charcoal">{t.subtitle}</p>
                    <p className="line-clamp-2 text-xs text-muted-fg">{t.reason}</p>
                  </div>
                  <Button asChild size="sm" className="cursor-pointer self-start bg-gold text-black hover:bg-gold-hover sm:self-center">
                    <Link href={`/lg-admin${t.href}`} data-testid="action-handle">
                      Handle <ChevronRight size={14} aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
