"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useRouter } from "next/navigation";
import { LogOut, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { adminNavGroups } from "./adminNav";
import AdminLanguageToggle from "./AdminLanguageToggle";
import { useActionQueue } from "@/hooks/useActions";

// Review-doc item 4 ("LG-Only Admin") — generalized to accept `groups`/
// `homeHref`/`brand` so the NEW /lg-admin portal reuses this exact same
// sidebar shell (active-state matching, grouped layout, mobile Sheet
// wiring) instead of a second, duplicated implementation. Every prop
// defaults to the original /admin behavior — zero change for existing
// callers that don't pass them.
export default function AdminSidebar({ onNavigate, onClose, groups = adminNavGroups, homeHref = "/admin", brand }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, logout } = useAuth();
  // Only the LocalGifts nav has an item with a live action count (`badge: "actions"`).
  const hasActionBadge = groups.some((g) => g.items.some((i) => i.badge === "actions"));
  const { data: actionQueue } = useActionQueue({ enabled: hasActionBadge });

  // Onboarding Admin (Track 04, TASK 6) — "Gift reviews"'s own href
  // (`/admin/lg?tab=gift-reviews`) is the first nav entry with a query
  // string in it. `pathname` from `usePathname()` never includes one, so
  // the old plain `pathname.startsWith(item.href)` would never match it —
  // confirmed by reading it directly rather than assumed, real fix, not
  // hypothetical. Splits the href's own path from its query (if any) and
  // requires both to match when a query is present.
  const isActive = (item) => {
    const [itemPath, itemQuery] = item.href.split("?");
    if (item.excludePrefix && pathname.startsWith(item.excludePrefix)) return false;
    const pathMatches = item.exact ? pathname === itemPath : pathname.startsWith(itemPath);
    if (!pathMatches) return false;
    const queryMatches = (query) =>
      [...new URLSearchParams(query).entries()].every(([key, value]) => searchParams.get(key) === value);
    if (itemQuery) return queryMatches(itemQuery);
    // A plain entry (e.g. "Gifts & Sales") must not light up while a sibling
    // entry on the same page with a query (e.g. "Gift reviews") is the one
    // actually being viewed.
    const siblingActive = groups.some((g) =>
      g.items.some((other) => {
        const [otherPath, otherQuery] = other.href.split("?");
        return otherQuery && otherPath === itemPath && queryMatches(otherQuery);
      })
    );
    return !siblingActive;
  };

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  return (
    <aside className="flex h-full w-56 flex-col border-r border-border bg-surface">
      {/* Logo */}
      <div className="flex h-14 items-center justify-between border-b border-border px-5">
        <Link href={homeHref} onClick={onNavigate} className="text-base font-semibold tracking-tight">
          {brand ?? (
            <>
              Locals<span className="text-gold" data-no-translate>Choice</span>
              <span className="ml-1.5 text-xs font-normal text-muted-fg">Admin</span>
            </>
          )}
        </Link>
        {onClose && (
          <button
            onClick={onClose}
            className="rounded-md p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors"
            aria-label="Close menu"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Nav — grouped (direct user request: LG entries were mixed in with
          LC ones, no visual separation between the two products this admin
          app manages) */}
      <nav className="flex-1 overflow-y-auto py-3">
        {groups.map((group, groupIndex) => (
          <div key={group.label ?? `group-${groupIndex}`} className={groupIndex > 0 ? "mt-4" : undefined}>
            {group.label && (
              <p className="px-5 pb-1.5 text-[11px] font-semibold tracking-wider text-muted-fg uppercase">
                {group.label}
              </p>
            )}
            <ul className="space-y-0.5 px-2">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      className={cn(
                        "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors",
                        active
                          ? "bg-gold/10 font-medium text-charcoal"
                          : "text-muted-fg hover:bg-surface-muted hover:text-charcoal"
                      )}
                    >
                      <Icon size={16} className={active ? "text-gold" : ""} />
                      {item.label}
                      {item.badge === "actions" && actionQueue?.counts?.total > 0 && (
                        <span data-testid="actions-badge" className="ml-auto rounded-full bg-destructive/10 px-1.5 py-0.5 text-[11px] font-semibold text-destructive">
                          {actionQueue.counts.total}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="border-t border-border px-4 py-3">
        <p className="truncate text-xs text-muted-fg">{user?.email}</p>
        <button
          onClick={handleLogout}
          className="mt-2 flex cursor-pointer items-center gap-1.5 text-xs text-muted-fg hover:text-charcoal transition-colors"
        >
          <LogOut size={13} />
          Sign out
        </button>
        {/* Review #24 - only renders inside the LG portal */}
        <AdminLanguageToggle />
      </div>
    </aside>
  );
}
