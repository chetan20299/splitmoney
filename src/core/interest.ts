// Simple interest (never compounding), counted per day. All money in integer paise.

export type InterestPeriod = 'month' | 'quarter' | 'half' | 'year';
/** rate: hundredths of a percent (150 = 1.50%) per `period`; interest counts from `from` (YYYY-MM-DD). */
export type Interest = { rate: number; period: InterestPeriod; from: string };

/** Days in one period. A month is 30 days, so 2% a month for 30 days is exactly 2%. */
export const PERIOD_DAYS: Record<InterestPeriod, number> = { month: 30, quarter: 90, half: 180, year: 365 };
export const PERIOD_LABEL: Record<InterestPeriod, string> = { month: 'Month', quarter: 'Quarter', half: 'Six months', year: 'Year' };
export const PERIOD_PER: Record<InterestPeriod, string> = { month: 'a month', quarter: 'a quarter', half: 'every six months', year: 'a year' };

const DAY = 86_400_000;
/** Whole days from a to b (YYYY-MM-DD), negative if b is earlier. */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
export const daysLabel = (n: number) => (n === 1 ? '1 day' : `${Math.max(0, n)} days`);

/**
 * Interest on an amount that changes over time, from `i.from` up to `to`.
 * events: dated changes to what is owed (+ owes more, − paid back). Nothing is charged while the amount is zero or negative.
 * e.g. ₹10,000 owed, 2% a month, 45 days → 10,000 × 2% × 45/30 = ₹300.
 */
export function accrue(events: { date: string; delta: number }[], i: Interest, to: string): number {
  if (!i.rate || to <= i.from) return 0;
  const sorted = [...events].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let owed = 0, sumDays = 0, at = i.from; // sumDays: Σ amount × days
  for (const e of sorted) {
    if (e.date > to) break;
    if (e.date > at) { sumDays += Math.max(0, owed) * daysBetween(at, e.date); at = e.date; }
    owed += e.delta;
  }
  if (to > at) sumDays += Math.max(0, owed) * daysBetween(at, to);
  return Math.round((sumDays * i.rate) / 10000 / PERIOD_DAYS[i.period]);
}

/** Valid interest settings or an error message. */
export function interestError(i: Interest): string | null {
  if (!Number.isInteger(i.rate) || i.rate <= 0) return 'Enter an interest rate above 0%';
  if (i.rate > 10000) return 'Interest rate can be at most 100%';
  if (!(i.period in PERIOD_DAYS)) return 'Choose how often interest is added';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.from)) return 'Choose the date interest starts from';
  return null;
}
