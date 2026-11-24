/**
 * Who sent a received Gift, for My Gifts (Review 16 Oct: "for received Gifts, clearly show who sent the Gift").
 * The sender's name is `buyer_name` on the gift instance. When the sender typed no name checkout stores their e-mail address there;
 * an e-mail address is never shown to the recipient (the reveal page treats it the same way), so that case reads "From someone".
 */
export function giftSenderName(gift) {
  const name = typeof gift?.buyer_name === 'string' ? gift.buyer_name.trim() : '';
  return name && !name.includes('@') ? name : null;
}

/** The "From Alex" / "From someone" line, or null when this Gift was not sent by somebody else. */
export function giftSenderLine(gift, t) {
  if (!gift || gift.role !== 'received' || gift.is_gift === false) return null;
  const name = giftSenderName(gift);
  return name ? `${t('mygifts.from_name', 'From')} ${name}` : t('mygifts.from_someone', 'From someone');
}
