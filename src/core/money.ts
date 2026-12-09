// All money is integer paise (minor units). Never floats.

export const CURRENCIES: Record<string, { symbol: string; locale: string }> = {
  INR: { symbol: '₹', locale: 'en-IN' },
  USD: { symbol: '$', locale: 'en-US' },
  EUR: { symbol: '€', locale: 'de-DE' },
  GBP: { symbol: '£', locale: 'en-GB' },
  AED: { symbol: 'AED ', locale: 'en-AE' },
  SGD: { symbol: 'S$', locale: 'en-SG' },
  AUD: { symbol: 'A$', locale: 'en-AU' },
  CAD: { symbol: 'C$', locale: 'en-CA' },
};

/** "1,234.5" -> 123450. Returns null for invalid / >2 decimals / negative. */
export function parseAmount(input: string): number | null {
  const s = input.replace(/[,\s₹$€£]/g, '');
  if (!/^\d{1,11}(\.\d{0,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2));
}

/** Plain editable string: 123450 -> "1234.50", 120000 -> "1200". */
export function toInput(paise: number): string {
  const whole = Math.trunc(paise / 100);
  const frac = paise % 100;
  return frac ? `${whole}.${String(frac).padStart(2, '0')}` : String(whole);
}

function groupDigits(n: number, locale: string): string {
  if (locale === 'en-IN') {
    const s = String(n);
    if (s.length <= 3) return s;
    const last3 = s.slice(-3);
    return s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
  }
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/* ---------- every world currency (names/symbols from the browser's built-in Intl data, works offline) ---------- */
// ponytail: every currency is kept in 2-decimal minor units (₫ and ¥ simply show no decimals when whole); 3-decimal ones (KWD) round to 2.
export const isCurrencyCode = (c: string) => /^[A-Z]{3}$/.test(c);
const symCache = new Map<string, string>();
/** "₫", "$", "AED " — short symbol to put before an amount. */
export function currencySymbol(code: string): string {
  if (CURRENCIES[code]) return CURRENCIES[code].symbol;
  let s = symCache.get(code);
  if (s == null) {
    try { s = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(1).find((p) => p.type === 'currency')?.value ?? code; } catch { s = code; }
    if (s === code || /^[A-Z]{2,}/.test(s)) s = code + ' ';
    symCache.set(code, s);
  }
  return s;
}
let names: Intl.DisplayNames | null = null;
/** "Vietnamese Dong". */
export function currencyName(code: string): string {
  try { return (names ??= new Intl.DisplayNames(['en'], { type: 'currency' })).of(code) ?? code; } catch { return code; }
}
/** Every ISO currency this browser knows (≈160), sorted by code. `only` keeps those present there (e.g. codes with a live rate). */
export function allCurrencies(only?: Set<string>): string[] {
  let codes: string[] = [];
  try { codes = (Intl as any).supportedValuesOf('currency'); } catch {}
  if (!codes.length) codes = Object.keys(CURRENCIES);
  return codes.filter((c) => !only || only.has(c) || c in CURRENCIES).sort();
}
export const POPULAR_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'QAR', 'SGD', 'AUD', 'CAD', 'NZD', 'JPY', 'CNY', 'HKD', 'THB', 'VND', 'MYR', 'IDR', 'LKR', 'NPR', 'BDT', 'CHF', 'ZAR', 'KRW'];

export function formatMoney(paise: number, currency = 'INR', opts: { sign?: boolean } = {}): string {
  const c = CURRENCIES[currency] ?? { symbol: currencySymbol(currency), locale: 'en-US' };
  const abs = Math.abs(paise);
  const whole = Math.trunc(abs / 100);
  const frac = abs % 100;
  const body = c.symbol + groupDigits(whole, c.locale) + (frac ? '.' + String(frac).padStart(2, '0') : '');
  if (paise < 0) return '−' + body;
  return opts.sign && paise > 0 ? '+' + body : body;
}

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
