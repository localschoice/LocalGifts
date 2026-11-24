"use client";

/**
 * LG Admin > Gift Cards (LocalGifts 1.0 sections 6 + 14, A1). The Gift Card templates: front-cover title + subtitle, the suggested NL/EN
 * message, the visual theme, which Give Moments and occasions suggest each one, and the active flag. Every change to a card's CONTENT is
 * versioned (content_version + history, written by the database) and audited; a card a customer already bought never changes.
 */
import { useState } from "react";
import { Pencil, Loader2, Trash2, Plus, History } from "lucide-react";
import {
  useAdminCardTemplates,
  useUpdateCardTemplate,
  useSetCardTemplateMoments,
  useUpsertCardTemplateOccasion,
  useRemoveCardTemplateOccasion,
  useSetCardMomentCards,
} from "@/hooks/useCardTemplates";
import SelectAllToggle from "@/components/admin/SelectAllToggle";
import { formatDate } from "@/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import PageHeader from "@/components/admin/PageHeader";

// Same colours as the customer app's card themes (local-gifts components/giftcard/giftCardThemes.js).
const THEME_COLORS = {
  birthday: ["#FF5E98", "#FF9A5A"], holidays: ["#0B4F3A", "#1E8E5A"], celebrate: ["#6D28D9", "#DB2777"], love: ["#9F1239", "#F43F5E"],
  thank_you: ["#B45309", "#F59E0B"], support: ["#4338CA", "#60A5FA"], new_beginning: ["#0F766E", "#34D399"], just_because: ["#0284C7", "#38BDF8"], neutral: ["#18181B", "#3F3F46"], graphite: ["#27272A", "#52525B"], ivory_gold: ["#C9A24B", "#F3E3B0"], festive: ["#B91C1C", "#F59E0B"], playful: ["#7C3AED", "#22D3EE"],
};
// Newer themes are art cards (their picture comes from art_version); the gradient is only their fallback colour.
const gradient = (theme) => `linear-gradient(135deg, ${(THEME_COLORS[theme] ?? THEME_COLORS.neutral)[0]}, ${(THEME_COLORS[theme] ?? THEME_COLORS.neutral)[1]})`;
const errorText = (err) => err?.data?.error ?? err?.message ?? "Something went wrong.";

function Counter({ value, max }) {
  return <span className="text-[11px] text-muted-fg">{(value ?? "").length}/{max}</span>;
}

/** A labelled text input / textarea with a character counter (the label is tied to the control for keyboard and screen-reader users). */
function TextField({ id, label, value, onChange, max, rows }) {
  const Control = rows ? Textarea : Input;
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between"><Label htmlFor={id}>{label}</Label><Counter value={value} max={max} /></div>
      <Control id={id} value={value} maxLength={max} rows={rows} onChange={onChange} />
    </div>
  );
}

function ContentForm({ template, themes, update, onSaved }) {
  const [f, setF] = useState({
    label_nl: template.label_nl, label_en: template.label_en,
    title_nl: template.title_nl, title_en: template.title_en,
    subtitle_nl: template.subtitle_nl ?? "", subtitle_en: template.subtitle_en ?? "", subtitle_allowed: template.subtitle_allowed !== false,
    message_nl: template.message_nl, message_en: template.message_en,
    theme: template.theme, display_order: template.display_order ?? 0, active: template.active !== false,
  });
  const [error, setError] = useState("");
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    setError("");
    onSaved?.(null);
    try {
      const res = await update.mutateAsync({ id: template.id, data: { ...f, display_order: Number(f.display_order) || 0 } });
      onSaved?.(res.content_version); // shown by the dialog: this form remounts when the new version arrives
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <form id="card-content-form" onSubmit={save} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <TextField id="card-label-en" label="Name (English)" value={f.label_en} max={60} onChange={set("label_en")} />
        <TextField id="card-label-nl" label="Name (Dutch)" value={f.label_nl} max={60} onChange={set("label_nl")} />
        <TextField id="card-title-en" label="Cover title (English)" value={f.title_en} max={60} onChange={set("title_en")} />
        <TextField id="card-title-nl" label="Cover title (Dutch)" value={f.title_nl} max={60} onChange={set("title_nl")} />
        <TextField id="card-subtitle-en" label="Subtitle (English, optional)" value={f.subtitle_en} max={60} onChange={set("subtitle_en")} />
        <TextField id="card-subtitle-nl" label="Subtitle (Dutch, optional)" value={f.subtitle_nl} max={60} onChange={set("subtitle_nl")} />
      </div>
      <TextField id="card-message-en" label="Suggested message (English)" value={f.message_en} max={500} rows={3} onChange={set("message_en")} />
      <TextField id="card-message-nl" label="Suggested message (Dutch)" value={f.message_nl} max={500} rows={3} onChange={set("message_nl")} />
      <div className="grid grid-cols-2 gap-3">
        {template.art_version ? (
          <div className="space-y-1.5">
            <Label>Artwork</Label>
            <p className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm text-charcoal" data-testid="card-art-version">{template.art_version}. Approved artwork, set by release.</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="card-theme">Visual theme</Label>
            <Select value={f.theme} onValueChange={(v) => setF((p) => ({ ...p, theme: v }))}>
              <SelectTrigger id="card-theme" className="cursor-pointer"><SelectValue /></SelectTrigger>
              <SelectContent>{themes.map((t) => <SelectItem key={t} value={t}>{t.replace(/_/g, " ")}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-1.5"><Label htmlFor="card-order">Display position</Label><Input id="card-order" type="number" value={f.display_order} onChange={set("display_order")} /></div>
      </div>
      <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2.5">
        <div>
          <p className="text-sm font-medium text-charcoal">Buyers may use a subtitle</p>
          <p className="text-xs text-muted-fg">Off: no subtitle field for this card, and no subtitle on the cover.</p>
        </div>
        <Switch checked={f.subtitle_allowed} onCheckedChange={(v) => setF((p) => ({ ...p, subtitle_allowed: v }))} className="cursor-pointer" data-testid="card-subtitle-allowed" />
      </div>
      <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2.5">
        <div>
          <p className="text-sm font-medium text-charcoal">Offered to customers</p>
          <p className="text-xs text-muted-fg">Inactive cards are hidden from buyers (cards already bought keep working).</p>
        </div>
        <Switch checked={f.active} onCheckedChange={(v) => setF((p) => ({ ...p, active: v }))} className="cursor-pointer" />
      </div>
      <p className="text-xs text-muted-fg">Saving changed text creates a new version (currently v{template.content_version}). Cards customers already bought keep the text they bought.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  );
}

function LinksPanel({ template, moments, occasionKeys }) {
  const setMoments = useSetCardTemplateMoments();
  const upsert = useUpsertCardTemplateOccasion();
  const remove = useRemoveCardTemplateOccasion();
  const [selected, setSelected] = useState(template.moment_keys);
  const [error, setError] = useState("");
  const [occ, setOcc] = useState({ occasion_key: "", title_en: "", title_nl: "", subtitle_en: "", subtitle_nl: "", message_en: "", message_nl: "" });
  const toggle = (key) => setSelected((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));
  const sameMoments = selected.length === template.moment_keys.length && selected.every((k) => template.moment_keys.includes(k));
  const run = async (fn) => { setError(""); try { await fn(); } catch (err) { setError(errorText(err)); } };

  return (
    <div className="space-y-6">
      <section className="space-y-2" data-testid="card-links-moments">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-semibold text-charcoal">Suggested for these Give Moments</h4>
          <SelectAllToggle
            allSelected={moments.length > 0 && moments.every((m) => selected.includes(m.key))}
            onChange={(on) => setSelected(on ? moments.map((m) => m.key) : [])}
          />
        </div>
        <p className="text-xs text-muted-fg">A Moment suggests exactly one card; ticking one here moves it over from the card that had it. A direct purchase (no Moment) uses CARD09.</p>
        <div className="grid grid-cols-2 gap-2">
          {moments.map((m) => (
            <label key={m.key} className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
              <input type="checkbox" checked={selected.includes(m.key)} onChange={() => toggle(m.key)} className="cursor-pointer" />
              <span>{m.code} · {m.label_en}</span>
            </label>
          ))}
        </div>
        <div className="flex justify-end">
          <Button size="sm" disabled={sameMoments || setMoments.isPending} className="cursor-pointer" onClick={() => run(() => setMoments.mutateAsync({ id: template.id, momentKeys: selected }))}>
            {setMoments.isPending && <Loader2 size={13} className="animate-spin" />} Save Moments
          </Button>
        </div>
      </section>

      <section className="space-y-2">
        <h4 className="text-sm font-semibold text-charcoal">Occasions that use this card</h4>
        <p className="text-xs text-muted-fg">An occasion (e.g. Christmas) uses this card, optionally with its own title, subtitle and message. Empty fields use the card&apos;s own wording.</p>
        <ul className="divide-y divide-border rounded-md border border-border">
          {template.occasions.length === 0 && <li className="px-3 py-2 text-sm text-muted-fg">No occasions linked.</li>}
          {template.occasions.map((o) => (
            <li key={o.occasion_key} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-medium text-charcoal">{o.occasion_key}</p>
                <p className="truncate text-xs text-muted-fg">{[o.title_en && `Title: ${o.title_en}`, o.message_en && "own message"].filter(Boolean).join(" · ") || "uses the card's wording"}</p>
              </div>
              <button type="button" title="Remove" className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-destructive/10 hover:text-destructive" onClick={() => run(() => remove.mutateAsync({ id: template.id, occasionKey: o.occasion_key }))}>
                <Trash2 size={13} />
              </button>
            </li>
          ))}
        </ul>
        <div className="space-y-2 rounded-md border border-dashed border-border p-3" data-testid="card-links-occasion-form">
          <Label>Link an occasion</Label>
          <Input list="card-occasion-keys" value={occ.occasion_key} onChange={(e) => setOcc((p) => ({ ...p, occasion_key: e.target.value }))} placeholder="e.g. Christmas, Get well, mothers_day" />
          <datalist id="card-occasion-keys">{occasionKeys.map((k) => <option key={k} value={k} />)}</datalist>
          <div className="grid grid-cols-2 gap-2">
            <Input value={occ.title_en} placeholder="Own title (EN, optional)" maxLength={60} onChange={(e) => setOcc((p) => ({ ...p, title_en: e.target.value }))} />
            <Input value={occ.title_nl} placeholder="Own title (NL, optional)" maxLength={60} onChange={(e) => setOcc((p) => ({ ...p, title_nl: e.target.value }))} />
            <Input value={occ.subtitle_en} placeholder="Own subtitle (EN, optional)" maxLength={60} onChange={(e) => setOcc((p) => ({ ...p, subtitle_en: e.target.value }))} />
            <Input value={occ.subtitle_nl} placeholder="Own subtitle (NL, optional)" maxLength={60} onChange={(e) => setOcc((p) => ({ ...p, subtitle_nl: e.target.value }))} />
            <Textarea rows={2} value={occ.message_en} placeholder="Own message (EN, optional)" maxLength={500} onChange={(e) => setOcc((p) => ({ ...p, message_en: e.target.value }))} />
            <Textarea rows={2} value={occ.message_nl} placeholder="Own message (NL, optional)" maxLength={500} onChange={(e) => setOcc((p) => ({ ...p, message_nl: e.target.value }))} />
          </div>
          <div className="flex justify-end">
            <Button size="sm" disabled={!occ.occasion_key.trim() || upsert.isPending} className="cursor-pointer" onClick={() => run(async () => { await upsert.mutateAsync({ id: template.id, data: occ }); setOcc({ occasion_key: "", title_en: "", title_nl: "", subtitle_en: "", subtitle_nl: "", message_en: "", message_nl: "" }); })}>
              {upsert.isPending ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Link occasion
            </Button>
          </div>
        </div>
      </section>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** The nine greeting-card moments: which three cards each recommends, in order. Buyers can always pick any other card too. */
function CardMomentsPanel({ moments, templates }) {
  const setCards = useSetCardMomentCards();
  const [drafts, setDrafts] = useState({});
  const [error, setError] = useState("");
  const options = templates.filter((t) => t.active);
  if (!moments?.length) return null;
  const cardsOf = (m) => drafts[m.id] ?? m.card_codes;
  const setRank = (m, rank, code) => setDrafts((d) => ({ ...d, [m.id]: cardsOf(m).map((c, i) => (i === rank ? code : c)) }));
  async function save(m) {
    setError("");
    try {
      await setCards.mutateAsync({ id: m.id, cardCodes: cardsOf(m) });
      setDrafts((d) => { const next = { ...d }; delete next[m.id]; return next; });
    } catch (err) { setError(errorText(err)); }
  }
  return (
    <section className="space-y-3 px-6 pb-6" data-testid="card-moments">
      <div>
        <h2 className="text-sm font-semibold text-charcoal">Moments</h2>
        <p className="text-xs text-muted-fg">The three cards a buyer sees first for each moment, in order. All other cards stay available.</p>
      </div>
      <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
        {moments.map((m) => {
          const cards = cardsOf(m);
          const dirty = cards.join() !== m.card_codes.join();
          return (
            <li key={m.id} className="grid items-center gap-2 px-4 py-2.5 md:grid-cols-[1fr_repeat(3,10rem)_5rem]" data-testid={`card-moment-${m.key}`}>
              <p className="text-sm text-charcoal">{m.label_en} <span className="text-xs text-muted-fg">/ {m.label_nl}</span></p>
              {[0, 1, 2].map((rank) => (
                <Select key={rank} value={cards[rank] ?? ""} onValueChange={(v) => setRank(m, rank, v)}>
                  <SelectTrigger aria-label={`${m.label_en}, choice ${rank + 1}`} className="cursor-pointer"><SelectValue /></SelectTrigger>
                  <SelectContent>{options.map((t) => <SelectItem key={t.code} value={t.code}>{`${rank + 1}. ${t.code} ${t.label_en}`}</SelectItem>)}</SelectContent>
                </Select>
              ))}
              <Button size="sm" variant="outline" disabled={!dirty || setCards.isPending} className="cursor-pointer" onClick={() => save(m)}>Save</Button>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

function HistoryPanel({ template }) {
  return (
    <ul className="divide-y divide-border rounded-md border border-border">
      {template.versions.map((v) => (
        <li key={v.content_version} className="space-y-0.5 px-3 py-2 text-sm">
          <p className="font-medium text-charcoal">
            v{v.content_version}{v.content_version === template.content_version ? " (current)" : ""}
            <span className="ml-2 text-xs font-normal text-muted-fg">{formatDate(v.created_at)}</span>
          </p>
          <p className="text-xs text-charcoal">{v.snapshot?.title_en}{v.snapshot?.subtitle_en ? ` — ${v.snapshot.subtitle_en}` : ""}</p>
          <p className="text-[11px] text-muted-fg">{v.snapshot?.art_version ? `Artwork ${v.snapshot.art_version}` : `Theme ${String(v.snapshot?.theme ?? "").replace(/_/g, " ")}`}</p>
          <p className="line-clamp-2 text-xs text-muted-fg">{v.snapshot?.message_en}</p>
        </li>
      ))}
    </ul>
  );
}

export default function CardTemplatesPage() {
  const { data, isLoading } = useAdminCardTemplates();
  const [editId, setEditId] = useState(null);
  const [savedVersion, setSavedVersion] = useState(null);
  const [tab, setTab] = useState("content");
  const update = useUpdateCardTemplate();
  const templates = data?.templates ?? [];
  const editing = templates.find((t) => t.id === editId) ?? null;

  return (
    <>
      <PageHeader title="Gift Cards" description="The card templates customers choose from: cover title, suggested NL/EN message, and which Moments and occasions suggest each one." />
      <div className="p-6">
        {isLoading ? (
          <div className="flex justify-center py-16"><Loader2 size={20} className="animate-spin text-muted-fg" /></div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {templates.map((t) => (
              <div key={t.id} className={`overflow-hidden rounded-lg border border-border bg-surface ${t.active ? "" : "opacity-60"}`} data-testid={`card-template-${t.code}`}>
                <div className="flex h-24 items-end justify-between bg-cover bg-center px-4 pb-3 text-white" style={{ backgroundImage: t.art_version ? `linear-gradient(transparent, rgba(0,0,0,0.55)), url(/greeting-cards/${t.art_version}/${t.code}/thumb.webp)` : gradient(t.theme) }}>
                  <p className="text-lg font-extrabold leading-tight drop-shadow-sm">{t.title_en}</p>
                  <span className="rounded-full bg-black/30 px-2 py-0.5 text-[11px]">{t.code}</span>
                </div>
                <div className="space-y-2 p-4">
                  <div className="flex items-center justify-between">
                    <p className="font-medium text-charcoal">{t.label_en} <span className="text-xs font-normal text-muted-fg">/ {t.label_nl}</span></p>
                    <span className="text-xs text-muted-fg">v{t.content_version}</span>
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-fg">{t.message_en}</p>
                  <div className="flex flex-wrap gap-1">
                    {t.moment_keys.map((k) => <span key={k} className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] text-charcoal">{k}</span>)}
                    {t.occasions.length > 0 && <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] text-muted-fg">{t.occasions.length} occasion{t.occasions.length === 1 ? "" : "s"}</span>}
                    {!t.active && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] text-destructive">Hidden</span>}
                  </div>
                  <div className="flex justify-end">
                    <Button size="sm" variant="outline" className="cursor-pointer" data-testid={`card-template-edit-${t.code}`} onClick={() => { setSavedVersion(null); setTab("content"); setEditId(t.id); }}><Pencil size={13} /> Edit</Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <CardMomentsPanel moments={data?.card_moments} templates={templates} />

      <Dialog open={!!editing} onOpenChange={(open) => { if (!open) { setEditId(null); setSavedVersion(null); } }}>
        {/* Fixed header (title + tabs) and footer; only the middle scrolls, so the scrollbar stays inside the rounded corners. */}
        <DialogContent showCloseButton={false} className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden overflow-y-hidden p-0 sm:max-w-3xl">
          {editing && (
            <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col gap-0">
              <div className="shrink-0 space-y-3 border-b border-border px-6 pb-3 pt-5">
                <DialogHeader><DialogTitle>{`${editing.code} · ${editing.label_en}`}</DialogTitle></DialogHeader>
                {savedVersion && <p role="status" className="text-sm text-emerald-700" data-testid="card-content-saved">Saved as version {savedVersion}.</p>}
                <TabsList>
                  <TabsTrigger value="content" className="cursor-pointer">Content</TabsTrigger>
                  <TabsTrigger value="links" data-testid="card-tab-links" className="cursor-pointer">Moments &amp; occasions</TabsTrigger>
                  <TabsTrigger value="history" data-testid="card-tab-history" className="cursor-pointer"><History size={13} /> History</TabsTrigger>
                </TabsList>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5" data-testid="card-dialog-body">
                <TabsContent value="content"><ContentForm key={`${editing.id}-${editing.content_version}`} template={editing} themes={data.themes} update={update} onSaved={setSavedVersion} /></TabsContent>
                <TabsContent value="links"><LinksPanel key={`${editing.id}-${editing.moment_keys.join()}`} template={editing} moments={data.moments} occasionKeys={data.occasion_keys} /></TabsContent>
                <TabsContent value="history"><HistoryPanel template={editing} /></TabsContent>
              </div>
              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-6 py-4">
                <Button type="button" variant="outline" size="sm" className="cursor-pointer" onClick={() => { setEditId(null); setSavedVersion(null); }}>Close</Button>
                {tab === "content" && (
                  <Button type="submit" form="card-content-form" size="sm" disabled={update.isPending} data-testid="card-content-save" className="cursor-pointer bg-gold text-black hover:bg-gold-hover">
                    {update.isPending && <Loader2 size={13} className="animate-spin" />} Save changes
                  </Button>
                )}
              </div>
            </Tabs>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
