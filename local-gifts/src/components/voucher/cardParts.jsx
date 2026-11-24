/** Pieces shared by both card sides. `u` converts a mockup pixel (on the 1600-wide canvas) to container units. */
export const u = (px) => `${(px / 16).toFixed(3)}cqw`;

export const GOLD = 'linear-gradient(90deg,#b8862b 0%,#f0d283 45%,#c9972f 100%)';

/** The gold outline gift from the approved cards. */
export function GiftIcon({ color = '#e2b84e', style }) {
  return (
    <svg viewBox="0 0 136 156" fill="none" stroke={color} strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" style={style} aria-hidden="true" focusable="false">
      <path d="M68 44C60 22 44 6 30 8c-12 2-14 16-6 24 8 7 28 11 44 12Z" />
      <path d="M68 44c8-22 24-38 38-36 12 2 14 16 6 24-8 7-28 11-44 12Z" />
      <rect x="6" y="46" width="124" height="30" rx="4" />
      <path d="M16 76v68a6 6 0 0 0 6 6h92a6 6 0 0 0 6-6V76" />
      <path d="M68 46v104" />
    </svg>
  );
}

/** A status marker, used on the front and in place of the QR on the back. */
export function StatusPill({ label, palette, style }) {
  return (
    <span className="lg-card-abs lg-card-bold" style={{ background: palette.button, color: palette.buttonInk, borderRadius: u(40), padding: `${u(10)} ${u(28)}`, fontSize: u(30), letterSpacing: '0.04em', ...style }}>
      {label}
    </span>
  );
}

/**
 * Onboarding placeholder for the QR block: a fixed pattern, not an encoded QR, so it cannot scan to anything. The real QR is always a
 * server-generated image of an opaque token.
 */
export function PlaceholderQr({ color = '#111' }) {
  const size = 25;
  const inFinder = (x, y) => (x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16);
  const cells = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!inFinder(x, y) && (x * 7 + y * 13 + x * y) % 5 < 2) cells.push(`M${x} ${y}h1v1h-1z`);
    }
  }
  const finder = (x, y) => `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z`;
  return (
    <svg viewBox="0 0 25 25" style={{ width: '100%', height: '100%' }} aria-hidden="true" focusable="false">
      <path d={`${cells.join('')}${finder(0, 0)}${finder(18, 0)}${finder(0, 18)}`} fill={color} fillRule="evenodd" />
    </svg>
  );
}
