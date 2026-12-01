'use client';

/**
 * Invite V1 "Delen": one shareable link, WhatsApp and copy link (no QR code, no app or login needed). The link preview (card image, title,
 * organiser) comes from the invitation page's metadata + Open Graph image (app/(customer)/invite/[token]).
 */
import { useState } from 'react';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { inviteUrl, whatsappUrl } from '@/lib/invite/model';

export function InviteSharePanel({ invite, t, compact = false }) {
  const [copied, setCopied] = useState(false);
  const url = inviteUrl(invite.token);
  const text = `${t('inv.share.message', '{title}: you’re invited! Open your invitation:').replace('{title}', invite.title)} ${url}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success(t('inv.share.copied', 'Link copied'));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t('inv.share.copy', 'Copy link'), url); // clipboard blocked: let the person copy it by hand
    }
  }
  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'} data-testid="invite-share">
      <Button className="h-12 w-full rounded-xl bg-[#25D366] text-base font-semibold text-white hover:bg-[#1fbe5b]" render={<a href={whatsappUrl(text)} target="_blank" rel="noopener noreferrer" data-testid="invite-share-whatsapp" />} nativeButton={false}>
        <MessageCircle className="size-5" aria-hidden="true" />{t('inv.share.whatsapp', 'Share via WhatsApp')}
      </Button>
      <Button variant="outline" className="h-12 w-full rounded-xl text-base font-semibold" onClick={copy} data-testid="invite-share-copy">
        {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
        {copied ? t('inv.share.copied', 'Link copied') : t('inv.share.copy', 'Copy link')}
      </Button>
      <p className="break-all text-center text-xs text-muted-foreground" data-testid="invite-share-url">{url}</p>
    </div>
  );
}
