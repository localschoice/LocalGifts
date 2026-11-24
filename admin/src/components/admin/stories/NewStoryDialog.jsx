"use client";

import { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useGiveTaxonomy } from "@/hooks/useGiveTaxonomy";
import { useWrappedVibes, useCreateWrappedStory } from "@/hooks/useWrappedStories";
import { getAdminBasePath } from "@/lib/adminPortal";
import WishPicker from "./WishPicker";
import { selectClass } from "./storyUi";

export default function NewStoryDialog({ open, onOpenChange }) {
  const router = useRouter();
  const base = getAdminBasePath(usePathname());
  const { data: items = [] } = useGiveTaxonomy();
  const { data: vibeData } = useWrappedVibes();
  const create = useCreateWrappedStory();
  const [vibe, setVibe] = useState("");
  const [wishIds, setWishIds] = useState([]);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");

  const vibes = (vibeData?.vibes ?? []).filter((v) => v.is_public);
  const wishes = items.filter((i) => i.group === "goal_wish" && i.active !== false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const res = await create.mutateAsync({
        vibe_key: vibe,
        wish_ids: wishIds,
        internal_title: title || undefined,
      });
      onOpenChange(false);
      setVibe("");
      setWishIds([]);
      setTitle("");
      router.push(`${base}/stories/${res.story.id}`);
    } catch (err) {
      setError(err.data?.message ?? err.message ?? "Could not create the story.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <DialogHeader className="shrink-0 border-b border-border px-6 py-4 pr-14">
          <DialogTitle>New story / variant</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" data-testid="new-story-form">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
          <p className="text-sm text-muted-fg">
            Creates the next permanent story number with an empty NL and EN draft. Use it to add another variant for the same Wish and vibe.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="ns-vibe">Vibe</Label>
            <select id="ns-vibe" value={vibe} onChange={(e) => setVibe(e.target.value)} className={`${selectClass} w-full`} required>
              <option value="">Choose a vibe...</option>
              {vibes.map((v) => (
                <option key={v.key} value={v.key}>{v.label_en} / {v.label_nl}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Wish(es)</Label>
            <WishPicker wishes={wishes} value={wishIds} onChange={setWishIds} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ns-title">Admin title (optional)</Label>
            <Input id="ns-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Generated from Wish + vibe if empty" />
            <p className="text-xs text-muted-fg">Internal only. Never shown to the recipient.</p>
          </div>
          {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{error}</p>}
          </div>
          <div className="flex shrink-0 justify-end gap-2 border-t border-border bg-popover px-6 py-3">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" size="sm" disabled={create.isPending || !vibe || !wishIds.length} className="bg-gold text-black hover:bg-gold-hover">
              {create.isPending ? "Creating..." : "Create story"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
