'use client';

/**
 * Client answer 12 (19 Nov 2026): "Leaving the Gift Maker - show a warning only when unsaved changes exist, with options to stay or leave
 * without saving."
 *
 * Mounted on each Gift Maker step with that step's `collect()` (its current, unvalidated form values). A change exists when the draft
 * payload (the same `buildDraftPayload` the draft save sends) differs from where this run started: the loaded Gift when editing
 * (`baseline`, taken once from the loaded form), or an empty form for a new Gift (choosing Value/Offer alone is not a change).
 *   - any link that leaves /business/gifts/create (the header back arrow included) asks first; moving between the steps never does;
 *   - closing or reloading the page gets the browser's own "leave site?" prompt;
 *   - "Leave without saving" clears this run and goes on; "Stay" keeps everything as it is.
 */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useGiftWizardStore } from '@/stores/giftWizardStore';
import { buildDraftPayload } from '@/lib/giftPayload';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

const MAKER_PATH = '/business/gifts/create';

function payloadJson(type, details, rules) {
  try { return JSON.stringify(buildDraftPayload({ type, details: details ?? {}, rules: rules ?? {} })); } catch { return null; }
}

export function giftMakerHasChanges(current = {}) {
  const s = useGiftWizardStore.getState();
  const type = current.type ?? s.type;
  const now = payloadJson(type, current.details ?? s.details, current.rules ?? s.rules);
  if (now == null) return false;
  if (s.baseline != null) return now !== s.baseline;
  return !s.editingGiftId && now !== payloadJson(type, {}, {});
}

export function GiftMakerLeaveGuard({ collect, ready = true }) {
  const { t } = useBusinessLocalization();
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState(null);
  const collectRef = useRef(collect);
  const leftRef = useRef(false);
  useEffect(() => { collectRef.current = collect; });
  // "Leave without saving" clears this run only once the step has really been left: clearing first re-renders the step, whose own
  // guards would then keep the merchant in the Gift Maker (same reason as SaveGiftDraftButton).
  useEffect(() => () => { if (leftRef.current) useGiftWizardStore.getState().reset(); }, []);

  // Remember where this run started, once, after the form holds its first values: the loaded Gift when editing, or the untouched form
  // (with its own default values) for a brand-new Gift. A run that already has unsaved input in the store keeps comparing to empty.
  useEffect(() => {
    if (!ready) return undefined;
    const id = setTimeout(() => {
      const s = useGiftWizardStore.getState();
      const fresh = !Object.keys(s.details ?? {}).length && !Object.keys(s.rules ?? {}).length;
      if (s.baseline != null || (!s.editingGiftId && !fresh)) return;
      const c = collectRef.current?.() ?? {};
      s.setBaseline(payloadJson(c.type ?? s.type, c.details ?? s.details, c.rules ?? s.rules));
    }, 0);
    return () => clearTimeout(id);
  }, [ready]);

  useEffect(() => {
    const dirty = () => giftMakerHasChanges(collectRef.current?.() ?? {});
    const onBeforeUnload = (e) => { if (!leftRef.current && dirty()) { e.preventDefault(); e.returnValue = ''; } };
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest?.('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname.startsWith(MAKER_PATH)) return;
      if (leftRef.current || !dirty()) return;
      e.preventDefault();
      e.stopPropagation();
      setPendingHref(url.pathname + url.search + url.hash);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => { window.removeEventListener('beforeunload', onBeforeUnload); document.removeEventListener('click', onClick, true); };
  }, []);

  if (!pendingHref) return null;
  const leave = () => {
    const href = pendingHref;
    leftRef.current = true;
    setPendingHref(null);
    router.push(href);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" data-testid="gift-maker-leave">
      <div role="alertdialog" aria-modal="true" aria-labelledby="gift-maker-leave-title" aria-describedby="gift-maker-leave-text" className="w-full max-w-sm rounded-2xl bg-background p-5 shadow-xl">
        <h2 id="gift-maker-leave-title" className="text-lg font-bold text-navy">{t('v2.leave.title', 'Leave without saving?')}</h2>
        <p id="gift-maker-leave-text" className="mt-1.5 text-sm text-muted-foreground">{t('v2.leave.text', 'You have changes that are not saved yet. If you leave now, they will be lost.')}</p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          <button type="button" autoFocus onClick={() => setPendingHref(null)} data-testid="gift-maker-stay" className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-primary px-4 text-[15px] font-semibold text-primary-foreground hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">{t('v2.leave.stay', 'Stay')}</button>
          <button type="button" onClick={leave} data-testid="gift-maker-leave-confirm" className="flex min-h-12 flex-1 items-center justify-center rounded-xl border border-border bg-background px-4 text-[15px] font-semibold text-destructive hover:bg-destructive/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{t('v2.leave.leave', 'Leave without saving')}</button>
        </div>
      </div>
    </div>
  );
}
