/**
 * Likes & Wishlist V3 (1 Dec 2026): the Wishlist icon, a normal gift box drawn at the same size and stroke as lucide's Heart.
 * Inactive: outline in the current text colour. Active: solid (current colour, LG red) with a white ribbon.
 */
export function GiftBoxIcon({ active = false, className = '', strokeWidth = 1.8 }) {
  const ribbon = active ? '#ffffff' : 'currentColor';
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" focusable="false" data-active={active ? 'true' : 'false'}>
      {/* bow */}
      <path d="M12 7.5C10.6 4.2 7.4 3.4 7 5.6c-.3 1.5 2.1 1.9 5 1.9Z" fill={active ? 'currentColor' : 'none'} />
      <path d="M12 7.5c1.4-3.3 4.6-4.1 5-1.9.3 1.5-2.1 1.9-5 1.9Z" fill={active ? 'currentColor' : 'none'} />
      {/* lid + box */}
      <rect x="3" y="7.5" width="18" height="4" rx="1" fill={active ? 'currentColor' : 'none'} />
      <path d="M4.6 11.5v8a1.5 1.5 0 0 0 1.5 1.5h11.8a1.5 1.5 0 0 0 1.5-1.5v-8" fill={active ? 'currentColor' : 'none'} />
      {/* ribbon */}
      <path d="M12 8.2V20.3" stroke={ribbon} />
      {active && <path d="M4.2 11.5h15.6" stroke={ribbon} strokeWidth={strokeWidth * 0.75} />}
    </svg>
  );
}
