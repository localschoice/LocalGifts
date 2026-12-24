'use client';

/**
 * LocalGifts for Kids phase 2: the child's own lists in child mode (wishes, places, surprise drafts, assigned Gifts), all read through
 * the child-session endpoints (/api/lg/kids/child/*, X-LG-Child-Session). Every query is keyed by the child-session token, so a
 * profile switch never shows the previous child's cached data, and is only enabled while child mode is active (guests and adults
 * never call these endpoints).
 * Saves are idempotent on the server; here a toggle is guarded against double taps and offers Undo on the same screen.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { kidsChildApi } from '@/services/kidsChildApi';
import { customerApiClient } from '@/services/customerApi';
import { useChildMode, useChildSessionToken } from '@/hooks/useChildMode';
import { useLocalization } from '@/providers/LocalizationProvider';
import { readSurpriseDrafts, removeSurpriseDraft } from '@/lib/kids/surpriseDrafts';
import { getKidsRecipient } from '@/lib/kids/give';

export const childKeys = {
  wishes: (token) => ['kids-child', token, 'wishes'],
  places: (token) => ['kids-child', token, 'places'],
  drafts: (token) => ['kids-child', token, 'drafts'],
  gifts: (token, lang) => ['kids-child', token, 'gifts', lang],
  gift: (token, id, lang) => ['kids-child', token, 'gift', id, lang],
};

function useChildList(keyFn, fetcher) {
  const { active } = useChildMode();
  const token = useChildSessionToken();
  return useQuery({
    queryKey: keyFn(token),
    queryFn: () => fetcher().then((r) => r.data?.items ?? []),
    enabled: active && !!token,
    retry: false,
    staleTime: 10_000,
  });
}

export const useChildWishes = () => useChildList(childKeys.wishes, kidsChildApi.wishes);
export const useChildPlaces = () => useChildList(childKeys.places, kidsChildApi.places);
export const useChildDrafts = () => useChildList(childKeys.drafts, kidsChildApi.drafts);
// Assigned Gifts carry their title in one language; `?lang=en` asks the server for the English one.
const langParams = (locale) => (locale === 'en' ? { params: { lang: 'en' } } : undefined);
export function useChildGifts() {
  const { locale } = useLocalization();
  return useChildList((token) => childKeys.gifts(token, locale), () => customerApiClient.get('/api/lg/kids/child/gifts', langParams(locale)));
}

export function useChildGift(instanceId) {
  const { active } = useChildMode();
  const { locale } = useLocalization();
  const token = useChildSessionToken();
  return useQuery({
    queryKey: childKeys.gift(token, instanceId, locale),
    queryFn: () => customerApiClient.get(`/api/lg/kids/child/gifts/${encodeURIComponent(instanceId)}`, langParams(locale)).then((r) => r.data?.gift ?? null),
    enabled: active && !!token && !!instanceId,
    retry: false,
  });
}

/**
 * Add / remove one entry of a child list with Undo. `kind` = 'wishes' | 'places'. Optimistic on the cached list; the server call is
 * idempotent, so a retried request never creates a duplicate.
 */
export function useChildListToggle(kind) {
  const { t } = useLocalization();
  const token = useChildSessionToken();
  const queryClient = useQueryClient();
  const busy = useRef(new Set());
  const runRef = useRef(null);
  const [pendingIds, setPendingIds] = useState(() => new Set());
  const key = kind === 'wishes' ? childKeys.wishes(token) : childKeys.places(token);
  const addCall = kind === 'wishes' ? kidsChildApi.addWish : kidsChildApi.addPlace;
  const removeCall = kind === 'wishes' ? kidsChildApi.removeWish : kidsChildApi.removePlace;
  const fullText = kind === 'wishes' ? t('kidsc.wishes.full', 'Your wish list is full. Remove a wish first.') : t('kidsc.places.full', "You've saved lots of places already. Remove one first.");

  const run = useCallback(async (id, on, { item, addedText, removedText, undo = true } = {}) => {
    if (!id || busy.current.has(id)) return false;
    busy.current.add(id);
    setPendingIds((s) => new Set(s).add(id));
    const previous = queryClient.getQueryData(key);
    queryClient.setQueryData(key, (old = []) => (on ? (old.some((x) => x.id === id) ? old : [...(item ? [item] : []), ...old]) : old.filter((x) => x.id !== id)));
    try {
      if (on) await addCall(id); else await removeCall(id);
      const text = on ? addedText : removedText;
      if (text) {
        toast.success(text, undo ? { action: { label: t('kids.common.undo', 'Undo'), onClick: () => { runRef.current?.(id, !on, { item, undo: false }); } } } : undefined);
      }
      return true;
    } catch (err) {
      queryClient.setQueryData(key, previous);
      if (err?.response?.status === 409) toast.error(fullText);
      // invalid_gift / invalid_location: not something a child can save for themselves (e.g. a display-only Give Gift)
      else if (err?.response?.status === 400) toast.error(t('kids.common.unavailable', "This isn't available right now."));
      else toast.error(t('kids.common.error', 'Something went wrong. Let’s try again.'));
      return false;
    } finally {
      busy.current.delete(id);
      setPendingIds((s) => { const n = new Set(s); n.delete(id); return n; });
      queryClient.invalidateQueries({ queryKey: key });
    }
  }, [queryClient, key, addCall, removeCall, t, fullText]);
  useEffect(() => { runRef.current = run; }, [run]);

  return { run, pendingIds };
}

/** Save (or update) a surprise draft for this child. Returns the draft or null; shows a toast on failure. */
/** The server accepts a whole amount from 1 to 1000 euro; anything else is left out (the adult chooses the amount at checkout). */
export const validDraftAmount = (cents) => (Number.isInteger(cents) && cents >= 100 && cents <= 100000 ? cents : null);

export function useSaveChildDraft() {
  const { t } = useLocalization();
  const token = useChildSessionToken();
  const queryClient = useQueryClient();
  return useCallback(async ({ giftId, amountCents = null, draftId = null }) => {
    const recipient = getKidsRecipient();
    const body = {
      kind: 'surprise',
      gift_id: giftId,
      ...(validDraftAmount(amountCents) != null ? { amount_cents: validDraftAmount(amountCents) } : {}),
      ...(recipient ? { recipient_key: recipient } : {}),
    };
    try {
      const res = draftId
        ? await kidsChildApi.updateDraft(draftId, { amount_cents: body.amount_cents ?? null, ...(recipient ? { recipient_key: recipient } : {}) })
        : await kidsChildApi.createDraft(body);
      queryClient.invalidateQueries({ queryKey: childKeys.drafts(token) });
      return res.data?.draft ?? res.data ?? null;
    } catch (err) {
      if (err?.response?.status === 409) toast.error(t('kidsc.surprise.full', "You've saved lots of ideas already. Tidy one up in My creations first."));
      else toast.error(t('kids.common.error', 'Something went wrong. Let’s try again.'));
      return null;
    }
  }, [queryClient, token, t]);
}

// One migration per page load at a time, shared by every screen that asks for it.
let migrating = null;

/**
 * Brief 1.2 + phase 1: surprises a visitor saved on this device ("Bewaar voor later", lib/kids/surpriseDrafts.js) move into the child's
 * server drafts on the first child-mode load, then leave the device. Idempotent: a local draft whose Gift already has a server draft is
 * only removed locally (no duplicate), each local draft is removed right after its own successful save, and a full list (409) stops
 * the move with the rest kept on the device.
 */
export async function migrateLocalDrafts() {
  if (migrating) return migrating;
  const local = readSurpriseDrafts();
  if (!local.length) return false;
  migrating = (async () => {
    let moved = false;
    try {
      const existing = (await kidsChildApi.drafts()).data?.items ?? [];
      const onServer = new Set(existing.filter((d) => d.kind === 'surprise').map((d) => d.gift_id));
      for (const d of local) {
        if (onServer.has(d.gift_id)) { removeSurpriseDraft(d.gift_id); continue; }
        try {
          await kidsChildApi.createDraft({ kind: 'surprise', gift_id: d.gift_id, ...(validDraftAmount(d.amount_cents) != null ? { amount_cents: d.amount_cents } : {}) });
          onServer.add(d.gift_id);
          removeSurpriseDraft(d.gift_id);
          moved = true;
        } catch (err) {
          const status = err?.response?.status;
          if (status === 409) break; // list full: keep the rest on the device
          if (status === 400 || status === 404) removeSurpriseDraft(d.gift_id); // invalid_gift: not (or no longer) a Kids Gift
        }
      }
    } catch { /* the list could not be read: try again on the next load */ }
    return moved;
  })();
  try { return await migrating; } finally { migrating = null; }
}

export function useMigrateLocalDrafts() {
  const { active } = useChildMode();
  const token = useChildSessionToken();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!active || !token) return;
    let alive = true;
    migrateLocalDrafts().then((moved) => {
      if (alive && moved) queryClient.invalidateQueries({ queryKey: childKeys.drafts(token) });
    });
    return () => { alive = false; };
  }, [active, token, queryClient]);
}

/**
 * The single personal module (P01 / P05): a Gift still to unwrap, else an unfinished surprise, else nothing. Birthday sits between the
 * two in the brief and arrives with the birthday hub (phase 3).
 */
export function useChildPersonalModule() {
  const gifts = useChildGifts();
  const drafts = useChildDrafts();
  useMigrateLocalDrafts();
  const unopened = (gifts.data ?? []).find((g) => g.status === 'unopened') ?? null;
  const draft = (drafts.data ?? []).find((d) => d.status === 'draft' && d.gift && d.gift.available !== false) ?? null;
  if (unopened) return { type: 'gift', gift: unopened };
  if (draft) return { type: 'draft', draft };
  return null;
}
