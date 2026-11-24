import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import "../styles/ActivityToast.css";
import { useMe } from "../hooks/useAuth";
import { useMarkActivityRead } from "../hooks/useActivities";
import { activitiesService } from "../services/activitiesService";
import { supabase } from "../lib/supabase";
import { ACTIVITY_ICONS, DEFAULT_ACTIVITY_ICON, activityToneClass } from "../lib/activityIcons";
import { resolveActivityTarget } from "../lib/activityTarget";

const AUTO_DISMISS_MS = 6000;

const ActivityToast = ({ onNavigate }) => {
  const { data: user } = useMe();
  const customerId = user?.id;
  const [toast, setToast] = useState(null);
  const dismissTimer = useRef(null);
  const seenIds = useRef(new Set());
  const { mutate: markRead } = useMarkActivityRead();

  useEffect(() => {
    if (!customerId) {
      // TEMP diagnostic — remove once realtime is confirmed working.
      console.log("[activities-toast] no customerId from useMe(), skipping subscription. user =", user);
      return;
    }

    const channel = supabase
      .channel("activities-toast-" + customerId)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "activities", filter: `customer_id=eq.${customerId}` },
        async () => {
          const res = await activitiesService.getActivities(1, 1);
          const latest = res?.data?.[0];
          if (!latest || seenIds.current.has(latest.id)) return;
          seenIds.current.add(latest.id);
          setToast(latest);
        }
      )
      .subscribe((status, err) => {
        // TEMP diagnostic — remove once realtime is confirmed working.
        console.log("[activities-toast realtime]", status, "customerId=", customerId, err || "");
      });

    return () => supabase.removeChannel(channel);
  }, [customerId]);

  useEffect(() => {
    if (!toast) return;
    clearTimeout(dismissTimer.current);
    dismissTimer.current = setTimeout(() => setToast(null), AUTO_DISMISS_MS);
    return () => clearTimeout(dismissTimer.current);
  }, [toast]);

  if (!toast) return null;

  const Icon = ACTIVITY_ICONS[toast.icon] || DEFAULT_ACTIVITY_ICON;
  const color = activityToneClass(toast.color);

  return (
    <div className="act-toast-wrap">
      <div
        className="act-toast"
        role="button"
        tabIndex={0}
        onClick={() => {
          setToast(null);
          if (!toast.is_read) markRead(toast.id);
          const target = resolveActivityTarget(toast);
          if (target) activitiesService.trackClick(toast.id);
          onNavigate && onNavigate(target ? target.page : "activity", null, target?.data);
        }}
      >
        <span className={`act-toast-ico act-toast-ico--${color}`}>
          <Icon size={18} strokeWidth={2} />
        </span>
        <div className="act-toast-body">
          <span className="act-toast-title">{toast.title}</span>
          <span className="act-toast-desc">{toast.description}</span>
        </div>
        <button
          type="button"
          className="act-toast-close"
          aria-label="Dismiss"
          onClick={(e) => { e.stopPropagation(); setToast(null); }}
        >
          <X size={16} strokeWidth={2} />
        </button>
      </div>
    </div>
  );
};

export default ActivityToast;
