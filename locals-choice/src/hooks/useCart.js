import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { keys } from "../lib/query/keys";
import { cartService } from "../services/cartService";

// Drives the global cart icon badge and the "your open carts" list — every
// active cart across every location, cheap on purpose (no per-cart benefit
// computation), so it's safe to poll from the header on every page.
export function useAllCarts(locale, enabled = true) {
  return useQuery({
    queryKey: keys.cart.all(locale),
    queryFn: () => cartService.listAll(locale),
    enabled,
  });
}

export function useCart(slug, locale) {
  return useQuery({
    queryKey: keys.cart.detail(slug, locale),
    queryFn: () => cartService.get(slug, locale),
    enabled: !!slug,
  });
}

// Patches one line's quantity/line_total and the cart-level totals by the resulting
// delta — an approximation (packaging_fee/benefit_discount aren't recomputed) that
// holds the screen steady until the real response in onSuccess replaces it outright.
function withOptimisticQuantity(cart, itemId, quantity) {
  if (!cart) return cart;
  const item = cart.items.find((i) => i.id === itemId);
  if (!item) return cart;
  const newLineTotal = item.unit_price * quantity;
  const delta = newLineTotal - item.line_total;
  return {
    ...cart,
    items: cart.items.map((i) => (i.id === itemId ? { ...i, quantity, line_total: newLineTotal } : i)),
    totals: cart.totals && {
      ...cart.totals,
      subtotal: cart.totals.subtotal + delta,
      total_before_fulfilment: cart.totals.total_before_fulfilment + delta,
    },
  };
}

function withOptimisticRemoval(cart, itemId) {
  if (!cart) return cart;
  const item = cart.items.find((i) => i.id === itemId);
  if (!item) return cart;
  return {
    ...cart,
    items: cart.items.filter((i) => i.id !== itemId),
    totals: cart.totals && {
      ...cart.totals,
      subtotal: cart.totals.subtotal - item.line_total,
      total_before_fulfilment: cart.totals.total_before_fulfilment - item.line_total,
    },
  };
}

// Recomputes benefit_discount/total_before_fulfilment for switching to `dealId`
// (or clearing it, null) the same way the backend does: only an *eligible*
// benefit's savings are applied, matching cart.service.js's own rule.
function withOptimisticBenefit(cart, dealId) {
  if (!cart) return cart;
  const benefit = dealId ? cart.eligible_benefits?.find((b) => b.deal_id === dealId) : null;
  const discountAmount = benefit?.eligible ? benefit.savings : 0;
  const benefitDiscount = -discountAmount;
  const totalBeforeFulfilment = Math.round((cart.totals.subtotal + cart.totals.packaging_fee + benefitDiscount) * 100) / 100;
  return {
    ...cart,
    selected_deal_id: dealId,
    totals: { ...cart.totals, benefit_discount: benefitDiscount, total_before_fulfilment: totalBeforeFulfilment },
  };
}

// Mirrors an item-count/total delta from a single-location mutation into the
// all-carts cache (header badge + "your open carts" list) so both update in the
// same tick instead of the header lagging behind until its own query refetches.
// Drops a cart's row once its item_count reaches 0, matching the backend's own
// "only carts with items" rule for this endpoint. Returns the previous snapshot
// for onError rollback.
function patchAllCartsTotals(qc, locale, slug, { itemDelta = 0, totalDelta = 0 }) {
  const key = keys.cart.all(locale);
  const previous = qc.getQueryData(key);
  qc.setQueryData(key, (current) => {
    if (!current) return current;
    const carts = current.carts
      .map((c) => (c.location_slug === slug
        ? { ...c, item_count: c.item_count + itemDelta, total_before_fulfilment: c.total_before_fulfilment + totalDelta }
        : c))
      .filter((c) => c.item_count > 0);
    return {
      ...current,
      carts,
      total_item_count: Math.max(0, (current.total_item_count ?? 0) + itemDelta),
    };
  });
  return previous;
}

// Every cart route returns the full, current cart — so a plain (non-optimistic)
// mutation just writes that response straight back into the query cache.
function useCartMutation(slug, locale, mutationFn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (cart) => {
      qc.setQueryData(keys.cart.detail(slug, locale), cart);
      // The all-carts list/badge can't be patched from a single-location response —
      // just invalidate it so the header count and "your open carts" list catch up.
      qc.invalidateQueries({ queryKey: ["cart", "all"] });
    },
  });
}

// Only the item-count side is optimistic here (bumped by the request's own
// quantity) — a brand-new line's price isn't known client-side without the
// offer/option data this hook doesn't have, so the all-carts total for this
// location just waits for onSuccess's invalidate like before.
export function useAddCartItem(slug, locale) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => cartService.addItem(slug, body, locale),
    onMutate: async (body) => {
      const previousAllCarts = patchAllCartsTotals(qc, locale, slug, { itemDelta: body.quantity ?? 0 });
      return { previousAllCarts };
    },
    onError: (_err, _body, context) => {
      if (context?.previousAllCarts) qc.setQueryData(keys.cart.all(locale), context.previousAllCarts);
    },
    onSuccess: (cart) => {
      qc.setQueryData(keys.cart.detail(slug, locale), cart);
      qc.invalidateQueries({ queryKey: ["cart", "all"] });
    },
  });
}

// Selecting a Benefit should feel like flipping a radio, not waiting on a round
// trip — recompute the discount/total instantly, roll back on failure, and let
// the all-carts total for this location catch up by the same delta.
export function useSetCartBenefit(slug, locale) {
  const qc = useQueryClient();
  const key = keys.cart.detail(slug, locale);
  return useMutation({
    mutationFn: (dealId) => cartService.setBenefit(slug, dealId, locale),
    onMutate: async (dealId) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData(key);
      let previousAllCarts;
      if (previous) {
        const next = withOptimisticBenefit(previous, dealId);
        qc.setQueryData(key, next);
        previousAllCarts = patchAllCartsTotals(qc, locale, slug, {
          totalDelta: next.totals.total_before_fulfilment - previous.totals.total_before_fulfilment,
        });
      }
      return { previous, previousAllCarts };
    },
    onError: (_err, _dealId, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
      if (context?.previousAllCarts) qc.setQueryData(keys.cart.all(locale), context.previousAllCarts);
    },
    onSuccess: (cart) => {
      qc.setQueryData(key, cart);
      qc.invalidateQueries({ queryKey: ["cart", "all"] });
    },
  });
}

export function useClearCart(slug, locale) {
  return useCartMutation(slug, locale, () => cartService.clear(slug, locale));
}

// Choosing pickup/delivery + a slot only happens once per checkout attempt (via
// the Continue button), not a rapid-fire interaction like the qty stepper or
// benefit toggle — a plain write-through on success is enough here.
export function useSetCartFulfilment(slug, locale) {
  return useCartMutation(slug, locale, (body) => cartService.setFulfilment(slug, body, locale));
}

// Same one-shot pattern as fulfilment — submitted once via a Continue button,
// no need for optimistic display.
export function useSetCartContact(slug, locale) {
  return useCartMutation(slug, locale, (body) => cartService.setContact(slug, body, locale));
}

// Unlike every other cart mutation, this doesn't return the cart shape — it
// returns a Mollie checkout URL, same response shape as the existing pass
// purchase flow (useCheckout.js), so it redirects the same way.
export function useCheckoutCart(slug, locale) {
  return useMutation({
    mutationFn: (body) => cartService.checkout(slug, body, locale),
    onSuccess: ({ checkoutUrl }) => {
      window.location.href = checkoutUrl;
    },
  });
}

// Qty stepper needs to feel instant — patch the cache (both this location's cart
// and the all-carts total) before the request even lands, roll back on failure,
// then let onSuccess reconcile with the server's real (fully-recomputed) totals.
export function useUpdateCartItem(slug, locale) {
  const qc = useQueryClient();
  const key = keys.cart.detail(slug, locale);
  return useMutation({
    mutationFn: ({ itemId, ...body }) => cartService.updateItem(slug, itemId, body, locale),
    onMutate: async ({ itemId, quantity }) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData(key);
      let previousAllCarts;
      if (quantity != null) {
        const current = previous;
        const item = current?.items.find((i) => i.id === itemId);
        qc.setQueryData(key, (data) => withOptimisticQuantity(data ?? current, itemId, quantity));
        if (item) {
          const newLineTotal = item.unit_price * quantity;
          previousAllCarts = patchAllCartsTotals(qc, locale, slug, {
            itemDelta: quantity - item.quantity,
            totalDelta: newLineTotal - item.line_total,
          });
        }
      }
      return { previous, previousAllCarts };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
      if (context?.previousAllCarts) qc.setQueryData(keys.cart.all(locale), context.previousAllCarts);
    },
    onSuccess: (cart) => {
      qc.setQueryData(key, cart);
      qc.invalidateQueries({ queryKey: ["cart", "all"] });
    },
  });
}

export function useRemoveCartItem(slug, locale) {
  const qc = useQueryClient();
  const key = keys.cart.detail(slug, locale);
  return useMutation({
    mutationFn: (itemId) => cartService.removeItem(slug, itemId, locale),
    onMutate: async (itemId) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData(key);
      const item = previous?.items.find((i) => i.id === itemId);
      qc.setQueryData(key, (data) => withOptimisticRemoval(data ?? previous, itemId));
      const previousAllCarts = item
        ? patchAllCartsTotals(qc, locale, slug, { itemDelta: -item.quantity, totalDelta: -item.line_total })
        : undefined;
      return { previous, previousAllCarts };
    },
    onError: (_err, _itemId, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
      if (context?.previousAllCarts) qc.setQueryData(keys.cart.all(locale), context.previousAllCarts);
    },
    onSuccess: (cart) => {
      qc.setQueryData(key, cart);
      qc.invalidateQueries({ queryKey: ["cart", "all"] });
    },
  });
}
