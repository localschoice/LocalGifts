"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search, Plus, Upload } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useGiveTaxonomy } from "@/hooks/useGiveTaxonomy";
import { useWrappedStories, useWrappedVibes } from "@/hooks/useWrappedStories";
import { getAdminBasePath } from "@/lib/adminPortal";
import NewStoryDialog from "./NewStoryDialog";
import ImportDialog from "./ImportDialog";
import { LocaleCell, TestBadge, selectClass, wishLabel } from "./storyUi";

export default function StoriesList() {
  const base = getAdminBasePath(usePathname());
  const [wish, setWish] = useState("");
  const [vibe, setVibe] = useState("");
  const [status, setStatus] = useState("");
  const [locale, setLocale] = useState("");
  const [test, setTest] = useState("");
  const [q, setQ] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const { data: items = [] } = useGiveTaxonomy();
  const { data: vibeData } = useWrappedVibes();
  const { data, isLoading, error } = useWrappedStories({ wish, vibe, status, locale, test, q: q.trim() });

  const wishes = useMemo(() => items.filter((i) => i.group === "goal_wish"), [items]);
  const stories = data?.stories ?? [];
  const vibes = (vibeData?.vibes ?? []).filter((v) => v.is_public);

  return (
    <>
      <PageHeader
        title="Wrapped stories"
        description="The story library behind Wrapped gifts. Each language has its own text, status and history."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setImportOpen(true)} data-testid="bulk-import-btn" aria-label="Bulk import">
              <Upload size={14} /> <span className="hidden sm:inline">Bulk import</span>
            </Button>
            <Button size="sm" className="bg-gold text-black hover:bg-gold-hover" onClick={() => setNewOpen(true)} data-testid="new-story-btn" aria-label="New story / variant">
              <Plus size={14} /> <span className="hidden sm:inline">New story / variant</span>
            </Button>
          </>
        }
      />
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2" data-testid="story-filters">
          <div className="relative w-full sm:w-64">
            <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-fg" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search number or title..." className="pl-8" aria-label="Search stories" />
          </div>
          <select value={wish} onChange={(e) => setWish(e.target.value)} className={selectClass} aria-label="Filter by Wish">
            <option value="">All Wishes</option>
            {wishes.map((w) => <option key={w.id} value={w.system_key}>{wishLabel(w)}</option>)}
          </select>
          <select value={vibe} onChange={(e) => setVibe(e.target.value)} className={selectClass} aria-label="Filter by vibe">
            <option value="">All vibes</option>
            {vibes.map((v) => <option key={v.key} value={v.key}>{v.label_en}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectClass} aria-label="Filter by status">
            <option value="">Any status</option>
            <option value="draft">Draft</option>
            <option value="approved">Approved</option>
            <option value="active">Active</option>
          </select>
          <select value={locale} onChange={(e) => setLocale(e.target.value)} className={selectClass} aria-label="Filter by language">
            <option value="">NL + EN</option>
            <option value="nl">Dutch only</option>
            <option value="en">English only</option>
          </select>
          <select value={test} onChange={(e) => setTest(e.target.value)} className={selectClass} aria-label="Test stories">
            <option value="">Official + test</option>
            <option value="false">Official only</option>
            <option value="true">Test only</option>
          </select>
        </div>
        <p className="text-xs text-muted-fg">
          {isLoading ? "Loading..." : `${stories.length} ${stories.length === 1 ? "story" : "stories"}`}
          {status && !locale ? " (status matches either language)" : ""}
        </p>

        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{error.message}</p>}

        <div className="divide-y divide-border rounded-lg border border-border bg-surface" data-testid="story-list">
          {!isLoading && !stories.length && <p className="px-5 py-8 text-center text-sm text-muted-fg">No stories match these filters.</p>}
          {stories.map((s) => (
            <Link
              key={s.id}
              href={`${base}/stories/${s.id}`}
              data-testid="story-row"
              className="grid gap-2 px-4 py-3 hover:bg-surface-muted/60 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.3fr)] md:items-center md:gap-4"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-charcoal">{s.story_label}</span>
                  {s.is_test && <TestBadge />}
                  <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs text-charcoal">{s.vibe?.label_en ?? s.vibe_key}</span>
                </div>
                <p className="mt-0.5 truncate text-sm text-charcoal">{s.internal_title}</p>
              </div>
              <div className="flex flex-wrap gap-1">
                {s.wishes.map((w) => (
                  <span key={w.id} className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-fg">{wishLabel(w)}</span>
                ))}
              </div>
              <div className="space-y-1">
                <LocaleCell code="nl" info={s.locales?.nl} />
                <LocaleCell code="en" info={s.locales?.en} />
              </div>
            </Link>
          ))}
        </div>
      </div>
      <NewStoryDialog open={newOpen} onOpenChange={setNewOpen} />
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </>
  );
}
