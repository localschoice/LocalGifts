/**
 * Gift Calendar colours (client brief 26 Nov 2026): one colour per kind of entry, the same in the month view, the date details and the list.
 *   Personal occasion  red   #C52222
 *   Annual occasion    gold  #D69B32   (holidays and the customer's own annual occasions)
 *   Standalone Gift    blue  #3985C6 while unopened, green #38966C once opened
 * Literal class names (not built at runtime) so Tailwind generates them.
 */
export const CAL_HEX = { personal: '#C52222', annual: '#D69B32', unopened: '#3985C6', opened: '#38966C' };

const KIND = {
  personal: { dot: 'bg-[#C52222]', text: 'text-[#C52222]', bg: 'bg-[#C52222]/10', ring: 'ring-[#C52222]/20', ringStrong: 'ring-[#C52222]/40' },
  annual: { dot: 'bg-[#D69B32]', text: 'text-[#A9741B]', bg: 'bg-[#D69B32]/15', ring: 'ring-[#D69B32]/25', ringStrong: 'ring-[#D69B32]/45' },
  unopened: { dot: 'bg-[#3985C6]', text: 'text-[#2F6FA6]', bg: 'bg-[#3985C6]/10', ring: 'ring-[#3985C6]/20', ringStrong: 'ring-[#3985C6]/40' },
  opened: { dot: 'bg-[#38966C]', text: 'text-[#2E7D59]', bg: 'bg-[#38966C]/10', ring: 'ring-[#38966C]/20', ringStrong: 'ring-[#38966C]/40' },
};

/** "annual" for a holiday or the customer's own annual occasion (scope from the API), else "personal". */
export function momentKind(moment) {
  return moment?.type === 'holiday' || moment?.scope === 'annual' ? 'annual' : 'personal';
}

/** @param {{type: string, scope?: string}} moment */
export function colorForMoment(moment) {
  return KIND[momentKind(moment)];
}

/** A Gift's colour: green once opened, blue before. */
export function colorForGift(gift) {
  return gift?.opened ? KIND.opened : KIND.unopened;
}
