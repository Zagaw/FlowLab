import { create } from 'zustand';
/** Replay is client-only state. No setter can create or alter a server run. */
export const useReplay = create((set) => ({
  cursor: 0,
  playing: false,
  open: () => set({ cursor: 0, playing: false }),
  setCursor: (value) =>
    set((s) => ({ cursor: typeof value === 'function' ? value(s.cursor) : value })),
  setPlaying: (value) => set({ playing: value }),
}));
