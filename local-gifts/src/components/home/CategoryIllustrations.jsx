/**
 * Home "Browse by category" illustrations (client 24 Nov 2026, "Homepage category colours" mockup).
 * Flat inline SVGs, one per gift category, drawn on a 160 x 96 canvas that matches the card's inner
 * panel, so they scale crisply at any size. Colours follow the shared category colours
 * (`src/lib/categoryColors.js`): shops #D62828, eat_drink #087B40, experiences #E96B00,
 * services_care #0875B5.
 */
import { useId } from 'react';

const VIEW_BOX = '0 0 160 96';

function Shops({ id }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-bag`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#DE3434" />
          <stop offset="1" stopColor="#B81F1F" />
        </linearGradient>
        <linearGradient id={`${id}-box`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FAEBCB" />
          <stop offset="1" stopColor="#F1DCAE" />
        </linearGradient>
      </defs>
      <ellipse cx="83" cy="80.5" rx="54" ry="6" fill="#F3CFD1" opacity="0.75" />
      {/* bag handles (back one first) */}
      <path d="M62.8 30.4 C62 14 83.5 6 83 28.4" fill="none" stroke="#3E1616" strokeWidth="1.7" strokeLinecap="round" />
      {/* bag: side panel, front, top rim */}
      <path d="M41.5 79.5 L48.6 30.4 L53.7 31.4 L58.7 82 Z" fill="#A11B1B" />
      <path d="M53.7 31.4 L100.2 27.3 L101.4 80.5 L58.7 82 Z" fill={`url(#${id}-bag)`} />
      <path d="M53.7 31.4 L100.2 27.3 L100.3 30.2 L54 34.2 Z" fill="#9E1A1A" opacity="0.55" />
      <path d="M57 36 L59.5 79" stroke="#EE5A5A" strokeWidth="1.4" strokeLinecap="round" opacity="0.55" />
      <path d="M66.8 36.5 C65.5 18 87.5 10 86 34.4" fill="none" stroke="#4A1A1A" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="66.8" cy="36.6" r="1.2" fill="#3E1616" />
      <circle cx="86" cy="34.5" r="1.2" fill="#3E1616" />
      {/* gift box: body front + right, lid front + right + top */}
      <path d="M81.5 63 H105.5 V84.5 H81.5 Z" fill={`url(#${id}-box)`} />
      <path d="M105.5 63 L126.4 61.8 L126 82.5 L105.5 84.5 Z" fill="#E7CB92" />
      <path d="M81.5 63.2 H105.5 V65.4 H81.5 Z M105.5 63 L126.4 61.8 V63.8 L105.5 65.2 Z" fill="#D9B97C" opacity="0.6" />
      <path d="M80.2 55.6 L101 50.6 L128 54.2 L106.4 56.4 Z" fill="#FBF0D6" />
      <path d="M80.2 55.6 H106.4 V64 H80.2 Z" fill="#F7E4BC" />
      <path d="M106.4 56.4 L128 54.2 V62.4 L106.4 64 Z" fill="#EBD199" />
      {/* ribbon */}
      <path d="M91.4 55.6 H96 V84.5 H91.4 Z" fill="#D62828" />
      <path d="M115.2 55.2 L118.8 54.8 V82.9 L115.2 83.3 Z" fill="#B81F1F" />
      <path d="M91.4 55.6 L112.2 50.9 L117 51.5 L96 55.6 Z" fill="#E03636" />
      <path d="M103.2 53.2 L106.4 52.6 L120.2 54.5 L116.8 55 Z" fill="#E03636" />
      {/* bow */}
      <g transform="translate(104.7 52) scale(1.3) translate(-104.7 -51.6)">
        <path d="M104.6 51.6 C100 52.4 91.6 51.4 89.8 47.6 C88.2 44 91.4 41.2 95 42.4 C99.4 43.8 103 48 104.6 51.6 Z" fill="#E63131" stroke="#A51C1C" strokeWidth="0.45" />
        <path d="M104.8 51.6 C109.6 52.4 118.2 51.2 119.8 47.2 C121.2 43.6 117.8 41 114.2 42.4 C110 44 106.4 48 104.8 51.6 Z" fill="#E63131" stroke="#A51C1C" strokeWidth="0.45" />
        <path d="M104 50.8 C100.2 47.6 96.6 45.2 93.2 45.2 C96.4 46.8 100.4 49.4 104 50.8 Z" fill="#9E1A1A" opacity="0.55" />
        <path d="M105.4 50.8 C109.2 47.6 112.8 45.2 116.2 45.2 C113 46.8 109 49.4 105.4 50.8 Z" fill="#9E1A1A" opacity="0.55" />
        <ellipse cx="104.7" cy="51.2" rx="3" ry="2.5" fill="#C42222" />
        <path d="M91.2 45.4 C91.6 43.6 93.4 43 95 43.6" fill="none" stroke="#F27A7A" strokeWidth="0.9" strokeLinecap="round" opacity="0.85" />
        <path d="M114.6 43.6 C116.4 43.2 118.4 44 118.6 45.6" fill="none" stroke="#F27A7A" strokeWidth="0.9" strokeLinecap="round" opacity="0.85" />
      </g>
    </>
  );
}

function EatDrink({ id }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#EDEDED" />
          <stop offset="0.5" stopColor="#F7F7F7" />
          <stop offset="1" stopColor="#E2E2E2" />
        </linearGradient>
        <linearGradient id={`${id}-wine`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E8323A" />
          <stop offset="1" stopColor="#D62828" />
        </linearGradient>
      </defs>
      <ellipse cx="80.5" cy="79.5" rx="52" ry="6.5" fill="#D3EBDB" opacity="0.85" />
      {/* fork */}
      <g fill="#14A04C">
        <rect x="49.6" y="20" width="2.5" height="15" rx="1.25" />
        <rect x="55" y="20" width="2.5" height="15" rx="1.25" />
        <rect x="60.4" y="20" width="2.5" height="15" rx="1.25" />
        <path d="M49.6 32 H62.9 V36.5 C62.9 40 61 42 59.4 43.2 V79 Q59.4 81.4 56.3 81.4 Q53.2 81.4 53.2 79 V43.2 C51.5 42 49.6 40 49.6 36.5 Z" />
      </g>
      <path d="M54.6 45 V78.6" stroke="#3CBE6E" strokeWidth="1" strokeLinecap="round" opacity="0.7" />
      {/* knife */}
      <path d="M68.6 44 C68.6 28 71.6 18 77.2 18 C79 18 79.6 19.5 79.6 23 V78.6 Q79.6 81.4 75.6 81.4 Q71.6 81.4 71.6 78.6 V62.5 L70 61 Q68.6 59.6 68.6 56 Z" fill="#0A7A3E" />
      <path d="M71.2 52 C71 36 72.6 24 76.4 20.6" fill="none" stroke="#2D9A5E" strokeWidth="1" strokeLinecap="round" opacity="0.7" />
      {/* wine glass */}
      <path d="M88.6 20.4 H111 C112.2 25 112.8 30 112.8 34.5 C112.8 45.5 107.2 52.2 100 52.2 C92.8 52.2 87 45.5 87 34.5 C87 30 87.6 25 88.6 20.4 Z" fill={`url(#${id}-glass)`} stroke="#D6D6D6" strokeWidth="0.6" />
      <path d="M87.7 33.6 H112.1 C112.1 44.6 106.8 50.8 100 50.8 C93.2 50.8 87.7 44.6 87.7 33.6 Z" fill={`url(#${id}-wine)`} />
      <path d="M87.7 33.6 H112.1 V35 H87.7 Z" fill="#F15A60" opacity="0.7" />
      <path d="M90.4 23.4 C89.8 26 89.6 29 89.7 31.6" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" opacity="0.9" />
      <rect x="98.9" y="51.6" width="2.2" height="25" fill="#CFCFCF" />
      <ellipse cx="100" cy="77.6" rx="11" ry="2.4" fill="#C4C4C4" />
      <ellipse cx="100" cy="77" rx="9.5" ry="1.3" fill="#D9D9D9" />
    </>
  );
}

/** Ticket outline centred on 0,0: 68 x 34, rounded corners and a half-round notch on each short side. */
const TICKET_PATH =
  'M-31 -17 H31 Q34 -17 34 -14 V-4.5 A4.5 4.5 0 0 0 34 4.5 V14 Q34 17 31 17 H-31 Q-34 17 -34 14 V4.5 A4.5 4.5 0 0 0 -34 -4.5 V-14 Q-34 -17 -31 -17 Z';

/** Five-point star path of the given outer radius, centred on 0,0. */
function starPath(r) {
  const inner = r * 0.45;
  const pts = Array.from({ length: 10 }, (_, i) => {
    const rad = i % 2 === 0 ? r : inner;
    const a = (-90 + i * 36) * (Math.PI / 180);
    return `${(Math.cos(a) * rad).toFixed(2)} ${(Math.sin(a) * rad).toFixed(2)}`;
  });
  return `M${pts.join(' L')} Z`;
}

function Experiences({ id }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-ticket`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F5871F" />
          <stop offset="1" stopColor="#EC6F0E" />
        </linearGradient>
      </defs>
      <ellipse cx="69.5" cy="78" rx="38" ry="6" fill="#F6DDC6" opacity="0.9" />
      {/* back ticket */}
      <g transform="translate(99 37) rotate(-24)">
        <path d={TICKET_PATH} fill="#FAD1A8" />
      </g>
      {/* front ticket */}
      <g transform="translate(77.5 49) rotate(-19)">
        <path d={TICKET_PATH} fill="#C24E00" opacity="0.18" transform="translate(1.2 1.6)" />
        <path d={TICKET_PATH} fill={`url(#${id}-ticket)`} />
        <path d="M-19 -13 V13" stroke="#FFFFFF" strokeWidth="1.4" strokeDasharray="3.4 2.6" strokeLinecap="round" />
        <path d={starPath(9)} fill="#FFFFFF" transform="translate(5 0.5) rotate(8)" />
      </g>
      {/* burst lines */}
      <g stroke="#F07B1A" strokeWidth="2" strokeLinecap="round">
        <path d="M48.6 18.8 L56.4 25.4" />
        <path d="M64.4 9.6 L65.6 19" />
        <path d="M123.6 59.2 H133.2" />
        <path d="M117.6 66.4 L125.4 73.2" />
      </g>
    </>
  );
}

function ServicesCare({ id }) {
  // Redrawn 25 Nov 2026 from the client's "Homepage category colours" mockup: ONE folded light-blue towel (two layers of the same
  // towel, navy band with its rolled end) in front of a light-blue pump bottle, lotus on the right.
  return (
    <>
      <defs>
        <linearGradient id={`${id}-bottle`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0B9AD2" />
          <stop offset="0.55" stopColor="#0EA6DC" />
          <stop offset="1" stopColor="#0A93CC" />
        </linearGradient>
        <linearGradient id={`${id}-towel`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E9F4FC" />
          <stop offset="1" stopColor="#DDEEFA" />
        </linearGradient>
      </defs>
      <ellipse cx="68" cy="75.4" rx="47" ry="4.8" fill="#C9D9E4" opacity="0.7" />
      {/* pump bottle: nozzle, stem, collar, body */}
      <path d="M85.4 12.6 Q85 11.6 86.2 11.6 H102.6 Q103.6 11.6 103.6 12.6 V14.2 Q103.6 15.2 102.6 15.2 H87.4 Q86.6 15.2 86.4 16 L86 17 Q85.6 17.8 85 17.2 Q84.6 16.6 84.8 15.6 Z" fill="#06274B" />
      <rect x="98.8" y="14.6" width="2.8" height="7" fill="#06274B" />
      <path d="M93.6 23.4 Q93.6 21 96 21 H103.2 Q105.4 21 105.4 23.4 V29.4 H93.6 Z" fill="#06274B" />
      <path d="M86.2 37 Q86.2 28.8 94.4 28.8 H105.2 Q113.4 28.8 113.4 37 V72.2 Q113.4 74.4 111.2 74.4 H88.4 Q86.2 74.4 86.2 72.2 Z" fill={`url(#${id}-bottle)`} />
      {/* the towel: bottom layer, then the top layer folded over it */}
      <path d="M36.4 51.6 H92 Q97.4 51.6 97.4 57 V71 Q97.4 75.4 93 75.4 H36.4 Q30.2 75.4 30.2 69.2 V57.8 Q30.2 51.6 36.4 51.6 Z" fill={`url(#${id}-towel)`} />
      <path d="M41.6 36.2 H90.4 Q97.4 36.2 97.4 43.2 V54.8 H36.4 V41.4 Q36.4 36.2 41.6 36.2 Z" fill={`url(#${id}-towel)`} />
      <path d="M36.4 54.8 H97.2" stroke="#C6DCEC" strokeWidth="0.7" />
      <path d="M40.6 37.4 H90" stroke="#FFFFFF" strokeWidth="0.9" strokeLinecap="round" opacity="0.9" />
      <path d="M71.8 51.3 A6.5 6.5 0 0 1 71.8 64.3" fill="none" stroke="#A9C5D9" strokeWidth="1" strokeLinecap="round" />
      <g stroke="#0B4E7C" strokeWidth="1.3" strokeLinecap="round">
        <path d="M40.4 51.3 H71.8" />
        <path d="M41.4 64.3 H71.8" />
      </g>
      {/* lotus */}
      <g stroke="#FFFFFF" strokeWidth="0.9" strokeLinejoin="round">
        <path d="M122 77.6 C114 78.4 104 75.4 101.4 70 C109.6 67.6 117.6 71.4 122 77.6 Z" fill="#109CD9" />
        <path d="M122 77.6 C130 78.4 140 75.6 142.4 70.6 C134.2 68 126.4 71.6 122 77.6 Z" fill="#109CD9" />
        <path d="M122 77.6 C114.6 76.4 108 68 107.6 56.4 C115.4 59.4 120.8 67 122 77.6 Z" fill="#22AEE6" />
        <path d="M122 77.6 C129.4 76.4 136 68.6 136.2 57 C128.4 59.8 123.2 67.4 122 77.6 Z" fill="#22AEE6" />
        <path d="M122 52.6 C127.4 59 128.6 70.4 122 77.6 C115.4 70.4 116.6 59 122 52.6 Z" fill="#3BB9EB" />
      </g>
    </>
  );
}

const ILLUSTRATIONS = {
  shops: Shops,
  eat_drink: EatDrink,
  experiences: Experiences,
  services_care: ServicesCare,
};

export const hasCategoryIllustration = (category) => Object.prototype.hasOwnProperty.call(ILLUSTRATIONS, category);

export function CategoryIllustration({ category, className }) {
  const rawId = useId();
  const Art = ILLUSTRATIONS[category];
  if (!Art) return null;
  const id = `ci${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg
      viewBox={VIEW_BOX}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      role="presentation"
      focusable="false"
      className={className}
      data-testid="home-category-illustration"
      data-category={category}
    >
      <Art id={id} />
    </svg>
  );
}

export default CategoryIllustration;
