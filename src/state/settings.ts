import { create } from 'zustand';
import { getSetting, setSetting } from '../db/repo';

export type ThemeMode = 'system' | 'light' | 'dark';
export type DateFmt = 'DD MMM YYYY' | 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';

type S = {
  theme: ThemeMode; currency: string; dateFormat: DateFmt; appLock: boolean; lastGroupId: string | null; lastMethod: string | null;
  roundUp: boolean; payUpi: string; payPhone: string; // round-figure splits (on by default); where others can pay you
  rev: number; // bumped after every data mutation → screens re-query
  load: () => void;
  set: <K extends 'theme' | 'currency' | 'dateFormat' | 'appLock' | 'lastGroupId' | 'lastMethod' | 'roundUp' | 'payUpi' | 'payPhone'>(k: K, v: S[K]) => void;
  bump: () => void;
};

export const useSettings = create<S>((set) => ({
  theme: 'system', currency: 'INR', dateFormat: 'DD MMM YYYY', appLock: false, lastGroupId: null, lastMethod: null, roundUp: true, payUpi: '', payPhone: '', rev: 0,
  load: () => set({
    theme: (getSetting('theme') as ThemeMode) ?? 'system',
    currency: getSetting('currency') ?? 'INR',
    dateFormat: (getSetting('dateFormat') as DateFmt) ?? 'DD MMM YYYY',
    appLock: getSetting('appLock') === '1',
    lastGroupId: getSetting('lastGroupId'),
    lastMethod: getSetting('lastMethod') || null,
    roundUp: getSetting('roundUp') !== '0',
    payUpi: getSetting('payUpi') ?? '',
    payPhone: getSetting('payPhone') ?? '',
  }),
  set: (k, v) => {
    setSetting(k, typeof v === 'boolean' ? (v ? '1' : '0') : String(v ?? ''));
    set({ [k]: v } as any);
  },
  bump: () => set((s) => ({ rev: s.rev + 1 })),
}));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(ymd: string, f: DateFmt = useSettings.getState().dateFormat): string {
  const [y, m, d] = ymd.split('-');
  if (!d) return ymd;
  switch (f) {
    case 'DD/MM/YYYY': return `${d}/${m}/${y}`;
    case 'MM/DD/YYYY': return `${m}/${d}/${y}`;
    case 'YYYY-MM-DD': return ymd;
    default: return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
  }
}
export const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** Local time, always 12-hour with AM/PM (e.g. 9:47 AM), whatever the device's 24-hour setting. */
export function fmtTime(d: Date): string {
  const h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0');
  return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}
/** ISO timestamp → "4 Dec 2026, 9:47 AM" in the user's date format, local time. */
export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${fmtDate(ymd)}, ${fmtTime(d)}`;
}
