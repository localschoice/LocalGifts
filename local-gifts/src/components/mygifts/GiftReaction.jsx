'use client';

/**
 * Review #1 - the recipient's optional reaction. Shown on the received Gift
 * once it has been opened; the sender sees it in their journey. One reaction
 * per Gift: sending again replaces it.
 */
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/providers/LocalizationProvider';
import { lgCustomerApi } from '@/services/customerApi';

const EMOJIS = ['❤️', '😍', '🙏', '🎉', '😊'];

export function GiftReaction({ data }) {
  const { t } = useLocalization();
  const queryClient = useQueryClient();
  const existing = data.reaction;
  const [editing, setEditing] = useState(false);
  const [emoji, setEmoji] = useState(existing?.emoji ?? '');
  const [message, setMessage] = useState(existing?.message ?? '');
  const [busy, setBusy] = useState(false);

  // Only for a Gift someone gave you, and only once you have opened it.
  if (!data.is_gift || data.role !== 'received' || !data.revealed_at) return null;

  async function send() {
    setBusy(true);
    try {
      await lgCustomerApi.reactToGift(data.id, { emoji, message });
      await queryClient.invalidateQueries();
      toast.success(t('reaction.sent', 'Reaction sent'));
      setEditing(false);
    } catch {
      toast.error(t('reaction.error', 'Could not send your reaction. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (existing && !editing) {
    return (
      <section data-testid="reaction-sent" className="rounded-2xl bg-accent p-4 text-sm">
        <p className="font-semibold">{t('reaction.yours', 'Your reaction')}</p>
        <p className="mt-1">{existing.emoji} {existing.message}</p>
        <button type="button" className="mt-2 text-xs font-medium text-primary" onClick={() => setEditing(true)}>
          {t('reaction.change', 'Change')}
        </button>
      </section>
    );
  }

  return (
    <section data-testid="reaction-form" className="space-y-3 rounded-2xl border p-4">
      <div>
        <p className="font-semibold">{t('reaction.title', 'Say thanks')}</p>
        <p className="text-xs text-muted-foreground">{t('reaction.subtitle', 'Optional - the sender will see your reaction.')}</p>
      </div>
      <div className="flex gap-2" role="radiogroup" aria-label={t('reaction.title', 'Say thanks')}>
        {EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            role="radio"
            aria-checked={emoji === e}
            onClick={() => setEmoji(e)}
            className={`flex size-11 items-center justify-center rounded-full text-xl ring-1 transition ${emoji === e ? 'bg-primary/10 ring-primary' : 'bg-background ring-border'}`}
          >
            {e}
          </button>
        ))}
      </div>
      <textarea
        value={message}
        maxLength={280}
        rows={2}
        onChange={(e) => setMessage(e.target.value)}
        placeholder={t('reaction.placeholder', 'Add a short message (optional)')}
        className="w-full rounded-xl border border-border bg-background p-3 text-sm outline-none focus:border-primary"
      />
      <Button className="w-full" disabled={!emoji || busy} onClick={send} data-testid="reaction-send">
        {t('reaction.send', 'Send reaction')}
      </Button>
    </section>
  );
}
