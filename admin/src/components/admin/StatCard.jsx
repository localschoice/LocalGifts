import Link from "next/link";
import { cn } from "@/lib/utils";

export default function StatCard({ label, value, icon: Icon, sub, loading, accent, href }) {
  const Wrapper = href ? Link : "div";
  return (
    <Wrapper href={href} className={cn(
      "rounded-lg border border-border bg-surface p-5",
      href && "cursor-pointer transition-colors hover:border-gold/40 hover:bg-surface-muted"
    )}>
      <div className="flex items-start justify-between">
        <p className="text-sm text-muted-fg">{label}</p>
        {Icon && (
          <span className={cn(
            "flex h-8 w-8 items-center justify-center rounded-md",
            accent === "green" ? "bg-success/10" : "bg-gold/10"
          )}>
            <Icon size={16} className={cn(accent === "green" ? "text-success" : "text-gold")} />
          </span>
        )}
      </div>
      {loading ? (
        <div className="mt-3 h-7 w-24 animate-pulse rounded bg-surface-muted" />
      ) : (
        <p className="mt-2 text-2xl font-semibold text-charcoal">{value ?? "—"}</p>
      )}
      {loading ? (
        sub !== undefined && <div className="mt-1.5 h-3.5 w-16 animate-pulse rounded bg-surface-muted" />
      ) : (
        sub != null && <p className="mt-1 text-xs text-muted-fg">{sub}</p>
      )}
    </Wrapper>
  );
}
