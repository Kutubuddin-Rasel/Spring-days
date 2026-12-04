import { create } from 'zustand';

interface StoryState {
  scrollProgress: number;
  setScrollProgress: (progress: number) => void;
  isAudioPlaying: boolean;
  toggleAudio: () => void;
  setAudioPlaying: (val: boolean) => void;
  plantedCount: number;
  incrementPlantedCount: () => void;
  isHeroAnimating: boolean;
  setHeroAnimating: (val: boolean) => void;
  isClimaxSettled: boolean;
  setClimaxSettled: (val: boolean) => void;
  isWishModalOpen: boolean;
  setWishModalOpen: (val: boolean) => void;
  isWishDawnSky: boolean;
  setWishDawnSky: (val: boolean) => void;
}

export const useStoryStore = create<StoryState>((set) => ({
  scrollProgress: 0,
  setScrollProgress: (progress) => set({ scrollProgress: progress }),
  isAudioPlaying: false,
  toggleAudio: () => set((state) => ({ isAudioPlaying: !state.isAudioPlaying })),
  setAudioPlaying: (val) => set({ isAudioPlaying: val }),
  plantedCount: 0,
  incrementPlantedCount: () => set((state) => ({ plantedCount: state.plantedCount + 1 })),
  isHeroAnimating: false,
  setHeroAnimating: (val) => set({ isHeroAnimating: val }),
  isClimaxSettled: false,
  setClimaxSettled: (val) => set({ isClimaxSettled: val }),
  isWishModalOpen: false,
  setWishModalOpen: (val) => set({ isWishModalOpen: val }),
  isWishDawnSky: false,
  setWishDawnSky: (val) => set({ isWishDawnSky: val }),
}));
