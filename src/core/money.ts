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

export function formatMoney(paise: number, currency = 'INR', opts: { sign?: boolean } = {}): string {
  const c = CURRENCIES[currency] ?? { symbol: currency + ' ', locale: 'en-US' };
  const abs = Math.abs(paise);
  const whole = Math.trunc(abs / 100);
  const frac = abs % 100;
  const body = c.symbol + groupDigits(whole, c.locale) + (frac ? '.' + String(frac).padStart(2, '0') : '');
  if (paise < 0) return '−' + body;
  return opts.sign && paise > 0 ? '+' + body : body;
}

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
