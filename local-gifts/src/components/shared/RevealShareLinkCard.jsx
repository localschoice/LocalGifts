'use client';

/**
 * Self Receive + Gift Reveal (client brief 23 Nov 2026, section 10): the buyer keeps the redeemable Gift and gets this SEPARATE link to show
 * or share. It opens /reveal-share/<token>, which only plays the Gift Reveal (the server never sends the QR code, Gift code or ownership
 * through it). Shown on the thank-you page and on the buyer's own Gift.
 */
import { useState } from 'react';
import { Share2, Copy, Check, Sparkles, MailCheck } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

export function revealShareUrl(token) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/reveal-share/${encodeURIComponent(token)}`;
}

/**
 * @param props.delivery  30 Nov 2026 (brief 02): the Reveal email of a Receive Yourself purchase, { recipient_name, sent_at, opened_at }
 *                        (name only, never the address); shows "Gemaild naar {name} · Geopend".
 */
export function RevealShareLinkCard({ token, className = '', delivery = null }) {
  const { t } = useLocalization();
  const [copied, setCopied] = useState(false);
  if (!token) return null;
  const url = revealShareUrl(token);

  async function copy() {
    try { await navigator.clipboard.writeText(url); } catch {
      const el = document.createElement('textarea');
      el.value = url; document.body.appendChild(el); el.select();
      try { document.execCommand('copy'); } catch { /* nothing more to try */ }
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  async function share() {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try { await navigator.share({ title: t('pf.share.title', 'Share your Gift Reveal'), url }); } catch { /* cancelled */ }
      return;
    }
    await copy();
  }

  return (
    <section className={`rounded-2xl border border-primary/20 bg-accent/40 p-4 ${className}`} data-testid="reveal-share-card" data-url={url}>
      <h2 className="flex items-center gap-2 text-[15px] font-extrabold text-navy"><Sparkles className="size-4.5 text-primary" aria-hidden="true" />{t('pf.share.title', 'Share your Gift Reveal')}</h2>
      <p className="mt-1 text-[13px] leading-snug text-navy/75">{t('pf.share.body', 'Let others discover what you have arranged. This link only shows the Gift Reveal: the QR code and Gift code stay with you.')}</p>
      {delivery?.recipient_name && delivery.sent_at && (
        <p className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold text-navy" data-testid="reveal-share-delivery">
          <MailCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{t('srv.share_sent', 'Emailed to {name}').replace('{name}', delivery.recipient_name)}{delivery.opened_at ? ` · ${t('srv.share_opened', 'Opened')}` : ''}</span>
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={share} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" data-testid="reveal-share-share">
          <Share2 className="size-4" aria-hidden="true" />{t('pf.share.share', 'Share')}
        </button>
        <button type="button" onClick={copy} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-background text-sm font-bold text-navy hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="reveal-share-copy">
          {copied ? <Check className="size-4 text-emerald-600" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          <span aria-live="polite">{copied ? t('pf.share.copied', 'Link copied') : t('pf.share.copy', 'Copy link')}</span>
        </button>
      </div>
    </section>
  );
}
