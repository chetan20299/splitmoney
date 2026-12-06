// crypto.randomUUID needs a secure context (https / localhost); fall back to a v4 UUID from getRandomValues on plain-http LAN testing.
const uuid = () => {
  const c = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  const b: Uint8Array = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
let gen: () => string = uuid;
export const setIdGenerator = (g: () => string) => (gen = g);
export const newId = () => gen();

export const nowIso = () => new Date().toISOString();
const pad = (n: number) => String(n).padStart(2, '0');
export const toYmd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toYmd(new Date());
export const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s);

/** Quick date ranges for filters: this month, last month, this year. */
export function periodRange(kind: string, d = new Date()): { from?: string; to?: string } {
  if (kind === 'month') return { from: toYmd(new Date(d.getFullYear(), d.getMonth(), 1)) };
  if (kind === 'last') return { from: toYmd(new Date(d.getFullYear(), d.getMonth() - 1, 1)), to: toYmd(new Date(d.getFullYear(), d.getMonth(), 0)) };
  if (kind === 'year') return { from: `${d.getFullYear()}-01-01` };
  return {};
}
