"use client";

/**
 * Gift Calendar — Holidays (review-doc item 7, direct user request: "a
 * place in admin they can add or remove dates like the Holidays"). Mirrors
 * app/admin/give/(tabs)/taxonomy/page.jsx's own structural shape (list +
 * create/edit Dialog + remove confirmation) — same interaction language,
 * not a new pattern.
 *
 * "Remove" is a soft remove (active=false) server-side, not a hard delete —
 * see migration 164's own comment for why (a customer_holiday_preferences
 * row could reference it). The list below still shows inactive holidays
 * (greyed, with a "Restore" action) so nothing silently disappears forever.
 */
import { useState } from "react";
import { Plus, Pencil, Trash2, RotateCcw, Loader2 } from "lucide-react";
import {
  useGiftCalendarHolidays,
  useCreateGiftCalendarHoliday,
  useUpdateGiftCalendarHoliday,
  useRemoveGiftCalendarHoliday,
  useCalendarDateGaps,
} from "@/hooks/useGiftCalendarHolidays";
import CalendarDateGapsBanner from "@/components/admin/CalendarDateGapsBanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import PageHeader from "@/components/admin/PageHeader";

const RULE_TYPES = [
  { value: "fixed_date", label: "Fixed date (e.g. Christmas = Dec 25)" },
  { value: "nth_weekday", label: "Nth weekday of month (e.g. 2nd Sunday of May)" },
  { value: "easter_offset", label: "Days relative to Easter Sunday" },
  { value: "explicit_dates", label: "Specific dates per year (e.g. a lunar-calendar holiday)" },
];

const WEEKDAYS = [
  { value: 0, label: "Sunday" }, { value: 1, label: "Monday" }, { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" }, { value: 4, label: "Thursday" }, { value: 5, label: "Friday" }, { value: 6, label: "Saturday" },
];

function HolidayForm({ initial, onSave, onCancel, saving, error }) {
  const [nameEn, setNameEn] = useState(initial?.name_en ?? "");
  const [nameNl, setNameNl] = useState(initial?.name_nl ?? "");
  const [countryCode, setCountryCode] = useState(initial?.country_code ?? "NL");
  const [ruleType, setRuleType] = useState(initial?.rule_type ?? "fixed_date");
  const [ruleMonth, setRuleMonth] = useState(initial?.rule_month ?? "");
  const [ruleDay, setRuleDay] = useState(initial?.rule_day ?? "");
  const [ruleNth, setRuleNth] = useState(initial?.rule_nth ?? "");
  const [ruleWeekday, setRuleWeekday] = useState(initial?.rule_weekday ?? "");
  const [ruleEasterOffset, setRuleEasterOffset] = useState(initial?.rule_easter_offset ?? "");
  const [explicitDatesText, setExplicitDatesText] = useState(initial?.explicit_dates ? JSON.stringify(initial.explicit_dates) : "");
  const [isDefault, setIsDefault] = useState(initial?.is_default ?? false);
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e) {
    e.preventDefault();
    if (!nameEn.trim() || !nameNl.trim()) {
      setValidationError("Both English and Dutch names are required.");
      return;
    }

    const body = {
      name_en: nameEn.trim(),
      name_nl: nameNl.trim(),
      country_code: countryCode.trim() || "NL",
      rule_type: ruleType,
      is_default: isDefault,
      rule_month: null, rule_day: null, rule_nth: null, rule_weekday: null, rule_easter_offset: null, explicit_dates: null,
    };

    if (ruleType === "fixed_date") {
      if (!ruleMonth || !ruleDay) { setValidationError("Month and day are required for a fixed date."); return; }
      body.rule_month = Number(ruleMonth);
      body.rule_day = Number(ruleDay);
    } else if (ruleType === "nth_weekday") {
      if (!ruleMonth || !ruleNth || ruleWeekday === "") { setValidationError("Month, nth and weekday are required."); return; }
      body.rule_month = Number(ruleMonth);
      body.rule_nth = Number(ruleNth);
      body.rule_weekday = Number(ruleWeekday);
    } else if (ruleType === "easter_offset") {
      if (ruleEasterOffset === "") { setValidationError("An Easter offset (in days) is required."); return; }
      body.rule_easter_offset = Number(ruleEasterOffset);
    } else if (ruleType === "explicit_dates") {
      try {
        const parsed = JSON.parse(explicitDatesText || "{}");
        if (Object.keys(parsed).length === 0) { setValidationError('Add at least one year, e.g. { "2026": "2026-03-20" }'); return; }
        body.explicit_dates = parsed;
      } catch {
        setValidationError('Invalid JSON — use the shape { "2026": "2026-03-20" }');
        return;
      }
    }

    setValidationError("");
    onSave(body);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Name (English)</Label>
          <Input value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="e.g. Mother's Day" autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label>Name (Dutch)</Label>
          <Input value={nameNl} onChange={(e) => setNameNl(e.target.value)} placeholder="e.g. Moederdag" />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Country</Label>
        <Input value={countryCode} onChange={(e) => setCountryCode(e.target.value.toUpperCase())} placeholder="NL, US, GLOBAL…" />
        <p className="text-xs text-muted-fg">ISO country code (e.g. NL, US), or GLOBAL for a worldwide occasion.</p>
      </div>

      <div className="space-y-1.5">
        <Label>How is the date determined?</Label>
        <Select value={ruleType} onValueChange={setRuleType}>
          <SelectTrigger className="cursor-pointer"><SelectValue /></SelectTrigger>
          <SelectContent>
            {RULE_TYPES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {ruleType === "fixed_date" && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label>Month (1-12)</Label><Input type="number" min={1} max={12} value={ruleMonth} onChange={(e) => setRuleMonth(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Day</Label><Input type="number" min={1} max={31} value={ruleDay} onChange={(e) => setRuleDay(e.target.value)} /></div>
        </div>
      )}

      {ruleType === "nth_weekday" && (
        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5"><Label>Month (1-12)</Label><Input type="number" min={1} max={12} value={ruleMonth} onChange={(e) => setRuleMonth(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Nth (1-5)</Label><Input type="number" min={1} max={5} value={ruleNth} onChange={(e) => setRuleNth(e.target.value)} /></div>
          <div className="space-y-1.5">
            <Label>Weekday</Label>
            <Select value={String(ruleWeekday)} onValueChange={(v) => setRuleWeekday(Number(v))}>
              <SelectTrigger className="cursor-pointer"><SelectValue placeholder="Pick…" /></SelectTrigger>
              <SelectContent>{WEEKDAYS.map((w) => <SelectItem key={w.value} value={String(w.value)}>{w.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
      )}

      {ruleType === "easter_offset" && (
        <div className="space-y-1.5">
          <Label>Days relative to Easter Sunday</Label>
          <Input type="number" value={ruleEasterOffset} onChange={(e) => setRuleEasterOffset(e.target.value)} placeholder="e.g. -2 for Good Friday, 1 for Easter Monday" />
        </div>
      )}

      {ruleType === "explicit_dates" && (
        <div className="space-y-1.5">
          <Label>Dates per year (JSON)</Label>
          <textarea
            className="w-full rounded-md border border-border bg-surface p-2 font-mono text-sm"
            rows={3}
            value={explicitDatesText}
            onChange={(e) => setExplicitDatesText(e.target.value)}
            placeholder='{ "2026": "2026-03-20", "2027": "2027-03-10" }'
          />
          <p className="text-xs text-muted-fg">Use only a real, verified date per year — a year left out simply has no occurrence shown that year.</p>
        </div>
      )}

      <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2.5">
        <div>
          <p className="text-sm font-medium text-charcoal">Enabled by default</p>
          <p className="text-xs text-muted-fg">New customers see this holiday automatically (they can still turn it off).</p>
        </div>
        <Switch checked={isDefault} onCheckedChange={setIsDefault} className="cursor-pointer" />
      </div>

      {(validationError || error) && <p className="text-sm text-destructive">{validationError || error}</p>}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} className="cursor-pointer">Cancel</Button>
        <Button type="submit" size="sm" disabled={saving} className="cursor-pointer bg-gold text-black hover:bg-gold-hover">
          {saving && <Loader2 size={13} className="animate-spin" />}
          {initial ? "Save changes" : "Create"}
        </Button>
      </div>
    </form>
  );
}

// Migration 243: multi-day occasions and weekend shifts are shown next to the rule (editable through the API; the form keeps them as they are).
function ruleExtras(holiday) {
  const parts = [];
  if (holiday.duration_days > 1) parts.push(`${holiday.duration_days} days`);
  if (holiday.weekend_shift === "sunday_to_saturday") parts.push("Sunday -> Saturday");
  if (holiday.weekend_shift === "nearest_weekday") parts.push("Sat -> Fri, Sun -> Mon");
  return parts.length ? ` · ${parts.join(" · ")}` : "";
}

function ruleSummary(holiday) {
  return baseRuleSummary(holiday) + ruleExtras(holiday);
}

function baseRuleSummary(holiday) {
  switch (holiday.rule_type) {
    case "fixed_date": return `${holiday.rule_month}/${holiday.rule_day} every year`;
    case "nth_weekday": return `${WEEKDAYS.find((w) => w.value === holiday.rule_weekday)?.label ?? "?"} #${holiday.rule_nth} of month ${holiday.rule_month}`;
    case "easter_offset": return `Easter ${holiday.rule_easter_offset > 0 ? "+" : ""}${holiday.rule_easter_offset} day(s)`;
    case "explicit_dates": {
      // LG.pdf point 4 (30 Nov 2026): which years already have a date, so a missing year is visible at a glance
      const years = Object.keys(holiday.explicit_dates ?? {}).filter((y) => /^\d{4}$/.test(y)).sort();
      return years.length ? `Specific dates: ${years.join(", ")}` : "Specific dates: none yet";
    }
    default: return "—";
  }
}

export default function GiftCalendarHolidaysPage() {
  const { data: holidays = [], isLoading } = useGiftCalendarHolidays();
  const createHoliday = useCreateGiftCalendarHoliday();
  const updateHoliday = useUpdateGiftCalendarHoliday();
  const removeHoliday = useRemoveGiftCalendarHoliday();
  // LG.pdf point 4 (30 Nov 2026): missing yearly dates, per holiday
  const { data: gaps } = useCalendarDateGaps();
  const missingById = new Map((gaps?.items ?? []).map((g) => [g.id, g.missing_years]));

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [formError, setFormError] = useState("");

  async function handleCreate(body) {
    setFormError("");
    try {
      await createHoliday.mutateAsync(body);
      setCreateOpen(false);
    } catch (err) {
      setFormError(err.data?.error ? JSON.stringify(err.data.errors ?? err.data.error) : err.message ?? "Failed to create holiday.");
    }
  }

  async function handleUpdate(body) {
    setFormError("");
    try {
      await updateHoliday.mutateAsync({ id: editTarget.id, data: body });
      setEditTarget(null);
    } catch (err) {
      setFormError(err.data?.error ? JSON.stringify(err.data.errors ?? err.data.error) : err.message ?? "Failed to save changes.");
    }
  }

  return (
    <>
      {/* Direct user fix — this page built its own inline header instead of
          reusing the shared `PageHeader` (sticky top-0, same as every other
          admin page, e.g. app/admin/locations/page.jsx). */}
      <PageHeader
        title="Gift Calendar — Holidays"
        description="Manage the holidays customers can see in their Gift Calendar."
        actions={
          <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={() => { setFormError(""); setCreateOpen(true); }}>
            <Plus size={14} /> Add holiday
          </Button>
        }
      />
      <div className="space-y-4 p-6">
      <CalendarDateGapsBanner showLink={false} />
      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 size={20} className="animate-spin text-muted-fg" /></div>
      ) : (
      <div className="rounded-lg border border-border bg-surface overflow-hidden">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-surface-muted text-left text-xs uppercase tracking-wide text-muted-fg">
            <tr>
              <th className="px-3 py-2.5">Name</th>
              <th className="px-3 py-2.5">Country</th>
              <th className="px-3 py-2.5">Date rule</th>
              <th className="px-3 py-2.5">Default</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {holidays.map((holiday) => (
              <tr key={holiday.id} className={holiday.active ? "" : "opacity-50"}>
                <td className="px-3 py-2.5">
                  <p className="font-medium text-charcoal">{holiday.name_en}</p>
                  <p className="text-xs text-muted-fg">{holiday.name_nl}</p>
                </td>
                <td className="px-3 py-2.5 text-muted-fg">{holiday.country_code}</td>
                <td className="px-3 py-2.5 text-muted-fg">
                  {ruleSummary(holiday)}
                  {missingById.has(holiday.id) && (
                    <span className="ml-2 inline-block rounded-full border border-gold/50 bg-gold/10 px-2 py-0.5 text-[11px] font-medium text-charcoal" data-testid="holiday-date-missing">
                      {`Date missing for ${missingById.get(holiday.id).join(", ")}`}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  {holiday.is_default ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-700">Default on</span> : holiday.in_catalogue === false ? <span className="text-xs text-muted-fg">Followers only</span> : <span className="text-xs text-muted-fg">Opt-in</span>}
                </td>
                <td className="px-3 py-2.5">
                  {holiday.active ? <span className="text-xs text-emerald-700">Active</span> : <span className="text-xs text-muted-fg">Removed</span>}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center justify-end gap-1">
                    <button onClick={() => { setFormError(""); setEditTarget(holiday); }} className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors" title="Edit">
                      <Pencil size={13} />
                    </button>
                    {holiday.active ? (
                      <button onClick={() => removeHoliday.mutate(holiday.id)} className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-destructive/10 hover:text-destructive transition-colors" title="Remove">
                        <Trash2 size={13} />
                      </button>
                    ) : (
                      <button onClick={() => updateHoliday.mutate({ id: holiday.id, data: { active: true } })} className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors" title="Restore">
                        <RotateCcw size={13} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {holidays.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-sm text-muted-fg">No holidays yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      )}

      <Dialog open={createOpen} onOpenChange={(open) => { if (!open) setCreateOpen(false); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add holiday</DialogTitle></DialogHeader>
          <HolidayForm onSave={handleCreate} onCancel={() => setCreateOpen(false)} saving={createHoliday.isPending} error={formError} />
        </DialogContent>
      </Dialog>

      <Dialog open={!!editTarget} onOpenChange={(open) => { if (!open) setEditTarget(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit holiday</DialogTitle></DialogHeader>
          {editTarget && (
            <HolidayForm initial={editTarget} onSave={handleUpdate} onCancel={() => setEditTarget(null)} saving={updateHoliday.isPending} error={formError} />
          )}
        </DialogContent>
      </Dialog>
      </div>
    </>
  );
}
