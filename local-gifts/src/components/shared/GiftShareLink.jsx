'use client';

/**
 * #52 update, delivery method "Share yourself": the Gift's unique link, with Copy link, the device's share sheet and
 * WhatsApp / SMS shortcuts. Used on the purchase confirmation and on the sender's Given detail. Sharing here is NOT proof
 * of delivery or of the recipient opening it; the Gift's own status says that.
 */
import { useState } from 'react';
import { Check, Copy, Link2, Mail, MessageSquare, Share2 } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

const btn = 'flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-border bg-background text-sm font-semibold text-navy transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

export function GiftShareLink({ token, recipientName, className = '' }) {
  const { t } = useLocalization();
  const [copied, setCopied] = useState(false);
  if (!token) return null;

  // The origin is where the gift was bought, so the link is right on production, a test site or localhost.
  const url = `${typeof window !== 'undefined' ? window.location.origin : ''}/gifts/reveal/${token}`;
  const name = recipientName || '';
  const message = t('share.message', 'Hi {name}! I have a gift for you on LocalGifts. Open it here: {url}')
    .replace('{name}', name)
    .replace('{url}', url)
    .replace('Hi !', 'Hi!');
  const text = encodeURIComponent(message);
  const emailSubject = encodeURIComponent(t('share.email_subject', 'A gift for you on LocalGifts'));
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // clipboard blocked: fall back to a temporary field
      const el = document.createElement('textarea');
      el.value = url;
      document.body.appendChild(el);
      el.select();
      try { document.execCommand('copy'); } catch { /* nothing more to try */ }
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function nativeShare() {
    try {
      await navigator.share({ title: 'LocalGifts', text: message.replace(url, '').trim(), url });
    } catch { /* cancelled by the person: nothing to do */ }
  }

  return (
    <section data-testid="gift-share-link" className={`rounded-2xl border border-primary/20 bg-accent/50 p-4 ${className}`}>
      <h3 className="flex items-center gap-2 text-sm font-bold text-navy">
        <Link2 className="size-4 text-primary" aria-hidden="true" />
        {t('share.title', 'Share your gift')}
      </h3>
      <p className="mt-0.5 text-xs text-muted-foreground">{t('share.hint', 'This link is unique to this gift. Send it to the person you are giving it to.')}</p>
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2">
        <span className="min-w-0 flex-1 truncate text-[13px] text-navy" data-testid="gift-share-url">{url}</span>
        <button type="button" onClick={copy} data-testid="gift-share-copy" className="flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
          {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
          <span aria-live="polite">{copied ? t('share.copied', 'Copied') : t('share.copy', 'Copy link')}</span>
        </button>
      </div>
      <div className="mt-2 flex gap-2">
        {canNativeShare && (
          <button type="button" onClick={nativeShare} data-testid="gift-share-native" className={btn}>
            <Share2 className="size-5 text-navy" aria-hidden="true" />
            {t('share.share', 'Share')}
          </button>
        )}
        <a href={`https://wa.me/?text=${text}`} target="_blank" rel="noopener noreferrer" data-testid="gift-share-whatsapp" className={btn}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/whatsapp-color-svgrepo-com.svg" alt="" width={20} height={20} className="size-5" />
          WhatsApp
        </a>
        <a href={`mailto:?subject=${emailSubject}&body=${text}`} data-testid="gift-share-email" className={btn}>
          <Mail className="size-5 text-navy" aria-hidden="true" />
          {t('share.email', 'Email')}
        </a>
        <a href={`sms:?&body=${text}`} data-testid="gift-share-sms" className={btn}>
          <MessageSquare className="size-5 text-navy" aria-hidden="true" />
          SMS
        </a>
      </div>
    </section>
  );
}
