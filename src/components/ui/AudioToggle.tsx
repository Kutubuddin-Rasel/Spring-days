'use client';
import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useStoryStore } from '@/store/useStoryStore';

export default function AudioToggle() {
  const isAudioPlaying = useStoryStore(s => s.isAudioPlaying);
  const toggleAudio = useStoryStore(s => s.toggleAudio);
  const setAudioPlaying = useStoryStore(s => s.setAudioPlaying);
  const reduced = useReducedMotion();
  const isLightScene = useStoryStore(
    s => s.scrollProgress >= 0.68 && (!s.isWishModalOpen || s.isWishDawnSky)
  );
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isAudioPlaying) {
      audio.play().catch((err) => {
        console.error('Audio play failed:', err);
        setAudioPlaying(false);
      });
    } else {
      audio.pause();
    }
  }, [isAudioPlaying, setAudioPlaying]);

  return (
    <>
      <audio ref={audioRef} loop src="/audio/spring-day.mp3" />

      <button
        type="button"
        onClick={toggleAudio}
        className={[
          'fixed bottom-6 right-6 md:bottom-8 md:right-8 z-[60]',
          'flex items-center justify-center w-11 h-11 md:w-12 md:h-12 rounded-full',
          'backdrop-blur-md border hover:scale-105 active:scale-95 transition-all duration-300 cursor-pointer overflow-hidden group',
          isLightScene
            ? 'bg-white/75 border-slate-900/15 text-slate-800 hover:bg-white/90 hover:border-slate-900/25 shadow-[0_6px_24px_rgba(180,80,120,0.18)]'
            : 'bg-slate-900/45 border-white/20 text-white/90 hover:bg-slate-900/65 hover:text-white hover:border-white/35 shadow-[0_6px_24px_rgba(0,0,0,0.35)]',
        ].join(' ')}
        aria-label={isAudioPlaying ? 'Pause music' : 'Play music'}
      >
        <div className="absolute inset-0 bg-gradient-to-tr from-pink-500/15 to-blue-500/15 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
        {isAudioPlaying ? (
          <div className="flex gap-[3px] items-end h-4 relative z-10">
            <motion.div
              animate={reduced ? { height: '65%' } : { height: ['40%', '100%', '60%', '100%', '40%'] }}
              transition={reduced ? { duration: 0 } : { repeat: Infinity, duration: 1.2, ease: 'easeInOut' }}
              className="w-1 bg-current rounded-full"
            />
            <motion.div
              animate={reduced ? { height: '100%' } : { height: ['80%', '40%', '100%', '50%', '80%'] }}
              transition={reduced ? { duration: 0 } : { repeat: Infinity, duration: 1.0, ease: 'easeInOut' }}
              className="w-1 bg-current rounded-full"
            />
            <motion.div
              animate={reduced ? { height: '55%' } : { height: ['50%', '100%', '30%', '80%', '50%'] }}
              transition={reduced ? { duration: 0 } : { repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
              className="w-1 bg-current rounded-full"
            />
          </div>
        ) : (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="w-5 h-5 ml-[2px] relative z-10"
          >
            <path
              fillRule="evenodd"
              d="M4.5 5.653c0-1.427 1.529-2.33 2.779-1.643l11.54 6.347c1.295.712 1.295 2.573 0 3.286L7.28 19.99c-1.25.687-2.779-.217-2.779-1.643V5.653Z"
              clipRule="evenodd"
            />
          </svg>
        )}
      </button>
    </>
  );
}
