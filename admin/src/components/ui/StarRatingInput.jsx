"use client";

import { useState } from "react";
import { Star } from "lucide-react";

export default function StarRatingInput({ value = 0, onChange }) {
  const [hovered, setHovered] = useState(0);
  const display = hovered || value;

  return (
    <div className="flex items-center gap-0.5" onMouseLeave={() => setHovered(0)}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          onClick={() => onChange(star === value ? 0 : star)}
          onMouseEnter={() => setHovered(star)}
          className="cursor-pointer rounded p-1 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
          aria-label={`${star} star${star !== 1 ? "s" : ""}`}
        >
          <Star
            size={20}
            strokeWidth={1.5}
            className={display >= star ? "text-gold" : "text-muted-fg/30"}
            fill={display >= star ? "currentColor" : "none"}
          />
        </button>
      ))}
      <span className="ml-2 text-xs text-muted-fg tabular-nums w-12">
        {value > 0 ? `${value} / 5` : "Not rated"}
      </span>
    </div>
  );
}
