'use client';

/**
 * Review #4 — Live card preview.
 *
 * Shows the sender what the recipient will see FIRST: the same closed-card
 * artwork the receive page opens on (`GiftArt` from RevealScreen, so it can
 * never drift from the real thing). It is driven directly by the
 * Personalise form, so it updates as the sender types: recipient name,
 * sender, message, occasion (the card style follows the occasion exactly
 * as it does for the recipient), and a video message (shown as the same
 * round play button).
 *
 * Preview only: the card is inert (no unwrap, no focus), because unwrapping
 * is a separate action that only the recipient performs after delivery.
 *
 * The Gift and business are NOT part of the recipient's pre-reveal card
 * (they stay hidden until unwrap), so they are shown below it, as sender-only
 * context ("Inside the card").
 *
 * The preview reads the form from its parent — it holds no entries of its
 * own — so opening/closing it on mobile can never lose what was typed.
 */
import { GiftArt, copyFor } from '@/components/reveal/RevealScreen';
import { useLocalization } from '@/providers/LocalizationProvider';

export function GiftCardPreview({ form, gift, senderName, locale, className = '', showTitle = true }) {
  const { t } = useLocalization();
  const copy = copyFor(locale);

  const teaser = {
    recipient_name: (form.recipientName ?? '').trim(),
    sender_name: senderName ?? '',
    personal_message: (form.personalMessage ?? '').trim(),
    video_message_url: form.videoMessageUrl || null,
    occasion: form.occasion || null,
  };
  // Same rule the receive page applies: no name (or just an email) reads as "Someone".
  const displaySender = !teaser.sender_name || teaser.sender_name.includes('@') ? copy.someone : teaser.sender_name;

  const giftTitle = gift?.title_en || gift?.title_nl;
  const businessName = gift?.location?.name;

  return (
    <section aria-label={t('checkout.personalise.preview_title', 'Card preview')} className={className}>
      <div className="mb-2.5">
        {showTitle && <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('checkout.personalise.preview_title', 'Card preview')}</h3>}
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          {teaser.recipient_name
            ? t('checkout.personalise.preview_subtitle_named', 'This is what {name} will see first.').replace('{name}', teaser.recipient_name)
            : t('checkout.personalise.preview_subtitle', 'This is what your recipient will see first.')}
        </p>
      </div>

      <div className="overflow-hidden rounded-3xl bg-linear-to-b from-[#FBF1E6] to-background px-3 pb-5 pt-6 ring-1 ring-black/5">
        {/* `inert`: a preview, not the real card — nothing here can be tapped, focused or unwrapped. */}
        <div inert className="pointer-events-none select-none">
          <GiftArt teaser={teaser} t={copy} displaySender={displaySender} unwrapping={false} onUnwrap={() => {}} onPlayVideo={() => {}} />
        </div>
      </div>

      {giftTitle && (
        <p className="mt-3 text-[13px] text-muted-foreground">
          <span className="font-semibold text-navy">{t('checkout.personalise.preview_inside', 'Inside the card')}: </span>
          {giftTitle}
          {businessName ? ` · ${businessName}` : ''}
        </p>
      )}
      <p className="mt-1 text-xs text-muted-foreground">
        {t('checkout.personalise.preview_note', 'Preview only. Your recipient unwraps the Gift themselves.')}
      </p>
    </section>
  );
}
