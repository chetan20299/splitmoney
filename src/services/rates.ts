// Exchange rates: free, no key, daily. Fetched at most once a day per base currency and kept on the device, so the
// app keeps converting offline with the last known rates. A locked rate (set by the user) always wins.
// Sources, tried in order: fawazahmed0 currency-api (Cloudflare mirror, then jsDelivr; 200+ currencies, free since 2020),
// then ExchangeRate-API's open endpoint. Only the base currency code is sent; no personal data.
import { all, get, put } from '../db/store';
import { today } from '../core/id';

export type Rates = { day: string; date: string; rates: Record<string, number> }; // 1 BASE = rates[CODE] CODE
export type RateInfo = { rate: number; source: 'same' | 'locked' | 'live' | 'cached'; date: string | null };

// Settings rows read/written directly (not via repo), so the repo can use these helpers without an import cycle.
const getSetting = (k: string) => get<{ value: string }>('settings', k)?.value ?? null;
const setSetting = (k: string, v: string) => put('settings', { key: k, value: v });

const API = [
  (b: string) => `https://latest.currency-api.pages.dev/v1/currencies/${b}.min.json`,
  (b: string) => `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${b}.min.json`,
];
const upper = (o: Record<string, number>) => {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(o)) if (/^[a-z]{3}$/.test(k) && typeof v === 'number' && v > 0) out[k.toUpperCase()] = v;
  return out;
};
const getJson = async (u: string) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };

async function fetchRates(base: string): Promise<Rates> {
  for (const u of API) {
    try { const j = await getJson(u(base.toLowerCase())); const r = j?.[base.toLowerCase()]; if (r) return { day: today(), date: String(j.date ?? today()), rates: upper(r) }; } catch {}
  }
  const j = await getJson(`https://open.er-api.com/v6/latest/${base}`);
  if (j?.result !== 'success') throw new Error('No exchange rates');
  return { day: today(), date: new Date(j.time_last_update_unix * 1000).toISOString().slice(0, 10), rates: upper(Object.fromEntries(Object.entries(j.rates).map(([k, v]) => [k.toLowerCase(), v as number]))) };
}

export const cachedRates = (base: string): Rates | null => { try { return JSON.parse(getSetting('fx:' + base) || 'null'); } catch { return null; } };
const inflight = new Map<string, Promise<Rates | null>>();
/** Today's rates for `base`: one download a day, else the saved copy (offline). */
export function ensureRates(base: string): Promise<Rates | null> {
  const c = cachedRates(base);
  if (c?.day === today()) return Promise.resolve(c);
  if (!inflight.has(base)) inflight.set(base, fetchRates(base).then((x) => { setSetting('fx:' + base, JSON.stringify(x)); return x; }).catch(() => c).finally(() => inflight.delete(base)));
  return inflight.get(base)!;
}

const sig = (x: number) => Number(x.toPrecision(8));
const lockKey = (from: string, to: string) => `fxlock:${from}:${to}`;
export const lockedRate = (from: string, to: string) => { const v = Number(getSetting(lockKey(from, to)) || 0); return v > 0 ? v : null; };
/** Lock "1 from = rate to" (null unlocks). */
export const lockRate = (from: string, to: string, rate: number | null) => setSetting(lockKey(from, to), rate && rate > 0 ? String(sig(rate)) : '');
export const listLocks = () => all<{ key: string; value: string }>('settings').filter((r) => r.key.startsWith('fxlock:') && Number(r.value) > 0)
  .map((r) => { const [, from, to] = r.key.split(':'); return { from, to, rate: Number(r.value) }; });

/** 1 `from` = rate `to`, from a lock or the saved daily rates (no network). Null when unknown. */
export function rateInfo(from: string, to: string): RateInfo | null {
  if (from === to) return { rate: 1, source: 'same', date: null };
  const l = lockedRate(from, to);
  if (l) return { rate: l, source: 'locked', date: null };
  const t = cachedRates(to), f = cachedRates(from);
  const src = (c: Rates) => (c.day === today() ? 'live' : 'cached') as RateInfo['source'];
  if (t?.rates[from]) return { rate: sig(1 / t.rates[from]), source: src(t), date: t.date };
  if (f?.rates[to]) return { rate: sig(f.rates[to]), source: src(f), date: f.date };
  return null;
}
/** Amount in minor units × rate, rounded to the nearest minor unit. */
export const convert = (minor: number, rate: number) => Math.round(minor * rate);
/** Convert with known rates; unknown → null. */
export function toCurrency(minor: number, from: string, to: string): number | null {
  const r = rateInfo(from, to);
  return r ? convert(minor, r.rate) : null;
}
/** Currency codes that have a rate today (for the picker); null before the first download. */
export function ratedCodes(base: string): Set<string> | null {
  const c = cachedRates(base);
  return c ? new Set([base, ...Object.keys(c.rates)]) : null;
}
