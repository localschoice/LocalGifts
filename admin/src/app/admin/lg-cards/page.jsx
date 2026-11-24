"use client";

/**
 * Review-doc item 6 ("LG Card") — admin surface. Direct user decisions:
 * LocalGifts (not a merchant) issues this card, and its sale price is
 * admin-editable per denomination, independent of face value. Mirrors
 * admin/lg/page.jsx's Tabs/filter-row structure.
 */
import { useState } from "react";
import { Search, Loader2, Save } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import LgCardDetailSheet from "@/components/admin/LgCardDetailSheet";
import { useLgCardDenominations, useUpdateLgCardDenomination, useLgCards } from "@/hooks/useLgCard";
import { formatDate } from "@/utils";

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

const STATUS_STYLE = {
  active: "bg-success/10 text-success border-success/20",
  scheduled: "bg-muted text-muted-fg border-border",
  delivered: "bg-success/10 text-success border-success/20",
  delivery_failed: "bg-destructive/10 text-destructive border-destructive/20",
  partially_redeemed: "bg-gold/10 text-gold border-gold/30",
  redeemed: "bg-success/10 text-success border-success/20",
  expired: "bg-muted text-muted-fg border-border",
  refunded: "bg-destructive/10 text-destructive border-destructive/20",
  cancelled: "bg-destructive/10 text-destructive border-destructive/20",
};

export default function LgCardsPage() {
  return (
    <div className="p-6">
      <PageHeader title="LG Card" description="Platform-wide stored-value gift card — pricing and redemption ledger." />
      <Tabs defaultValue="denominations" className="mt-4">
        <TabsList>
          <TabsTrigger value="denominations" className="cursor-pointer">Denominations</TabsTrigger>
          <TabsTrigger value="cards" className="cursor-pointer">Cards</TabsTrigger>
        </TabsList>
        <TabsContent value="denominations" className="mt-4">
          <DenominationsTab />
        </TabsContent>
        <TabsContent value="cards" className="mt-4">
          <CardsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function DenominationsTab() {
  const { data, isLoading } = useLgCardDenominations();
  const update = useUpdateLgCardDenomination();
  const [drafts, setDrafts] = useState({}); // value_cents -> draft price_cents string

  if (isLoading) return <div className="p-6 text-sm text-muted-fg">Loading…</div>;

  const denominations = data?.denominations ?? [];

  function setDraft(valueCents, raw) {
    setDrafts((d) => ({ ...d, [valueCents]: raw }));
  }

  function save(valueCents) {
    const raw = drafts[valueCents];
    if (raw === undefined) return;
    const priceCents = Math.round(parseFloat(raw) * 100);
    if (!Number.isFinite(priceCents) || priceCents <= 0) return;
    update.mutate({ valueCents, patch: { price_cents: priceCents } }, {
      onSuccess: () => setDrafts((d) => { const next = { ...d }; delete next[valueCents]; return next; }),
    });
  }

  function toggleActive(valueCents, active) {
    update.mutate({ valueCents, patch: { active } });
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs text-muted-fg">
          <tr>
            <th className="px-4 py-2.5 font-medium">Face value</th>
            <th className="px-4 py-2.5 font-medium">Sale price</th>
            <th className="px-4 py-2.5 font-medium">Active</th>
            <th className="px-4 py-2.5 font-medium" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {denominations.map((d) => {
            const draft = drafts[d.value_cents];
            const hasDraft = draft !== undefined;
            return (
              <tr key={d.value_cents}>
                <td className="px-4 py-2.5 font-semibold text-charcoal">{euros(d.value_cents)}</td>
                <td className="px-4 py-2.5">
                  <Input
                    type="number"
                    step="0.01"
                    className="h-8 w-28"
                    value={hasDraft ? draft : (d.price_cents / 100).toFixed(2)}
                    onChange={(e) => setDraft(d.value_cents, e.target.value)}
                  />
                </td>
                <td className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleActive(d.value_cents, !d.active)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      d.active ? "border-success/30 bg-success/10 text-success" : "border-border bg-muted text-muted-fg"
                    }`}
                  >
                    {d.active ? "Active" : "Inactive"}
                  </button>
                </td>
                <td className="px-4 py-2.5 text-right">
                  {hasDraft && (
                    <Button size="sm" className="cursor-pointer gap-1" onClick={() => save(d.value_cents)} disabled={update.isPending}>
                      {update.isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CardsTab() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const { data, isLoading, isError, error } = useLgCards({ search: search || undefined, status: status || undefined });

  const cards = data?.cards ?? [];

  return (
    <div>
      <div className="mb-3 flex gap-2">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-fg" />
          <Input className="h-8 pl-8" placeholder="Search by email or code…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={status || "all"} onValueChange={(v) => setStatus(v === "all" ? "" : v)}>
          <SelectTrigger className="h-8 w-40"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="delivered">Delivered</SelectItem>
            <SelectItem value="partially_redeemed">Partially redeemed</SelectItem>
            <SelectItem value="redeemed">Redeemed</SelectItem>
            <SelectItem value="expired">Expired</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="p-6 text-sm text-muted-fg">Loading…</div>
      ) : isError ? (
        // Real, confirmed gap found while fixing the undefined-param bug
        // above: a genuine fetch failure (auth, network, server error) used
        // to render through the SAME "No cards found" branch below, since
        // isError was never checked — indistinguishable from "there really
        // are no cards."
        <div className="p-6 text-sm text-destructive">Could not load cards{error?.message ? `: ${error.message}` : ""}.</div>
      ) : cards.length === 0 ? (
        <div className="p-6 text-sm text-muted-fg">No cards found.</div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-fg">
              <tr>
                <th className="px-4 py-2.5 font-medium">Code</th>
                <th className="px-4 py-2.5 font-medium">Buyer</th>
                <th className="px-4 py-2.5 font-medium">Value</th>
                <th className="px-4 py-2.5 font-medium">Balance</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {cards.map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-muted/30" onClick={() => setSelectedId(c.id)}>
                  <td className="px-4 py-2.5 font-mono text-xs">{c.gift_id_public}</td>
                  <td className="px-4 py-2.5">{c.buyer_name ?? c.buyer_email}</td>
                  <td className="px-4 py-2.5">{euros(c.value_cents)}</td>
                  <td className="px-4 py-2.5">{euros(c.balance_cents)}</td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[c.status] ?? ""}`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-muted-fg">{formatDate(c.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <LgCardDetailSheet cardId={selectedId} open={!!selectedId} onOpenChange={(open) => !open && setSelectedId(null)} />
    </div>
  );
}
