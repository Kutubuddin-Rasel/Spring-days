'use client';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { useRef } from 'react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

// ─────────────────────────────────────────────────────────────
//  Story phrases — each drives a full "beat" in the timeline
// ─────────────────────────────────────────────────────────────
const PHRASES = [
  "Like the long winter in 'Spring Day', there are moments when the cold seems to linger, and the sky feels heavy...",
  "But I've always admired how much you love the rain. It washes the world anew.",
  "And just like the sky after a storm, your true radiance shines brilliantly through any passing cloud.",
  "No matter how much the seasons change, my promise remains.",
  "I will walk beside you through every storm, cherishing the beautiful person you are inside and out.",
  "We only have to wait a little longer... until the spring days come.",
  "Because no winter lasts forever, and my favorite season will always be wherever you are."
];

// Phrases 5+ appear over a light pastel-pink spring sky
const IS_DARK_BG = [false, false, false, false, false, true, true];

const INTRO_LEAD = 0.45;
const HOLD_UNITS = 0.85;
const TRANS_UNITS = 0.75;
const PHRASE_UNITS = HOLD_UNITS + TRANS_UNITS * 2;
const OVERLAP = 0.25;
const STEP_UNITS = PHRASE_UNITS - OVERLAP;

export default function StoryOverlay() {
  const containerRef = useRef<HTMLDivElement>(null);
  const introRef = useRef<HTMLDivElement>(null);
  const textRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const vignetteRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    ScrollTrigger.config({ ignoreMobileResize: true });

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: containerRef.current,
        start: 'top top',
        end: 'bottom bottom',
        scrub: 1.2,
      },
    });

    // Intro landing title + scroll cue visible at scrollProgress = 0, fading out on first scroll
    if (introRef.current) {
      tl.fromTo(
        introRef.current,
        { opacity: 1, y: 0, filter: 'blur(0px)' },
        {
          opacity: 0,
          y: -24,
          filter: 'blur(10px)',
          duration: 0.55,
          ease: 'power2.in',
        },
        0,
      );
    }

    PHRASES.forEach((_, i) => {
      const start = INTRO_LEAD + i * STEP_UNITS;
      const el = textRefs.current[i];
      if (!el) return;

      // Blur + fade + lift IN
      tl.fromTo(
        el,
        {
          opacity: 0,
          y: 28,
          filter: 'blur(18px)',
          scale: 0.97,
        },
        {
          opacity: 1,
          y: 0,
          filter: 'blur(0px)',
          scale: 1,
          duration: TRANS_UNITS,
          ease: 'power3.out',
        },
        start,
      );

      // Hold at full opacity
      tl.to(el, { duration: HOLD_UNITS }, `<+=${TRANS_UNITS}`);

      // Blur + fade + push OUT
      tl.to(
        el,
        {
          opacity: 0,
          y: -22,
          filter: 'blur(14px)',
          scale: 1.02,
          duration: TRANS_UNITS,
          ease: 'power2.in',
        },
        `<+=${HOLD_UNITS}`,
      );
    });

    // Fade out dark vignette cleanly ahead of light-background Spring phrases (5 & 6)
    if (vignetteRef.current) {
      tl.to(
        vignetteRef.current,
        {
          opacity: 0,
          duration: 1.0,
          ease: 'power2.out',
        },
        INTRO_LEAD + 5 * STEP_UNITS - 0.65,
      );
    }
  }, { scope: containerRef });

  return (
    <div
      ref={containerRef}
      className="relative w-full z-10 pointer-events-none"
      style={{ height: '1500vh' }}
    >
      {/* Sticky viewport */}
      <div className="sticky top-0 h-[100dvh] w-full flex items-center justify-center overflow-hidden">
        {/* Vignette — fades out via GSAP for the bright spring scenes (phrases 5 & 6) */}
        <div
          ref={vignetteRef}
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'radial-gradient(ellipse 70% 60% at 50% 50%, transparent 40%, rgba(0,0,0,0.22) 100%)',
            opacity: 1,
          }}
        />

        {/* Subtle landing title + scroll cue visible immediately on load */}
        <div
          ref={introRef}
          className="absolute inset-x-0 flex flex-col items-center justify-center px-6 text-center pointer-events-none"
        >
          <p className="font-playfair tracking-[0.28em] uppercase text-xs md:text-sm text-sky-100/70 mb-3">
            A Digital Love Letter
          </p>
          <h1
            className="font-playfair italic text-[clamp(2.2rem,6vw,4.5rem)] text-slate-50 tracking-wide leading-tight"
            style={{ textShadow: '0 4px 28px rgba(12, 24, 52, 0.75)' }}
          >
            Spring Days
          </h1>
          <div className="mt-8 flex flex-col items-center gap-2 text-sky-100/75">
            <span className="font-playfair italic text-xs md:text-sm tracking-[0.18em]">
              Scroll gently to begin
            </span>
            <svg
              width="16"
              height="22"
              viewBox="0 0 16 22"
              fill="none"
              className="motion-safe:animate-bounce opacity-75"
              aria-hidden="true"
            >
              <path
                d="M8 3V17M3 12L8 17L13 12"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>

        {PHRASES.map((phrase, idx) => {
          const dark = IS_DARK_BG[idx];
          return (
            <p
              key={idx}
              ref={el => { textRefs.current[idx] = el; }}
              className={[
                'absolute',
                'text-center',
                'font-playfair',
                'leading-[1.45]',
                'tracking-wide',
                'max-w-195',
                'px-6',
                'opacity-0',
                'text-[clamp(1.25rem,3.5vw,3rem)]',
                dark
                  ? 'text-slate-800 drop-shadow-[0_1px_12px_rgba(255,255,255,0.75)]'
                  : 'text-slate-50  drop-shadow-[0_2px_20px_rgba(0,0,0,0.65)]',
              ].join(' ')}
            >
              {phrase}
            </p>
          );
        })}
      </div>
    </div>
  );
}
