/**
 * The ONE set of category colours (Discover's own, 26 Oct - 20 Nov 2026), shared by Discover, the Home category cards (client 24 Nov
 * 2026, "Homepage category colours") and the brand pages. Keys are the gift-category slugs.
 *   on     selected Discover tile        tint   soft background (+ hover)     icon   illustration / icon accent
 *   chip   removable filter tag          border / solid  subcategory chips    arrow  round arrow button on a soft card
 * Full class strings on purpose: Tailwind only generates classes it can read literally in the source.
 */
export const CATEGORY_COLORS = {
  shops: { on: 'bg-[#D62828]', tint: 'bg-[#FDECEC] hover:bg-[#FBE0E0]', icon: 'text-[#D62828]', chip: 'bg-[#FDECEC] text-[#B42020]', border: 'border-[#D62828]', solid: 'border-[#D62828] bg-[#D62828]', arrow: 'bg-[#F8D3D3] text-[#B42020]' },
  eat_drink: { on: 'bg-[#087B40]', tint: 'bg-[#E7F4EC] hover:bg-[#DAEEE2]', icon: 'text-[#087B40]', chip: 'bg-[#E7F4EC] text-[#066332]', border: 'border-[#087B40]', solid: 'border-[#087B40] bg-[#087B40]', arrow: 'bg-[#CDE8D8] text-[#066332]' },
  experiences: { on: 'bg-gradient-to-b from-[#E96B00] to-[#C75200] [text-shadow:0_1px_1px_rgba(0,0,0,.25)]', tint: 'bg-[#FFF0E3] hover:bg-[#FFE6D2]', icon: 'text-[#E96B00]', chip: 'bg-[#FFF0E3] text-[#A84500]', border: 'border-[#E96B00]', solid: 'border-[#C75200] bg-[#C75200]', arrow: 'bg-[#FFDCBE] text-[#A84500]' },
  services_care: { on: 'bg-[#0875B5]', tint: 'bg-[#E6F1F9] hover:bg-[#D9EAF6]', icon: 'text-[#0875B5]', chip: 'bg-[#E6F1F9] text-[#065D90]', border: 'border-[#0875B5]', solid: 'border-[#0875B5] bg-[#0875B5]', arrow: 'bg-[#CBE1F1] text-[#065D90]' },
};
export const DEFAULT_CATEGORY_COLOR = { on: 'bg-primary', tint: 'bg-[#FFF8F8] hover:bg-[#FFF1F1]', icon: 'text-primary', chip: 'bg-accent text-accent-foreground', border: 'border-primary', solid: 'border-primary bg-primary', arrow: 'bg-primary/10 text-navy' };
export const categoryColor = (giftCategory) => CATEGORY_COLORS[giftCategory] ?? DEFAULT_CATEGORY_COLOR;

/**
 * Ontdek accents (client brief 1 Dec 2026, #7): one accent per category for its icon, selected state and subcategories on Ontdek and in
 * the filter panel. Selected = 1 px accent border + 9% accent mixed with the page background, dark label; see DiscoverShell.jsx.
 */
export const CATEGORY_ACCENTS = { shops: '#FF1744', groceries: '#FF1744', eat_drink: '#57CE00', experiences: '#FF7800', services_care: '#00A8EF', services: '#00A8EF' };
export const categoryAccent = (giftCategory) => CATEGORY_ACCENTS[giftCategory] ?? '#EC0005';
