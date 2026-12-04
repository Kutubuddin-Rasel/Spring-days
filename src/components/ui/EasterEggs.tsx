'use client';
import { useRef, useEffect, useState, useCallback } from 'react';
import Image from 'next/image';
import { motion, useSpring, useTransform, MotionValue, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useStoryStore } from '@/store/useStoryStore';

// ─────────────────────────────────────────────────────────────
//  Design constants
// ─────────────────────────────────────────────────────────────
const SPRING_APPEAR = 0.95;
const SPRING_FULL = 0.99;
const SPRING_BG_TINT = 'rgba(252, 233, 240, 0.15)';

// ─────────────────────────────────────────────────────────────
//  Data
// ─────────────────────────────────────────────────────────────
interface Destination {
  image?: string;
  emoji: string;
  name: string;
  sub: string;
  hue: number;
  delay: number;
  rotate: number;
}

const DESTINATIONS: Destination[] = [
  { image: '/images/japan/CheeryTree-MountFuji.avif', emoji: '🇯🇵', name: 'Japan', sub: 'Our dream spring together', hue: 340, delay: 0.00, rotate: -3 },
  { image: '/images/south/south-korea-han-river-walkside.avif', emoji: '🇰🇷', name: 'South Korea', sub: 'Walking the Han River, hand in hand', hue: 210, delay: 0.12, rotate: 4 },
  { image: '/images/paris/paris-cafe.avif', emoji: '🇫🇷', name: 'Paris', sub: 'A café for two, just you and me', hue: 30, delay: 0.24, rotate: -2 },
  { image: '/images/swiz/Swiz-Lauterbrunnen-street.avif', emoji: '🇨🇭', name: 'Switzerland', sub: 'Our alpine getaway', hue: 120, delay: 0.36, rotate: 3 },
];

interface Treat {
  label: string;
  icon: string;
  image: string;
  color: string;
  delay: number;
}

const TREATS: Treat[] = [
  { label: 'Cookies & Cream', icon: '🍪', image: '/images/chocolates/cookies-and-creame.webp', color: '#4a3b32', delay: 0.10 },
  { label: 'Kinder Bueno', icon: '🍫', image: '/images/chocolates/kinder-bueno.webp', color: '#8b5a2b', delay: 0.22 },
  { label: 'Ferrero Rocher', icon: '✨', image: '/images/chocolates/ferrero.jpg', color: '#d4af37', delay: 0.34 },
  { label: 'Kinder Joy', icon: '🥚', image: '/images/chocolates/kinder-joy.jpg', color: '#cd5c5c', delay: 0.46 },
];

// ─────────────────────────────────────────────────────────────
//  Hooks
// ─────────────────────────────────────────────────────────────
function useScrollProgress(): MotionValue<number> {
  const mv = useSpring(0, { stiffness: 80, damping: 20, mass: 0.6 });
  useEffect(() => {
    mv.set(useStoryStore.getState().scrollProgress);
    return useStoryStore.subscribe((s, prev) => {
      if (s.scrollProgress !== prev.scrollProgress) {
        mv.set(s.scrollProgress);
      }
    });
  }, [mv]);
  return mv;
}

function useTilt3D(strength = 18) {
  const ref = useRef<HTMLDivElement>(null);
  const rotX = useSpring(0, { stiffness: 260, damping: 28 });
  const rotY = useSpring(0, { stiffness: 260, damping: 28 });
  const scale = useSpring(1, { stiffness: 300, damping: 26 });

  const onMove = useCallback((e: MouseEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    rotX.set(-ny * strength);
    rotY.set(nx * strength);
  }, [rotX, rotY, strength]);

  const onEnter = useCallback(() => scale.set(1.06), [scale]);
  const onLeave = useCallback(() => {
    rotX.set(0);
    rotY.set(0);
    scale.set(1);
  }, [rotX, rotY, scale]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.addEventListener('mousemove', onMove as EventListener);
    el.addEventListener('mouseenter', onEnter as EventListener);
    el.addEventListener('mouseleave', onLeave as EventListener);
    return () => {
      el.removeEventListener('mousemove', onMove as EventListener);
      el.removeEventListener('mouseenter', onEnter as EventListener);
      el.removeEventListener('mouseleave', onLeave as EventListener);
    };
  }, [onMove, onEnter, onLeave]);

  const transform = useTransform(
    [rotX, rotY, scale] as MotionValue<number>[],
    ([rx, ry, sc]: number[]) =>
      `perspective(700px) rotateX(${rx}deg) rotateY(${ry}deg) scale(${sc})`,
  );

  return { ref, transform };
}

// ─────────────────────────────────────────────────────────────
//  Polaroid Card — Hero & Corner modes
// ─────────────────────────────────────────────────────────────
function PolaroidCard({
  d,
  visible,
  isHero,
  interactive = true,
}: {
  d: Destination;
  visible: boolean;
  isHero?: boolean;
  interactive?: boolean;
}) {
  const { ref, transform } = useTilt3D(isHero ? 22 : 14);
  const reduced = useReducedMotion();

  return (
    <motion.div
      aria-hidden={!visible}
      initial={{ opacity: 0, y: isHero ? 24 : -24, scale: isHero ? 0.9 : 0.88, rotate: d.rotate - 3 }}
      animate={
        visible
          ? { opacity: 1, y: 0, scale: 1, rotate: isHero ? 0 : d.rotate }
          : { opacity: 0, y: isHero ? 24 : -24, scale: isHero ? 0.9 : 0.88, rotate: d.rotate - 3 }
      }
      exit={{ opacity: 0, scale: 0.92, filter: 'blur(8px)' }}
      transition={{
        delay: visible && !isHero && !reduced ? d.delay : 0,
        duration: reduced ? 0.2 : 0.65,
        ease: [0.22, 1, 0.36, 1],
      }}
      className={`${interactive ? 'pointer-events-auto' : 'pointer-events-none'} origin-center`}
      style={{ transformStyle: 'preserve-3d' }}
    >
      <motion.div
        ref={ref}
        style={{ transform, transformStyle: 'preserve-3d' }}
        className={`relative select-none ${interactive ? 'cursor-pointer' : 'cursor-default'}`}
      >
        {/* Floor shadow BEFORE card face in DOM order with -z-10 so opacity flattening never occludes photo */}
        <div
          className="absolute inset-x-2 -bottom-3 h-4 rounded-full pointer-events-none -z-10"
          style={{
            background: 'rgba(0,0,0,0.14)',
            filter: 'blur(8px)',
            transform: 'translateZ(-10px)',
          }}
        />

        <div
          className={[
            'relative flex flex-col items-center gap-0 rounded-[3px]',
            'shadow-[0_12px_40px_-8px_rgba(0,0,0,0.22),0_2px_8px_rgba(0,0,0,0.10)]',
            isHero ? 'p-3.5 pb-7 md:p-5 md:pb-10' : 'p-1 pb-2 sm:p-2 sm:pb-3.5 md:p-2.5 md:pb-5',
          ].join(' ')}
          style={{
            background: 'linear-gradient(160deg, #fdfbf6 0%, #f8f3ec 100%)',
            border: '1px solid rgba(200,185,168,0.5)',
          }}
        >
          <div
            className="absolute -top-[8px] md:-top-[10px] left-1/2 -translate-x-1/2 z-20"
            style={{
              width: isHero ? 72 : 30,
              height: isHero ? 32 : 14,
              background: `hsla(${d.hue}, 70%, 85%, 0.55)`,
              backdropFilter: 'blur(2px)',
              transform: `rotate(${d.rotate * -0.6}deg)`,
              boxShadow: '0 1px 4px rgba(0,0,0,0.10)',
            }}
          />

          <div
            className={[
              'relative overflow-hidden flex items-center justify-center bg-slate-100',
              isHero
                ? 'w-[min(340px,74vw)] h-[min(390px,44dvh)]'
                : 'w-[46px] h-[54px] sm:w-[76px] sm:h-[88px] md:w-[96px] md:h-[112px]',
            ].join(' ')}
            style={{
              boxShadow: 'inset 0 1px 4px rgba(0,0,0,0.08)',
            }}
          >
            {d.image ? (
              <>
                <Image
                  src={d.image}
                  alt={d.name}
                  fill
                  sizes="360px"
                  quality={100}
                  preload={isHero}
                  className="object-cover transition-transform duration-700 ease-out hover:scale-105"
                />
                <div className="absolute inset-0 shadow-[inset_0_0_20px_rgba(0,0,0,0.35)] pointer-events-none" />
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/5 to-white/20 pointer-events-none" />
              </>
            ) : (
              <>
                <span
                  className="transition-transform duration-500"
                  style={{
                    fontSize: isHero ? '8rem' : '2rem',
                    filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.18))',
                  }}
                >
                  {d.emoji}
                </span>
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{ background: 'radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0,0,0,0.08) 100%)' }}
                />
              </>
            )}
          </div>

          <p
            className={[
              'text-center font-playfair italic text-slate-800 leading-none drop-shadow-sm',
              isHero ? 'mt-3 text-2xl md:text-4xl' : 'mt-1 sm:mt-1.5 md:mt-2.5 text-[8.5px] sm:text-xs md:text-sm',
            ].join(' ')}
            style={{ letterSpacing: '0.04em' }}
          >
            {d.name}
          </p>
          <p
            className={[
              'text-center font-medium text-slate-600 leading-snug transition-opacity duration-300',
              isHero
                ? 'mt-2 md:mt-3 text-sm md:text-xl max-w-[min(320px,72vw)]'
                : 'mt-0.5 md:mt-1 text-[6.5px] sm:text-[8.5px] md:text-[10px] max-w-[46px] sm:max-w-[78px] md:max-w-[96px]',
            ].join(' ')}
            style={{ letterSpacing: '0.04em', opacity: 0.9 }}
          >
            {d.sub}
          </p>
          <div
            className="absolute inset-x-0 top-0 h-px rounded-t-[3px] pointer-events-none"
            style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.9), transparent)' }}
          />
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Artisanal Chocolate Redux
// ─────────────────────────────────────────────────────────────
function ArtisanalChocolate({
  t,
  visible,
  isHero,
  interactive = true,
}: {
  t: Treat;
  visible: boolean;
  isHero?: boolean;
  interactive?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const { ref, transform } = useTilt3D(isHero ? 22 : 18);
  const reduced = useReducedMotion();

  return (
    <motion.div
      aria-hidden={!visible}
      initial={{ opacity: 0, scale: 0.85, x: isHero ? 0 : 32 }}
      animate={visible ? { opacity: 1, scale: 1, x: 0 } : { opacity: 0, scale: 0.85, x: isHero ? 0 : 32 }}
      transition={
        reduced
          ? { duration: 0.2 }
          : { type: 'spring', stiffness: 100, damping: 18, delay: isHero ? t.delay * 0.6 : 0 }
      }
      className={[
        interactive ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none cursor-default',
        'flex group',
        isHero ? 'flex-col items-center gap-3' : 'flex-row items-center justify-end gap-2.5',
      ].join(' ')}
      onHoverStart={() => { if (interactive) setHovered(true); }}
      onHoverEnd={() => setHovered(false)}
    >
      {!isHero && (
        <motion.span
          initial={false}
          animate={{ opacity: hovered && interactive ? 1 : 0, x: hovered && interactive ? 0 : 10, filter: hovered && interactive ? 'blur(0px)' : 'blur(4px)' }}
          className="pointer-events-none font-playfair italic text-slate-800 tracking-wider whitespace-nowrap bg-white/70 backdrop-blur-sm px-2 py-0.5 rounded-sm shadow-sm"
          style={{ fontSize: 11 }}
        >
          {t.label}
        </motion.span>
      )}

      <motion.div ref={ref} style={{ transform }} className="relative">
        <div className="absolute inset-x-2 -bottom-1.5 h-2 rounded-full bg-black/25 blur-[4px] -z-10" />
        <div
          className={[
            'relative rounded-[8px] shadow-lg flex items-center justify-center overflow-hidden border border-white/25 bg-[#1a0f08]',
            isHero ? 'w-[68px] h-[68px] md:w-[76px] md:h-[76px]' : 'w-[38px] h-[38px] sm:w-[44px] sm:h-[44px] md:w-[50px] md:h-[50px]',
          ].join(' ')}
        >
          <Image
            src={t.image}
            alt={t.label}
            fill
            sizes="160px"
            quality={75}
            className="object-cover"
          />
          <div className="absolute inset-0 shadow-[inset_0_0_12px_rgba(0,0,0,0.4)] pointer-events-none mix-blend-overlay" />
          <div className="absolute top-0 left-0 w-full h-1/2 bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
        </div>
      </motion.div>

      {isHero && (
        <motion.span
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="font-playfair italic text-slate-800 bg-white/75 backdrop-blur-md px-3 py-1 rounded-full shadow-sm text-center"
          style={{ fontSize: 12.5 }}
        >
          {t.label}
        </motion.span>
      )}
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────
//  Main component
// ─────────────────────────────────────────────────────────────
export default function EasterEggs() {
  const progress = useScrollProgress();
  const visible = useStoryStore(s => s.scrollProgress >= SPRING_APPEAR);
  const plantedCount = useStoryStore(s => s.plantedCount);
  const isHeroAnimating = useStoryStore(s => s.isHeroAnimating);
  const setHeroAnimating = useStoryStore(s => s.setHeroAnimating);
  const isWishModalOpen = useStoryStore(s => s.isWishModalOpen);

  useEffect(() => {
    if (isHeroAnimating) {
      const timer = setTimeout(() => {
        setHeroAnimating(false);
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [isHeroAnimating, setHeroAnimating]);

  const heroIndex = isHeroAnimating && plantedCount > 0 ? plantedCount - 1 : null;
  const overlayOpacity = useTransform(progress, [SPRING_APPEAR - 0.02, SPRING_FULL], [0, 1]);
  const cornerInteractive = !isWishModalOpen;

  return (
    <>
      {/* ── Corner UI layer (z-20) ── */}
      <div
        className="fixed inset-0 pointer-events-none z-20 overflow-hidden"
        aria-hidden={isWishModalOpen}
      >
        <motion.div
          className="absolute inset-0 pointer-events-none"
          style={{
            opacity: overlayOpacity,
            background: `radial-gradient(ellipse 90% 70% at 50% 110%, ${SPRING_BG_TINT} 0%, transparent 80%)`,
          }}
        />

        {/* Top Corner Row */}
        <div className="absolute inset-x-0 top-0 flex justify-between items-start px-2.5 sm:px-5 md:px-10 pt-3 sm:pt-4 md:pt-6">
          <div className="w-[56px] sm:w-[94px] md:w-[118px]">
            {heroIndex !== 0 && (
              <PolaroidCard
                d={DESTINATIONS[0]}
                visible={visible && plantedCount >= 1}
                interactive={cornerInteractive && visible && plantedCount >= 1}
              />
            )}
          </div>
          <div className="w-[56px] sm:w-[94px] md:w-[118px]">
            {heroIndex !== 1 && (
              <PolaroidCard
                d={DESTINATIONS[1]}
                visible={visible && plantedCount >= 2}
                interactive={cornerInteractive && visible && plantedCount >= 2}
              />
            )}
          </div>
        </div>

        {/* Bottom Corner Row — safely above AudioToggle (bottom-6/8 + 48px) and clear of mobile SeedOrb */}
        <div className="absolute inset-x-0 bottom-[86px] md:bottom-[96px] flex justify-between items-end px-2.5 sm:px-5 md:px-10">
          {/* Bottom-left group: Paris + Switzerland visible on all breakpoints */}
          <div className="flex gap-1.5 sm:gap-3 md:gap-5 items-end">
            <div className="w-[56px] sm:w-[94px] md:w-[118px]">
              {heroIndex !== 2 && (
                <PolaroidCard
                  d={DESTINATIONS[2]}
                  visible={visible && plantedCount >= 3}
                  interactive={cornerInteractive && visible && plantedCount >= 3}
                />
              )}
            </div>
            <div className="w-[56px] sm:w-[94px] md:w-[118px]">
              {heroIndex !== 3 && (
                <PolaroidCard
                  d={DESTINATIONS[3]}
                  visible={visible && plantedCount >= 4}
                  interactive={cornerInteractive && visible && plantedCount >= 4}
                />
              )}
            </div>
          </div>

          {/* Bottom-right: Truffles column */}
          <div className="flex flex-col gap-1.5 sm:gap-2 md:gap-3 items-end">
            {TREATS.map((t) => (
              <div key={t.label} className="h-[38px] sm:h-[44px] md:h-[50px] flex items-center">
                {heroIndex !== 4 && (
                  <ArtisanalChocolate
                    t={t}
                    visible={visible && plantedCount >= 5}
                    interactive={cornerInteractive && visible && plantedCount >= 5}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Hero Cinematic Portal (z-40, sibling outside z-20 so it clears PromisePlanting z-30) ── */}
      <AnimatePresence>
        {heroIndex !== null && (
          <motion.div
            key={`hero-${heroIndex}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45 }}
            className="fixed inset-0 z-40 flex flex-col items-center justify-center pointer-events-none pb-[8vh] px-4"
          >
            {heroIndex < 4 && (
              <PolaroidCard d={DESTINATIONS[heroIndex]} visible={true} isHero={true} />
            )}
            {heroIndex === 4 && (
              <div className="flex flex-col items-center gap-7 md:gap-10 max-w-3xl w-full">
                <motion.h4
                  initial={{ opacity: 0, y: -16 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="font-playfair text-xl sm:text-2xl md:text-3xl text-slate-800 drop-shadow-md italic text-center px-4"
                >
                  Your favorite treats, waiting for you...
                </motion.h4>
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap justify-center gap-6 sm:gap-10 md:gap-14 px-4">
                  {TREATS.map((t) => (
                    <ArtisanalChocolate key={t.label} t={t} visible={true} isHero={true} />
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
