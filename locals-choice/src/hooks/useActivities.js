import { useEffect, useRef } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { activitiesService } from "../services/activitiesService";
import { useMe } from "./useAuth";
import { supabase } from "../lib/supabase";

export function useActivities(page, limit, category) {
  return useQuery({
    queryKey: keys.activities.list(category, page, limit),
    queryFn: () => activitiesService.getActivities(page, limit, category),
    retry: false,
  });
}

// Powers the unread badge shown on the mobile bell, the desktop profile
// menu and the Settings notifications row. Kept in one hook so all three
// spots share the same cached count and the same realtime subscription.
export function useUnreadActivityCount() {
  const { data: user } = useMe();
  const customerId = user?.id;
  const qc = useQueryClient();
  const channelRef = useRef(null);
  // Multiple components (Header, Settings, ...) mount this hook at once — each
  // needs its own realtime channel topic, since supabase errors if a second
  // .on()/.subscribe() call lands on an already-subscribed channel instance.
  const instanceIdRef = useRef(Math.random().toString(36).slice(2));

  const query = useQuery({
    queryKey: keys.activities.unreadCount(),
    queryFn: () => activitiesService.getUnreadCount(),
    enabled: !!customerId,
    retry: false,
    select: (data) => data?.unread_count ?? 0,
  });

  useEffect(() => {
    if (!customerId) return;
    channelRef.current = supabase
      .channel(`activities-unread-${customerId}-${instanceIdRef.current}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "activities", filter: `customer_id=eq.${customerId}` },
        () => qc.invalidateQueries({ queryKey: keys.activities.unreadCount() })
      )
      .subscribe();
    return () => supabase.removeChannel(channelRef.current);
  }, [customerId, qc]);

  return query;
}

export function useMarkActivityRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => activitiesService.markAsRead(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.activities.unreadCount() });
      qc.invalidateQueries({ queryKey: keys.activities.all() });
    },
  });
}

export function useMarkAllActivitiesRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => activitiesService.markAllAsRead(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.activities.unreadCount() });
      qc.invalidateQueries({ queryKey: keys.activities.all() });
    },
  });
}
