"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VIBE_THEME } from "./storyUi";

/**
 * Static approximation of the customer-app Wrapped player (the real player
 * lives in the customer app). Shows Hook, Story, Twist, Gift reveal (with a
 * SAMPLE gift card) and, when the story has Together text, Together.
 */
export default function SlidePreview({ vibeKey, text }) {
  const [i, setI] = useState(0);
  const [accent, soft] = VIBE_THEME[vibeKey] ?? ["#334155", "#e2e8f0"];
  const hasTogether = !!text.together_text?.trim();
  const slides = [
    { key: "hook", label: "1 Hook", body: text.hook },
    { key: "story", label: "2 Story", body: text.story },
    { key: "twist", label: "3 Twist", body: text.twist },
    { key: "reveal", label: "4 Gift reveal", body: text.reveal_lead },
    ...(hasTogether ? [{ key: "together", label: "5 Together", body: text.together_text }] : []),
  ];
  const idx = Math.min(i, slides.length - 1);
  const slide = slides[idx];

  return (
    <div className="mx-auto w-full max-w-[260px]" data-testid="slide-preview">
      <div
        className="relative flex aspect-[9/16] flex-col overflow-hidden rounded-[2rem] border-[6px] border-charcoal shadow-md"
        style={{ background: `linear-gradient(160deg, ${soft}, #ffffff)` }}
      >
        <div className="flex gap-1 px-4 pt-4">
          {slides.map((s, n) => (
            <span key={s.key} className="h-1 flex-1 rounded-full" style={{ background: n <= idx ? accent : `${accent}33` }} />
          ))}
        </div>
        <div className="flex flex-1 flex-col justify-center gap-3 overflow-y-auto px-5 py-4" data-testid={`slide-${slide.key}`}>
          <p className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: accent }}>{slide.label}</p>
          {slide.body?.trim() ? (
            <p className={`whitespace-pre-line leading-snug ${slide.key === "hook" ? "text-lg font-bold" : "text-[13px]"}`} style={{ color: "#1a1a1a" }}>
              {slide.body}
            </p>
          ) : (
            <p className="text-sm italic text-muted-fg">No text yet</p>
          )}
          {slide.key === "reveal" && (
            <div className="mt-1 rounded-xl border bg-white p-3 shadow-sm" style={{ borderColor: `${accent}55` }}>
              <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-muted-fg">Sample gift card</p>
              <div className="flex items-center gap-2">
                <div className="flex size-9 items-center justify-center rounded-lg" style={{ background: soft, color: accent }}><Gift size={18} /></div>
                <div>
                  <p className="text-xs font-semibold text-charcoal">Dinner for Two</p>
                  <p className="text-[10px] text-muted-fg">Sample Business, Amsterdam</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-center gap-3">
        <Button type="button" variant="outline" size="icon" onClick={() => setI(Math.max(0, idx - 1))} disabled={idx === 0} aria-label="Previous slide">
          <ChevronLeft size={16} />
        </Button>
        <span className="text-xs text-muted-fg">{idx + 1} / {slides.length}</span>
        <Button type="button" variant="outline" size="icon" onClick={() => setI(Math.min(slides.length - 1, idx + 1))} disabled={idx === slides.length - 1} aria-label="Next slide">
          <ChevronRight size={16} />
        </Button>
      </div>
      <p className="mt-2 text-center text-[11px] text-muted-fg">
        Static approximation. The real player lives in the customer app. A video slide, if the sender adds one, always comes last.
      </p>
    </div>
  );
}
