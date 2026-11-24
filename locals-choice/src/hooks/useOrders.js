import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { supabase } from "../lib/supabase";
import { useMe } from "./useAuth";

// There's no backend endpoint for orders yet — both hooks below read the
// `orders` table straight from Supabase (its current RLS allows it) and stay
// live via Realtime instead of polling. `location` is embedded via the
// `location_id` foreign key so a name/contact/address don't need a second
// round trip.
const ORDER_SELECT =
  "id, customer_id, status, items, totals, fulfilment, contact, note, table_number, paid_at, created_at, updated_at, location:locations(name, contact, address)";

// Drives the Dashboard's Tracking tab — every order this customer has ever
// placed, most recent first.
export function useOrders() {
  const { data: user } = useMe();
  const customerId = user?.id;
  const qc = useQueryClient();
  const channelRef = useRef(null);
  const key = keys.orders.list(customerId);

  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(ORDER_SELECT)
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!customerId,
    retry: false,
  });

  useEffect(() => {
    if (!customerId) return;
    channelRef.current = supabase
      .channel(`orders-list-${customerId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", filter: `customer_id=eq.${customerId}` },
        () => qc.invalidateQueries({ queryKey: key })
      )
      .subscribe();
    return () => supabase.removeChannel(channelRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  return query;
}

// Drives the Track Order page — fetches this one row straight from Supabase,
// then stays live via a Realtime subscription so status updates the moment
// the Location accepts/declines or moves the order along, no polling needed.
export function useOrder(orderId) {
  const qc = useQueryClient();
  const channelRef = useRef(null);
  const key = keys.orders.detail(orderId);

  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(ORDER_SELECT)
        .eq("id", orderId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!orderId,
    retry: false,
  });

  useEffect(() => {
    if (!orderId) return;
    channelRef.current = supabase
      .channel(`order-${orderId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "orders", filter: `id=eq.${orderId}` },
        () => qc.invalidateQueries({ queryKey: key })
      )
      .subscribe();
    return () => supabase.removeChannel(channelRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  return query;
}
