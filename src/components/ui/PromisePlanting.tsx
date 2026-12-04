'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence, useSpring, useTransform, MotionValue, useReducedMotion } from 'framer-motion';
import { useStoryStore } from '@/store/useStoryStore';

// ─────────────────────────────────────────────────────────────
//  Spring easing curve
// ─────────────────────────────────────────────────────────────
const APPLE_EASE = [0.22, 1, 0.36, 1] as const;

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
//  Per-promise ambient palette
// ─────────────────────────────────────────────────────────────
interface PromisePalette {
  bloom: string;
  glow: string;
  seedCore: string;
  seedRim: string;
  particle: string;
}

const PALETTES: PromisePalette[] = [
  {
    bloom: 'radial-gradient(ellipse 70% 55% at 50% 50%, rgba(255,220,235,0.80) 0%, rgba(255,180,210,0.30) 55%, transparent 100%)',
    glow: '0px 0px 30px rgba(255,160,200,0.55), 0px 4px 20px rgba(220,80,130,0.30)',
    seedCore: 'linear-gradient(135deg, #f9a8c9 0%, #e85d8a 100%)',
    seedRim: 'rgba(255,240,248,0.90)',
    particle: '#f4b8d4',
  },
  {
    bloom: 'radial-gradient(ellipse 70% 55% at 50% 50%, rgba(220,235,255,0.80) 0%, rgba(180,210,255,0.30) 55%, transparent 100%)',
    glow: '0px 0px 30px rgba(160,200,255,0.55), 0px 4px 20px rgba(80,130,220,0.30)',
    seedCore: 'linear-gradient(135deg, #a8c8f9 0%, #5d8ae8 100%)',
    seedRim: 'rgba(240,248,255,0.90)',
    particle: '#b8d4f4',
  },
  {
    bloom: 'radial-gradient(ellipse 70% 55% at 50% 50%, rgba(235,220,255,0.80) 0%, rgba(210,180,255,0.30) 55%, transparent 100%)',
    glow: '0px 0px 30px rgba(200,160,255,0.55), 0px 4px 20px rgba(130,80,220,0.30)',
    seedCore: 'linear-gradient(135deg, #c8a8f9 0%, #8a5de8 100%)',
    seedRim: 'rgba(248,240,255,0.90)',
    particle: '#d4b8f4',
  },
  {
    bloom: 'radial-gradient(ellipse 70% 55% at 50% 50%, rgba(220,255,235,0.80) 0%, rgba(180,255,210,0.30) 55%, transparent 100%)',
    glow: '0px 0px 30px rgba(160,255,200,0.55), 0px 4px 20px rgba(80,220,130,0.30)',
    seedCore: 'linear-gradient(135deg, #a8f9c8 0%, #5de88a 100%)',
    seedRim: 'rgba(240,255,248,0.90)',
    particle: '#b8f4d4',
  },
  {
    bloom: 'radial-gradient(ellipse 70% 55% at 50% 50%, rgba(255,240,220,0.80) 0%, rgba(255,210,180,0.30) 55%, transparent 100%)',
    glow: '0px 0px 30px rgba(255,200,160,0.55), 0px 4px 20px rgba(220,130,80,0.30)',
    seedCore: 'linear-gradient(135deg, #f9c8a8 0%, #e88a5d 100%)',
    seedRim: 'rgba(255,248,240,0.90)',
    particle: '#f4d4b8',
  },
];

// ─────────────────────────────────────────────────────────────
//  Deterministic Burst Particles
// ─────────────────────────────────────────────────────────────
interface BurstParticle {
  id: number;
  angle: number;
  distance: number;
  size: number;
  delay: number;
}

function generateBurst(count: number): BurstParticle[] {
  const rand = mulberry32(492817);
  return Array.from({ length: count }, (_, i) => ({
    id: i,
    angle: (360 / count) * i + (rand() - 0.5) * (360 / count),
    distance: 60 + rand() * 90,
    size: 4 + rand() * 8,
    delay: rand() * 0.08,
  }));
}

const BURST_PARTICLES: BurstParticle[] = generateBurst(18);

function SeedBurst({ color, active }: { color: string; active: boolean }) {
  return (
    <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 0 }}>
      {BURST_PARTICLES.map(p => {
        const rad = (p.angle * Math.PI) / 180;
        const tx = Math.cos(rad) * p.distance;
        const ty = Math.sin(rad) * p.distance;
        return (
          <motion.div
            key={p.id}
            className="absolute rounded-full"
            style={{
              width: p.size,
              height: p.size,
              background: color,
              top: '50%',
              left: '50%',
              marginTop: -p.size / 2,
              marginLeft: -p.size / 2,
              boxShadow: `0 0 ${p.size * 2}px ${color}`,
            }}
            initial={{ x: 0, y: 0, opacity: 0, scale: 0 }}
            animate={
              active
                ? { x: tx, y: ty, opacity: [0, 1, 0], scale: [0, 1.4, 0] }
                : { x: 0, y: 0, opacity: 0, scale: 0 }
            }
            transition={{
              duration: 0.9,
              delay: p.delay,
              ease: APPLE_EASE,
            }}
          />
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
//  3D Tilt Hook
// ─────────────────────────────────────────────────────────────
function use3DTilt(strength = 14) {
  const rotX = useSpring(0, { stiffness: 220, damping: 26 });
  const rotY = useSpring(0, { stiffness: 220, damping: 26 });
  const scl = useSpring(1, { stiffness: 300, damping: 28 });

  const ref = useRef<HTMLDivElement>(null);

  const onMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    rotX.set(-ny * strength);
    rotY.set(nx * strength);
  }, [rotX, rotY, strength]);

  const onLeave = useCallback(() => {
    rotX.set(0);
    rotY.set(0);
    scl.set(1);
  }, [rotX, rotY, scl]);

  const onEnter = useCallback(() => scl.set(1.04), [scl]);

  const transform = useTransform(
    [rotX, rotY, scl] as MotionValue<number>[],
    ([rx, ry, sc]: number[]) =>
      `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) scale(${sc})`,
  );

  return { ref, transform, onMove, onLeave, onEnter };
}

// ─────────────────────────────────────────────────────────────
//  3D Promise Text Card
// ─────────────────────────────────────────────────────────────
interface PromiseCardProps {
  text: string;
  palette: PromisePalette;
  visible: boolean;
  isReceding: boolean;
  activeIndex: number;
}

function PromiseCard({ text, palette, visible, isReceding, activeIndex }: PromiseCardProps) {
  const { ref, transform, onMove, onLeave, onEnter } = use3DTilt(12);
  const reduced = useReducedMotion();

  return (
    <motion.div
      className="absolute inset-0 flex items-center justify-center pointer-events-none px-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: visible ? 1 : 0 }}
      transition={{ duration: 0.5 }}
      style={{ zIndex: 40 }}
    >
      {/* Bloom aura */}
      <motion.div
        className="absolute pointer-events-none"
        style={{
          width: 'min(700px, 92vw)',
          height: 'min(380px, 46vh)',
          background: palette.bloom,
          borderRadius: '50%',
          filter: 'blur(40px)',
        }}
        animate={
          reduced
            ? { opacity: isReceding ? 0 : 0.85 }
            : {
                opacity: isReceding ? 0 : [0.7, 1.0, 0.7],
                scale: isReceding ? 0.85 : [1, 1.06, 1],
              }
        }
        transition={{
          duration: 4,
          repeat: isReceding || reduced ? 0 : Infinity,
          ease: 'easeInOut',
        }}
      />

      {/* 3D tiltable card wrapper */}
      <motion.div
        className="relative pointer-events-auto w-full max-w-[660px]"
        style={{ transformStyle: 'preserve-3d' }}
        animate={{
          opacity: isReceding ? 0 : 1,
          y: isReceding ? 60 : 0,
          filter: isReceding ? 'blur(12px)' : 'blur(0px)',
          scale: isReceding ? 0.92 : 1,
        }}
        transition={{ duration: 0.75, ease: APPLE_EASE }}
      >
        <motion.div
          ref={ref}
          style={{ transform, transformStyle: 'preserve-3d' }}
          onMouseMove={onMove}
          onMouseLeave={onLeave}
          onMouseEnter={onEnter}
          className="relative"
        >
          {/* Shadow layer */}
          <div
            className="absolute inset-0 rounded-[28px] pointer-events-none -z-10"
            style={{
              background: 'rgba(0,0,0,0.06)',
              filter: 'blur(24px)',
              transform: 'translateZ(-20px) translateY(18px) scale(0.94)',
            }}
          />

          {/* Glass body */}
          <div
            className="relative rounded-[28px] px-7 py-8 sm:px-10 sm:py-9 md:px-16 md:py-12 text-center overflow-hidden"
            style={{
              background: 'linear-gradient(145deg, rgba(255,255,255,0.74) 0%, rgba(255,248,252,0.58) 100%)',
              backdropFilter: 'blur(32px) saturate(180%)',
              WebkitBackdropFilter: 'blur(32px) saturate(180%)',
              border: '1px solid rgba(255,255,255,0.75)',
              boxShadow: `
                inset 0 1.5px 0 rgba(255,255,255,0.95),
                inset 0 -1px 0 rgba(255,255,255,0.30),
                0 12px 60px rgba(0,0,0,0.10),
                0 2px 8px rgba(0,0,0,0.06)
              `,
              transform: 'translateZ(0px)',
            }}
          >
            <div
              className="absolute inset-x-0 top-0 h-[55%] rounded-[28px] pointer-events-none"
              style={{
                background: 'linear-gradient(180deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 100%)',
                borderRadius: '28px 28px 60% 60% / 28px 28px 40px 40px',
              }}
            />
            <div
              className="absolute inset-0 rounded-[28px] pointer-events-none"
              style={{ boxShadow: 'inset 0 0 40px rgba(255,200,220,0.12)' }}
            />

            <div className="relative" style={{ transformStyle: 'preserve-3d' }}>
              <p
                className="absolute inset-0 font-playfair leading-[1.45] tracking-wide text-[clamp(1.1rem,3vw,2.4rem)] select-none pointer-events-none"
                aria-hidden="true"
                style={{
                  color: 'transparent',
                  textShadow: '0 6px 20px rgba(180,80,120,0.22)',
                  transform: 'translateZ(-8px)',
                  filter: 'blur(3px)',
                  opacity: 0.8,
                }}
              >
                {text}
              </p>

              <p
                className="relative font-playfair leading-[1.45] tracking-wide text-[clamp(1.1rem,3vw,2.4rem)]"
                style={{
                  background: 'linear-gradient(160deg, #1e293b 0%, #334155 40%, #1e293b 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                  filter: `drop-shadow(${palette.glow})`,
                  transform: 'translateZ(4px)',
                }}
              >
                {text}
              </p>

              <p
                className="absolute inset-0 font-playfair leading-[1.45] tracking-wide text-[clamp(1.1rem,3vw,2.4rem)] select-none pointer-events-none"
                aria-hidden="true"
                style={{
                  background: 'linear-gradient(180deg, rgba(255,255,255,0.45) 0%, transparent 60%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                  transform: 'translateZ(8px)',
                  mixBlendMode: 'overlay',
                }}
              >
                {text}
              </p>
            </div>

            {/* Promise index dots */}
            <div className="relative flex justify-center gap-2 mt-6 z-10" style={{ transform: 'translateZ(6px)' }}>
              {PALETTES.map((_, i) => {
                const isCurrent = visible && i === activeIndex;
                return (
                  <div
                    key={i}
                    className="rounded-full transition-all duration-500"
                    style={{
                      width: isCurrent ? 20 : 7,
                      height: 7,
                      background: isCurrent ? palette.seedCore : 'rgba(0,0,0,0.14)',
                      transform: isCurrent ? 'scaleY(1.1)' : 'scaleY(1)',
                    }}
                  />
                );
              })}
            </div>
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Seed Orb — separated breathing/tap scale wrapper & 3D tilt inner layer
// ─────────────────────────────────────────────────────────────
interface SeedOrbProps {
  palette: PromisePalette;
  onPlant: () => void;
  isHeroAnimating: boolean;
  disabled: boolean;
}

function SeedOrb({ palette, onPlant, isHeroAnimating, disabled }: SeedOrbProps) {
  const [bursting, setBursting] = useState(false);
  const [burstPalette, setBurstPalette] = useState<PromisePalette>(palette);
  const { ref, transform, onMove, onLeave, onEnter } = use3DTilt(20);
  const reduced = useReducedMotion();
  const burstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickLockRef = useRef(false);

  useEffect(() => {
    return () => {
      if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isHeroAnimating) {
      clickLockRef.current = false;
    }
  }, [isHeroAnimating]);

  const handleClick = useCallback(() => {
    if (disabled || isHeroAnimating || clickLockRef.current) return;
    clickLockRef.current = true;
    setBurstPalette(palette);
    setBursting(true);
    onPlant();
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    burstTimerRef.current = setTimeout(() => setBursting(false), 1300);
  }, [disabled, isHeroAnimating, onPlant, palette]);

  const activeRingColor = bursting ? burstPalette.particle : palette.particle;

  return (
    <motion.div
      className="relative flex flex-col items-center gap-4 md:gap-5"
      animate={{
        opacity: isHeroAnimating ? 0.3 : 1,
        y: isHeroAnimating ? 20 : 0,
        scale: isHeroAnimating ? 0.88 : 1,
        filter: isHeroAnimating ? 'blur(6px)' : 'blur(0px)',
      }}
      transition={{ duration: 0.65, ease: APPLE_EASE }}
      style={{ pointerEvents: isHeroAnimating ? 'none' : 'auto' }}
    >
      <motion.p
        className="font-playfair tracking-[0.12em] sm:tracking-[0.18em] text-[10px] sm:text-xs uppercase text-slate-700/85 text-center max-w-[148px] sm:max-w-none whitespace-normal sm:whitespace-nowrap leading-snug"
        animate={{ opacity: isHeroAnimating ? 0 : 1, y: isHeroAnimating ? 8 : 0 }}
        transition={{ duration: 0.45, ease: APPLE_EASE }}
      >
        Touch the seed to bloom a promise
      </motion.p>

      {/* Float wrapper */}
      <motion.div
        className="relative w-20 h-20 md:w-24 md:h-24"
        animate={reduced ? { y: 0 } : { y: isHeroAnimating ? 0 : [0, -8, 0] }}
        transition={{
          duration: 4.2,
          repeat: reduced ? 0 : Infinity,
          ease: 'easeInOut',
        }}
      >
        {/* Contact shadow */}
        <motion.div
          className="absolute -bottom-4 left-1/2 -translate-x-1/2 rounded-full"
          style={{
            width: 70,
            height: 18,
            background: 'rgba(0,0,0,0.18)',
            filter: 'blur(12px)',
          }}
          animate={
            reduced
              ? { opacity: isHeroAnimating ? 0.3 : 0.7 }
              : {
                  scaleX: isHeroAnimating ? 1 : [1, 0.75, 1],
                  opacity: isHeroAnimating ? 0.3 : [0.9, 0.5, 0.9],
                }
          }
          transition={{ duration: 4.2, repeat: reduced ? 0 : Infinity, ease: 'easeInOut' }}
        />

        {/* Burst rings (sibling overlay, color locked to tapped seed) */}
        <AnimatePresence>
          {bursting && (
            <motion.div
              key="ring-1"
              className="absolute inset-0 rounded-full pointer-events-none"
              style={{ border: `2px solid ${activeRingColor}` }}
              initial={{ scale: 1, opacity: 0.9 }}
              animate={{ scale: 2.8, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.85, ease: APPLE_EASE }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {bursting && (
            <motion.div
              key="ring-2"
              className="absolute inset-0 rounded-full pointer-events-none"
              style={{ border: `1px solid ${activeRingColor}`, opacity: 0.55 }}
              initial={{ scale: 1, opacity: 0.6 }}
              animate={{ scale: 3.6, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.1, ease: APPLE_EASE, delay: 0.1 }}
            />
          )}
        </AnimatePresence>

        <SeedBurst color={activeRingColor} active={bursting} />

        {/* Outer semantic button owns breathing scale + tap feedback */}
        <motion.button
          type="button"
          aria-label="Touch the seed to bloom a promise"
          onClick={handleClick}
          whileTap={{ scale: 0.88 }}
          animate={
            reduced
              ? { scale: 1 }
              : { scale: isHeroAnimating ? 1 : [1, 1.055, 1] }
          }
          transition={{
            duration: 3.4,
            repeat: reduced ? 0 : Infinity,
            ease: 'easeInOut',
          }}
          className="absolute inset-0 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/80 focus-visible:ring-offset-2"
        >
          {/* Inner 3D tilt wrapper (MotionValue transform isolated from button scale) */}
          <motion.div
            ref={ref}
            style={{ transform, transformStyle: 'preserve-3d' }}
            className="w-full h-full relative"
            onMouseMove={onMove}
            onMouseLeave={onLeave}
            onMouseEnter={onEnter}
          >
            <div
              className="absolute -inset-3 rounded-full pointer-events-none"
              style={{
                background: `radial-gradient(circle, ${palette.particle}55 0%, transparent 70%)`,
                filter: 'blur(10px)',
              }}
            />

            <div
              className="absolute inset-0 rounded-full overflow-hidden"
              style={{
                background: palette.seedCore,
                boxShadow: `
                  inset 0 -14px 28px rgba(0,0,0,0.25),
                  inset 0 6px 16px ${palette.seedRim},
                  0 10px 40px rgba(0,0,0,0.20),
                  0 0 0 1px rgba(255,255,255,0.45)
                `,
              }}
            >
              <div
                className="absolute inset-3 rounded-full"
                style={{
                  background: palette.seedCore,
                  filter: 'blur(8px)',
                  opacity: 0.9,
                }}
              />
              <div
                className="absolute pointer-events-none"
                style={{
                  top: '6%',
                  left: '12%',
                  width: '68%',
                  height: '40%',
                  background: `radial-gradient(ellipse at 40% 30%, ${palette.seedRim} 0%, rgba(255,255,255,0.5) 45%, transparent 100%)`,
                  borderRadius: '50%',
                  transform: 'rotate(-20deg)',
                }}
              />
              <div
                className="absolute pointer-events-none"
                style={{
                  bottom: '8%',
                  right: '10%',
                  width: '50%',
                  height: '28%',
                  background: 'radial-gradient(ellipse, rgba(255,255,255,0.30) 0%, transparent 100%)',
                  borderRadius: '50%',
                  filter: 'blur(2px)',
                  transform: 'rotate(18deg)',
                }}
              />
              {!reduced && (
                <motion.div
                  className="absolute pointer-events-none"
                  style={{
                    top: '-50%',
                    left: '-50%',
                    width: '200%',
                    height: '200%',
                    background: 'linear-gradient(45deg, transparent 30%, rgba(255,255,255,0.35) 50%, transparent 70%)',
                    rotate: '45deg',
                  }}
                  animate={{ x: ['-60%', '60%'] }}
                  transition={{ duration: 2.8, repeat: Infinity, ease: 'linear', repeatDelay: 1.2 }}
                />
              )}
            </div>
          </motion.div>
        </motion.button>
      </motion.div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Climax — "Spring is finally here."
//  Static delays (never mutated mid-animation)
// ─────────────────────────────────────────────────────────────
function ClimaxReveal() {
  const words = 'Spring is finally here.'.split(' ');
  const reduced = useReducedMotion();

  return (
    <motion.div
      className="text-center z-50 pointer-events-auto relative px-4 max-w-[740px] w-full"
      style={{ transformStyle: 'preserve-3d' }}
    >
      <motion.div
        className="absolute pointer-events-none"
        style={{
          width: 'min(800px, 94vw)',
          height: 'min(400px, 50vh)',
          top: '50%',
          left: '50%',
          x: '-50%',
          y: '-50%',
          background: 'radial-gradient(ellipse 65% 55% at 50% 50%, rgba(255,220,235,0.85) 0%, rgba(252,210,225,0.50) 45%, transparent 100%)',
          filter: 'blur(50px)',
        }}
        initial={reduced ? { opacity: 0.85, scale: 1 } : { opacity: 0, scale: 0.85 }}
        animate={reduced ? { opacity: 0.85, scale: 1 } : { opacity: [0, 1, 0.85], scale: [0.85, 1.08, 1.0] }}
        transition={{ duration: reduced ? 0.2 : 1.6, ease: APPLE_EASE, delay: reduced ? 0 : 0.1 }}
      />

      <div
        className="relative rounded-[32px] px-7 py-8 sm:px-12 sm:py-10 md:px-20 md:py-14 overflow-hidden"
        style={{
          background: 'linear-gradient(145deg, rgba(255,255,255,0.78) 0%, rgba(255,248,252,0.62) 100%)',
          backdropFilter: 'blur(40px) saturate(200%)',
          WebkitBackdropFilter: 'blur(40px) saturate(200%)',
          border: '1px solid rgba(255,255,255,0.82)',
          boxShadow: `
            inset 0 1.5px 0 rgba(255,255,255,0.95),
            inset 0 -1px 0 rgba(255,255,255,0.30),
            0 20px 80px rgba(220,120,160,0.18),
            0 4px 16px rgba(0,0,0,0.08)
          `,
          transform: 'translateZ(0px)',
        }}
      >
        <div
          className="absolute inset-x-0 top-0 h-[50%] pointer-events-none"
          style={{
            background: 'linear-gradient(180deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 100%)',
            borderRadius: '32px 32px 60% 60% / 32px 32px 40px 40px',
          }}
        />

        <h2 className="font-playfair text-3xl sm:text-4xl md:text-6xl tracking-widest uppercase flex flex-wrap justify-center gap-x-3 md:gap-x-4 gap-y-2 relative">
          {words.map((word, i) => (
            <motion.span
              key={i}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 36, filter: 'blur(14px)', scale: 0.92 }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)', scale: 1 }}
              transition={{
                duration: reduced ? 0.25 : 1.0,
                delay: reduced ? 0 : 0.25 + i * 0.16,
                ease: APPLE_EASE,
              }}
              className="inline-block relative"
              style={{ transformStyle: 'preserve-3d' }}
            >
              <span
                className="absolute inset-0 font-playfair"
                aria-hidden="true"
                style={{
                  background: 'linear-gradient(160deg, rgba(220,80,130,0.15) 0%, transparent 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                  transform: 'translateZ(-4px) translateY(3px)',
                  filter: 'blur(2px)',
                }}
              >
                {word}
              </span>

              <span
                style={{
                  background: 'linear-gradient(160deg, #1e293b 0%, #334155 45%, #1e293b 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                  filter: 'drop-shadow(0px 0px 20px rgba(255,255,255,0.9)) drop-shadow(0px 4px 12px rgba(244,143,177,0.45))',
                  transform: 'translateZ(4px)',
                  display: 'block',
                }}
              >
                {word}
              </span>
            </motion.span>
          ))}
        </h2>
      </div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Background Sync Layer
// ─────────────────────────────────────────────────────────────
function BackgroundSync({ isComplete }: { isComplete: boolean }) {
  return (
    <motion.div
      className="fixed inset-0 pointer-events-none"
      style={{
        zIndex: 0,
        backdropFilter: 'blur(2px)',
        WebkitBackdropFilter: 'blur(2px)',
      }}
      initial={{ opacity: 0 }}
      animate={{
        background: isComplete
          ? 'rgba(255, 240, 248, 0.25)'
          : 'rgba(255, 255, 255, 0.08)',
        opacity: 1,
      }}
      transition={{ duration: 1.2, ease: APPLE_EASE }}
    />
  );
}

// ─────────────────────────────────────────────────────────────
//  Main Component
// ─────────────────────────────────────────────────────────────
const PROMISES = [
  'I promise to always be your safe place.',
  'I promise that my favorite view will always be the one with you in it.',
  'I promise to hold your hand through every spring.',
  'I promise to keep our shared dreams alive.',
  'I promise to love you, today and always.',
];

export default function PromisePlanting() {
  const isActive = useStoryStore(s => s.scrollProgress >= 0.975);
  const plantedCount = useStoryStore(s => s.plantedCount);
  const incrementPlantedCount = useStoryStore(s => s.incrementPlantedCount);
  const isHeroAnimating = useStoryStore(s => s.isHeroAnimating);
  const setClimaxSettled = useStoryStore(s => s.setClimaxSettled);
  const isWishModalOpen = useStoryStore(s => s.isWishModalOpen);

  const [climaxReady, setClimaxReady] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Passive store reset subscription — protected against scroll bleed while Wish modal is open
  useEffect(() => {
    return useStoryStore.subscribe((s) => {
      if (s.scrollProgress < 0.93 && s.plantedCount > 0 && !s.isWishModalOpen) {
        setClimaxReady(false);
        useStoryStore.setState({ plantedCount: 0, isHeroAnimating: false, isClimaxSettled: false });
      }
    });
  }, []);

  // After 5th seed hero finishes, display PROMISES[4] clearly before revealing ClimaxReveal & Genie pill
  useEffect(() => {
    if (plantedCount >= PROMISES.length && !isHeroAnimating && !climaxReady) {
      const revealTimer = setTimeout(() => {
        setClimaxReady(true);
      }, 2800);
      return () => clearTimeout(revealTimer);
    }
  }, [plantedCount, isHeroAnimating, climaxReady]);

  useEffect(() => {
    if (climaxReady) {
      const settleTimer = setTimeout(() => {
        setClimaxSettled(true);
      }, 1500);
      return () => clearTimeout(settleTimer);
    }
  }, [climaxReady, setClimaxSettled]);

  if (!isActive) return null;

  const handlePlant = () => {
    if (plantedCount >= PROMISES.length || isHeroAnimating) return;
    incrementPlantedCount();
    useStoryStore.setState({ isHeroAnimating: true });
  };

  const isComplete = plantedCount >= PROMISES.length;
  const currentPalette = isComplete
    ? PALETTES[PALETTES.length - 1]
    : PALETTES[Math.min(plantedCount, PALETTES.length - 1)];

  // Ensure every promise PROMISES[0..4] renders visibly on clicks 1..5
  const shownPromiseIdx = Math.min(Math.max(plantedCount - 1, 0), PROMISES.length - 1);
  const showPromiseCard = plantedCount > 0 && !climaxReady;

  return (
    <>
      <BackgroundSync isComplete={climaxReady} />

      <div
        ref={containerRef}
        className="fixed inset-0 pointer-events-none z-30 overflow-hidden"
        style={{ perspective: '1000px' }}
        aria-hidden={isWishModalOpen}
      >
        {/* ── Center Card Sequence (single AnimatePresence mode="wait" prevents exit/enter overlap) ── */}
        <AnimatePresence mode="wait">
          {plantedCount === 0 && !isComplete ? (
            <motion.div
              key="intro"
              className="absolute inset-0 flex items-center justify-center pointer-events-none px-4"
              initial={{ opacity: 0, y: 20, filter: 'blur(10px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -20, filter: 'blur(10px)' }}
              transition={{ duration: 0.65, ease: APPLE_EASE }}
            >
              <div
                className="relative overflow-hidden text-center rounded-[28px] px-7 py-7 sm:px-10 sm:py-8 md:px-14 md:py-10 max-w-xl w-full"
                style={{
                  background: 'linear-gradient(145deg, rgba(255,255,255,0.72) 0%, rgba(255,248,252,0.54) 100%)',
                  backdropFilter: 'blur(28px) saturate(160%)',
                  WebkitBackdropFilter: 'blur(28px) saturate(160%)',
                  border: '1px solid rgba(255,255,255,0.72)',
                  boxShadow: 'inset 0 1.5px 0 rgba(255,255,255,0.92), 0 10px 50px rgba(0,0,0,0.08)',
                }}
              >
                <div
                  className="absolute inset-x-0 top-0 h-[50%] pointer-events-none"
                  style={{
                    background: 'linear-gradient(180deg, rgba(255,255,255,0.50) 0%, rgba(255,255,255,0) 100%)',
                    borderRadius: '28px 28px 50% 50% / 28px 28px 36px 36px',
                  }}
                />
                <h3
                  className="font-playfair text-[clamp(1.1rem,3vw,2.2rem)] leading-[1.45] tracking-wide"
                  style={{
                    background: 'linear-gradient(160deg, #1e293b 0%, #334155 50%, #1e293b 100%)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    backgroundClip: 'text',
                    filter: 'drop-shadow(0px 0px 28px rgba(255,255,255,1)) drop-shadow(0px 4px 16px rgba(244,143,177,0.45))',
                  }}
                >
                  Five promises, waiting to bloom in our spring.
                </h3>
                <p className="font-playfair italic text-slate-600 text-xs sm:text-sm tracking-[0.14em] mt-3">
                  Plant each glowing seed below to reveal them one by one
                </p>
              </div>
            </motion.div>
          ) : showPromiseCard ? (
            <motion.div
              key={`promise-${shownPromiseIdx}`}
              className="absolute inset-0 flex items-center justify-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, filter: 'blur(8px)', transition: { duration: 0.42 } }}
            >
              <PromiseCard
                text={PROMISES[shownPromiseIdx]}
                palette={PALETTES[shownPromiseIdx]}
                visible={!isHeroAnimating}
                isReceding={isHeroAnimating}
                activeIndex={shownPromiseIdx}
              />
            </motion.div>
          ) : climaxReady ? (
            <motion.div
              key="climax"
              className="absolute inset-0 flex items-center justify-center pointer-events-none"
              initial={{ opacity: 0, scale: 0.95, filter: 'blur(14px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              transition={{ duration: 0.85, ease: APPLE_EASE }}
            >
              <ClimaxReveal />
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* ── Seed Orb Button ── */}
        <AnimatePresence>
          {!isComplete && (
            <motion.div
              key="seed"
              className="absolute bottom-20 md:bottom-24 left-1/2 pointer-events-auto z-40"
              initial={{ opacity: 0, x: '-50%', y: 50, scale: 0.8, filter: 'blur(12px)' }}
              animate={{ opacity: 1, x: '-50%', y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, x: '-50%', y: 50, scale: 0.8, filter: 'blur(12px)' }}
              transition={{ duration: 0.9, ease: APPLE_EASE }}
            >
              <SeedOrb
                palette={currentPalette}
                onPlant={handlePlant}
                isHeroAnimating={isHeroAnimating}
                disabled={isComplete}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
