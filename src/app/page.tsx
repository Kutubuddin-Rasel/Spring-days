'use client';
import { useRef } from 'react';
import Scene from '@/components/canvas/Scene';
import AudioToggle from '@/components/ui/AudioToggle';
import StoryOverlay from '@/components/ui/StoryOverlay';
import PromisePlanting from '@/components/ui/PromisePlanting';
import EasterEggs from '@/components/ui/EasterEggs';
import GenieWish from '@/components/ui/GenieWish';
import { useStoryStore } from '@/store/useStoryStore';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

export default function Home() {
  const setScrollProgress = useStoryStore(state => state.setScrollProgress);
  const mainRef = useRef<HTMLElement>(null);

  useGSAP(() => {
    ScrollTrigger.config({ ignoreMobileResize: true });

    ScrollTrigger.create({
      trigger: mainRef.current,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        setScrollProgress(self.progress);
      }
    });
  }, { scope: mainRef });

  return (
    <main ref={mainRef} className="relative w-full bg-slate-950">
      <Scene />
      <AudioToggle />
      <StoryOverlay />
      <EasterEggs />
      <PromisePlanting />
      <GenieWish />
      {/* Balanced climax scroll buffer so PromisePlanting settles seamlessly right after Phrase 6 */}
      <div className="h-[35vh] w-full" />
    </main>
  );
}
