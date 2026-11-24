/**
 * Visual themes of the Gift Card templates (LocalGifts 1.0 section 6). The template's `theme` key (Admin data) selects one; the art is
 * drawn here with gradients + large soft icons. Sold Gifts on the older cards keep these themes for good, so they stay.
 *
 * A1: the 15 cards with clean art are laid out by CARD_ART below; their a1_* theme key only names them.
 */
import { Cake, TreePine, PartyPopper, Heart, HandHeart, HeartHandshake, Sprout, Gift, Sparkles, Star, Snowflake, Flower2, Sun, Music } from 'lucide-react';

export const GIFT_CARD_THEMES = {
  birthday: { from: '#FF5E98', to: '#FF9A5A', glow: '#FFD1B0', icons: [Cake, PartyPopper, Gift, Star] },
  holidays: { from: '#0B4F3A', to: '#1E8E5A', glow: '#F5D77A', icons: [TreePine, Snowflake, Gift, Star] },
  celebrate: { from: '#6D28D9', to: '#DB2777', glow: '#F5B8E1', icons: [PartyPopper, Sparkles, Music, Star] },
  love: { from: '#9F1239', to: '#F43F5E', glow: '#FFC2CC', icons: [Heart, Flower2, Sparkles, Heart] },
  thank_you: { from: '#B45309', to: '#F59E0B', glow: '#FFE2A3', icons: [HandHeart, Sun, Flower2, Star] },
  support: { from: '#4338CA', to: '#60A5FA', glow: '#C7D2FE', icons: [HeartHandshake, Sparkles, Heart, Star] },
  new_beginning: { from: '#0F766E', to: '#34D399', glow: '#BBF7D0', icons: [Sprout, Sun, Sparkles, Star] },
  just_because: { from: '#0284C7', to: '#38BDF8', glow: '#BAE6FD', icons: [Gift, Sparkles, Sun, Heart] },
  graphite: { from: '#27272A', to: '#52525B', glow: '#E4E4E7', icons: [Gift, Sparkles, Star, Heart] },
  ivory_gold: { from: '#C9A24B', to: '#F3E3B0', glow: '#FFF8E1', icons: [Sparkles, Star, Gift, Heart] },
  festive: { from: '#B91C1C', to: '#F59E0B', glow: '#FDE68A', icons: [PartyPopper, Sparkles, Music, Star] },
  playful: { from: '#7C3AED', to: '#22D3EE', glow: '#E9D5FF', icons: [Gift, PartyPopper, Sun, Heart] },
  neutral: { from: '#18181B', to: '#3F3F46', glow: '#D4273A', icons: [Gift, Sparkles, Star, Heart] },
};

const DARK_PANEL = { panel: 'rgba(8, 16, 28, 0.6)', box: '#0F1824', btnInk: '#1B1B1B' };
const LIGHT_PANEL = { panel: 'rgba(255, 255, 255, 0.45)', box: '#FFFBF5', btnInk: '#FFFFFF' };

/**
 * A1 typography over the clean art, per art version and card. Colours and positions are measured from the client's filled examples; they are the
 * overlay only, the art itself holds no text.
 *   y       vertical centre of the front text block, % of the card height
 *   w       width of the front text area, % of the card width (narrower where decoration comes in from the side)
 *   scale   title size against the default
 *   title / rule   front ink and the thin line above the subtitle
 *   heading / body inside inks. body is the darker front ink on light cards: the examples' lighter ink is below AA contrast at reading size.
 *   btn     "View your gift" button
 */
export const CARD_ART = {
  'a1-v1': {
    CARD01: { y: 50.5, w: 72, weight: 600, scale: 1.08, bg: '#0E121B', title: '#F2D5A3', rule: '#EDD6AE', heading: '#EFDEC3', body: '#EFDEC3', btn: '#EDD6AE', ...DARK_PANEL },
    CARD02: { y: 50.8, w: 70, weight: 400, bg: '#FDF6E6', title: '#876020', rule: '#A57D39', heading: '#98702D', body: '#7A561C', btn: '#A57D39', ...LIGHT_PANEL },
    CARD03: { y: 51.8, w: 56, weight: 400, bg: '#FEEEF4', title: '#7B2645', rule: '#B45170', heading: '#9E3156', body: '#7B2645', btn: '#B45170', ...LIGHT_PANEL },
    CARD04: { y: 48.3, w: 70, weight: 600, bg: '#FFF6EF', title: '#14534C', rule: '#4C9083', heading: '#207566', body: '#14534C', btn: '#2A7460', ...LIGHT_PANEL },
    CARD05: { y: 48, w: 70, weight: 400, bg: '#FDE6F0', title: '#913E61', rule: '#CA7894', heading: '#A74C73', body: '#913E61', btn: '#A74C73', ...LIGHT_PANEL },
    CARD06: { y: 32.4, w: 62, weight: 400, bg: '#FAEDD6', title: '#755332', rule: '#9A7444', heading: '#815F3A', body: '#6B4A2A', btn: '#9A7444', ...LIGHT_PANEL },
    CARD07: { y: 49.9, w: 62, weight: 400, bg: '#F4FEE9', title: '#327148', rule: '#589966', heading: '#488E56', body: '#2B6340', btn: '#3F7E52', ...LIGHT_PANEL },
    CARD08: { y: 52.8, w: 66, weight: 400, bg: '#F9DCC6', title: '#704A48', rule: '#A46B57', heading: '#8A5A52', body: '#6A4442', btn: '#A46B57', ...LIGHT_PANEL },
    CARD09: { y: 51.5, w: 62, weight: 400, bg: '#FCF7EB', title: '#464C3A', rule: '#7B8C68', heading: '#59694A', body: '#464C3A', btn: '#6D7D5C', ...LIGHT_PANEL },
    CARD10: { y: 55, w: 60, weight: 400, bg: '#00453C', title: '#F1D4A5', rule: '#EACFA0', heading: '#EFDEC3', body: '#EFDEC3', btn: '#EACFA0', ...DARK_PANEL, panel: 'rgba(2, 40, 34, 0.7)', box: '#093730' },
    CARD11: { y: 48.5, w: 62, weight: 400, bg: '#161617', title: '#D4B47A', rule: '#E3C896', heading: '#EFDEC3', body: '#EFDEC3', btn: '#E3C896', ...DARK_PANEL, panel: 'rgba(18, 18, 20, 0.6)', box: '#141416', top: 21, bottom: 19 },
    CARD12: { y: 52.4, w: 70, weight: 400, bg: '#0D2F4B', title: '#F1E8D4', rule: '#47768D', heading: '#255273', body: '#255273', btn: '#47768D', ...LIGHT_PANEL },
    CARD13: { y: 53, w: 66, weight: 600, bg: '#2A0C10', title: '#F0D6CC', rule: '#B15A61', heading: '#8D3440', body: '#8D3440', btn: '#B15A61', ...LIGHT_PANEL },
    CARD14: { y: 51.4, w: 70, weight: 400, bg: '#123A5C', title: '#E8EDF0', rule: '#6790AA', heading: '#2A6283', body: '#2A6283', btn: '#4F7D9C', ...LIGHT_PANEL },
    // Inside: the example's gold ink is unreadable on this pale spread, so CARD15 uses a navy from its own cover.
    CARD15: { y: 53, w: 56, weight: 400, bg: '#123E74', title: '#E6D6AC', rule: '#DFCDAB', heading: '#1F4478', body: '#1F4478', btn: '#1F4478', ...LIGHT_PANEL },
  },
};

export const cardArtFor = (artVersion, code) => CARD_ART[artVersion]?.[code] ?? null;

export const themeFor = (key) => GIFT_CARD_THEMES[key] ?? GIFT_CARD_THEMES.neutral;
