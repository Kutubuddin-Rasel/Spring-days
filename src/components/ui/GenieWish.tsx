'use client';
import React, {
  useState, useEffect, useRef, useCallback,
} from 'react';
import {
  motion, AnimatePresence, useSpring, useTransform, MotionValue, useReducedMotion,
} from 'framer-motion';
import { useStoryStore } from '@/store/useStoryStore';

// ─────────────────────────────────────────────────────────────
//  Constants & Types
// ─────────────────────────────────────────────────────────────
const EASE = [0.22, 1, 0.36, 1] as const;
const EASE_IN = [0.55, 0, 1, 0.45] as const;

const SPRING_LETTER = { type: 'spring', stiffness: 190, damping: 27, mass: 0.9 } as const;
const SPRING_ENV = { type: 'spring', stiffness: 170, damping: 26 } as const;

type GeniePhase =
  | 'idle'
  | 'opening'
  | 'writing'
  | 'resealing'
  | 'sealed_ready'
  | 'sending'
  | 'granted';

type LetterStage = 'emerging' | 'writing' | 'tucking';

const MAX_WISH_CHARS = 180;

const FALLBACK_RESPONSES: [string, string, string] = [
  'The universe leans close — it was already waiting for you.',
  'So let it be written in light, in bloom, in every season.',
  'Sealed in starlight and carried on every blossom — granted.',
];

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// ─────────────────────────────────────────────────────────────
//  Viewport hook (responsive 3-layer envelope + card sizing)
// ─────────────────────────────────────────────────────────────
function useViewportSize() {
  const [size, setSize] = useState({ width: 1280, height: 800 });

  useEffect(() => {
    const update = () => {
      const vv = window.visualViewport;
      setSize({
        width: Math.round(vv ? vv.width : window.innerWidth),
        height: Math.round(vv ? vv.height : window.innerHeight),
      });
    };
    update();
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  return size;
}

// ─────────────────────────────────────────────────────────────
//  Golden seal-burst particles (deterministic PRNG)
// ─────────────────────────────────────────────────────────────
const BURST_P = (() => {
  const rand = mulberry32(773311);
  return Array.from({ length: 22 }, (_, i) => ({
    id: i,
    angle: (360 / 22) * i + (rand() - 0.5) * 18,
    dist: 65 + rand() * 88,
    size: 3.5 + rand() * 7,
    delay: rand() * 0.12,
  }));
})();

function SealBurst({ active }: { active: boolean }) {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-visible" style={{ zIndex: 25 }}>
      {BURST_P.map(p => {
        const rad = (p.angle * Math.PI) / 180;
        const tx = Math.cos(rad) * p.dist;
        const ty = Math.sin(rad) * p.dist;
        return (
          <motion.div
            key={p.id}
            className="absolute rounded-full"
            style={{
              width: p.size,
              height: p.size,
              top: '50%',
              left: '50%',
              marginTop: -p.size / 2,
              marginLeft: -p.size / 2,
              background: 'radial-gradient(circle, #FFE066 0%, #C41E3A 55%, transparent 100%)',
              boxShadow: `0 0 ${p.size * 2.5}px #FFD700`,
            }}
            initial={{ x: 0, y: 0, opacity: 0, scale: 0 }}
            animate={
              active
                ? { x: tx, y: ty, opacity: [0, 1, 0], scale: [0, 1.8, 0] }
                : { x: 0, y: 0, opacity: 0, scale: 0 }
            }
            transition={{ duration: 1.0, delay: p.delay, ease: EASE }}
          />
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
//  3D Tilt Hook (always isolated from Framer scale/y wrappers)
// ─────────────────────────────────────────────────────────────
function use3DTilt(strength = 14, enabled = true) {
  const rotX = useSpring(0, { stiffness: 240, damping: 28 });
  const rotY = useSpring(0, { stiffness: 240, damping: 28 });
  const scl = useSpring(1, { stiffness: 320, damping: 30 });
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) {
      rotX.set(0);
      rotY.set(0);
      scl.set(1);
    }
  }, [enabled, rotX, rotY, scl]);

  const onMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    rotX.set(-(((e.clientY - r.top) / r.height) - 0.5) * strength);
    rotY.set((((e.clientX - r.left) / r.width) - 0.5) * strength);
  }, [enabled, rotX, rotY, strength]);

  const onLeave = useCallback(() => {
    rotX.set(0);
    rotY.set(0);
    scl.set(1);
  }, [rotX, rotY, scl]);

  const onEnter = useCallback(() => {
    if (enabled) scl.set(1.04);
  }, [enabled, scl]);

  const transform = useTransform(
    [rotX, rotY, scl] as MotionValue<number>[],
    ([rx, ry, sc]: number[]) =>
      `perspective(1000px) rotateX(${rx}deg) rotateY(${ry}deg) scale(${sc})`,
  );

  return { ref, transform, onMove, onLeave, onEnter };
}

// ─────────────────────────────────────────────────────────────
//  Royal Crest SVG
// ─────────────────────────────────────────────────────────────
function RoyalCrest({ size = 68 }: { size?: number }) {
  const c = 'rgba(255,215,190,0.93)';
  const cs = 'rgba(255,215,190,0.65)';
  return (
    <svg width={size} height={size} viewBox="0 0 68 68" fill="none" aria-hidden="true">
      <path d="M16 30 L16 21 L24 27.5 L34 16 L44 27.5 L52 21 L52 30Z" fill={c} />
      <circle cx="34" cy="19" r="2.5" fill="rgba(255,100,80,0.80)" />
      <circle cx="24.5" cy="25.5" r="1.8" fill="rgba(100,180,255,0.75)" />
      <circle cx="43.5" cy="25.5" r="1.8" fill="rgba(100,180,255,0.75)" />
      <rect x="14" y="30" width="40" height="6" rx="1.5" fill={c} />
      <rect x="14" y="32.5" width="40" height="1" rx="0.5" fill="rgba(139,0,0,0.35)" />
      <circle cx="34" cy="49" r="7.5" fill="rgba(139,0,0,0.55)" />
      {[0, 51.4, 102.8, 154.2, 205.7, 257.1, 308.5].map((deg, i) => {
        const rad = (deg * Math.PI) / 180;
        const px = 34 + Math.cos(rad) * 9.5;
        const py = 49 + Math.sin(rad) * 9.5;
        return (
          <ellipse
            key={i}
            cx={px}
            cy={py}
            rx="3.8"
            ry="2.2"
            transform={`rotate(${deg} ${px} ${py})`}
            fill={c}
            opacity={0.78 - i * 0.03}
          />
        );
      })}
      <circle cx="34" cy="49" r="4.5" fill={c} opacity="0.90" />
      <circle cx="34" cy="49" r="2.2" fill="rgba(139,0,0,0.70)" />
      <circle cx="33" cy="48" r="0.9" fill="rgba(255,235,215,0.85)" />
      <path d="M8 40 Q6 33 11 29 Q12.5 36 8 40Z" fill={cs} />
      <path d="M9.5 47 Q6.5 40 11.5 36 Q14 43 9.5 47Z" fill={cs} />
      <path d="M12 53 Q9 46 14 42 Q16 49 12 53Z" fill={cs} />
      <path d="M60 40 Q62 33 57 29 Q55.5 36 60 40Z" fill={cs} />
      <path d="M58.5 47 Q61.5 40 56.5 36 Q54 43 58.5 47Z" fill={cs} />
      <path d="M56 53 Q59 46 54 42 Q52 49 56 53Z" fill={cs} />
      <path d="M10 28 Q11 37 11 46" stroke={cs} strokeWidth="0.8" fill="none" opacity="0.6" />
      <path d="M58 28 Q57 37 57 46" stroke={cs} strokeWidth="0.8" fill="none" opacity="0.6" />
      <circle cx="34" cy="10" r="2" fill={c} opacity="0.95" />
      <circle cx="24" cy="12" r="1.3" fill={c} opacity="0.75" />
      <circle cx="44" cy="12" r="1.3" fill={c} opacity="0.75" />
    </svg>
  );
}

// ─────────────────────────────────────────────────────────────
//  Wax Seal — semantic button + sibling burst overlay + separated 3D tilt
// ─────────────────────────────────────────────────────────────
interface WaxSealProps {
  onBreak?: () => void;
  broken: boolean;
  reformed?: boolean;
  sealSize: number;
  bursting: boolean;
  interactive: boolean;
}

function WaxSeal({
  onBreak,
  broken,
  reformed = false,
  sealSize,
  bursting,
  interactive,
}: WaxSealProps) {
  const reduced = useReducedMotion();
  const { ref, transform, onMove, onLeave, onEnter } = use3DTilt(26, interactive && !broken);

  const crestSize = Math.round(sealSize * 0.64);

  return (
    <div
      className="relative flex items-center justify-center"
      style={{ width: sealSize, height: sealSize }}
    >
      {/* Sibling burst rings & golden particles — never crushed when button scales down */}
      <AnimatePresence>
        {bursting && (
          <>
            <motion.div
              key="r1"
              className="absolute inset-0 rounded-full border-2 border-red-400/80 pointer-events-none"
              initial={{ scale: 1, opacity: 1 }}
              animate={{ scale: 2.8, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.85, ease: EASE }}
            />
            <motion.div
              key="r2"
              className="absolute inset-0 rounded-full border border-yellow-300/60 pointer-events-none"
              initial={{ scale: 1, opacity: 0.7 }}
              animate={{ scale: 3.8, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.15, ease: EASE, delay: 0.10 }}
            />
            <motion.div
              key="r3"
              className="absolute inset-0 rounded-full border border-orange-300/45 pointer-events-none"
              initial={{ scale: 1, opacity: 0.5 }}
              animate={{ scale: 4.8, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.45, ease: EASE, delay: 0.20 }}
            />
          </>
        )}
      </AnimatePresence>
      <SealBurst active={bursting} />

      {/* Wax Seal Element (button when interactive, decorative crest when resealed) */}
      <motion.button
        type="button"
        disabled={!interactive || broken}
        aria-label={interactive ? 'Break the wax seal to open the envelope' : 'Sealed envelope'}
        onClick={interactive ? onBreak : undefined}
        whileTap={interactive && !broken ? { scale: 0.82 } : undefined}
        initial={reformed ? { scale: 1.4, opacity: 0 } : false}
        animate={
          broken
            ? { scale: 0, opacity: 0, y: -12, transition: { duration: 0.36, ease: EASE_IN } }
            : reformed
              ? { scale: 1, opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 22 } }
              : reduced
                ? { scale: 1, opacity: 1, y: 0 }
                : {
                    scale: [1, 1.055, 1],
                    opacity: 1,
                    y: 0,
                    transition: {
                      scale: { duration: 3.4, repeat: Infinity, ease: 'easeInOut' },
                    },
                  }
        }
        className={[
          'absolute inset-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent',
          interactive && !broken ? 'cursor-pointer pointer-events-auto' : 'cursor-default pointer-events-none',
        ].join(' ')}
      >
        {/* Warm aura */}
        <motion.div
          className="absolute -inset-2 rounded-full pointer-events-none"
          style={{
            background: 'radial-gradient(circle, rgba(196,30,58,0.42) 0%, rgba(196,30,58,0.14) 50%, transparent 75%)',
            filter: 'blur(14px)',
          }}
          animate={reduced || broken ? { opacity: broken ? 0 : 0.7 } : { scale: [1, 1.24, 1], opacity: [0.6, 0.95, 0.6] }}
          transition={{ duration: 3.4, repeat: reduced || broken ? 0 : Infinity, ease: 'easeInOut' }}
        />

        {/* Inner 3D tilt wrapper (isolated from outer Framer scale/tap) */}
        <motion.div
          ref={ref}
          style={{ transform, transformStyle: 'preserve-3d' }}
          className="relative w-full h-full rounded-full"
          onMouseMove={onMove}
          onMouseLeave={onLeave}
          onMouseEnter={onEnter}
        >
          <div
            className="absolute -inset-[3px] rounded-full pointer-events-none"
            style={{
              background: 'conic-gradient(from 0deg, rgba(255,215,0,0.0) 0%, rgba(255,215,0,0.35) 20%, rgba(255,100,80,0.30) 40%, rgba(255,215,0,0.0) 60%, rgba(255,180,0,0.25) 80%, rgba(255,215,0,0.0) 100%)',
              filter: 'blur(3px)',
            }}
          />
          <div
            className="absolute inset-0 rounded-full overflow-hidden"
            style={{
              background: 'radial-gradient(circle at 32% 28%, #D42040 0%, #8B0000 50%, #5C0010 100%)',
              boxShadow: 'inset 0 -10px 24px rgba(0,0,0,0.45), inset 0 5px 14px rgba(255,180,160,0.32), 0 10px 36px rgba(139,0,0,0.62), 0 3px 10px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,210,190,0.28)',
            }}
          >
            {[0.85, 0.68, 0.52].map((s, i) => (
              <div
                key={i}
                className="absolute inset-0 rounded-full pointer-events-none"
                style={{
                  boxShadow: `inset 0 0 0 ${1.5 + i * 0.8}px rgba(${i === 0 ? '255,170,150' : i === 1 ? '190,30,55' : '255,110,90'},${0.18 - i * 0.03})`,
                  transform: `scale(${s})`,
                }}
              />
            ))}
            <div
              className="absolute pointer-events-none"
              style={{
                top: '5%',
                left: '9%',
                width: '66%',
                height: '40%',
                background: 'radial-gradient(ellipse at 38% 28%, rgba(255,235,220,0.58) 0%, rgba(255,185,165,0.26) 45%, transparent 100%)',
                borderRadius: '50%',
                transform: 'rotate(-20deg)',
              }}
            />
            <div
              className="absolute pointer-events-none"
              style={{
                bottom: '7%',
                right: '9%',
                width: '48%',
                height: '26%',
                background: 'radial-gradient(ellipse, rgba(255,255,255,0.20) 0%, transparent 100%)',
                borderRadius: '50%',
                filter: 'blur(2px)',
                transform: 'rotate(15deg)',
              }}
            />
            <div
              className="absolute inset-0 flex items-center justify-center"
              style={{
                filter: 'drop-shadow(0px 1.5px 3px rgba(60,0,0,0.90)) drop-shadow(0px -0.5px 1.5px rgba(255,190,160,0.55))',
                transform: 'translateZ(3px)',
              }}
            >
              <RoyalCrest size={crestSize} />
            </div>
            {!reduced && (
              <motion.div
                className="absolute pointer-events-none"
                style={{
                  top: '-60%',
                  left: '-60%',
                  width: '220%',
                  height: '220%',
                  background: 'linear-gradient(45deg, transparent 35%, rgba(255,240,230,0.28) 50%, transparent 65%)',
                }}
                animate={{ x: ['-55%', '55%'] }}
                transition={{ duration: 3.0, repeat: Infinity, ease: 'linear', repeatDelay: 2.0 }}
              />
            )}
          </div>
        </motion.div>
      </motion.button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Letter Paper Styles (WCAG AA contrast >= 4.5:1 across all accents)
// ─────────────────────────────────────────────────────────────
const LETTER_STYLES = [
  {
    bg: 'linear-gradient(158deg, #fffbf8 0%, #fde8ef 65%, #f9d5e4 100%)',
    accent: '#9f2c5d',
    accentLight: 'rgba(196, 96, 138, 0.36)',
    border: 'rgba(196, 118, 148, 0.45)',
    headerBg: 'rgba(252, 215, 230, 0.45)',
    flower: '🌸',
    label: 'First Wish',
    shortLabel: 'Wish 1',
  },
  {
    bg: 'linear-gradient(158deg, #fdfbff 0%, #ede0f8 65%, #e0cff5 100%)',
    accent: '#6238a3',
    accentLight: 'rgba(139, 96, 196, 0.36)',
    border: 'rgba(155, 120, 200, 0.45)',
    headerBg: 'rgba(225, 210, 248, 0.45)',
    flower: '✨',
    label: 'Second Wish',
    shortLabel: 'Wish 2',
  },
  {
    bg: 'linear-gradient(158deg, #f8fff8 0%, #ddf3e4 65%, #cbead5 100%)',
    accent: '#1f6b43',
    accentLight: 'rgba(46, 138, 88, 0.36)',
    border: 'rgba(72, 150, 102, 0.45)',
    headerBg: 'rgba(200, 238, 215, 0.45)',
    flower: '🌿',
    label: 'Third Wish',
    shortLabel: 'Wish 3',
  },
];

// ─────────────────────────────────────────────────────────────
//  Single Sequential Wish Letter Card (slides out of / into pocket)
// ─────────────────────────────────────────────────────────────
interface WishLetterProps {
  stepIndex: 0 | 1 | 2;
  stage: LetterStage;
  value: string;
  onChange: (v: string) => void;
  onConfirm: () => void;
  alreadySealed: boolean;
  allOthersSealed: boolean;
  cardW: number;
  cardH: number;
  tuckedY: number;
  writingY: number;
  preventZoomFont: boolean;
}

function WishLetter({
  stepIndex,
  stage,
  value,
  onChange,
  onConfirm,
  alreadySealed,
  allOthersSealed,
  cardW,
  cardH,
  tuckedY,
  writingY,
  preventZoomFont,
}: WishLetterProps) {
  const s = LETTER_STYLES[stepIndex];
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduced = useReducedMotion();
  const [confirmPulse, setConfirmPulse] = useState(false);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    };
  }, []);

  // Auto-focus ONLY after spring arrival completes so typing never fights animation
  useEffect(() => {
    if (stage === 'writing') {
      const t = setTimeout(() => {
        textareaRef.current?.focus({ preventScroll: true });
      }, 45);
      return () => clearTimeout(t);
    }
  }, [stage, stepIndex]);

  const trimmed = value.trim();
  const canConfirm = trimmed.length > 0 && stage === 'writing';

  const handleConfirmClick = () => {
    if (!canConfirm) return;
    setConfirmPulse(true);
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = setTimeout(() => setConfirmPulse(false), 300);
    onConfirm();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && canConfirm) {
      e.preventDefault();
      handleConfirmClick();
    }
  };

  const targetY = stage === 'tucking' ? tuckedY : writingY;
  const targetScale = stage === 'tucking' ? 0.94 : 1;

  return (
    <motion.div
      key={`letter-${stepIndex}`}
      className="mx-auto pointer-events-auto relative"
      style={{
        width: cardW,
        height: cardH,
        transformOrigin: 'bottom center',
      }}
      initial={{
        y: tuckedY,
        scale: 0.94,
        opacity: 0.96,
      }}
      animate={{
        y: targetY,
        scale: targetScale,
        opacity: stage === 'tucking' ? 0.96 : 1,
      }}
      transition={
        reduced
          ? { duration: 0.25 }
          : stage === 'tucking'
            ? { duration: 0.54, ease: [0.36, 0, 0.66, 1] }
            : SPRING_LETTER
      }
    >
      {/* Soft glow behind active writing card */}
      {stage === 'writing' && (
        <div
          className="absolute -inset-3 rounded-xl pointer-events-none -z-10"
          style={{
            background: `radial-gradient(ellipse at 50% 60%, ${s.accentLight} 0%, transparent 72%)`,
            filter: 'blur(14px)',
          }}
        />
      )}

      <div
        className="relative flex flex-col w-full h-full overflow-hidden"
        style={{
          background: s.bg,
          border: `1px solid ${s.border}`,
          borderRadius: 6,
          boxShadow: stage === 'writing'
            ? `0 22px 48px -8px rgba(0,0,0,0.34), 0 6px 18px rgba(0,0,0,0.16), inset 0 1.5px 0 rgba(255,255,255,0.95), 0 0 0 1px ${s.accentLight}`
            : '0 10px 28px -6px rgba(0,0,0,0.22), inset 0 1.5px 0 rgba(255,255,255,0.92)',
        }}
      >
        {/* Corner folded dog-ear accent */}
        <div
          className="absolute top-0 right-0 pointer-events-none"
          style={{
            width: 0,
            height: 0,
            borderStyle: 'solid',
            borderWidth: '0 24px 24px 0',
            borderColor: `transparent ${s.border} transparent transparent`,
          }}
        />

        {/* Header */}
        <div
          className="px-4 pt-3 pb-2.5 flex flex-col items-center gap-1 shrink-0"
          style={{
            background: s.headerBg,
            borderBottom: `1px solid ${s.border}`,
          }}
        >
          <div className="flex items-center gap-2">
            <span className="text-xl leading-none">{s.flower}</span>
            <p
              className="font-playfair uppercase tracking-[0.2em] font-medium"
              style={{ fontSize: 10.5, color: s.accent }}
            >
              {s.label}
            </p>
            {(confirmPulse || (alreadySealed && stage === 'tucking')) && (
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] text-white"
                style={{ background: s.accent }}
              >
                ✓
              </motion.span>
            )}
          </div>
        </div>

        {/* Ruled Writing Area — backgroundAttachment: 'local' keeps ruled lines pixel-locked to line-height */}
        <div className="flex-1 relative px-4 pt-2.5 pb-1 flex flex-col min-h-0">
          {/* Vertical margin hairline */}
          <div
            className="absolute top-0 bottom-0 left-7 pointer-events-none"
            style={{ width: 1, background: s.accentLight, opacity: 0.45 }}
          />
          <textarea
            ref={textareaRef}
            value={value}
            maxLength={MAX_WISH_CHARS}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            readOnly={stage !== 'writing'}
            placeholder="Write your wish here…"
            aria-label={`Write your ${s.label.toLowerCase()}`}
            className="w-full flex-1 resize-none outline-none bg-transparent font-playfair pl-5 pr-1 text-slate-800 placeholder:text-slate-500/60"
            style={{
              fontSize: preventZoomFont ? 16 : 14,
              lineHeight: '28px',
              caretColor: s.accent,
              backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, ${s.accentLight} 27px, ${s.accentLight} 28px)`,
              backgroundAttachment: 'local',
              backgroundPosition: '0 0',
            }}
          />
          <div className="flex items-center justify-between pl-5 pt-1 text-[10px] font-playfair" style={{ color: s.accent }}>
            <span className="opacity-75">
              {stage === 'writing' ? 'Cmd/Ctrl + Enter to tuck' : 'Tucking safely inside…'}
            </span>
            <span className="tabular-nums opacity-80">
              {value.length}/{MAX_WISH_CHARS}
            </span>
          </div>
        </div>

        {/* Confirm & Tuck Footer */}
        <div className="px-4 pb-3.5 pt-1.5 flex justify-center shrink-0">
          <motion.button
            type="button"
            onClick={handleConfirmClick}
            disabled={!canConfirm}
            className="relative px-6 py-2 rounded-full font-playfair italic text-white overflow-hidden tracking-wide focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1"
            style={{
              fontSize: 12,
              background: canConfirm
                ? `linear-gradient(135deg, ${s.accent} 0%, ${s.accent}dd 100%)`
                : 'rgba(15, 23, 42, 0.16)',
              color: canConfirm ? '#ffffff' : '#475569',
              boxShadow: canConfirm
                ? `0 5px 16px ${s.accentLight}, inset 0 1px 0 rgba(255,255,255,0.28)`
                : 'none',
              cursor: canConfirm ? 'pointer' : 'not-allowed',
              letterSpacing: '0.08em',
            }}
            whileHover={canConfirm ? { scale: 1.04 } : undefined}
            whileTap={canConfirm ? { scale: 0.94 } : undefined}
          >
            <div
              className="absolute inset-x-0 top-0 h-1/2 rounded-full pointer-events-none"
              style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.28) 0%, transparent 100%)' }}
            />
            {alreadySealed && allOthersSealed ? 'Save & Reseal ✦' : 'Confirm & Tuck ✦'}
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Physical 3-Layer Envelope Rig + Embedded Pocket Slot
// ─────────────────────────────────────────────────────────────
interface EnvelopeRigProps {
  phase: GeniePhase;
  letterStage: LetterStage;
  activeStep: 0 | 1 | 2;
  flapOpen: boolean;
  flapBehind: boolean;
  sealBroken: boolean;
  sealBursting: boolean;
  sealReformed: boolean;
  cushionBounce: number;
  envW: number;
  envH: number;
  cardW: number;
  cardH: number;
  envOffsetY: number;
  preventZoomFont: boolean;
  wishes: [string, string, string];
  sealed: [boolean, boolean, boolean];
  onSealBreak: () => void;
  onWishChange: (i: number, v: string) => void;
  onConfirmWish: () => void;
}

function EnvelopeRig({
  phase,
  letterStage,
  activeStep,
  flapOpen,
  flapBehind,
  sealBroken,
  sealBursting,
  sealReformed,
  cushionBounce,
  envW,
  envH,
  cardW,
  cardH,
  envOffsetY,
  preventZoomFont,
  wishes,
  sealed,
  onSealBreak,
  onWishChange,
  onConfirmWish,
}: EnvelopeRigProps) {
  const reduced = useReducedMotion();
  const tiltEnabled = phase === 'idle' || phase === 'sealed_ready';
  const { ref, transform, onMove, onLeave, onEnter } = use3DTilt(7, tiltEnabled);

  const isSending = phase === 'sending';
  const showLetter = phase === 'writing';
  const sealSize = Math.round(envW * 0.27);

  // Card positions inside PocketWell (bottom-aligned at bottom: 10px of envelope)
  const tuckedY = cardH - Math.round(envH * 0.41);
  const writingY = -(envH + 4);
  const wellTop = -(envH + cardH + 72);

  // Subtle cushion pulse when a letter finishes sliding inside
  const targetY = isSending ? envOffsetY - 460 : envOffsetY + cushionBounce;

  return (
    <motion.div
      className="relative select-none"
      animate={{
        y: targetY,
        scale: isSending ? 0.34 : 1,
        rotate: isSending ? -6 : 0,
        opacity: isSending ? 0 : 1,
        filter: isSending ? 'blur(4px)' : 'blur(0px)',
      }}
      transition={
        isSending
          ? { duration: 1.25, ease: [0.32, 0, 0.25, 1] }
          : cushionBounce !== 0
            ? { duration: 0.16, ease: 'easeOut' }
            : reduced
              ? { duration: 0.25 }
              : SPRING_ENV
      }
    >
      {/* Inner 3D tilt container (flat child stacking preserves exact z-index order while TopFlap & WaxSeal keep their own preserve-3d) */}
      <motion.div
        ref={ref}
        style={{
          width: envW,
          height: envH,
          transform,
        }}
        onMouseMove={onMove}
        onMouseLeave={onLeave}
        onMouseEnter={onEnter}
        className="relative"
      >
        {/* Floor Shadow (Layer 0) */}
        <div
          className="absolute pointer-events-none"
          style={{
            bottom: -24,
            left: '50%',
            transform: 'translateX(-50%)',
            width: '72%',
            height: 20,
            background: 'rgba(0,0,0,0.34)',
            filter: 'blur(16px)',
            borderRadius: '50%',
            zIndex: 0,
          }}
        />

        {/* ── LAYER 2 (when open): Top Flap (hinges behind Back Wall past -90deg) ── */}
        <div
          className="absolute top-0 left-0 right-0 pointer-events-none"
          style={{
            height: '53%',
            transformOrigin: 'top center',
            transformStyle: 'preserve-3d',
            transform: flapOpen
              ? 'perspective(900px) rotateX(-168deg)'
              : 'perspective(900px) rotateX(0deg)',
            transition: reduced
              ? 'transform 0.25s ease'
              : 'transform 0.85s cubic-bezier(0.22, 1, 0.36, 1)',
            zIndex: flapBehind ? 0 : 6,
          }}
        >
          {/* Outer Flap Face (visible 0deg -> -90deg) */}
          <div
            className="absolute inset-0"
            style={{ backfaceVisibility: 'hidden' }}
          >
            <svg width="100%" height="100%" viewBox="0 0 400 138" preserveAspectRatio="none" fill="none">
              <defs>
                <linearGradient id="flapOuter" x1="0" y1="0" x2="400" y2="138" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#fdf5e8" />
                  <stop offset="100%" stopColor="#ebd6ba" />
                </linearGradient>
              </defs>
              <path d="M0 0 L400 0 L200 136 Z" fill="url(#flapOuter)" stroke="rgba(175,148,105,0.32)" strokeWidth="0.9" />
              <line x1="200" y1="0" x2="200" y2="136" stroke="rgba(175,148,105,0.12)" strokeWidth="0.7" />
              <path d="M0 0 L185 0 L92 64 Z" fill="rgba(255,255,255,0.14)" />
            </svg>
          </div>

          {/* Inner Flap Liner Face (visible -90deg -> -168deg) */}
          <div
            className="absolute inset-0"
            style={{
              transform: 'rotateX(180deg)',
              backfaceVisibility: 'hidden',
            }}
          >
            <svg width="100%" height="100%" viewBox="0 0 400 138" preserveAspectRatio="none" fill="none">
              <defs>
                <linearGradient id="flapInner" x1="200" y1="0" x2="200" y2="138" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#f6dce4" />
                  <stop offset="100%" stopColor="#fdf0f4" />
                </linearGradient>
              </defs>
              <path d="M0 0 L400 0 L200 136 Z" fill="url(#flapInner)" stroke="rgba(190,145,140,0.35)" strokeWidth="0.9" />
              <path d="M16 4 L384 4 L200 126 Z" fill="none" stroke="rgba(195,155,105,0.32)" strokeWidth="0.8" />
            </svg>
          </div>
        </div>

        {/* ── LAYER 1: Back Wall + Blush Pocket Liner ── */}
        <div
          className="absolute inset-0 rounded-[8px] overflow-hidden pointer-events-none"
          style={{
            zIndex: 1,
            background: 'linear-gradient(162deg, #fefaf3 0%, #f5ebdd 55%, #ecdbc6 100%)',
            border: '1px solid rgba(195,168,130,0.58)',
            boxShadow: '0 24px 70px rgba(0,0,0,0.28), 0 6px 20px rgba(0,0,0,0.14), inset 0 1.5px 0 rgba(255,255,255,0.92)',
          }}
        >
          {/* Blush inner pocket liner (revealed as top flap opens) */}
          <div
            className="absolute inset-x-[6px] top-[5px] h-[54%] rounded-t-[5px]"
            style={{
              background: 'linear-gradient(180deg, #f9e1e9 0%, #f7e9ed 65%, #f5ebd8 100%)',
              borderTop: '1px solid rgba(205, 160, 170, 0.35)',
              boxShadow: 'inset 0 6px 14px rgba(155, 95, 110, 0.12)',
            }}
          />
        </div>

        {/* ── LAYER 3: Pocket Well (clips strictly below envelope bottom stitch; leaves top/side glow unclipped) ── */}
        <div
          className="absolute pointer-events-none"
          style={{
            left: 4,
            right: 4,
            bottom: 10,
            top: wellTop,
            overflow: 'visible',
            clipPath: 'inset(-1200px -100px 0px -100px)',
            zIndex: showLetter && letterStage === 'writing' ? 10 : 2,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          {showLetter && (
            <WishLetter
              key={activeStep}
              stepIndex={activeStep}
              stage={letterStage}
              value={wishes[activeStep]}
              onChange={(v) => onWishChange(activeStep, v)}
              onConfirm={onConfirmWish}
              alreadySealed={sealed[activeStep]}
              allOthersSealed={sealed.filter((_, idx) => idx !== activeStep).every(Boolean)}
              cardW={cardW}
              cardH={cardH}
              tuckedY={tuckedY}
              writingY={writingY}
              preventZoomFont={preventZoomFont}
            />
          )}
        </div>

        {/* ── LAYER 4: Solid Opaque Front V-Pocket Face ── */}
        <div
          className="absolute inset-0 rounded-[8px] overflow-hidden pointer-events-none"
          style={{ zIndex: 4 }}
        >
          <svg
            className="absolute inset-0 w-full h-full"
            viewBox="0 0 400 260"
            preserveAspectRatio="none"
            fill="none"
          >
            <defs>
              <linearGradient id="pocketLeft" x1="0" y1="0" x2="200" y2="260" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fbf4e8" />
                <stop offset="100%" stopColor="#ede0cb" />
              </linearGradient>
              <linearGradient id="pocketRight" x1="400" y1="0" x2="200" y2="260" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#f9f0e2" />
                <stop offset="100%" stopColor="#ead9c1" />
              </linearGradient>
              <linearGradient id="pocketBottom" x1="200" y1="112" x2="200" y2="260" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#fef8ee" />
                <stop offset="100%" stopColor="#eddcc4" />
              </linearGradient>
            </defs>
            {/* Left & Right opaque V-folds */}
            <path d="M0 0 L0 260 L200 134 Z" fill="url(#pocketLeft)" stroke="rgba(175,148,105,0.28)" strokeWidth="0.7" />
            <path d="M400 0 L400 260 L200 134 Z" fill="url(#pocketRight)" stroke="rgba(175,148,105,0.28)" strokeWidth="0.7" />
            {/* Bottom opaque V-fold */}
            <path d="M0 260 L200 112 L400 260 Z" fill="url(#pocketBottom)" stroke="rgba(175,148,105,0.34)" strokeWidth="0.8" />
          </svg>

          {/* Subtle double gold trim inside front rim */}
          <div
            className="absolute inset-[6px] rounded-[5px] pointer-events-none"
            style={{ border: '0.75px solid rgba(175, 140, 85, 0.25)' }}
          />

          {/* Lower-left calligraphy (clear of wax seal & top flap crease) */}
          <div className="absolute bottom-4 left-5 pointer-events-none">
            <p
              className="font-playfair italic"
              style={{
                fontSize: envW < 360 ? 11 : 12.5,
                color: 'rgba(107, 76, 48, 0.88)',
                letterSpacing: '0.09em',
                lineHeight: 1.45,
              }}
            >
              For You,<br />With All My Love
            </p>
          </div>

          {/* Lower-right circular postmark + SPRING postage stamp (never crossed by closed flap) */}
          <div
            className="absolute bottom-3.5 right-[72px] w-8 h-8 rounded-full flex items-center justify-center pointer-events-none"
            style={{ border: '1px solid rgba(145, 108, 62, 0.32)' }}
          >
            <span
              className="font-playfair uppercase"
              style={{
                fontSize: 6.5,
                color: 'rgba(130, 95, 55, 0.55)',
                textAlign: 'center',
                lineHeight: 1.2,
              }}
            >
              FOR<br />YOU
            </span>
          </div>

          <div
            className="absolute bottom-3.5 right-4 flex flex-col items-center justify-center gap-0.5 rounded-[2px] pointer-events-none"
            style={{
              width: envW < 360 ? 40 : 46,
              height: envW < 360 ? 48 : 54,
              background: 'linear-gradient(145deg, #fce8f2 0%, #f2b8d4 100%)',
              border: '1px solid rgba(200, 145, 165, 0.65)',
              boxShadow: 'inset 0 0 0 2px rgba(255,255,255,0.75), 0 2px 6px rgba(0,0,0,0.10)',
            }}
          >
            <span style={{ fontSize: envW < 360 ? 18 : 20, lineHeight: 1 }}>🌸</span>
            <span style={{ fontSize: 6.5, color: 'rgba(138, 52, 86, 0.85)', letterSpacing: '0.12em', fontWeight: 600 }}>
              SPRING
            </span>
          </div>
        </div>

        {/* ── LAYER 5: Wax Seal + Burst (top: 50%, left: 50% centered cleanly) ── */}
        <div
          className="absolute pointer-events-none"
          style={{
            top: '51%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 20,
          }}
        >
          <WaxSeal
            onBreak={onSealBreak}
            broken={sealBroken}
            reformed={sealReformed}
            sealSize={sealSize}
            bursting={sealBursting}
            interactive={phase === 'idle'}
          />
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Response Shimmer
// ─────────────────────────────────────────────────────────────
function ResponseShimmer({ accent, accentLight, border }: { accent: string; accentLight: string; border: string }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className="rounded-xl px-4 py-4"
      style={{
        background: `linear-gradient(135deg, ${accentLight.replace('0.36', '0.12')}, ${accentLight.replace('0.36', '0.05')})`,
        border: `1px solid ${border}`,
      }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35 }}
    >
      <div className="flex items-center gap-3">
        <motion.span
          style={{ fontSize: 13, color: accent }}
          animate={reduced ? { rotate: 0 } : { rotate: [0, 360] }}
          transition={reduced ? { duration: 0 } : { duration: 2.2, repeat: Infinity, ease: 'linear' }}
        >
          ✦
        </motion.span>
        <div className="flex-1 flex flex-col gap-2">
          <motion.div
            className="rounded-full h-2.5"
            style={{ background: accentLight, width: '78%' }}
            animate={reduced ? { opacity: 0.65 } : { opacity: [0.4, 0.9, 0.4] }}
            transition={reduced ? { duration: 0 } : { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.div
            className="rounded-full h-2.5"
            style={{ background: accentLight, width: '55%' }}
            animate={reduced ? { opacity: 0.5 } : { opacity: [0.3, 0.7, 0.3] }}
            transition={reduced ? { duration: 0 } : { duration: 1.6, repeat: Infinity, ease: 'easeInOut', delay: 0.2 }}
          />
        </div>
      </div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Genie Granted Message
// ─────────────────────────────────────────────────────────────
interface GenieRevealProps {
  wishes: [string, string, string];
  responses: string[];
  loading: boolean;
}

function GenieReveal({ wishes, responses, loading }: GenieRevealProps) {
  const TITLE = 'Your wishes have been heard.'.split(' ');
  const reduced = useReducedMotion();

  return (
    <motion.div
      className="flex flex-col items-center gap-7 md:gap-8 w-full max-w-[680px] mx-auto px-4 sm:px-5 pt-20 pb-14"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.65 }}
    >
      {/* Floating stars header */}
      <motion.div
        className="flex gap-3 items-center"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.1, ease: EASE }}
      >
        {['✦', '✧', '★', '✧', '✦'].map((s, i) => (
          <motion.span
            key={i}
            style={{ fontSize: 14 + (i === 2 ? 4 : 0), color: i === 2 ? '#c28b00' : '#9f1239' }}
            animate={reduced ? { opacity: 0.85 } : { y: [0, -5, 0], opacity: [0.55, 1, 0.55] }}
            transition={{ duration: 2.2 + i * 0.3, repeat: reduced ? 0 : Infinity, delay: i * 0.22, ease: 'easeInOut' }}
          >
            {s}
          </motion.span>
        ))}
      </motion.div>

      {/* Title */}
      <div className="text-center">
        <h2 className="font-playfair text-2xl sm:text-3xl md:text-4xl flex flex-wrap justify-center gap-x-2.5 md:gap-x-3 gap-y-1.5">
          {TITLE.map((word, i) => (
            <motion.span
              key={i}
              className="inline-block"
              style={{
                background: 'linear-gradient(162deg, #1e293b 0%, #8B0000 45%, #1e293b 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                filter: 'drop-shadow(0 0 18px rgba(255,255,255,0.85))',
              }}
              initial={{ opacity: 0, y: 28, filter: 'blur(12px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.9, delay: 0.25 + i * 0.12, ease: EASE }}
            >
              {word}
            </motion.span>
          ))}
        </h2>
        <motion.p
          className="font-playfair italic mt-2.5"
          style={{ fontSize: 13.5, color: '#7f1d1d', letterSpacing: '0.18em' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.0, duration: 0.7 }}
        >
          — Your Genie speaks —
        </motion.p>
      </div>

      {/* Three wish cards */}
      <div className="flex flex-col gap-4 md:gap-5 w-full">
        {wishes.map((wish, i) => {
          const ls = LETTER_STYLES[i];
          return (
            <motion.div
              key={i}
              className="relative rounded-[22px] overflow-hidden"
              style={{
                background: 'linear-gradient(148deg, rgba(255,255,255,0.86) 0%, rgba(255,250,255,0.74) 100%)',
                backdropFilter: 'blur(28px) saturate(160%)',
                WebkitBackdropFilter: 'blur(28px) saturate(160%)',
                border: `1px solid ${ls.border}`,
                boxShadow: `inset 0 1.5px 0 rgba(255,255,255,0.95), 0 10px 40px rgba(0,0,0,0.08), 0 0 0 0.5px ${ls.accentLight}`,
              }}
              initial={{ opacity: 0, x: i % 2 === 0 ? -24 : 24, filter: 'blur(8px)' }}
              animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.8, delay: 0.65 + i * 0.18, ease: EASE }}
            >
              <div
                className="absolute left-0 top-0 bottom-0 w-1 rounded-l-[22px]"
                style={{ background: `linear-gradient(180deg, ${ls.accent}dd, ${ls.accent}55)` }}
              />
              <div
                className="absolute inset-x-0 top-0 h-1/2 pointer-events-none"
                style={{
                  background: 'linear-gradient(180deg, rgba(255,255,255,0.45) 0%, transparent 100%)',
                  borderRadius: '22px 22px 60% 60% / 22px 22px 32px 32px',
                }}
              />

              <div className="px-6 py-5 pl-7 md:px-7 md:pl-8">
                <div className="flex items-center gap-2 mb-2.5">
                  <span style={{ fontSize: 16 }}>{ls.flower}</span>
                  <p
                    className="font-playfair uppercase tracking-[0.22em] font-medium"
                    style={{ fontSize: 10, color: ls.accent }}
                  >
                    {ls.label}
                  </p>
                </div>

                <p className="font-playfair italic leading-relaxed text-slate-800" style={{ fontSize: 16.5, lineHeight: 1.65 }}>
                  &ldquo;{wish.trim() || 'A secret wish, held close to the heart'}&rdquo;
                </p>

                <motion.div
                  className="flex items-center gap-3 my-3.5"
                  initial={{ opacity: 0, scaleX: 0.4 }}
                  animate={{ opacity: 1, scaleX: 1 }}
                  transition={{ duration: 0.65, delay: 0.9 + i * 0.18, ease: EASE }}
                >
                  <div className="flex-1 h-px" style={{ background: `linear-gradient(90deg, transparent, ${ls.accentLight})` }} />
                  <span style={{ fontSize: 11, color: ls.accent }}>✦</span>
                  <div className="flex-1 h-px" style={{ background: `linear-gradient(90deg, ${ls.accentLight}, transparent)` }} />
                </motion.div>

                <AnimatePresence mode="wait">
                  {loading ? (
                    <ResponseShimmer
                      key="shimmer"
                      accent={ls.accent}
                      accentLight={ls.accentLight}
                      border={ls.border}
                    />
                  ) : responses[i] ? (
                    <motion.div
                      key="response"
                      className="rounded-xl px-4 py-3"
                      style={{
                        background: `linear-gradient(135deg, ${ls.accentLight.replace('0.36', '0.12')}, ${ls.accentLight.replace('0.36', '0.05')})`,
                        border: `1px solid ${ls.border}`,
                      }}
                      initial={{ opacity: 0, y: 8, filter: 'blur(6px)' }}
                      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.6, ease: EASE }}
                    >
                      <div className="flex items-start gap-2.5">
                        <span style={{ fontSize: 13, color: ls.accent, flexShrink: 0, paddingTop: 2 }}>
                          ✦
                        </span>
                        <p
                          className="font-playfair italic leading-relaxed"
                          style={{
                            fontSize: 14.5,
                            color: ls.accent,
                            letterSpacing: '0.02em',
                            lineHeight: 1.65,
                          }}
                        >
                          {responses[i]}
                        </p>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Closing verse */}
      <motion.div
        className="text-center pb-4"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.9, delay: 1.5, ease: EASE }}
      >
        <p
          className="font-playfair font-semibold italic text-slate-700"
          style={{ fontSize: 15, letterSpacing: '0.06em', lineHeight: 2.0 }}
        >
          With all the magic woven into every spring day,<br />
          your wishes are written in the stars forever.
        </p>
        <div className="flex justify-center gap-3 mt-4 opacity-80">
          {['🌸', '✦', '🌸'].map((s, i) => (
            <span key={i} style={{ fontSize: 19 }}>{s}</span>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Lightweight Canvas Starfield + Rich Night / Dawn Backdrop
// ─────────────────────────────────────────────────────────────
function StarfieldCanvas({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rand = mulberry32(20261204);
    const stars = Array.from({ length: 120 }, () => ({
      x: rand(),
      y: rand(),
      r: 0.6 + rand() * 1.6,
      phase: rand() * Math.PI * 2,
      speed: 0.6 + rand() * 1.4,
      base: 0.3 + rand() * 0.65,
    }));

    let width = 0;
    let height = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    const draw = (timeMs: number) => {
      const t = timeMs * 0.001;
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const twinkle = reduced
          ? s.base
          : s.base * (0.45 + 0.55 * Math.sin(t * s.speed + s.phase));
        ctx.fillStyle = `rgba(255, 250, 240, ${twinkle.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x * width, s.y * height, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!reduced) {
        rafId = requestAnimationFrame(draw);
      }
    };

    if (reduced) {
      draw(0);
    } else {
      rafId = requestAnimationFrame(draw);
    }

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [active, reduced]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 pointer-events-none"
      aria-hidden="true"
    />
  );
}

function MagicBackground({ phase }: { phase: GeniePhase | null }) {
  const isNight = phase !== null && phase !== 'granted';
  const isGranted = phase === 'granted';

  return (
    <motion.div
      className="fixed inset-0 pointer-events-none"
      style={{ zIndex: 50 }}
      initial={{ opacity: 0 }}
      animate={{ opacity: phase !== null ? 1 : 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.7, ease: EASE }}
    >
      {/* Rich indigo-night opacity completely veils underlying Polaroids/cards without heavy full-screen blur */}
      <motion.div
        className="absolute inset-0"
        animate={{
          background: isGranted
            ? 'linear-gradient(180deg, rgba(255, 232, 242, 0.72) 0%, rgba(253, 218, 232, 0.58) 100%)'
            : 'radial-gradient(ellipse 100% 90% at 50% 38%, rgba(18, 24, 58, 0.92) 0%, rgba(8, 11, 30, 0.96) 100%)',
        }}
        transition={{ duration: 1.1, ease: EASE }}
      />

      {isNight && (
        <div className="absolute inset-0 overflow-hidden">
          <StarfieldCanvas active={isNight} />
          <div
            className="absolute pointer-events-none"
            style={{
              top: '12%',
              left: '-10%',
              right: '-10%',
              height: '42%',
              background: 'radial-gradient(ellipse 120% 50% at 55% 50%, rgba(140, 130, 210, 0.10) 0%, transparent 75%)',
              transform: 'rotate(-10deg)',
              filter: 'blur(26px)',
            }}
          />
        </div>
      )}

      {isGranted && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'radial-gradient(ellipse 75% 55% at 50% 30%, rgba(255, 224, 150, 0.20) 0%, transparent 72%)',
          }}
        />
      )}
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Entrance Cue (Framer x: '-50%' prevents transform clobbering)
// ─────────────────────────────────────────────────────────────
function EntranceCue() {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className="absolute pointer-events-none text-center"
      style={{ top: -64, left: '50%' }}
      initial={{ opacity: 0, x: '-50%', y: 12 }}
      animate={{ opacity: 1, x: '-50%', y: 0 }}
      exit={{ opacity: 0, x: '-50%', y: -10 }}
      transition={{ duration: 0.7, ease: EASE }}
    >
      <p
        className="font-playfair italic tracking-[0.22em] text-amber-100/90 uppercase whitespace-nowrap"
        style={{ fontSize: 11 }}
      >
        A sealed letter awaits you
      </p>
      <motion.div
        className="flex justify-center mt-1.5"
        animate={reduced ? { y: 0 } : { y: [0, 6, 0] }}
        transition={{ duration: 2.0, repeat: reduced ? 0 : Infinity, ease: 'easeInOut' }}
      >
        <svg width="12" height="16" viewBox="0 0 12 16" fill="none" aria-hidden="true">
          <path
            d="M6 2 L6 13 M2 9 L6 13 L10 9"
            stroke="rgba(254, 243, 199, 0.75)"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </motion.div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Grant Wishes Button (unified entrance wrapper + float inner button)
// ─────────────────────────────────────────────────────────────
function GrantButton({ onGrant }: { onGrant: () => void }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.88 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 16, scale: 0.9 }}
      transition={{ duration: 0.6, ease: EASE }}
    >
      <motion.button
        type="button"
        onClick={onGrant}
        className="relative px-8 py-3.5 rounded-full font-playfair italic text-white overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
        style={{
          fontSize: 14,
          letterSpacing: '0.12em',
          background: 'linear-gradient(135deg, #8B0000 0%, #C41E3A 48%, #8B0000 100%)',
          boxShadow: '0 10px 34px rgba(196,30,58,0.58), inset 0 1.5px 0 rgba(255,210,190,0.42), 0 0 0 1px rgba(255,200,180,0.28)',
        }}
        animate={reduced ? { y: 0 } : { y: [0, -4, 0] }}
        transition={{ duration: 2.8, repeat: reduced ? 0 : Infinity, ease: 'easeInOut' }}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.92 }}
      >
        <div
          className="absolute inset-x-0 top-0 h-1/2 rounded-full pointer-events-none"
          style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.24) 0%, transparent 100%)' }}
        />
        {!reduced && (
          <motion.div
            className="absolute pointer-events-none"
            style={{
              top: '-60%',
              left: '-60%',
              width: '220%',
              height: '220%',
              background: 'linear-gradient(45deg, transparent 35%, rgba(255,235,220,0.22) 50%, transparent 65%)',
            }}
            animate={{ x: ['-55%', '55%'] }}
            transition={{ duration: 3.0, repeat: Infinity, ease: 'linear', repeatDelay: 1.6 }}
          />
        )}
        ✦ Grant My Wishes ✦
      </motion.button>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Main GenieWish Orchestrator
// ─────────────────────────────────────────────────────────────
export default function GenieWish() {
  const isClimaxSettled = useStoryStore(s => s.isClimaxSettled);
  const setWishModalOpen = useStoryStore(s => s.setWishModalOpen);
  const setWishDawnSky = useStoryStore(s => s.setWishDawnSky);
  const vp = useViewportSize();
  const reduced = useReducedMotion();

  const [phase, setPhase] = useState<GeniePhase | null>(null);
  const [resumePhase, setResumePhase] = useState<'idle' | 'writing' | 'sealed_ready' | 'granted'>('idle');
  const [letterStage, setLetterStage] = useState<LetterStage>('emerging');
  const [activeStep, setActiveStep] = useState<0 | 1 | 2>(0);
  const [unlockedStep, setUnlockedStep] = useState<number>(0);

  const [wishes, setWishes] = useState<[string, string, string]>(['', '', '']);
  const [sealed, setSealed] = useState<[boolean, boolean, boolean]>([false, false, false]);

  const [flapOpen, setFlapOpen] = useState(false);
  const [flapBehind, setFlapBehind] = useState(false);
  const [sealBroken, setSealBroken] = useState(false);
  const [sealBursting, setSealBursting] = useState(false);
  const [sealReformed, setSealReformed] = useState(false);
  const [cushionBounce, setCushionBounce] = useState(0);

  const [requestTriggerId, setRequestTriggerId] = useState(0);
  const [submittedWishes, setSubmittedWishes] = useState<[string, string, string]>(['', '', '']);
  const [responses, setResponses] = useState<string[]>([]);
  const [loadingResponses, setLoadingResponses] = useState(false);

  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const sealLockRef = useRef(false);
  const transitionLockRef = useRef(false);
  const pendingStepRef = useRef<0 | 1 | 2 | null>(null);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  // Sync modal flags to store
  useEffect(() => {
    setWishModalOpen(phase !== null);
    setWishDawnSky(phase === 'granted');
  }, [phase, setWishModalOpen, setWishDawnSky]);

  const isModalOpen = phase !== null;

  // Lock background document scroll cleanly while compensating scrollbar width to avoid horizontal jump
  useEffect(() => {
    if (!isModalOpen) return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    const prevBodyPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      document.body.style.paddingRight = prevBodyPaddingRight;
    };
  }, [isModalOpen]);

  // Reset all GenieWish state only when promises explicitly reset (scrolled back to Winter)
  useEffect(() => {
    return useStoryStore.subscribe((state, prevState) => {
      if (state.plantedCount === 0 && prevState.plantedCount > 0) {
        clearAllTimers();
        sealLockRef.current = false;
        transitionLockRef.current = false;
        pendingStepRef.current = null;
        setPhase(null);
        setResumePhase('idle');
        setLetterStage('emerging');
        setActiveStep(0);
        setUnlockedStep(0);
        setWishes(['', '', '']);
        setSealed([false, false, false]);
        setFlapOpen(false);
        setFlapBehind(false);
        setSealBroken(false);
        setSealBursting(false);
        setSealReformed(false);
        setCushionBounce(0);
        setRequestTriggerId(0);
        setResponses([]);
        setLoadingResponses(false);
      }
    });
  }, [clearAllTimers]);

  useEffect(() => {
    return () => {
      clearAllTimers();
      setWishModalOpen(false);
      setWishDawnSky(false);
    };
  }, [clearAllTimers, setWishModalOpen, setWishDawnSky]);

  // Prefetch Gemini API immediately on 'sending' (Strict Mode safe with AbortController)
  useEffect(() => {
    if (requestTriggerId === 0) return;

    const controller = new AbortController();
    let active = true;

    fetch('/api/genie', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wishes: submittedWishes }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const valid =
          Array.isArray(data?.responses) &&
          data.responses.length === 3 &&
          data.responses.every((item: unknown) => typeof item === 'string' && item.trim().length > 0);
        return valid ? (data.responses as string[]) : FALLBACK_RESPONSES;
      })
      .then((resList) => {
        if (active && !controller.signal.aborted) {
          setResponses(resList);
          setLoadingResponses(false);
        }
      })
      .catch(() => {
        if (active && !controller.signal.aborted) {
          setResponses(FALLBACK_RESPONSES);
          setLoadingResponses(false);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [requestTriggerId, submittedWishes]);

  // Compute responsive envelope & card stack geometry across desktop, 720p, mobile & short landscape viewports
  const maxEnvWForHeight = vp.height < 620 ? Math.floor((vp.height - 90) * 0.42 / 0.65) : 400;
  const envW = Math.max(220, Math.min(400, Math.floor(vp.width * 0.9), maxEnvWForHeight));
  const envH = Math.round(envW * 0.65);
  const cardW = Math.min(328, envW - 32);
  const preferredCardH = vp.height < 700 ? 252 : vp.height < 780 ? 276 : 302;
  const maxCardHForHeight = Math.max(176, vp.height - envH - 86);
  const cardH = Math.min(preferredCardH, maxCardHForHeight);
  const preventZoomFont = vp.width < 640;

  const stackTop = Math.max(60, Math.round((vp.height - (cardH + 14 + envH)) / 2) + 18);
  const loweredEnvOffsetY = Math.round(stackTop + cardH + 14 + envH / 2 - vp.height / 2);

  const envOffsetY =
    phase === 'idle'
      ? 0
      : phase === 'resealing' || phase === 'sealed_ready' || phase === 'sending'
        ? -26
        : loweredEnvOffsetY;

  // Helpers for opening / emerging / resealing choreography
  const startEmergeStep = useCallback((step: 0 | 1 | 2) => {
    pendingStepRef.current = null;
    setPhase('writing');
    setActiveStep(step);
    setLetterStage('emerging');
    scheduleTimer(() => {
      transitionLockRef.current = false;
      setLetterStage('writing');
    }, reduced ? 265 : 580);
  }, [reduced, scheduleTimer]);

  const handleOpenFromGarden = useCallback(() => {
    clearAllTimers();
    transitionLockRef.current = false;
    pendingStepRef.current = null;
    if (resumePhase === 'granted') {
      setPhase('granted');
      return;
    }
    if (resumePhase === 'sealed_ready') {
      setFlapOpen(false);
      setFlapBehind(false);
      setSealBroken(false);
      setSealReformed(true);
      setPhase('sealed_ready');
      return;
    }
    if (resumePhase === 'writing') {
      setFlapOpen(true);
      setFlapBehind(true);
      setSealBroken(true);
      setPhase('writing');
      setLetterStage('writing');
      return;
    }
    sealLockRef.current = false;
    setFlapOpen(false);
    setFlapBehind(false);
    setSealBroken(false);
    setSealBursting(false);
    setSealReformed(false);
    setPhase('idle');
  }, [clearAllTimers, resumePhase]);

  const handleReturnToGarden = useCallback(() => {
    if (phase === 'sending') return;
    clearAllTimers();
    transitionLockRef.current = false;

    if (phase === 'granted') {
      setResumePhase('granted');
    } else if (phase === 'sealed_ready' || phase === 'resealing') {
      setResumePhase('sealed_ready');
    } else if (phase === 'writing' || phase === 'opening') {
      if (pendingStepRef.current !== null) {
        setActiveStep(pendingStepRef.current);
        pendingStepRef.current = null;
        setResumePhase('writing');
      } else if (phase === 'writing' && letterStage === 'tucking') {
        const nextUnsealed = sealed.findIndex(s => !s);
        if (nextUnsealed === -1) {
          setFlapOpen(false);
          setFlapBehind(false);
          setSealBroken(false);
          setSealReformed(true);
          setResumePhase('sealed_ready');
        } else {
          setActiveStep(nextUnsealed as 0 | 1 | 2);
          setResumePhase('writing');
        }
      } else {
        setResumePhase('writing');
      }
    } else {
      setResumePhase('idle');
    }
    setPhase(null);
  }, [clearAllTimers, letterStage, phase, sealed]);

  useEffect(() => {
    if (phase === null || phase === 'sending') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleReturnToGarden();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, handleReturnToGarden]);

  const handleSealBreak = useCallback(() => {
    if (phase !== 'idle' || sealLockRef.current) return;
    sealLockRef.current = true;
    transitionLockRef.current = true;
    setSealBursting(true);
    setSealBroken(true);
    scheduleTimer(() => setSealBursting(false), 1500);

    scheduleTimer(() => {
      setPhase('opening');
      setFlapOpen(true);
      // Flap crosses -90deg edge-on at ~122ms along 850ms cubic-bezier(0.22, 1, 0.36, 1)
      scheduleTimer(() => setFlapBehind(true), reduced ? 120 : 122);
      scheduleTimer(() => startEmergeStep(0), reduced ? 270 : 760);
    }, reduced ? 120 : 280);
  }, [phase, reduced, scheduleTimer, startEmergeStep]);

  const handleWishChange = useCallback((i: number, v: string) => {
    setWishes(prev => {
      const next = [...prev] as [string, string, string];
      next[i] = v;
      return next;
    });
    if (!v.trim()) {
      setSealed(prev => {
        if (!prev[i]) return prev;
        const next = [...prev] as [boolean, boolean, boolean];
        next[i] = false;
        return next;
      });
    }
  }, []);

  const triggerCushionBounce = useCallback(() => {
    if (reduced) return;
    setCushionBounce(4);
    scheduleTimer(() => setCushionBounce(0), 170);
  }, [reduced, scheduleTimer]);

  const handleConfirmWish = useCallback(() => {
    if (phase !== 'writing' || letterStage !== 'writing' || transitionLockRef.current) return;
    if (!wishes[activeStep].trim()) return;
    transitionLockRef.current = true;

    const nextSealed = [...sealed] as [boolean, boolean, boolean];
    nextSealed[activeStep] = true;
    setSealed(nextSealed);

    const nextUnlocked = Math.max(unlockedStep, Math.min(2, activeStep + 1));
    setUnlockedStep(nextUnlocked);
    setLetterStage('tucking');

    scheduleTimer(() => triggerCushionBounce(), reduced ? 130 : 500);

    scheduleTimer(() => {
      const nextUnsealed = nextSealed.findIndex(s => !s);
      if (nextUnsealed !== -1) {
        startEmergeStep(nextUnsealed as 0 | 1 | 2);
      } else {
        setPhase('resealing');
        setFlapOpen(false);
        // Closing flap crosses -90deg edge-on at ~102ms along 850ms cubic-bezier(0.22, 1, 0.36, 1)
        scheduleTimer(() => setFlapBehind(false), reduced ? 125 : 105);
        scheduleTimer(() => {
          setSealBroken(false);
          setSealReformed(true);
          transitionLockRef.current = false;
          setPhase('sealed_ready');
        }, reduced ? 270 : 720);
      }
    }, reduced ? 265 : 580);
  }, [
    activeStep,
    letterStage,
    phase,
    reduced,
    scheduleTimer,
    sealed,
    startEmergeStep,
    triggerCushionBounce,
    unlockedStep,
    wishes,
  ]);

  const handleSelectStepPill = useCallback((targetIdx: 0 | 1 | 2) => {
    if (transitionLockRef.current) return;
    if (phase === 'writing') {
      if (letterStage !== 'writing' || targetIdx === activeStep) return;
      if (!sealed[targetIdx] && targetIdx > unlockedStep) return;

      transitionLockRef.current = true;
      pendingStepRef.current = targetIdx;
      setLetterStage('tucking');
      scheduleTimer(() => triggerCushionBounce(), reduced ? 130 : 500);
      scheduleTimer(() => startEmergeStep(targetIdx), reduced ? 265 : 580);
      return;
    }

    if (phase === 'sealed_ready') {
      transitionLockRef.current = true;
      pendingStepRef.current = targetIdx;
      setPhase('opening');
      setSealBroken(true);
      setSealReformed(false);
      setFlapOpen(true);
      scheduleTimer(() => setFlapBehind(true), reduced ? 120 : 122);
      scheduleTimer(() => startEmergeStep(targetIdx), reduced ? 270 : 740);
    }
  }, [
    activeStep,
    letterStage,
    phase,
    reduced,
    scheduleTimer,
    sealed,
    startEmergeStep,
    triggerCushionBounce,
    unlockedStep,
  ]);

  const handleGrant = useCallback(() => {
    if (phase !== 'sealed_ready' || !sealed.every(Boolean) || transitionLockRef.current) return;
    transitionLockRef.current = true;
    setSubmittedWishes([...wishes] as [string, string, string]);
    setResponses([]);
    setLoadingResponses(true);
    setRequestTriggerId(id => id + 1);
    setPhase('sending');
    scheduleTimer(() => {
      transitionLockRef.current = false;
      setPhase('granted');
    }, reduced ? 350 : 1350);
  }, [phase, reduced, scheduleTimer, sealed, wishes]);

  if (!isClimaxSettled && phase === null) return null;

  const allSealed = sealed.every(Boolean);
  const showFloatingPrompt = isClimaxSettled && phase === null;
  const showEnvelopeStage = phase !== null && phase !== 'granted';
  const showStepPills = phase === 'writing' || phase === 'resealing' || phase === 'sealed_ready';
  const isTransitioning = phase === 'opening' || phase === 'resealing' || phase === 'sending' || (phase === 'writing' && letterStage !== 'writing');

  const promptLabel =
    resumePhase === 'granted'
      ? 'View Genie’s Blessings'
      : resumePhase === 'sealed_ready' || resumePhase === 'writing'
        ? 'Continue Your Wishes'
        : 'A Sealed Letter Awaits';

  return (
    <>
      {/* ── Non-destructive floating entry pill in Garden after Climax settles ── */}
      <AnimatePresence>
        {showFloatingPrompt && (
          <motion.div
            key="genie-entry-pill"
            className="fixed bottom-7 md:bottom-10 left-1/2 z-40 pointer-events-auto"
            initial={{ opacity: 0, x: '-50%', y: 20, scale: 0.9 }}
            animate={{ opacity: 1, x: '-50%', y: 0, scale: 1 }}
            exit={{ opacity: 0, x: '-50%', y: 16, scale: 0.92 }}
            transition={{ duration: 0.65, ease: EASE }}
          >
            <motion.button
              type="button"
              onClick={handleOpenFromGarden}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.95 }}
              className="flex items-center gap-2 sm:gap-2.5 px-3.5 py-2 sm:px-5 sm:py-2.5 rounded-full cursor-pointer shadow-[0_12px_36px_rgba(139,0,0,0.28)] border border-rose-200/80 bg-white/85 backdrop-blur-xl text-slate-800 hover:bg-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <span
                className="w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[10px] sm:text-[11px] text-amber-100 shrink-0"
                style={{
                  background: 'radial-gradient(circle at 35% 30%, #D42040 0%, #8B0000 100%)',
                  boxShadow: '0 2px 8px rgba(139,0,0,0.45)',
                }}
                aria-hidden="true"
              >
                ✦
              </span>
              <span className="font-playfair italic text-xs sm:text-sm tracking-wide whitespace-nowrap">
                {promptLabel}
              </span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Night Sky / Dawn Sky Backdrop ── */}
      <AnimatePresence>
        {phase !== null && <MagicBackground key="magic-bg" phase={phase} />}
      </AnimatePresence>

      {/* ── Top Utility Bar: Return to Garden + Wish Step Pills ── */}
      <AnimatePresence>
        {phase !== null && phase !== 'sending' && (
          <motion.div
            key="top-bar"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.4 }}
            className="fixed top-3.5 sm:top-4 inset-x-0 px-3 sm:px-6 z-[58] flex flex-nowrap items-center justify-between gap-2 pointer-events-none"
          >
            <button
              type="button"
              onClick={handleReturnToGarden}
              className={[
                'pointer-events-auto inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-xs font-playfair italic tracking-wide whitespace-nowrap shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2',
                phase === 'granted'
                  ? 'bg-white/80 text-slate-800 border border-rose-200/70 hover:bg-white shadow-sm focus-visible:ring-rose-400'
                  : 'bg-slate-900/65 text-amber-50/90 border border-white/15 hover:bg-slate-900/85 hover:text-white backdrop-blur-md focus-visible:ring-amber-300',
              ].join(' ')}
            >
              <span aria-hidden="true">←</span>
              <span>
                <span className="hidden min-[420px]:inline">Return to </span>Garden
              </span>
            </button>

            {showStepPills && (
              <div
                className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 bg-slate-900/60 backdrop-blur-md border border-white/15 rounded-full p-1 shrink-0"
                role="tablist"
                aria-label="Wish letters"
              >
                {([0, 1, 2] as const).map((idx) => {
                  const st = LETTER_STYLES[idx];
                  const isCurrent = phase === 'writing' && activeStep === idx;
                  const isDone = sealed[idx];
                  const isReachable = !isTransitioning && (phase === 'sealed_ready' || isDone || idx <= unlockedStep);

                  return (
                    <button
                      key={idx}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      disabled={!isReachable || isCurrent}
                      onClick={() => handleSelectStepPill(idx)}
                      className={[
                        'px-2 sm:px-3 py-1 rounded-full font-playfair text-[10.5px] sm:text-[11px] tracking-wide whitespace-nowrap transition-all flex items-center gap-1',
                        isCurrent
                          ? 'bg-amber-100 text-slate-900 font-medium shadow-sm cursor-default'
                          : isReachable
                            ? 'text-amber-50/90 hover:bg-white/15 cursor-pointer'
                            : 'text-white/35 cursor-not-allowed',
                      ].join(' ')}
                    >
                      <span>{st.shortLabel}</span>
                      {isDone && (
                        <span className="text-emerald-300" aria-label="confirmed">
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Envelope & Sequential Letter Writing Stage ── */}
      <AnimatePresence>
        {showEnvelopeStage && phase !== null && (
          <motion.div
            key="envelope-stage"
            className="fixed inset-0 z-[55] flex flex-col items-center justify-center pointer-events-none overflow-hidden overscroll-contain"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.45 } }}
          >
            <div className="relative pointer-events-auto flex flex-col items-center">
              <AnimatePresence>
                {phase === 'idle' && <EntranceCue key="cue" />}
              </AnimatePresence>

              <EnvelopeRig
                phase={phase}
                letterStage={letterStage}
                activeStep={activeStep}
                flapOpen={flapOpen}
                flapBehind={flapBehind}
                sealBroken={sealBroken}
                sealBursting={sealBursting}
                sealReformed={sealReformed}
                cushionBounce={cushionBounce}
                envW={envW}
                envH={envH}
                cardW={cardW}
                cardH={cardH}
                envOffsetY={envOffsetY}
                preventZoomFont={preventZoomFont}
                wishes={wishes}
                sealed={sealed}
                onSealBreak={handleSealBreak}
                onWishChange={handleWishChange}
                onConfirmWish={handleConfirmWish}
              />

              {/* High-contrast prompt below sealed envelope in idle (absolute so zero flex-reflow shift) */}
              <AnimatePresence>
                {phase === 'idle' && (
                  <motion.p
                    key="break-label"
                    initial={{ opacity: 0, x: '-50%', y: 6 }}
                    animate={
                      reduced
                        ? { opacity: 0.92, x: '-50%', y: 0 }
                        : { opacity: [0.72, 1, 0.72], x: '-50%', y: 0 }
                    }
                    exit={{ opacity: 0, x: '-50%', y: -4 }}
                    transition={
                      reduced
                        ? { duration: 0.2 }
                        : {
                            opacity: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
                            y: { duration: 0.45 },
                          }
                    }
                    className="absolute left-1/2 font-playfair italic tracking-[0.2em] uppercase text-amber-100/95 pointer-events-none text-center whitespace-nowrap"
                    style={{ top: envH + 26, fontSize: 11 }}
                  >
                    Tap the wax seal to open
                  </motion.p>
                )}
              </AnimatePresence>

              {/* Resealed status + Grant CTA (absolute below envelope so zero flex-reflow shift) */}
              <AnimatePresence>
                {phase === 'sealed_ready' && allSealed && (
                  <motion.div
                    key="grant-cta-wrap"
                    className="absolute left-1/2 flex flex-col items-center gap-3 pointer-events-auto w-max max-w-[90vw]"
                    style={{ top: envH - 2 }}
                    initial={{ opacity: 0, x: '-50%', y: 8 }}
                    animate={{ opacity: 1, x: '-50%', y: 0 }}
                    exit={{ opacity: 0, x: '-50%', y: 6 }}
                    transition={{ duration: 0.45, ease: EASE }}
                  >
                    <p className="font-playfair italic text-amber-100/85 text-xs tracking-[0.12em] text-center">
                      All three wishes sealed inside — tap any wish above to edit
                    </p>
                    <GrantButton onGrant={handleGrant} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Granted Wishes & Genie Blessings Overlay ── */}
      <AnimatePresence>
        {phase === 'granted' && (
          <motion.div
            key="granted"
            className="fixed inset-0 z-[55] flex overflow-y-auto overflow-x-hidden overscroll-contain pointer-events-auto scroll-smooth"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.75 }}
          >
            <div className="w-full min-h-full flex flex-col justify-start pb-24">
              <GenieReveal
                wishes={submittedWishes}
                responses={responses}
                loading={loadingResponses}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
