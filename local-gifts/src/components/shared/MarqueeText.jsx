'use client';

/**
 * MarqueeText — direct user request: a location label showing the real
 * reverse-geocoded address ("Kruisweg 70, 2011 LE Haarlem") is often too
 * long for the compact pills/rows it renders in — `truncate`'s ellipsis
 * silently cuts off exactly the information the address was added to
 * show. Auto-slides the text left, pauses, slides back, instead — only
 * when it's genuinely too long to fit (measured via `scrollWidth` vs the
 * container's `clientWidth`), so a short label ("Haarlem") never animates
 * for no reason, and re-measures on resize/text change.
 *
 * Pure CSS animation (`@keyframes marquee-slide`, globals.css) — no
 * animation library needed for a single sliding span.
 */
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export function MarqueeText({ text, className }) {
  const containerRef = useRef(null);
  const textRef = useRef(null);
  const [distance, setDistance] = useState(0);

  useEffect(() => {
    function measure() {
      const container = containerRef.current;
      const el = textRef.current;
      if (!container || !el) return;
      const overflow = el.scrollWidth - container.clientWidth;
      setDistance(overflow > 0 ? overflow : 0);
    }
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [text]);

  const overflowing = distance > 0;

  return (
    <span ref={containerRef} className={cn('block min-w-0 overflow-hidden', className)}>
      <span
        ref={textRef}
        className={overflowing ? 'inline-block w-max whitespace-nowrap will-change-transform animate-marquee-slide' : 'block truncate'}
        style={overflowing ? { '--marquee-distance': `-${distance}px` } : undefined}
      >
        {text}
      </span>
    </span>
  );
}
