'use client';

/**
 * Likes & Wishlist V3 (1 Dec 2026), page 5 "Deel jouw Wishlist". Private by default: only "Delen via WhatsApp" or "Link kopiëren"
 * activates sharing (the server returns the one active token, or creates it). "Bekijk gedeelde Wishlist" and "Deellink deactiveren"
 * appear only while a link is active; deactivating asks first and invalidates the link server-side (a later share = a new link).
 */
import { useState } from 'react';
import { ChevronRight, Copy, Eye, Link2Off, ShieldCheck, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { useLocalization } from '@/providers/LocalizationProvider';
import { lgCustomerApi } from '@/services/customerApi';
import { sharedWishlistPath } from '@/hooks/useWishlist';
import { ConfirmSheet } from './WishlistDialogs';

function WhatsAppIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.4-.3Z" />
    </svg>
  );
}

export function WishlistShareSheet({ open, onOpenChange, share }) {
  const { t } = useLocalization();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const active = !!share?.active && !!share?.token;
  const urlFor = (token) => `${window.location.origin}${sharedWishlistPath(token)}`;

  async function ensureToken() {
    if (active) return share.token;
    const { data } = await lgCustomerApi.shareWishlist();
    queryClient.setQueryData(['wishlist'], (old) => (old ? { ...old, share: { active: true, token: data.token } } : old));
    queryClient.invalidateQueries({ queryKey: ['wishlist'] });
    return data.token;
  }

  async function shareWhatsApp() {
    if (busy) return;
    // open the window during the tap (pop-up blockers), point it at WhatsApp once the link exists
    const win = active ? null : window.open('', '_blank');
    setBusy(true);
    try {
      const token = await ensureToken();
      const href = `https://wa.me/?text=${encodeURIComponent(t('wl.share.message', 'Have a look at my Wishlist on LocalGifts: {url}').replace('{url}', urlFor(token)))}`;
      if (win) { win.opener = null; win.location.href = href; } else window.open(href, '_blank', 'noopener');
    } catch {
      win?.close();
      toast.error(t('wl.toast.failed', 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (busy) return;
    setBusy(true);
    try {
      const token = await ensureToken();
      await navigator.clipboard.writeText(urlFor(token));
      toast.success(t('wl.share.copied', 'Link copied'));
    } catch {
      toast.error(t('wl.toast.failed', 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function deactivate() {
    setBusy(true);
    try {
      await lgCustomerApi.revokeWishlistShare();
      queryClient.setQueryData(['wishlist'], (old) => (old ? { ...old, share: { active: false, token: null } } : old));
      queryClient.invalidateQueries({ queryKey: ['wishlist'] });
      setConfirmOpen(false);
    } catch {
      toast.error(t('wl.toast.failed', 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  const row = 'flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60';

  return (
    <>
      <Sheet open={open && !confirmOpen} onOpenChange={onOpenChange}>
        {open && (
          <SheetContent data-testid="wishlist-share">
            <div className="flex justify-end px-3 pt-2">
              <button type="button" onClick={() => onOpenChange(false)} aria-label={t('wl.close', 'Close')} className="flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted" data-testid="wishlist-share-close">
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <SheetBody className="space-y-4 px-5 pb-6">
              <div className="text-center">
                <SheetTitle className="text-xl font-bold text-foreground">{t('wl.share.title', 'Share your Wishlist')}</SheetTitle>
                <p className="mt-1 text-sm text-muted-foreground">{t('wl.share.text', 'Let others discover what you would love to receive.')}</p>
              </div>
              <div className="space-y-2">
                <button type="button" onClick={shareWhatsApp} disabled={busy} className={`${row} justify-center bg-[#1f8f4e] text-white hover:bg-[#1a7c43]`} data-testid="wishlist-share-whatsapp">
                  <WhatsAppIcon className="size-5" /> {t('wl.share.whatsapp', 'Share via WhatsApp')}
                </button>
                <button type="button" onClick={copyLink} disabled={busy} className={`${row} justify-center border border-border bg-background text-foreground hover:bg-muted`} data-testid="wishlist-share-copy">
                  <Copy className="size-5" aria-hidden="true" /> {t('wl.share.copy', 'Copy link')}
                </button>
              </div>
              {active && (
                <div className="divide-y divide-border/70 rounded-xl border border-border" data-testid="wishlist-share-active">
                  <a href={sharedWishlistPath(share.token)} target="_blank" rel="noopener noreferrer" className={`${row} rounded-none text-foreground hover:bg-muted`} data-testid="wishlist-share-view">
                    <Eye className="size-5 text-muted-foreground" aria-hidden="true" />
                    <span className="flex-1">{t('wl.share.view', 'View shared Wishlist')}</span>
                    <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
                  </a>
                  <button type="button" onClick={() => setConfirmOpen(true)} disabled={busy} className={`${row} rounded-none text-foreground hover:bg-muted`} data-testid="wishlist-share-deactivate">
                    <Link2Off className="size-5 text-muted-foreground" aria-hidden="true" />
                    <span className="flex-1">{t('wl.share.deactivate', 'Deactivate share link')}</span>
                    <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
                  </button>
                </div>
              )}
              <p className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2.5 text-xs text-muted-foreground" data-testid="wishlist-share-note">
                <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {t('wl.share.note', 'Anyone with the link can view your Wishlist. Your other favorites remain private.')}
              </p>
            </SheetBody>
          </SheetContent>
        )}
      </Sheet>
      <ConfirmSheet
        open={confirmOpen}
        onOpenChange={(o) => { if (!o && !busy) setConfirmOpen(false); }}
        title={t('wl.share.confirm_title', 'Deactivate share link? The current link will no longer work.')}
        confirmLabel={t('wl.share.confirm_ok', 'Deactivate')}
        cancelLabel={t('wl.cancel', 'Cancel')}
        onConfirm={deactivate}
        busy={busy}
        testId="wishlist-deactivate"
      />
    </>
  );
}
