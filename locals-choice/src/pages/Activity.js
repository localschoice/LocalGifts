import React, { useState, useEffect, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import "../styles/Activity.css";
import { useCmsPage } from "../hooks/useCms";
import { useActivities, useMarkActivityRead, useMarkAllActivitiesRead } from "../hooks/useActivities";
import { useMe } from "../hooks/useAuth";
import { supabase } from "../lib/supabase";
import { activitiesService } from "../services/activitiesService";
import { ACTIVITY_ICONS, DEFAULT_ACTIVITY_ICON, activityToneClass } from "../lib/activityIcons";
import { resolveActivityTarget } from "../lib/activityTarget";

const LIMIT = 20;

function dayLabel(iso) {
  const date = new Date(iso);
  const now = new Date();
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays > 1 && diffDays < 7) return date.toLocaleDateString("en-GB", { weekday: "long" });
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function formatTimeOfDay(iso) {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

const Activity = ({ onNavigate }) => {
  const t = useCmsPage("activity");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);

  const { data: user } = useMe();
  const category = filter === "all" ? undefined : filter;
  const { data, isLoading, error, refetch } = useActivities(page, LIMIT, category);
  const { mutate: markRead } = useMarkActivityRead();
  const { mutate: markAllRead } = useMarkAllActivitiesRead();

  // Clear the unread badge as soon as the user opens this page.
  useEffect(() => {
    markAllRead();
  }, [markAllRead]);

  const handleItemClick = (item) => {
    if (!item.is_read) markRead(item.id);
    const target = resolveActivityTarget(item);
    if (target && onNavigate) {
      activitiesService.trackClick(item.id);
      onNavigate(target.page, null, target.data);
    }
  };

  const FILTERS = [
    { key: "all",      label: t("filter_all", "All") },
    { key: "passes",   label: t("filter_passes", "Passes") },
    { key: "benefits", label: t("filter_benefits", "Benefits") },
    { key: "credits",  label: t("filter_credits", "Credits") },
    { key: "account",  label: t("filter_account", "Account") },
  ];

  // Reset pagination whenever the active filter changes
  useEffect(() => {
    setPage(1);
    setItems([]);
  }, [filter]);

  useEffect(() => {
    if (!data?.data) return;
    setItems((prev) => (page === 1 ? data.data : [...prev, ...data.data]));
  }, [data, page]);

  // Realtime — the backend writes activities as a side effect of the events themselves
  // (purchases, benefit claims, etc.), so this page just needs to react to inserts/updates.
  const customerId = user?.id;
  const channelRef = useRef(null);
  useEffect(() => {
    if (!customerId) return;
    channelRef.current = supabase
      .channel("activities-page-" + customerId)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "activities", filter: `customer_id=eq.${customerId}` },
        () => {
          setPage(1);
          refetch();
        }
      )
      .subscribe((status, err) => {
        // TEMP diagnostic — remove once realtime is confirmed working.
        console.log("[activities realtime]", status, "customerId=", customerId, err || "");
      });
    return () => supabase.removeChannel(channelRef.current);
  }, [customerId, refetch]);

  const days = [...new Set(items.map((i) => dayLabel(i.created_at)))];
  const hasMore = data ? items.length < data.total : false;

  return (
    <main className="act-page">
      <div className="act-wrap">

        {/* ── PAGE HEADER ───────────────────────────────────── */}
        <div className="act-head">
          <button
            type="button"
            className="act-back"
            aria-label="Back"
            onClick={() => onNavigate && onNavigate("my-pass")}
          >
            <ArrowLeft size={22} strokeWidth={2} />
          </button>
          <h1 className="act-title">{t("page_title", "Activity")}</h1>
        </div>

        {/* ── FILTERS ───────────────────────────────────────── */}
        <div className="act-filters">
          {FILTERS.map((f) => (
            <button
              type="button"
              key={f.key}
              className={`act-filter${filter === f.key ? " act-filter--active" : ""}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* ── GROUPED LIST ──────────────────────────────────── */}
        {error && (
          <p className="act-empty">{t("error", "Couldn't load activity. Please try again.")}</p>
        )}

        {!error && !isLoading && days.length === 0 && (
          <p className="act-empty">{t("empty", "No activity in this category yet.")}</p>
        )}

        {days.map((day) => (
          <section className="act-group" key={day}>
            <h2 className="act-group-title">{day}</h2>
            <div className="act-list">
              {items.filter((i) => dayLabel(i.created_at) === day).map((item) => {
                const Icon = ACTIVITY_ICONS[item.icon] || DEFAULT_ACTIVITY_ICON;
                const color = activityToneClass(item.color);
                const tone = activityToneClass(item.status?.tone);
                const clickable = !!resolveActivityTarget(item);
                const Row = clickable ? "button" : "div";
                return (
                  <Row
                    type={clickable ? "button" : undefined}
                    className={`act-row${item.is_read ? "" : " act-row--unread"}${clickable ? " act-row--clickable" : ""}`}
                    key={item.id}
                    onClick={clickable ? () => handleItemClick(item) : undefined}
                  >
                    <span className={`act-row-ico act-row-ico--${color}`}>
                      <Icon size={20} strokeWidth={2} />
                    </span>
                    <div className="act-row-body">
                      <span className="act-row-title">{item.title}</span>
                      <span className="act-row-desc">{item.description}</span>
                      <span className="act-row-when">{day} at {formatTimeOfDay(item.created_at)}</span>
                      {item.status?.label && (
                        <span className={`act-row-status act-row-status--${tone}`}>
                          {item.status.label}
                        </span>
                      )}
                    </div>
                    {!item.is_read && <span className="act-row-dot" aria-hidden="true" />}
                  </Row>
                );
              })}
            </div>
          </section>
        ))}

        {isLoading && items.length === 0 && (
          <p className="act-empty">{t("loading", "Loading…")}</p>
        )}

        {hasMore && (
          <button
            type="button"
            className="act-load-more"
            disabled={isLoading}
            onClick={() => setPage((p) => p + 1)}
          >
            {isLoading ? t("loading", "Loading…") : t("load_more", "Load more")}
          </button>
        )}

      </div>
    </main>
  );
};

export default Activity;
