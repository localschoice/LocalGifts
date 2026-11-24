'use client';

/**
 * Gift Wrapped 2.0 - the story player. ONE renderer for the buyer's preview and the recipient's reveal: it only ever draws the
 * immutable story snapshot it is given (`story`), so what was previewed is exactly what is opened (Master Document §4.4).
 *
 *  - Slides follow `story.slides`: Standard = hook, emotion, buildup, reveal (the Gift appears on slide 4);
 *    Together = hook, emotion, reveal (slide 3), together_twist (slide 4), finale (slide 5).
 *  - The story is one native, snap-scrolling page. The person scrolls (or taps Next / Back, or uses the arrow keys) and each
 *    section's content glides in from the sides, linked to the scroll position (Anime.js `onScroll`). Nothing advances on its own,
 *    nothing plays sound by itself: the video starts only when tapped.
 *  - Spoiler rule: a section is only added to the page once the person has reached the one before it, so the Gift (slide 4 / 3)
 *    is never in the page, let alone on screen, early. "Skip" is the person's own choice to jump to the end.
 *  - Reduced motion is respected: no Anime.js at all, plain stacked sections. The "Preview" label shows only in preview mode.
 *  - The Gift content (title, merchant, validity, conditions) comes from the verified snapshot, never from the browser.
 *    Wording stays accurate: Value is described as spendable credit, an Offer as a fixed arrangement.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Clock, Gift, MapPin, Heart, HeartHandshake, PartyPopper, Smile, Sparkles, Compass, Gem, Sun, CloudSun, Play, RotateCcw, X, Users, AlertCircle, Coffee, Zap, Flower2, Rocket, Video, MessageCircleHeart } from 'lucide-react';
import { VIBE_THEME, vibeCopy, playerCopy, isV3Story } from '@/lib/wrappedCopy';
import { formatEuro } from '@/lib/formatCustomer';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';

const ICONS = { heart: Heart, 'heart-handshake': HeartHandshake, 'party-popper': PartyPopper, smile: Smile, sparkles: Sparkles, compass: Compass, gem: Gem, sun: Sun, 'cloud-sun': CloudSun, coffee: Coffee, zap: Zap, flower: Flower2, rocket: Rocket };

// Story text is multi-paragraph: keep the author's line breaks (blank line = new paragraph, single break = line break).
function Paragraphs({ text, className = '' }) {
  const paras = String(text ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return paras.map((p, i) => <Fx key={i} as="p" from={i % 2 ? 'right' : 'left'} className={`whitespace-pre-line ${className}`}>{p}</Fx>);
}

const TARGET = 'min-h-11 min-w-11'; // 44px minimum touch target

function formatDate(iso, locale) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(locale === 'en' ? 'en-GB' : 'nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * One animated piece of a section. `from` is the side it glides in from (left | right | up | zoom); `split` also splits the text into
 * words that rise in one after another. The motion itself is attached by StorySection, so this is just a marked element.
 */
function Fx({ as: Tag = 'div', from = 'up', split = false, className = '', children, ...rest }) {
  return <Tag data-fx="" data-from={from} data-split={split ? '' : undefined} className={className} {...rest}>{children}</Tag>;
}

// A hand-drawn underline that draws itself (Anime.js svg.createDrawable) under a headline.
function Squiggle() {
  return (
    <svg data-draw="" aria-hidden="true" viewBox="0 0 160 12" className="mx-auto h-3 w-40 text-white/80" fill="none">
      <path d="M3 7 C 22 1, 38 1, 56 6 S 92 11, 110 6 S 140 1, 157 6" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function SlideShell({ children }) {
  return <div className="m-auto flex w-full max-w-md flex-col items-center gap-3 px-6 py-5 text-center text-white">{children}</div>;
}

function VibeIcon({ vibe }) {
  const Icon = ICONS[VIBE_THEME[vibe]?.icon] ?? Heart;
  return (
    <Fx from="zoom" className="flex size-24 items-center justify-center rounded-full bg-white/15 backdrop-blur-sm">
      <Icon className="size-16 text-white" strokeWidth={1.5} aria-hidden="true" />
    </Fx>
  );
}

function VideoBlock({ video, c }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!video?.url) return null;
  if (failed) {
    return (
      <p role="alert" className="flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-sm">
        <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
        {c.videoError}
      </p>
    );
  }
  return playing ? (
    <video
      src={video.url}
      controls
      playsInline
      autoPlay // started by the person's own tap on "Play video" (never on its own)
      onError={() => setFailed(true)}
      className="max-h-56 w-full rounded-2xl bg-black"
      data-testid="wrapped-video"
    />
  ) : (
    <button type="button" onClick={() => setPlaying(true)} data-testid="wrapped-play-video" className={`${TARGET} inline-flex items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-bold text-neutral-900 shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2`}>
      <Play className="size-4 fill-neutral-900" aria-hidden="true" />
      {c.playVideo}
    </button>
  );
}

function RevealSlide({ story, c, locale, lead = null }) {
  const g = story.gift ?? {};
  const [imageFailed, setImageFailed] = useState(false); // no empty grey box when a photo cannot be loaded
  const title = locale === 'en' ? g.title_en || g.title_nl : g.title_nl || g.title_en;
  const conditions = locale === 'en' ? g.conditions_en || g.conditions_nl : g.conditions_nl || g.conditions_en;
  const isValue = g.type === 'value';
  const hasImage = g.image_url && !imageFailed;
  const validity = g.end_date ? c.validUntil(formatDate(g.end_date, locale)) : g.validity_days ? c.validDays(g.validity_days) : null;
  return (
    <SlideShell>
      {lead && <Fx as="p" from="left" className="whitespace-pre-line text-lg font-bold leading-snug" data-testid="wrapped-reveal-lead">{lead}</Fx>}
      <Fx from="zoom" className="relative w-full overflow-hidden rounded-3xl shadow-2xl ring-1 ring-white/30">
        {hasImage ? (
          <div className="relative h-[20vh] max-h-44 min-h-24 w-full bg-white/10">
            <Image src={g.image_url} alt="" fill sizes="448px" className="object-cover" unoptimized loading="eager" onError={() => setImageFailed(true)} />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
            <Sparkles className="absolute right-3 top-3 size-5 text-white/90" aria-hidden="true" />
          </div>
        ) : (
          <div className="flex h-20 w-full items-center justify-center bg-white/15"><Gift className="size-10" strokeWidth={1.4} aria-hidden="true" /></div>
        )}
      </Fx>
      <Fx as="h2" from="left" split className="text-2xl font-extrabold leading-tight drop-shadow-sm sm:text-3xl" data-testid="wrapped-gift-title">{title}</Fx>
      {g.merchant?.name && (
        <Fx as="p" from="right" className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3.5 py-1.5 text-sm font-semibold">
          <MapPin className="size-4" aria-hidden="true" />
          <span>{c.giftFor(g.merchant.name)}{g.merchant.city ? `, ${g.merchant.city}` : ''}</span>
        </Fx>
      )}
      {isValue && g.value_cents != null && (
        <Fx as="p" from="left" className="rounded-2xl bg-white px-5 py-2 text-xl font-extrabold text-neutral-900 shadow-lg">{c.credit(formatEuro(g.value_cents))}</Fx>
      )}
      {Array.isArray(g.inclusions) && g.inclusions.length > 0 && (
        <Fx from="right" className="w-full text-left">
          <p className="mb-1.5 text-center text-xs font-bold uppercase tracking-widest opacity-80">{c.includes}</p>
          <ul className="flex flex-wrap justify-center gap-2">
            {g.inclusions.map((item) => (
              <li key={item} className="flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-sm"><Check className="size-3.5 shrink-0" aria-hidden="true" />{item}</li>
            ))}
          </ul>
        </Fx>
      )}
      <Fx as="p" from="left" className="max-w-xs text-sm opacity-90">{isValue ? c.creditNote : c.offerNote}</Fx>
      {validity && (
        <Fx as="p" from="right" className="inline-flex items-center gap-1.5 text-sm font-semibold opacity-95"><Clock className="size-4" aria-hidden="true" />{validity}</Fx>
      )}
      {conditions && (
        <Fx as="p" from="up" className="no-scrollbar max-h-16 w-full overflow-y-auto rounded-2xl bg-black/15 px-4 py-2 text-xs opacity-90"><span className="font-semibold">{c.conditions}:</span> {conditions}</Fx>
      )}
    </SlideShell>
  );
}

// Wrapped 3.0 (`template_version: "wrapped-3.0.0"`): the text comes from the snapshot's own story (story.*), never from VIBE_COPY.
// Slides: hook, story, twist, reveal (always 4th), together?, video? (always last). The sender's message sits on the story slide
// as its own card; the video has its own final slide.
function renderV3Slide(kind, { story, c, locale }) {
  const s = story.story ?? {};
  const sender = story.sender_name;
  const recipient = story.recipient_name;
  switch (kind) {
    case 'hook':
      return (
        <SlideShell>
          <VibeIcon vibe={story.vibe_key} />
          <Fx as="p" from="left" className="text-sm font-semibold uppercase tracking-widest opacity-80">{recipient ? c.for(recipient) : c.forYou}</Fx>
          <Fx as="h2" from="right" split className="whitespace-pre-line text-3xl font-extrabold leading-tight" data-testid="wrapped-hook">{s.hook}</Fx>
          <Fx from="up"><Squiggle /></Fx>
          {sender && <Fx as="p" from="left" className="text-base opacity-90">{c.from(sender)}</Fx>}
        </SlideShell>
      );
    case 'story':
      return (
        <SlideShell>
          <div className="flex w-full flex-col gap-3 text-lg leading-relaxed" data-testid="wrapped-story-text">
            <Paragraphs text={s.story} />
          </div>
          {story.message && (
            <Fx from="up" className="w-full rounded-2xl bg-white/15 p-4 text-left" data-testid="wrapped-message-card">
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest opacity-85">
                <MessageCircleHeart className="size-4" aria-hidden="true" />
                {c.senderMessage(sender)}
              </p>
              <p className="whitespace-pre-wrap break-words text-base leading-relaxed" data-testid="wrapped-message">{story.message}</p>
            </Fx>
          )}
        </SlideShell>
      );
    case 'twist':
      return (
        <SlideShell>
          <Fx as="h2" from="left" split className="whitespace-pre-line text-2xl font-bold leading-snug" data-testid="wrapped-twist">{s.twist}</Fx>
          <Fx from="up"><Squiggle /></Fx>
        </SlideShell>
      );
    case 'reveal':
      return <RevealSlide story={story} c={c} locale={locale} lead={s.reveal_lead} />;
    case 'together': {
      const tg = story.together ?? {};
      const terms = locale === 'en' ? tg.terms_en || tg.terms_nl : tg.terms_nl || tg.terms_en;
      return (
        <SlideShell>
          <Fx from="zoom" className="flex size-20 items-center justify-center rounded-full bg-white/15"><Users className="size-10" aria-hidden="true" /></Fx>
          <Paragraphs text={tg.text} className="text-xl font-bold leading-snug" />
          {terms && <Fx as="p" from="right" className="rounded-xl bg-white/15 p-3 text-xs"><span className="font-semibold">{c.togetherTerms}:</span> {terms}</Fx>}
          <Fx as="p" from="left" className="text-xs opacity-75" data-testid="wrapped-together-note">{c.togetherNote}</Fx>
        </SlideShell>
      );
    }
    case 'video':
      return (
        <SlideShell>
          <Fx from="zoom" className="flex size-16 items-center justify-center rounded-full bg-white/15"><Video className="size-8" aria-hidden="true" /></Fx>
          <Fx as="h2" from="right" split className="text-2xl font-extrabold leading-tight">{sender ? c.videoLabel(sender) : c.videoTitle}</Fx>
          <Fx from="left" className="w-full"><VideoBlock video={story.video} c={c} /></Fx>
        </SlideShell>
      );
    default:
      return null;
  }
}

function renderSlide(kind, ctx) {
  return isV3Story(ctx.story) ? renderV3Slide(kind, ctx) : renderLegacySlide(kind, ctx);
}

// LEGACY (wrapped-2.0.0 and older): unchanged vibe-copy slides. Old purchased gifts keep exactly this experience.
function renderLegacySlide(kind, { story, c, locale }) {
  const copy = vibeCopy(story.vibe_key, locale);
  const recipient = story.recipient_name;
  const sender = story.sender_name;
  switch (kind) {
    case 'hook':
      return (
        <SlideShell>
          <VibeIcon vibe={story.vibe_key} />
          <Fx as="p" from="left" className="text-sm font-semibold uppercase tracking-widest opacity-80">{recipient ? c.for(recipient) : c.forYou}</Fx>
          <Fx as="h2" from="right" split className="text-3xl font-extrabold leading-tight">{copy.hook}</Fx>
          <Fx from="up"><Squiggle /></Fx>
          {sender && <Fx as="p" from="left" className="text-base opacity-90">{c.from(sender)}</Fx>}
        </SlideShell>
      );
    case 'emotion':
      return (
        <SlideShell>
          <Fx as="p" from="left" className="text-sm font-semibold uppercase tracking-widest opacity-80">{sender ? c.from(sender) : c.messageLabel}</Fx>
          {story.message ? (
            <Fx as="blockquote" from="right" className="no-scrollbar max-h-[42vh] w-full overflow-y-auto whitespace-pre-wrap break-words rounded-2xl bg-white/15 p-5 text-lg leading-relaxed" data-testid="wrapped-message">
              {story.message}
            </Fx>
          ) : !story.video ? (
            <Fx as="p" from="right" split className="text-xl font-semibold">{copy.emotionEmpty}</Fx>
          ) : null}
          {story.video && <Fx from="left" className="w-full"><VideoBlock video={story.video} c={c} /></Fx>}
        </SlideShell>
      );
    case 'buildup':
      return (
        <SlideShell>
          <VibeIcon vibe={story.vibe_key} />
          <Fx as="h2" from="left" split className="text-2xl font-bold leading-snug">{copy.buildup}</Fx>
        </SlideShell>
      );
    case 'reveal':
      return <RevealSlide story={story} c={c} locale={locale} />;
    case 'together_twist': {
      const terms = locale === 'en' ? story.together?.terms_en || story.together?.terms_nl : story.together?.terms_nl || story.together?.terms_en;
      return (
        <SlideShell>
          <Fx from="zoom" className="flex size-20 items-center justify-center rounded-full bg-white/15"><Users className="size-10" aria-hidden="true" /></Fx>
          <Fx as="h2" from="right" split className="text-3xl font-extrabold leading-tight" data-testid="wrapped-together-title">{sender ? c.togetherTitle(sender) : c.togetherTitleNoSender}</Fx>
          <Fx as="p" from="left" className="text-base opacity-90">{c.togetherBody}</Fx>
          {terms && <Fx as="p" from="right" className="rounded-xl bg-white/15 p-3 text-xs"><span className="font-semibold">{c.togetherTerms}:</span> {terms}</Fx>}
          <Fx as="p" from="left" className="text-xs opacity-75">{c.togetherNote}</Fx>
        </SlideShell>
      );
    }
    case 'finale':
    default:
      return (
        <SlideShell>
          <VibeIcon vibe={story.vibe_key} />
          <Fx as="h2" from="left" split className="text-3xl font-extrabold leading-tight">{copy.finale}</Fx>
          <Fx from="up"><Squiggle /></Fx>
        </SlideShell>
      );
  }
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/**
 * One slide of the story. All slides sit on top of each other in a fixed stage; the player slides them sideways as the person scrolls
 * (`apply(d)` is called every frame with d = this slide's distance from the current position: 0 = in place, +1 = one slide to the
 * right, -1 = one to the left). Each piece of the slide travels at its own speed, so content keeps arriving from the right one piece
 * after another and leaves to the left. Anime.js splits the headlines into words (each word has its own lag) and draws the underline.
 * Everything is reverted on unmount, which also covers React's double effect run in development.
 */
function StorySlide({ index, kind, inert, register, children }) {
  const ref = useRef(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    let items = [...root.querySelectorAll('[data-fx]')].map((el, k) => ({ el, k, from: el.dataset.from, word: 0 }));
    const draws = [];
    const splits = [];
    let cancelled = false;

    const apply = (d, W, reduce) => {
      const ad = Math.abs(d);
      root.style.visibility = ad >= 1.5 ? 'hidden' : 'visible';
      if (reduce) {
        root.style.opacity = ad < 0.5 ? '1' : '0';
        return;
      }
      for (const it of items) {
        const lag = d > 0 ? 1 + 0.3 * it.k + it.word * 0.09 : 1 + 0.05 * it.k;
        const e = ad * lag;
        const x = d * lag * W * 0.8;
        const o = clamp(1 - e * 1.05);
        let t = `translate3d(${x.toFixed(1)}px,0,0)`;
        if (it.from === 'zoom') t += ` scale(${(1 - clamp(e) * 0.35).toFixed(3)}) rotate(${(-d * 40).toFixed(1)}deg)`;
        it.el.style.transform = t;
        it.el.style.opacity = o.toFixed(3);
      }
      draws.forEach((dr) => { dr.draw = `0 ${clamp(1 - ad * 1.6).toFixed(3)}`; });
    };
    const unregister = register(index, apply);

    import('animejs').then(({ splitText, svg }) => {
      if (cancelled) return;
      root.querySelectorAll('[data-draw] path').forEach((p) => draws.push(svg.createDrawable(p)));
      const next = [];
      items.forEach((it) => {
        if (it.el.dataset.split === undefined) { next.push(it); return; }
        it.el.style.transform = '';
        it.el.style.opacity = ''; // the words carry the motion now; the block itself must stay visible
        const sp = splitText(it.el, { words: true });
        splits.push(sp);
        sp.words.forEach((w, wi) => { w.style.display = 'inline-block'; next.push({ el: w, k: it.k, from: 'word', word: wi }); });
      });
      items = next;
    }).catch(() => { /* the motion is a bonus: pieces still slide as whole blocks */ });

    return () => {
      cancelled = true;
      unregister();
      splits.forEach((sp) => sp.revert());
      root.querySelectorAll('[data-fx]').forEach((el) => { el.style.transform = ''; el.style.opacity = ''; });
    };
  }, [index, register]);

  return (
    <section ref={ref} inert={inert} data-sec={index} data-testid={`wrapped-slide-${kind}`} data-slide-index={index + 1} className="no-scrollbar absolute inset-0 flex flex-col overflow-y-auto overflow-x-hidden">
      {children}
    </section>
  );
}

export function WrappedStoryPlayer({ story, mode = 'recipient', onFinish, onClose }) {
  const reduce = useReducedMotion();
  const locale = story?.locale === 'en' ? 'en' : 'nl';
  const c = playerCopy(locale);
  const slides = useMemo(() => (Array.isArray(story?.slides) && story.slides.length ? story.slides : isV3Story(story) ? ['hook', 'story', 'twist', 'reveal'] : ['hook', 'emotion', 'buildup', 'reveal']), [story]);
  const n = slides.length;
  const [index, setIndex] = useState(0); // the slide in place
  const [maxShown, setMaxShown] = useState(1); // slides 0..maxShown exist (the next one is added as the person reaches one)
  const [vh, setVh] = useState(0);
  const [scrollEl, setScrollEl] = useState(null);
  const rootRef = useRef(null);
  const pendingRef = useRef(null); // a slide to scroll to once it exists
  const st = useRef({ p: -1, target: 0, W: 390, H: 0, raf: 0 }); // p: animated position (starts one slide to the right: the intro glide)
  const renderers = useRef(new Map());
  const kickRef = useRef(() => {});
  const orbA = useRef(null);
  const orbB = useRef(null);
  const bigIcon = useRef(null);
  const anim = useRef(null);
  const theme = VIBE_THEME[story?.vibe_key] ?? VIBE_THEME.heartfelt;
  const BigIcon = ICONS[theme.icon] ?? Heart;
  const last = index === n - 1;
  const isPreview = mode === 'preview';

  const register = useCallback((i, fn) => {
    renderers.current.set(i, fn);
    fn(i - st.current.p, st.current.W, !!reduce);
    return () => { if (renderers.current.get(i) === fn) renderers.current.delete(i); };
  }, [reduce]);

  const scrollToIndex = useCallback((i) => {
    if (!scrollEl || !st.current.H) return false;
    if (scrollEl.scrollHeight < st.current.H * (i + 1) - 2) return false; // that slide is not in the page yet
    scrollEl.scrollTo({ top: i * st.current.H, behavior: reduce ? 'auto' : 'smooth' });
    return true;
  }, [scrollEl, reduce]);

  const goTo = useCallback((i) => {
    const target = Math.min(n - 1, Math.max(0, i));
    if (scrollToIndex(target)) return;
    pendingRef.current = target;
    setMaxShown((m) => Math.max(m, target));
  }, [n, scrollToIndex]);

  const finish = useCallback(() => (isPreview ? onClose?.() : onFinish?.()), [isPreview, onClose, onFinish]);

  useEffect(() => { rootRef.current?.focus(); }, []);

  // the animation loop: eases the position towards the scroll position and moves every slide's pieces (only runs while something moves)
  useEffect(() => {
    const s = st.current;
    function tick() {
      s.raf = 0;
      s.p = reduce ? s.target : s.p + (s.target - s.p) * 0.14;
      if (Math.abs(s.target - s.p) < 0.0006) s.p = s.target;
      renderers.current.forEach((fn, i) => fn(i - s.p, s.W, !!reduce));
      if (!reduce) {
        anim.current?.a.x(-s.p * s.W * 0.25);
        anim.current?.b.x(-s.p * s.W * 0.45);
        if (bigIcon.current) bigIcon.current.style.transform = `translate3d(${(-s.p * s.W * 0.35).toFixed(1)}px,0,0)`;
      }
      if (s.p !== s.target) s.raf = requestAnimationFrame(tick);
    }
    kickRef.current = () => { if (!s.raf) s.raf = requestAnimationFrame(tick); };
    kickRef.current();
    return () => { cancelAnimationFrame(s.raf); s.raf = 0; };
  }, [reduce]);

  // the stage size
  useEffect(() => {
    if (!scrollEl) return undefined;
    const measure = () => { st.current.H = scrollEl.clientHeight; st.current.W = scrollEl.clientWidth; setVh(scrollEl.clientHeight); kickRef.current(); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(scrollEl);
    return () => ro.disconnect();
  }, [scrollEl]);

  // the glows' follow-the-scroll motion (Anime.js createAnimatable)
  useEffect(() => {
    if (reduce || !orbA.current || !orbB.current) return undefined;
    let cancelled = false;
    import('animejs').then(({ createAnimatable }) => {
      if (cancelled) return;
      anim.current = { a: createAnimatable(orbA.current, { x: 500, ease: 'out(3)' }), b: createAnimatable(orbB.current, { x: 700, ease: 'out(3)' }) };
      kickRef.current();
    }).catch(() => { /* decorative only */ });
    return () => { cancelled = true; anim.current?.a.revert?.(); anim.current?.b.revert?.(); anim.current = null; };
  }, [reduce]);

  // a slide that was asked for before it existed
  useEffect(() => {
    if (pendingRef.current != null && scrollToIndex(pendingRef.current)) pendingRef.current = null;
  }, [maxShown, vh, scrollToIndex]);

  function handleScroll(e) {
    const s = st.current;
    if (!s.H) return;
    s.target = e.currentTarget.scrollTop / s.H;
    kickRef.current();
    const i = Math.max(0, Math.min(n - 1, Math.round(s.target)));
    setIndex((prev) => (prev === i ? prev : i));
    setMaxShown((m) => Math.max(m, Math.min(n - 1, i + 1)));
  }

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); if (!last) goTo(index + 1); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); goTo(index - 1); }
      else if (e.key === 'Escape' && isPreview) onClose?.();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, index, last, isPreview, onClose]);

  if (!story) return null;

  return (
    <motion.div
      ref={rootRef}
      initial={reduce ? false : { clipPath: 'circle(0% at 50% 55%)' }}
      animate={{ clipPath: 'circle(150% at 50% 55%)' }}
      transition={{ duration: reduce ? 0 : 0.8, ease: [0.22, 1, 0.36, 1] }}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={isPreview ? c.preview : 'Gift Wrapped'}
      data-testid="wrapped-player"
      className="fixed inset-0 z-[100] flex flex-col overflow-hidden outline-none"
      style={{ background: `linear-gradient(160deg, ${theme.from}, ${theme.to})` }}
    >
      {/* depth layers: they travel slower than the story, so the whole thing feels like moving through a space */}
      <span ref={orbA} aria-hidden="true" className="pointer-events-none absolute -left-20 top-1/4 size-72 rounded-full bg-white/10 blur-3xl" />
      <span ref={orbB} aria-hidden="true" className="pointer-events-none absolute -right-24 top-2/3 size-80 rounded-full bg-amber-200/15 blur-3xl" />
      <div ref={bigIcon} aria-hidden="true" className="pointer-events-none absolute left-[55%] top-[18%] text-white/[0.07]"><BigIcon className="size-[22rem]" strokeWidth={0.8} /></div>

      {/* top: progress + skip/replay + preview label + close */}
      <div className="relative z-10 flex shrink-0 items-center gap-3 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))]">
        <div className="flex flex-1 gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={n} aria-valuenow={index + 1} aria-label={c.stepOf(index + 1, n)}>
          {slides.map((_, i) => (
            <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
              <span className={`block h-full rounded-full bg-white ${reduce ? '' : 'transition-all duration-500'}`} style={{ width: i <= index ? '100%' : '0%' }} />
            </span>
          ))}
        </div>
        {!last ? (
          <button type="button" onClick={() => goTo(n - 1)} data-testid="wrapped-skip" className={`${TARGET} shrink-0 rounded-full px-3 text-sm font-semibold text-white/90 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white`}>
            {c.skip}
          </button>
        ) : (
          <button type="button" onClick={() => goTo(0)} data-testid="wrapped-replay" className={`${TARGET} inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-white/90 hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white`}>
            <RotateCcw className="size-4" aria-hidden="true" />
            {c.replay}
          </button>
        )}
        {isPreview && <span data-testid="wrapped-preview-label" className="rounded-full bg-white/25 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">{c.preview}</span>}
        {isPreview && (
          <button type="button" onClick={onClose} aria-label={c.close} data-testid="wrapped-close" className={`${TARGET} flex items-center justify-center rounded-full text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white`}>
            <X className="size-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <p className="sr-only" aria-live="polite">{c.stepOf(index + 1, n)}</p>

      {/* The scroll area is invisible plumbing: scrolling DOWN (wheel, swipe, keys) moves the story SIDEWAYS. The stage stays pinned. */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={(el) => { setScrollEl((prev) => (prev === el ? prev : el)); }}
          onScroll={handleScroll}
          className="no-scrollbar absolute inset-0 overflow-y-auto overflow-x-hidden overscroll-contain snap-y snap-mandatory"
          data-testid="wrapped-scroll"
        >
          {vh > 0 && (
            <div className="relative" style={{ height: vh * (maxShown + 1) }}>
              {slides.slice(0, maxShown + 1).map((_, i) => (
                <div key={i} aria-hidden="true" className="absolute inset-x-0 snap-start" style={{ top: i * vh, height: vh }} />
              ))}
              <div className="sticky top-0 w-full overflow-hidden" style={{ height: vh }}>
                {slides.slice(0, maxShown + 1).map((kind, i) => (
                  <StorySlide key={`${kind}-${i}`} index={i} kind={kind} inert={i !== index} register={register}>
                    {renderSlide(kind, { story, c, locale })}
                  </StorySlide>
                ))}
                {!last && <ChevronDown aria-hidden="true" className="absolute bottom-3 left-1/2 size-6 -translate-x-1/2 text-white/70 motion-safe:animate-bounce" />}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* controls: always the person's choice, never automatic */}
      <div className="relative z-10 shrink-0 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-2">
        <div className="mx-auto flex w-full max-w-md items-center gap-2">
          <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0} aria-label={c.back} data-testid="wrapped-back" className={`${TARGET} flex items-center justify-center rounded-full text-white hover:bg-white/15 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white`}>
            <ArrowLeft className="size-5" aria-hidden="true" />
          </button>
          <div className="flex-1" />
          {!last ? (
            <button type="button" onClick={() => goTo(index + 1)} data-testid="wrapped-next" className={`${TARGET} inline-flex items-center gap-2 rounded-full bg-white px-6 text-sm font-bold text-neutral-900 shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2`}>
              {c.next}
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <button type="button" onClick={finish} data-testid="wrapped-finish" className={`${TARGET} inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-white px-5 text-sm font-bold text-neutral-900 shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2`}>
              {isPreview ? c.close : c.open}
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}

/**
 * The recipient's entrance: an animated landing, an "opening" moment, then the story - never a blank page in between. The landing stays
 * on screen underneath while the story's circular reveal grows out of the centre, and the opening moment lasts at least ~1.7 s so the
 * data can load behind it. It shows only what the pre-reveal teaser may show (the sender's name), never the Gift.
 */
const OPEN_MIN_MS = 1700;
const SPARKLES = [
  { x: '14%', y: '22%', d: 0, s: 18 }, { x: '84%', y: '18%', d: 0.6, s: 22 }, { x: '22%', y: '70%', d: 1.1, s: 16 },
  { x: '78%', y: '66%', d: 0.3, s: 20 }, { x: '50%', y: '10%', d: 0.9, s: 14 }, { x: '90%', y: '45%', d: 1.4, s: 14 }, { x: '8%', y: '46%', d: 0.5, s: 14 },
];

const LANDING_COPY = {
  nl: { eyebrow: 'Er ligt iets moois voor je klaar', forYou: 'Voor jou,', forYouNoName: 'Voor jou.', open: 'Open je cadeau', noAccount: 'Je hebt geen account nodig.' },
  en: { eyebrow: 'Something lovely is waiting for you', forYou: 'For you,', forYouNoName: 'For you.', open: 'Open your gift', noAccount: 'You do not need an account.' },
};

export function WrappedReveal({ senderName, recipientName, locale, story, started, onOpen, onFinish }) {
  const reduce = useReducedMotion();
  const c = playerCopy(locale === 'en' ? 'en' : 'nl');
  const theme = VIBE_THEME.heartfelt;
  const [phase, setPhase] = useState(started ? 'opening' : 'landing'); // landing -> opening -> story
  const [openedAt, setOpenedAt] = useState(() => (started ? Date.now() : 0));

  useEffect(() => {
    if (phase !== 'opening' || !story) return undefined;
    const wait = reduce ? 0 : Math.max(0, OPEN_MIN_MS - (Date.now() - openedAt));
    const id = setTimeout(() => setPhase('story'), wait);
    return () => clearTimeout(id);
  }, [phase, story, openedAt, reduce]);

  function handleOpen() {
    if (phase !== 'landing') return;
    setOpenedAt(Date.now());
    setPhase('opening');
    onOpen?.();
    if (!reduce) {
      // one restrained burst as the gift opens (canvas-confetti touches `window` at import time, so it is loaded on demand)
      import('canvas-confetti').then(({ default: confetti }) => {
        confetti({ particleCount: 90, spread: 80, startVelocity: 38, origin: { x: 0.5, y: 0.55 }, colors: ['#ffffff', '#fde68a', '#fecdd3', '#fbbf24'], disableForReducedMotion: true });
      }).catch(() => { /* the animation is a bonus, never required */ });
    }
  }

  const opening = phase !== 'landing';
  const lc = LANDING_COPY[locale === 'en' ? 'en' : 'nl'];
  return (
    <>
      {/* The pre-story landing of the mock ("Voor jou, Sophie"): plain white screen, big title, gift picture, one primary action. */}
      {phase === 'landing' && (
        <div className="fixed inset-0 z-[99] overflow-y-auto bg-background" data-testid="wrapped-landing" data-phase={phase}>
          <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col">
            <header className="relative flex h-16 items-center justify-center px-4">
              <Image src="/brand/localgifts-logo.svg" alt="LocalGifts" width={112} height={34} priority className="h-auto w-[112px] mix-blend-multiply" />
              <div className="absolute right-4 top-1/2 -translate-y-1/2"><CustomerLanguageToggle /></div>
            </header>
            <div className="flex flex-1 flex-col px-6 pb-8 pt-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">{lc.eyebrow}</p>
              <h1 className="mt-4 text-[40px] font-extrabold leading-[1.05] tracking-tight text-navy">
                {recipientName ? (<>{lc.forYou}<br /><span className="text-primary">{recipientName}.</span></>) : lc.forYouNoName}
              </h1>
              <div className="relative mt-6 flex-1">
                <div className="relative mx-auto aspect-[4/4.4] w-full max-h-[46dvh] min-h-52 overflow-hidden rounded-3xl bg-muted">
                  <Image src="/revel/revel-closed.png" alt="" fill sizes="(min-width: 512px) 448px, 100vw" className="object-contain p-4" unoptimized priority />
                </div>
                <span className="absolute -bottom-6 left-1/2 flex size-14 -translate-x-1/2 items-center justify-center rounded-full bg-background shadow-md" aria-hidden="true">
                  <Gift className="size-6 text-primary" strokeWidth={1.6} />
                </span>
              </div>
              <div className="mt-12 flex justify-center gap-2" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((i) => <span key={i} className="h-0.5 w-4 rounded-full bg-primary/30" />)}
              </div>
              <button type="button" onClick={handleOpen} data-testid="wrapped-landing-open" className="mt-6 flex h-14 w-full items-center justify-between rounded-2xl bg-primary px-6 text-base font-bold text-primary-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                <span className="flex-1 text-center">{lc.open}</span>
                <Gift className="size-5" aria-hidden="true" />
              </button>
              <p className="mt-4 text-sm text-muted-foreground">{lc.noAccount}</p>
              {senderName && <p className="sr-only">{c.landingTitle(senderName)}</p>}
            </div>
          </div>
        </div>
      )}
      {phase !== 'landing' && <div className="fixed inset-0 z-[99] flex flex-col items-center justify-center gap-5 overflow-hidden px-6 text-center text-white" style={{ background: `linear-gradient(160deg, ${theme.from}, ${theme.to})` }} data-testid="wrapped-landing" data-phase={phase}>
        {/* slow drifting light */}
        {!reduce && (
          <>
            <motion.span aria-hidden="true" className="absolute -left-24 -top-24 size-72 rounded-full bg-white/15 blur-3xl" animate={{ x: [0, 60, 0], y: [0, 40, 0] }} transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }} />
            <motion.span aria-hidden="true" className="absolute -bottom-28 -right-20 size-80 rounded-full bg-amber-200/25 blur-3xl" animate={{ x: [0, -50, 0], y: [0, -30, 0] }} transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }} />
            {SPARKLES.map((sp, i) => (
              <motion.span key={i} aria-hidden="true" className="absolute text-white" style={{ left: sp.x, top: sp.y }} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: [0, 1, 0], scale: [0.4, 1.1, 0.4], rotate: [0, 40, 80] }} transition={{ duration: 2.6, repeat: Infinity, delay: sp.d, ease: 'easeInOut' }}>
                <Sparkles style={{ width: sp.s, height: sp.s }} />
              </motion.span>
            ))}
          </>
        )}

        {/* the gift: it floats, then opens */}
        <div className="relative flex size-36 items-center justify-center">
          {!reduce && [0, 1, 2].map((i) => (
            <motion.span key={i} aria-hidden="true" className="absolute inset-0 rounded-full border-2 border-white/50" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: opening ? [0.8, 2.4] : [0.8, 1.7], opacity: [0.6, 0] }} transition={{ duration: opening ? 1.1 : 2.4, repeat: Infinity, delay: i * (opening ? 0.25 : 0.8), ease: 'easeOut' }} />
          ))}
          <motion.span
            className="relative flex size-28 items-center justify-center rounded-full bg-white/20 shadow-2xl backdrop-blur-sm"
            animate={reduce ? undefined : opening ? { scale: [1, 0.9, 1.35], rotate: [0, -10, 10, 0] } : { y: [0, -10, 0], rotate: [0, -3, 3, 0] }}
            transition={opening ? { duration: 1.2, ease: 'easeInOut' } : { duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
          >
            <Gift className="size-14" strokeWidth={1.4} aria-hidden="true" />
          </motion.span>
        </div>

        <motion.h1 initial={reduce ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.15 }} className="max-w-sm text-3xl font-extrabold leading-tight">
          {c.landingTitle(senderName)}
        </motion.h1>
        <motion.p initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: opening ? 0 : 0.85, y: 0 }} transition={{ duration: 0.7, delay: 0.35 }} className="max-w-xs text-sm">
          {c.landingHint}
        </motion.p>

        <motion.div initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.55 }}>
          <motion.button
            type="button"
            onClick={handleOpen}
            disabled={opening}
            data-testid="wrapped-landing-open"
            animate={reduce || opening ? undefined : { boxShadow: ['0 8px 24px rgba(0,0,0,0.2)', '0 12px 36px rgba(255,255,255,0.35)', '0 8px 24px rgba(0,0,0,0.2)'] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
            className="min-h-12 min-w-36 rounded-full bg-white px-9 text-base font-bold text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 disabled:opacity-90"
          >
            {opening ? c.opening : c.landingOpen}
          </motion.button>
        </motion.div>
      </div>}
      {phase === 'story' && story && <WrappedStoryPlayer story={story} mode="recipient" onFinish={onFinish} />}
    </>
  );
}
