// Groups › Hidden unlock state: unlocked with the PIN for this visit only; locks again when the app goes to the background.
import { create } from 'zustand';

export const useHiddenUnlock = create<{ unlocked: boolean; set: (v: boolean) => void }>((set) => ({ unlocked: false, set: (v) => set({ unlocked: v }) }));
if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') useHiddenUnlock.getState().set(false); });
