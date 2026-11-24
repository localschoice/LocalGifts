"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, EyeOff } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useGiveTaxonomy } from "@/hooks/useGiveTaxonomy";
import { useUpdateWrappedStory, useWrappedStory, useWrappedVibes } from "@/hooks/useWrappedStories";
import { getAdminBasePath } from "@/lib/adminPortal";
import LocalePanel from "./LocalePanel";
import WishPicker from "./WishPicker";
import { LOCALES, StatusBadge, TestBadge, selectClass } from "./storyUi";

function DetailsCard({ story }) {
  const { data: items = [] } = useGiveTaxonomy();
  const { data: vibeData } = useWrappedVibes();
  const update = useUpdateWrappedStory();
  const [title, setTitle] = useState(story.internal_title);
  const [vibe, setVibe] = useState(story.vibe_key);
  const [wishIds, setWishIds] = useState(story.wishes.map((w) => w.id));
  const [msg, setMsg] = useState({ type: "", text: "" });

  const wishes = items.filter((i) => i.group === "goal_wish");
  const vibes = (vibeData?.vibes ?? []).filter((v) => v.is_public);
  const sameIds = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  const dirty = title.trim() !== story.internal_title || vibe !== story.vibe_key || !sameIds(wishIds, story.wishes.map((w) => w.id));

  const onSave = async () => {
    setMsg({ type: "", text: "" });
    try {
      await update.mutateAsync({ id: story.id, data: { internal_title: title, vibe_key: vibe, wish_ids: wishIds } });
      setMsg({ type: "ok", text: "Details saved." });
    } catch (err) {
      setMsg({ type: "err", text: err.data?.message ?? err.message ?? "Could not save." });
    }
  };

  return (
    <section className="space-y-4 rounded-lg border border-border bg-surface p-4" data-testid="story-details">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="st-title" className="text-sm font-medium text-charcoal">Admin title</label>
          <Input id="st-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <p className="flex items-center gap-1 text-xs text-muted-fg"><EyeOff size={12} /> Internal only. Never shown to the recipient.</p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="st-vibe" className="text-sm font-medium text-charcoal">Vibe</label>
          <select id="st-vibe" value={vibe} onChange={(e) => setVibe(e.target.value)} className={`${selectClass} w-full`}>
            {vibes.map((v) => <option key={v.key} value={v.key}>{v.label_en} / {v.label_nl}</option>)}
          </select>
        </div>
      </div>
      <div className="space-y-1.5">
        <span className="text-sm font-medium text-charcoal">Wishes this story is offered for</span>
        <WishPicker wishes={wishes} value={wishIds} onChange={setWishIds} />
        <p className="text-xs text-muted-fg">Changing the Wish or vibe takes effect immediately for active languages.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" onClick={onSave} disabled={!dirty || !wishIds.length || !title.trim() || update.isPending} className="bg-gold text-black hover:bg-gold-hover" data-testid="save-details">
          {update.isPending ? "Saving..." : "Save details"}
        </Button>
        {msg.text && <span className={cn("text-sm", msg.type === "ok" ? "text-success" : "text-destructive")} role={msg.type === "err" ? "alert" : "status"}>{msg.text}</span>}
      </div>
    </section>
  );
}

function Body({ story }) {
  const [locale, setLocale] = useState("nl");
  const [notices, setNotices] = useState({ nl: "", en: "" });
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <DetailsCard key={`${story.id}-${story.updated_at}`} story={story} />

      <div role="tablist" aria-label="Language" className="inline-flex rounded-lg bg-surface-muted p-1">
        {LOCALES.map((l) => {
          const info = story.locales?.[l.key];
          return (
            <button
              key={l.key}
              role="tab"
              aria-selected={locale === l.key}
              onClick={() => setLocale(l.key)}
              data-testid={`tab-${l.key}`}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                locale === l.key ? "bg-surface text-charcoal shadow-sm" : "text-muted-fg hover:text-charcoal",
              )}
            >
              {l.label}
              <StatusBadge status={info?.status} />
            </button>
          );
        })}
      </div>

      {LOCALES.map((l) => (
        <div key={l.key} hidden={locale !== l.key}>
          <LocalePanel
            key={`${l.key}-${story.contents?.[l.key]?.updated_at}-${story.contents?.[l.key]?.status}`}
            story={story}
            locale={l.key}
            info={notices[l.key]}
            setInfo={(text) => setNotices((p) => ({ ...p, [l.key]: text }))}
            content={story.contents?.[l.key]}
            versions={story.versions}
          />
        </div>
      ))}
    </div>
  );
}

export default function StoryEditor({ id }) {
  const base = getAdminBasePath(usePathname());
  const { data, isLoading, error } = useWrappedStory(id);
  const story = data?.story;

  return (
    <>
      <PageHeader
        title={story ? `${story.story_label}  ${story.internal_title}` : "Story"}
        description={story ? `${story.vibe?.label_en ?? story.vibe_key} - ${story.wishes.map((w) => w.label_en || w.label_nl).join(", ")}` : undefined}
        actions={
          <>
            {story?.is_test && <TestBadge />}
            <Link href={`${base}/stories`} className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-charcoal hover:bg-surface-muted">
              <ArrowLeft size={14} /> <span className="hidden sm:inline">All stories</span>
            </Link>
          </>
        }
      />
      {isLoading && <p className="p-6 text-sm text-muted-fg">Loading...</p>}
      {error && <p className="m-6 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{error.status === 404 ? "Story not found." : error.message}</p>}
      {story && <Body story={story} />}
    </>
  );
}
